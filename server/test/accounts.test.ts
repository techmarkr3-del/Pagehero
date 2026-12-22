import { beforeAll, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import { generateSync } from 'otplib';
import { client, connectPages, makeEmployee, setSeats, setup, signup, uniq } from './helpers.js';
import { one, q } from '../src/db.js';
import { devOutbox } from '../src/lib/email.js';

beforeAll(setup);

/** Newest link emailed to an address, as a token. */
function lastToken(to: string, path: string) {
  const m = devOutbox.find((x) => x.to === to && x.text.includes(path));
  return m ? new URL(m.text.match(/https?:\S+/)![0]).searchParams.get('token') : null;
}

async function signupAs(email: string, password = 'password123') {
  const c = client();
  const r = await c.post('/api/auth/signup').send({ email, password, name: 'Person', business_name: 'Own Shop' });
  return { c, r };
}

async function superAdmin() {
  const email = uniq('admin');
  await q(`INSERT INTO admin_users (email, password_hash, role) VALUES ($1,$2,'super_admin')`, [email, await bcrypt.hash('adminpass123', 4)]);
  const c = client();
  await c.post('/api/admin/login').send({ email, password: 'adminpass123' });
  const { secret } = (await c.post('/api/admin/2fa/setup')).body;
  await c.post('/api/admin/2fa/verify').send({ code: generateSync({ secret }) });
  return c;
}

describe('sign-up and sign-in', () => {
  it('treats email case and spaces as the same address', async () => {
    const base = uniq('Case');
    const { r } = await signupAs(`  ${base.toUpperCase()}  `);
    expect(r.status).toBe(201);
    expect((await client().post('/api/auth/login').send({ email: base.toLowerCase(), password: 'password123' })).status).toBe(200);
    const dup = await signupAs(base.toLowerCase());
    expect(dup.r.status).toBe(409);
    expect(dup.r.body.error).toMatch(/already exists/);
  });

  it('explains what to do when an invited person tries to sign up or sign in', async () => {
    const A = await signup();
    const email = uniq('inv');
    await A.c.post('/api/team/employees').send({ email, preset: 'agent' });
    const s = await signupAs(email);
    expect(s.r.status).toBe(409);
    expect(s.r.body.error).toMatch(/invited to join/);
    const l = await client().post('/api/auth/login').send({ email, password: 'anything123' });
    expect(l.status).toBe(401);
    expect(l.body.error).toMatch(/haven't set a password/);
  });

  it('Forgot password sends an invited person a fresh invite link', async () => {
    const A = await signup();
    const email = uniq('lost');
    await A.c.post('/api/team/employees').send({ email, preset: 'agent' });
    const first = lastToken(email, '/invite');
    expect((await client().post('/api/auth/forgot').send({ email })).status).toBe(200);
    const fresh = lastToken(email, '/invite');
    expect(fresh).not.toBe(first);
    expect((await client().get(`/api/auth/invite/${first}`)).status).toBe(400);
    const c = client();
    expect((await c.post('/api/auth/invite/accept').send({ token: fresh, password: 'password123', name: 'Lost' })).status).toBe(200);
  });

  it('Forgot password for an unknown email answers the same and sends nothing', async () => {
    const email = uniq('nobody');
    const before = devOutbox.length;
    expect((await client().post('/api/auth/forgot').send({ email })).status).toBe(200);
    expect(devOutbox.filter((m) => m.to === email)).toHaveLength(0);
    expect(devOutbox.length).toBe(before);
  });

  it('reset links work once, end other sessions, and expire', async () => {
    const O = await signup();
    await client().post('/api/auth/forgot').send({ email: O.email });
    const t = lastToken(O.email, '/reset-password');
    expect((await client().post('/api/auth/reset').send({ token: t, password: 'newpass1234' })).status).toBe(200);
    expect((await client().post('/api/auth/reset').send({ token: t, password: 'another1234' })).status).toBe(400);
    expect((await O.c.get('/api/auth/me')).status).toBe(401);
    expect((await client().post('/api/auth/login').send({ email: O.email, password: 'newpass1234' })).status).toBe(200);
    await client().post('/api/auth/forgot').send({ email: O.email });
    const t2 = lastToken(O.email, '/reset-password');
    await q(`UPDATE auth_tokens SET expires_at=now() - interval '1 minute' WHERE kind='reset' AND used_at IS NULL`);
    expect((await client().post('/api/auth/reset').send({ token: t2, password: 'late12345' })).status).toBe(400);
  });

  it('verification links work once', async () => {
    const O = await signup();
    const t = lastToken(O.email, '/verify-email');
    expect((await client().post('/api/auth/verify-email').send({ token: t })).status).toBe(200);
    expect((await client().post('/api/auth/verify-email').send({ token: t })).status).toBe(400);
    expect((await O.c.get('/api/auth/me')).body.user.email_verified).toBe(true);
  });

  it('email change refuses an address already in use, including a pending invite', async () => {
    const A = await signup();
    const B = await signup();
    expect((await A.c.post('/api/profile/email').send({ email: B.email.toUpperCase() })).status).toBe(409);
    const invited = uniq('pend');
    await B.c.post('/api/team/employees').send({ email: invited, preset: 'agent' });
    expect((await A.c.post('/api/profile/email').send({ email: invited })).status).toBe(409);
  });
});

describe('profile photo', () => {
  const pic = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
  it('saves, shows to the team and removes the person\'s photo', async () => {
    const O = await signup();
    const emp = await makeEmployee(O.c, ['view_inbox'], []);
    expect((await emp.c.put('/api/profile/avatar').send({ avatar: pic, avatar_source: pic })).status).toBe(200);
    expect((await emp.c.get('/api/auth/me')).body.user.avatar).toBe(pic);
    expect((await emp.c.get('/api/profile/avatar')).body.avatar_source).toBe(pic);
    const list = (await O.c.get('/api/team/employees')).body;
    expect((list.employees ?? list).find((e: any) => e.id === emp.id).avatar).toBe(pic);
    expect((await emp.c.put('/api/profile/avatar').send({ avatar: null })).status).toBe(200);
    expect((await emp.c.get('/api/auth/me')).body.user.avatar).toBeNull();
    expect((await emp.c.get('/api/profile/avatar')).body.avatar_source).toBeNull();
  });

  it('saves an animal avatar instead of a photo', async () => {
    const O = await signup();
    await O.c.put('/api/profile/avatar').send({ avatar: pic, avatar_source: pic });
    expect((await O.c.put('/api/profile/avatar').send({ avatar: 'animal:fox:blue', avatar_source: pic })).status).toBe(200);
    expect((await O.c.get('/api/auth/me')).body.user.avatar).toBe('animal:fox:blue');
    expect((await O.c.get('/api/profile/avatar')).body.avatar_source).toBeNull();
    expect((await O.c.put('/api/profile/avatar').send({ avatar: 'animal:dragon:blue' })).status).toBe(400);
    expect((await O.c.put('/api/profile/avatar').send({ avatar: 'animal:fox:plaid' })).status).toBe(400);
  });

  it('refuses anything that is not a small PNG, JPEG or WebP picture', async () => {
    const O = await signup();
    expect((await O.c.put('/api/profile/avatar').send({ avatar: 'https://example.com/me.png' })).status).toBe(400);
    expect((await O.c.put('/api/profile/avatar').send({ avatar: 'data:image/svg+xml;base64,PHN2Zz4=' })).status).toBe(400);
    expect((await O.c.put('/api/profile/avatar').send({ avatar: 'data:image/png;base64,' + 'A'.repeat(50_000) })).status).toBe(400);
  });
});

describe('invites', () => {
  it('stores invite emails in lower case and refuses your own or a teammate\'s email', async () => {
    const A = await signup();
    const email = uniq('Mixed');
    const r = await A.c.post('/api/team/employees').send({ email: `  ${email.toUpperCase()} `, preset: 'agent' });
    expect(r.status).toBe(201);
    expect((await one('SELECT email FROM users WHERE id=$1', [r.body.id])).email).toBe(email.toLowerCase());
    const self = await A.c.post('/api/team/employees').send({ email: A.email, preset: 'agent' });
    expect(self.status).toBe(409);
    expect(self.body.error).toMatch(/your own email/);
    const again = await A.c.post('/api/team/employees').send({ email, preset: 'agent' });
    expect(again.status).toBe(409);
    expect(again.body.error).toMatch(/already on your team/);
  });

  it('an invite removed before it is accepted stops working', async () => {
    const A = await signup();
    const email = uniq('gone');
    const r = await A.c.post('/api/team/employees').send({ email, preset: 'agent' });
    const token = new URL(r.body.invite_url).searchParams.get('token');
    expect((await A.c.del(`/api/team/employees/${r.body.id}`).send({})).status).toBe(200);
    const g = await client().get(`/api/auth/invite/${token}`);
    expect(g.status).toBe(400);
    expect((await client().post('/api/auth/invite/accept').send({ token, password: 'password123', name: 'X' })).status).toBe(400);
  });

  it('expired invite links are refused', async () => {
    const A = await signup();
    const r = await A.c.post('/api/team/employees').send({ email: uniq('exp'), preset: 'agent' });
    const token = new URL(r.body.invite_url).searchParams.get('token');
    await q(`UPDATE auth_tokens SET expires_at=now() - interval '1 minute' WHERE user_id=$1`, [r.body.id]);
    expect((await client().get(`/api/auth/invite/${token}`)).status).toBe(400);
  });

  it('a removed employee can be invited again, and their old sessions stay dead', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 3);
    const emp = await makeEmployee(A.c, ['view_inbox'], []);
    expect((await emp.c.get('/api/auth/me')).status).toBe(200);
    await A.c.del(`/api/team/employees/${emp.id}`).send({});
    expect((await emp.c.get('/api/auth/me')).status).toBe(401);
    const again = await A.c.post('/api/team/employees').send({ email: emp.email, preset: 'agent' });
    expect(again.status).toBe(201);
    expect(again.body.existing_account).toBeUndefined();
  });

  it('a removed employee who then signs up on their own can still be added back', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 3);
    const emp = await makeEmployee(A.c, ['view_inbox'], []);
    await A.c.del(`/api/team/employees/${emp.id}`).send({});
    const own = await signupAs(emp.email);
    expect(own.r.status).toBe(201);
    const inv = await A.c.post('/api/team/employees').send({ email: emp.email, preset: 'agent' });
    expect(inv.status).toBe(201);
    expect(inv.body.existing_account).toBe(true);
    const token = new URL(inv.body.invite_url).searchParams.get('token');
    const c = client();
    expect((await c.post('/api/auth/invite/accept').send({ token, password: 'password123' })).status).toBe(200);
    expect((await c.get('/api/auth/me')).body.tenant.id).toBe(A.tenantId);
  });

  it('a join invite is refused when the team has no free seat at accept time', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 1);
    const friend = await signup();
    const inv = await A.c.post('/api/team/employees').send({ email: friend.email, preset: 'agent' });
    await makeEmployee(A.c, ['view_inbox'], []); // takes the only seat
    const token = new URL(inv.body.invite_url).searchParams.get('token');
    const r = await client().post('/api/auth/invite/accept').send({ token, password: 'password123' });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/no free employee seats/);
    // The link wasn't burned by the failed try.
    expect((await client().get(`/api/auth/invite/${token}`)).status).toBe(200);
  });

  it('a cancelled join invite stops working', async () => {
    const A = await signup();
    const friend = await signup();
    const inv = await A.c.post('/api/team/employees').send({ email: friend.email, preset: 'agent' });
    await A.c.post('/api/team/joins/cancel').send({ email: friend.email });
    const token = new URL(inv.body.invite_url).searchParams.get('token');
    expect((await client().get(`/api/auth/invite/${token}`)).status).toBe(400);
  });

  it('someone already employed elsewhere is told so', async () => {
    const A = await signup();
    const B = await signup();
    await setSeats(B.tenantId, 3);
    const emp = await makeEmployee(B.c, ['view_inbox'], []);
    const r = await A.c.post('/api/team/employees').send({ email: emp.email, preset: 'agent' });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/already an employee in another/);
  });

  it('an owner whose workspace gained a Page after the invite can no longer join', async () => {
    const A = await signup();
    const friend = await signup();
    const inv = await A.c.post('/api/team/employees').send({ email: friend.email, preset: 'agent' });
    await connectPages(friend.c);
    const token = new URL(inv.body.invite_url).searchParams.get('token');
    const r = await client().post('/api/auth/invite/accept').send({ token, password: 'password123' });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/can no longer join/);
  });
});

