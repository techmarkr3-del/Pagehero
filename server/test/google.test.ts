import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { client, setup, signup, uniq } from './helpers.js';
import { config } from '../src/config.js';
import { one, q } from '../src/db.js';

beforeAll(setup);
beforeEach(() => { config.google.clientId = 'test-client'; config.google.clientSecret = 'test-secret'; });
afterEach(() => { vi.unstubAllGlobals(); });

type Claims = Record<string, unknown>;
const sub = () => `g${Math.random().toString().slice(2)}`;

/** Goes through Google and back in one browser. Google's token endpoint is stubbed with these ID token claims. */
async function viaGoogle(c: ReturnType<typeof client>, claims: Claims, opts: { ref?: string; state?: string } = {}) {
  const start = await c.get(`/api/auth/google${opts.ref ? `?ref=${opts.ref}` : ''}`);
  expect(start.status).toBe(302);
  const url = new URL(start.headers.location);
  const token = { iss: 'https://accounts.google.com', aud: 'test-client', exp: Date.now() / 1000 + 600, nonce: url.searchParams.get('nonce'), email_verified: true, name: 'Gina Google', ...claims };
  vi.stubGlobal('fetch', async () => Response.json({ id_token: `h.${Buffer.from(JSON.stringify(token)).toString('base64url')}.s` }));
  const r = await c.get(`/api/auth/google/callback?code=abc&state=${opts.state ?? url.searchParams.get('state')}`);
  expect(r.status).toBe(302);
  return r.headers.location.replace(config.appUrl.replace(/\/$/, ''), '') as string;
}

