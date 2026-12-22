import { demoClosed } from '../lib/actor.js';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { q, one, tx } from '../db.js';
import { parse, z } from '../lib/validate.js';
import { audit } from '../lib/audit.js';
import { badRequest, conflict, unauthorized } from '../lib/errors.js';
import { createUserSession, requireUser, revokeUserSessions, USER_COOKIE, userFromRequest } from '../lib/session.js';
import { sha256, randomToken } from '../lib/crypto.js';
import { issueToken, consumeToken, peekToken } from '../lib/tokens.js';
import { sendEmail } from '../lib/email.js';
import { config } from '../config.js';
import { addConnection } from '../lib/realtime.js';
import { SUB_STATUS, workspaceUsage } from '../lib/quota.js';
import { ADMIN_ONLY, ALL_PERMISSIONS, PERMISSIONS } from '../lib/permissions.js';
import { accessFromLegacy, accessSchema, cleanPermissions, limitsSchema, saveAccess, saveLimits } from '../lib/access.js';
import { joinableOwner } from '../lib/invites.js';
import { visibilityFor } from '../lib/masking.js';

export const auth = Router();

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: config.isTest ? 1000 : 30, standardHeaders: true, legacyHeaders: false });
const password = z.string().min(8, 'Password must be at least 8 characters').max(200);
const email = z.string().trim().toLowerCase().email();

function makeCode() { return randomToken(6).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase().padEnd(8, 'X'); }

auth.post('/signup', authLimiter, async (req, res) => {
  const b = parse(z.object({ email, password, name: z.string().trim().min(1).max(100), business_name: z.string().trim().min(1).max(120), ref: z.string().max(32).optional() }), req.body);
  const taken = await one(`SELECT u.status, t.name AS workspace FROM users u JOIN tenants t ON t.id=u.tenant_id WHERE u.email=$1`, [b.email]);
  if (taken?.status === 'invited') {
    throw conflict(`This email was invited to join ${taken.workspace}. Open the invite email to set your password, or use Forgot password on the sign-in page to get a new invite link.`);
  }
  if (taken) throw conflict('An account with this email already exists. Sign in instead, or reset your password.');
  const hash = await bcrypt.hash(b.password, 12);
  const userId = await tx(async (db) => {
    const starter = await one(`SELECT id FROM plans WHERE key='starter'`, [], db);
    const t = await one(`INSERT INTO tenants (name, plan_id, message_quota, employee_limit) VALUES ($1,$2,$3,$4) RETURNING id`,
      [b.business_name, starter.id, config.trial.messages, config.trial.employees], db);
    await q('INSERT INTO security_settings (tenant_id) VALUES ($1)', [t.id], db);
    await q(`INSERT INTO subscriptions (tenant_id, plan_id, status, renews_at) VALUES ($1,$2,'trial', now() + ($3 || ' days')::interval)`, [t.id, starter.id, String(config.trial.days)], db);
    await q('INSERT INTO referrals (tenant_id, code) VALUES ($1,$2)', [t.id, makeCode()], db);
    if (b.ref) {
      const ref = await one('SELECT id, tenant_id FROM referrals WHERE code=$1', [b.ref.toUpperCase()], db);
      if (ref && ref.tenant_id !== t.id) await q('INSERT INTO referral_redemptions (referral_id, referred_tenant_id) VALUES ($1,$2)', [ref.id, t.id], db);
    }
    const u = await one(`INSERT INTO users (tenant_id, email, name, password_hash, role) VALUES ($1,$2,$3,$4,'customer_admin') RETURNING id`,
      [t.id, b.email, b.name, hash], db);
    await audit({ tenantId: t.id, actorUserId: u.id, actorRole: 'customer_admin', action: 'account.signup', resourceType: 'tenant', resourceId: t.id, req }, db);
    return u.id as string;
  });
  const token = await issueToken(userId, 'verify_email', 48);
  await sendEmail(b.email, 'Verify your Page Hero email', `Welcome to Page Hero! Confirm your email: ${config.appUrl}/verify-email?token=${token}`);
  await createUserSession(res, req, userId);
  res.status(201).json({ ok: true });
});