describe('Super Admin accounts', () => {
  it('returns the invite link and frees the emails when an account is deleted', async () => {
    const adm = await superAdmin();
    const email = uniq('cust');
    const r = await adm.post('/api/admin/accounts').send({ business_name: 'Cust', email, plan_key: 'starter' });
    expect(r.status).toBe(201);
    expect(r.body.invite_url).toMatch(/\/invite\?token=/);
    expect((await adm.del(`/api/admin/accounts/${r.body.id}`)).status).toBe(200);
    expect((await signupAs(email)).r.status).toBe(201);
  });
});

describe('activity log', () => {
  it('names who was changed, filters by group and stays inside the workspace', async () => {
    const A = await signup(), B = await signup();
    const pages = await connectPages(A.c);
    const emp = await makeEmployee(A.c, ['view_inbox'], [pages[0].id]);
    await A.c.put(`/api/team/employees/${emp.id}`).send({ page_ids: [pages[0].id, pages[1].id] });
    const team = (await A.c.get('/api/team/audit?group=team')).body;
    expect(team.items.find((i: any) => i.action === 'employee.pages_changed')).toMatchObject({ actor_name: 'Owner', target_name: 'Emp' });
    expect(team.items.every((i: any) => /^(employee|access_template)\./.test(i.action))).toBe(true);
    const all = (await A.c.get('/api/team/audit?limit=1')).body;
    expect(all.items).toHaveLength(1);
    expect(all.total).toBeGreaterThan(team.total);
    expect((await A.c.get('/api/team/audit?group=nope')).status).toBe(400);
    expect((await B.c.get('/api/team/audit?group=team')).body.total).toBe(0);
    expect((await emp.c.get('/api/team/audit')).status).toBe(403);
  });
});