describe('Sign in with Google', () => {
  it('is hidden and closed until it is configured', async () => {
    config.google.clientSecret = '';
    expect((await client().get('/api/auth/google/status')).body).toEqual({ enabled: false });
    expect((await client().get('/api/auth/google')).status).toBe(404);
    expect((await client().get('/api/auth/google/callback?code=a&state=b')).status).toBe(404);
  });

  it('asks Google only for the basic profile and sends people back to this site', async () => {
    const r = await client().get('/api/auth/google');
    const p = new URL(r.headers.location).searchParams;
    expect(p.get('scope')).toBe('openid email profile');
    expect(p.get('redirect_uri')).toBe(`${config.appUrl}/api/auth/google/callback`);
  });

  it('a new person names their business and gets a verified trial workspace, with their referral', async () => {
    const A = await signup();
    const code = (await one('SELECT code FROM referrals WHERE tenant_id=$1', [A.tenantId])).code;
    const c = client(), email = uniq('new'), id = sub();
    expect(await viaGoogle(c, { sub: id, email: email.toUpperCase() }, { ref: code })).toBe('/auth?tab=google');
    expect((await c.get('/api/auth/me')).status).toBe(401);
    expect((await c.get('/api/auth/google/signup')).body).toEqual({ email, name: 'Gina Google' });
    expect((await c.post('/api/auth/google/signup').send({ name: 'Gina', business_name: ' ' })).status).toBe(400);
    expect((await c.post('/api/auth/google/signup').send({ name: 'Gina', business_name: 'Gina Shop' })).status).toBe(201);
    const me = (await c.get('/api/auth/me')).body;
    expect(me).toMatchObject({ user: { email, name: 'Gina', role: 'customer_admin', email_verified: true }, tenant: { name: 'Gina Shop' } });
    expect(await one('SELECT 1 FROM referral_redemptions WHERE referred_tenant_id=$1', [me.tenant.id])).toBeTruthy();
    // Next time they go straight in, and there is no password to sign in or change with.
    expect(await viaGoogle(client(), { sub: id, email })).toBe('/app');
    expect((await client().post('/api/auth/login').send({ email, password: 'password123' })).status).toBe(401);
    expect((await c.post('/api/profile/password').send({ current_password: 'x', new_password: 'password123' })).status).toBe(400);
  });

  it('refuses a sign-up without, or with a forged, Google cookie', async () => {
    const body = { name: 'X', business_name: 'X' };
    expect((await client().post('/api/auth/google/signup').send(body)).status).toBe(400);
    const forged = Buffer.from(JSON.stringify({ sub: '1', email: uniq(), name: 'X', ref: '', exp: Date.now() + 1e6 })).toString('base64url');
    expect((await client().post('/api/auth/google/signup').set('cookie', `ph_google_signup=${forged}.bad`).send(body)).status).toBe(400);
  });

  it('links an existing account with a verified email and keeps its password', async () => {
    const O = await signup(), id = sub();
    await q('UPDATE users SET email_verified_at=now() WHERE id=$1', [O.userId]);
    const c = client();
    expect(await viaGoogle(c, { sub: id, email: O.email })).toBe('/app');
    expect((await c.get('/api/auth/me')).body.user.id).toBe(O.userId);
    expect((await client().post('/api/auth/login').send({ email: O.email, password: 'password123' })).status).toBe(200);
    // Linked by Google id, so a changed Google email still finds the account; another Google account does not.
    expect(await viaGoogle(client(), { sub: id, email: uniq('moved') })).toBe('/app');
    expect(await viaGoogle(client(), { sub: sub(), email: O.email })).toBe('/auth?google_error=other_google');
  });

  it('locks out whoever pre-registered an email they never verified', async () => {
    const squatter = await signup();
    const c = client();
    expect(await viaGoogle(c, { sub: sub(), email: squatter.email })).toBe('/app');
    expect((await c.get('/api/auth/me')).status).toBe(200);
    expect((await squatter.c.get('/api/auth/me')).status).toBe(401);
    expect((await client().post('/api/auth/login').send({ email: squatter.email, password: 'password123' })).status).toBe(401);
  });

  it('an invited person joins their team', async () => {
    const A = await signup(), email = uniq('inv'), id = sub();
    await A.c.post('/api/team/employees').send({ email, preset: 'agent' });
    const c = client();
    expect(await viaGoogle(c, { sub: id, email })).toBe('/app');
    const me = (await c.get('/api/auth/me')).body;
    expect(me).toMatchObject({ user: { role: 'employee' }, tenant: { id: A.tenantId } });
    // Once removed from the team, the same Google account can start its own workspace.
    expect((await A.c.del(`/api/team/employees/${me.user.id}`)).status).toBe(200);
    const again = client();
    expect(await viaGoogle(again, { sub: id, email })).toBe('/auth?tab=google');
    expect((await again.post('/api/auth/google/signup').send({ name: 'Ina', business_name: 'Own Shop' })).status).toBe(201);
  });

  it('keeps suspended workspaces and disabled people out', async () => {
    const A = await signup(), B = await signup();
    await q(`UPDATE tenants SET status='suspended' WHERE id=$1`, [A.tenantId]);
    await q(`UPDATE users SET status='suspended' WHERE id=$1`, [B.userId]);
    expect(await viaGoogle(client(), { sub: sub(), email: A.email })).toBe('/auth?google_error=suspended');
    expect(await viaGoogle(client(), { sub: sub(), email: B.email })).toBe('/auth?google_error=disabled');
  });

  it('rejects a wrong state, an unverified email and tokens meant for someone else', async () => {
    const base = () => ({ sub: sub(), email: uniq('bad') });
    expect(await viaGoogle(client(), base(), { state: 'other' })).toBe('/auth?google_error=state');
    expect(await viaGoogle(client(), { ...base(), email_verified: false })).toBe('/auth?google_error=unverified');
    for (const bad of [{ aud: 'another-app' }, { iss: 'https://evil.test' }, { nonce: 'replayed' }, { exp: 1 }])
      expect(await viaGoogle(client(), { ...base(), ...bad })).toBe('/auth?google_error=exchange');
  });
});