auth.post('/login', authLimiter, async (req, res) => {
  const b = parse(z.object({ email, password: z.string().max(200) }), req.body);
  const u = await one(`SELECT u.*, t.status AS tenant_status FROM users u JOIN tenants t ON t.id=u.tenant_id WHERE u.email=$1`, [b.email]);
  const fail = async (msg = 'Incorrect email or password') => {
    if (u) {
      await q(`UPDATE users SET failed_logins=failed_logins+1,
                 locked_until = CASE WHEN failed_logins+1 >= 5 THEN now() + interval '15 minutes' ELSE locked_until END WHERE id=$1`, [u.id]);
      await audit({ tenantId: u.tenant_id, actorUserId: u.id, actorRole: u.role, action: 'auth.login_failed', req });
    }
    throw unauthorized(msg);
  };
  if (u?.status === 'invited' && !u.password_hash) throw unauthorized('You were invited but haven\'t set a password yet. Open your invite link, or use Forgot password to get a new one.');
  if (!u || !u.password_hash) return fail();
  if (demoClosed(u.email)) throw unauthorized('The demo workspace is closed on this site. Sign up to create your own workspace.');
  if (u.locked_until && new Date(u.locked_until) > new Date()) throw unauthorized('Too many attempts. Try again in a few minutes.');
  if (!(await bcrypt.compare(b.password, u.password_hash))) return fail();
  if (u.status !== 'active') throw unauthorized('This account is disabled. Ask your workspace admin.');
  if (u.tenant_status !== 'active') throw unauthorized('This workspace is suspended. Contact support.');
  await q('UPDATE users SET failed_logins=0, locked_until=NULL, last_login_at=now() WHERE id=$1', [u.id]);
  await createUserSession(res, req, u.id);
  await audit({ tenantId: u.tenant_id, actorUserId: u.id, actorRole: u.role, action: 'auth.login', req });
  res.json({ ok: true });
});

auth.post('/logout', async (req, res) => {
  const r = await userFromRequest(req);
  const token = req.cookies?.[USER_COOKIE];
  if (token) await q('UPDATE sessions SET revoked_at=now() WHERE token_hash=$1', [sha256(token)]);
  if (r) await audit({ tenantId: r.actor.tenantId, actorUserId: r.actor.userId, actorRole: r.actor.role, action: 'auth.logout', req });
  res.clearCookie(USER_COOKIE, { path: '/' });
  res.json({ ok: true });
});

auth.get('/me', requireUser, async (req, res) => {
  const a = req.actor!;
  const t = await one(`SELECT t.id, t.name, t.status, p.key AS plan_key, p.name AS plan_name FROM tenants t LEFT JOIN plans p ON p.id=t.plan_id WHERE t.id=$1`, [a.tenantId]);
  const sub = await one(`SELECT ${SUB_STATUS} AS status, renews_at FROM subscriptions WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 1`, [a.tenantId]);
  const u = await one('SELECT email_verified_at, avatar FROM users WHERE id=$1', [a.userId]);
  // Support contact comes from Super Admin > Settings > Support; env vars are only the fallback.
  const support = (await one(`SELECT value FROM platform_settings WHERE key='support'`))?.value as { whatsapp?: string; email?: string } | undefined;
  res.json({
    user: { id: a.userId, email: a.email, name: a.name, role: a.role, email_verified: !!u.email_verified_at, avatar: u.avatar ?? null },
    tenant: t, subscription: sub,
    permissions: a.role === 'customer_admin' ? Object.keys(PERMISSIONS) : [...a.perms],
    visibility: visibilityFor(a),
    usage: await workspaceUsage(a.tenantId),
    supportWhatsapp: support?.whatsapp || process.env.WHATSAPP_SUPPORT_NUMBER || '',
    supportEmail: support?.email || process.env.SUPPORT_EMAIL || '',
  });
});

auth.post('/forgot', authLimiter, async (req, res) => {
  const b = parse(z.object({ email }), req.body);
  const u = await one(`SELECT u.id, u.status, t.name AS workspace, t.status AS tenant_status FROM users u JOIN tenants t ON t.id=u.tenant_id WHERE u.email=$1`, [b.email]);
  if (u?.status === 'active') {
    const token = await issueToken(u.id, 'reset', 1);
    await sendEmail(b.email, 'Reset your Page Hero password', `Reset your password (valid 1 hour): ${config.appUrl}/reset-password?token=${token}`);
  } else if (u?.status === 'invited' && u.tenant_status === 'active') {
    // Invited but never set a password (lost the email, or it expired): send a fresh invite link instead.
    const token = await issueToken(u.id, 'invite', 72);
    await sendEmail(b.email, `Your invite to ${u.workspace} on Page Hero`, `Set your password to join ${u.workspace}: ${config.appUrl}/invite?token=${token}`);
  }
  res.json({ ok: true }); // same response either way: no account enumeration
});

