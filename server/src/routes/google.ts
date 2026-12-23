import { Router, type Request } from 'express';
import { config } from '../config.js';
import { one, q, tx } from '../db.js';
import { demoClosed } from '../lib/actor.js';
import { audit } from '../lib/audit.js';
import { hmacSign, randomToken, safeEqual } from '../lib/crypto.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { googleAuthUrl, googleEnabled, googleProfile, type GoogleProfile } from '../lib/google.js';
import { createUserSession, revokeUserSessions } from '../lib/session.js';
import { createWorkspace } from '../lib/signup.js';
import { parse, z } from '../lib/validate.js';
import { authLimiter } from '../lib/limits.js';

export const google = Router();

const STATE_COOKIE = 'ph_google';
const SIGNUP_COOKIE = 'ph_google_signup';
const cookie = (minutes: number) => ({ httpOnly: true, sameSite: 'lax' as const, secure: config.isProd, maxAge: minutes * 60 * 1000, path: '/api/auth/google' });
const clear = { path: '/api/auth/google' };

/** What the sign-in page needs to know before anyone is signed in. */
google.get('/status', (_req, res) => res.json({ enabled: googleEnabled() }));

/** Step 1: off to Google. The state and nonce are kept in a cookie, so only this browser can finish. */
google.get('/', (req, res) => {
  if (!googleEnabled()) throw notFound();
  const state = randomToken(16), nonce = randomToken(16);
  const ref = /^[a-zA-Z0-9]{1,32}$/.test(String(req.query.ref ?? '')) ? String(req.query.ref) : '';
  res.cookie(STATE_COOKIE, `${state}.${nonce}.${ref}`, cookie(10));
  res.redirect(googleAuthUrl(state, nonce));
});

/** Step 2: Google sends the person back here. */
google.get('/callback', authLimiter, async (req, res) => {
  const base = config.appUrl.replace(/\/$/, '');
  const fail = (code: string) => res.redirect(`${base}/auth?google_error=${code}`);
  if (!googleEnabled()) throw notFound();
  const [state, nonce, ref] = String(req.cookies?.[STATE_COOKIE] ?? '').split('.');
  res.clearCookie(STATE_COOKIE, clear);
  if (!state || !nonce || !safeEqual(state, String(req.query.state ?? ''))) return fail('state');
  if (req.query.error || !req.query.code) return fail('cancelled');

  let profile: GoogleProfile | null;
  try { profile = await googleProfile(String(req.query.code), nonce); } catch (e) {
    console.error('[google] sign-in failed:', (e as Error).message);
    return fail('exchange');
  }
  if (!profile) return fail('unverified');

  const r = await signInWith(profile, req);
  if ('error' in r) return fail(r.error);
  if ('userId' in r) {
    await createUserSession(res, req, r.userId);
    return res.redirect(`${base}/app`);
  }
  // Nobody has this email yet: ask for the business name, then create the workspace.
  res.cookie(SIGNUP_COOKIE, seal({ ...profile, ref: ref ?? '' }), cookie(30));
  res.redirect(`${base}/auth?tab=google`);
});

/** The Google account waiting for a business name. */
google.get('/signup', (req, res) => {
  const p = pending(req);
  res.json({ email: p.email, name: p.name });
});

google.post('/signup', authLimiter, async (req, res) => {
  const p = pending(req);
  const b = parse(z.object({ name: z.string().trim().min(1).max(100), business_name: z.string().trim().min(1).max(120) }), req.body);
  if (await one('SELECT 1 FROM users WHERE email=$1 OR google_sub=$2', [p.email, p.sub])) throw conflict('You already have an account. Go back and choose Continue with Google to sign in.');
  const userId = await createWorkspace({ email: p.email, name: b.name, businessName: b.business_name, ref: p.ref || undefined, googleSub: p.sub, req });
  res.clearCookie(SIGNUP_COOKIE, clear);
  await createUserSession(res, req, userId);
  res.status(201).json({ ok: true });
});

type Pending = GoogleProfile & { ref: string };
const sign = (body: string) => hmacSign(`google-signup.${body}`);

function seal(p: Pending): string {
  const body = Buffer.from(JSON.stringify({ ...p, exp: Date.now() + 30 * 60 * 1000 })).toString('base64url');
  return `${body}.${sign(body)}`;
}

function pending(req: Request): Pending {
  const [body, sig] = String(req.cookies?.[SIGNUP_COOKIE] ?? '').split('.');
  if (body && sig && safeEqual(sig, sign(body))) {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (p.exp > Date.now()) return p;
  }
  throw badRequest('Your Google sign-up timed out. Choose Continue with Google again.');
}

/** Finds the person's account by Google id, then by email, and links the two. Applies the same blocks as password sign-in. */
async function signInWith(p: GoogleProfile, req: Request): Promise<{ userId: string } | { error: string } | { isNew: true }> {
  return tx(async (db) => {
    const find = (where: string, value: string) => one(`SELECT u.id, u.tenant_id, u.email, u.name, u.role, u.status, u.google_sub, u.email_verified_at, t.status AS tenant_status
      FROM users u JOIN tenants t ON t.id=u.tenant_id WHERE ${where}=$1 AND u.status<>'deleted' FOR UPDATE OF u`, [value], db);
    const u = await find('u.google_sub', p.sub) ?? await find('u.email', p.email);
    if (!u) return { isNew: true as const };
    if (u.google_sub && u.google_sub !== p.sub) return { error: 'other_google' };
    if (demoClosed(u.email)) return { error: 'disabled' };
    if (u.tenant_status !== 'active') return { error: 'suspended' };
    if (u.status !== 'active' && u.status !== 'invited') return { error: 'disabled' };

    if (u.status === 'invited') {
      // Google confirmed they own the invited address, which is what the emailed invite link proves.
      await q(`UPDATE users SET status='active', name=COALESCE(NULLIF(name,''), $2) WHERE id=$1`, [u.id, p.name || p.email.split('@')[0]], db);
      await q(`UPDATE auth_tokens SET used_at=now() WHERE user_id=$1 AND kind='invite' AND used_at IS NULL`, [u.id], db);
      await audit({ tenantId: u.tenant_id, actorUserId: u.id, actorRole: u.role, action: u.role === 'employee' ? 'employee.invite_accepted' : 'account.invite_accepted', metadata: { method: 'google' }, req }, db);
    } else if (!u.google_sub && !u.email_verified_at) {
      // Whoever signed up with this email never proved it was theirs. Drop their password, open sessions and
      // emailed links, so an account made in advance by someone else can't stay open to them.
      await q('UPDATE users SET password_hash=NULL WHERE id=$1', [u.id], db);
      await q('UPDATE auth_tokens SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [u.id], db);
      await revokeUserSessions(u.id, db);
    }
    await q(`UPDATE users SET google_sub=$2, email_verified_at=COALESCE(email_verified_at, now()), failed_logins=0, locked_until=NULL, last_login_at=now() WHERE id=$1`, [u.id, p.sub], db);
    await audit({ tenantId: u.tenant_id, actorUserId: u.id, actorRole: u.role, action: 'auth.login', metadata: { method: 'google' }, req }, db);
    return { userId: u.id as string };
  });
}