auth.post('/reset', authLimiter, async (req, res) => {
  const b = parse(z.object({ token: z.string(), password }), req.body);
  const t = await consumeToken(b.token, 'reset');
  if (!t) throw badRequest('This reset link is invalid or has expired');
  await q('UPDATE users SET password_hash=$2, failed_logins=0, locked_until=NULL WHERE id=$1', [t.user_id, await bcrypt.hash(b.password, 12)]);
  await revokeUserSessions(t.user_id);
  const u = await one('SELECT tenant_id, role FROM users WHERE id=$1', [t.user_id]);
  await audit({ tenantId: u.tenant_id, actorUserId: t.user_id, actorRole: u.role, action: 'auth.password_reset', req });
  res.json({ ok: true });
});

auth.post('/verify-email', async (req, res) => {
  const b = parse(z.object({ token: z.string() }), req.body);
  const t = await consumeToken(b.token, 'verify_email');
  if (!t) throw badRequest('This verification link is invalid or has expired');
  await q('UPDATE users SET email_verified_at=now() WHERE id=$1', [t.user_id]);
  res.json({ ok: true });
});

auth.post('/resend-verification', requireUser, async (req, res) => {
  const token = await issueToken(req.actor!.userId, 'verify_email', 48);
  await sendEmail(req.actor!.email, 'Verify your Page Hero email', `Confirm your email: ${config.appUrl}/verify-email?token=${token}`);
  res.json({ ok: true });
});

auth.post('/confirm-email-change', async (req, res) => {
  const b = parse(z.object({ token: z.string() }), req.body);
  const t = await consumeToken(b.token, 'change_email');
  if (!t) throw badRequest('This confirmation link is invalid or has expired');
  const newEmail = t.payload.email as string;
  if (await one('SELECT 1 FROM users WHERE email=$1', [newEmail])) throw conflict('That email is already in use');
  const u = await one('UPDATE users SET email=$2, email_verified_at=now() WHERE id=$1 RETURNING tenant_id, role', [t.user_id, newEmail]);
  await audit({ tenantId: u.tenant_id, actorUserId: t.user_id, actorRole: u.role, action: 'profile.email_changed', metadata: { email: newEmail }, req });
  res.json({ ok: true });
});

auth.get('/invite/:token', async (req, res) => {
  const t = await peekToken(req.params.token, 'invite');
  if (!t) throw badRequest('This invite link is invalid or has expired');
  if (t.payload?.join_tenant) {
    const u = await one(`SELECT u.email, u.name, t.name AS current_workspace FROM users u JOIN tenants t ON t.id=u.tenant_id WHERE u.id=$1`, [t.user_id]);
    const w = await one('SELECT name FROM tenants WHERE id=$1', [t.payload.join_tenant]);
    return res.json({ ...u, workspace: w?.name, existing_account: true });
  }
  const u = await one('SELECT u.email, u.name, u.status, t.name AS workspace, t.status AS tenant_status FROM users u JOIN tenants t ON t.id=u.tenant_id WHERE u.id=$1', [t.user_id]);
  if (!u || u.status !== 'invited' || u.tenant_status !== 'active') throw badRequest('This invite is no longer valid. Ask your admin for a new one.');
  res.json({ email: u.email, name: u.name, workspace: u.workspace });
});

auth.post('/invite/accept', authLimiter, async (req, res) => {
  const b = parse(z.object({ token: z.string(), password: z.string().min(1).max(200), name: z.string().trim().max(100).optional() }), req.body);
  const peek = await peekToken(b.token, 'invite');
  if (!peek) throw badRequest('This invite link is invalid or has expired');
  if (peek.payload?.join_tenant) return acceptJoin(req, res, peek, b.password, b.name);
  const nb = parse(z.object({ password, name: z.string().trim().min(1, 'Enter your name').max(100) }), { password: b.password, name: b.name ?? '' });
  const t = await consumeToken(b.token, 'invite');
  if (!t) throw badRequest('This invite link is invalid or has expired');
  const u = await one(`UPDATE users SET password_hash=$2, name=$3, status='active', email_verified_at=now() WHERE id=$1 AND status='invited' RETURNING id, tenant_id, role`,
    [t.user_id, await bcrypt.hash(nb.password, 12), nb.name]);
  if (!u) throw badRequest('This invite is no longer valid');
  await audit({ tenantId: u.tenant_id, actorUserId: u.id, actorRole: u.role, action: u.role === 'employee' ? 'employee.invite_accepted' : 'account.invite_accepted', req });
  await createUserSession(res, req, u.id);
  res.json({ ok: true });
});

/**
 * Someone who already signed up joins another workspace as an employee. They prove it's them with their
 * existing password; their own workspace must still be empty, and it is closed when they move.
 */
async function acceptJoin(req: any, res: any, peek: any, pw: string, name?: string) {
  const user = await one('SELECT id, password_hash, tenant_id FROM users WHERE id=$1', [peek.user_id]);
  if (!user?.password_hash || !(await bcrypt.compare(pw, user.password_hash))) throw unauthorized('Incorrect password. Use the password of your existing Page Hero account.');
  const owner = await joinableOwner((await one('SELECT email FROM users WHERE id=$1', [user.id])).email);
  if (!owner || owner === 'busy' || owner === 'employee') throw badRequest('Your own workspace now has Pages, teammates or payments, so this account can no longer join another workspace.');
  const target = peek.payload.join_tenant as string;
  const oldTenant = user.tenant_id as string;
  await tx(async (db) => {
    const used = await consumeToken(req.body.token, 'invite', db);
    if (!used) throw badRequest('This invite link is invalid or has expired');
    const tn = await one(`SELECT employee_limit, status FROM tenants WHERE id=$1 FOR UPDATE`, [target], db);
    if (!tn || tn.status !== 'active') throw badRequest('That workspace is no longer active');
    const seats = await one(`SELECT count(*)::int n FROM users WHERE tenant_id=$1 AND role='employee' AND status<>'deleted'`, [target], db);
    if (seats.n >= tn.employee_limit) throw badRequest('That workspace has no free employee seats. Ask the admin to upgrade or free a seat.');
    await q(`UPDATE users SET tenant_id=$2, role='employee', status='active', name=COALESCE(NULLIF($3,''), name), email_verified_at=COALESCE(email_verified_at, now()) WHERE id=$1`,
      [user.id, target, name ?? ''], db);
    await q('DELETE FROM employee_permissions WHERE user_id=$1', [user.id], db);
    const asked: string[] = (peek.payload.permissions ?? []).filter((p: string) => (ALL_PERMISSIONS as string[]).includes(p) && !(ADMIN_ONLY as string[]).includes(p));
    for (const p of cleanPermissions(asked)) await q('INSERT INTO employee_permissions VALUES ($1,$2,true)', [user.id, p], db);
    // Invites made before access moved onto the employee carry only the old view_* permissions.
    const access = accessSchema.safeParse(peek.payload.access);
    await saveAccess(user.id, access.success ? access.data : accessFromLegacy(asked), db);
    const limits = limitsSchema.safeParse(peek.payload.limits);
    if (peek.payload.limits && limits.success) await saveLimits(user.id, limits.data, db);
    const pages = await q('SELECT id FROM pages WHERE tenant_id=$1 AND id = ANY($2::uuid[])', [target, peek.payload.page_ids ?? []], db);
    for (const p of pages) await q('INSERT INTO employee_pages VALUES ($1,$2) ON CONFLICT DO NOTHING', [user.id, p.id], db);
    await q(`UPDATE tenants SET status='deleted' WHERE id=$1`, [oldTenant], db);
    await revokeUserSessions(user.id, db);
    await audit({ tenantId: target, actorUserId: user.id, actorRole: 'employee', action: 'employee.invite_accepted', metadata: { joined_from_own_account: true }, req }, db);
  });
  await createUserSession(res, req, user.id);
  res.json({ ok: true });
}

/** Realtime stream (SSE) for the signed-in user. */
auth.get('/events', requireUser, (req, res) => addConnection(req.actor!, res));
