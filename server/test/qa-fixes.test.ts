import { beforeAll, describe, expect, it, vi } from 'vitest';
import { meta } from '../src/meta/client.js';
import bcrypt from 'bcryptjs';
import { generateSync } from 'otplib';
import { client, connectPages, inbound, makeEmployee, setSeats, setup, signup, uniq } from './helpers.js';
import { one, q } from '../src/db.js';
import { attachmentLabel, attachmentList } from '../src/services/webhooks.js';

beforeAll(setup);

/** Signs in a fresh Super Admin through password + TOTP, with no customer session in the jar. */
async function superAdmin() {
  const email = uniq('admin');
  await q(`INSERT INTO admin_users (email, password_hash, role) VALUES ($1,$2,'super_admin')`, [email, await bcrypt.hash('adminpass123', 4)]);
  const c = client();
  const login = await c.post('/api/admin/login').send({ email, password: 'adminpass123' });
  expect(login.status).toBe(200);
  const { secret } = (await c.post('/api/admin/2fa/setup')).body;
  expect((await c.post('/api/admin/2fa/verify').send({ code: generateSync({ secret }) })).status).toBe(200);
  return c;
}

describe('QA fixes', () => {
  it('Super Admin signs in without a customer session and the overview loads', async () => {
    const c = await superAdmin();
    expect((await c.get('/api/admin/me')).status).toBe(200);
    const o = await c.get('/api/admin/overview');
    expect(o.status).toBe(200);
    expect(typeof o.body.msgs.month).toBe('number');
  });

  it('employees cannot delete templates on Pages outside their assignment', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const pages = await connectPages(A.c);
    const other = (await A.c.post('/api/templates/clone').send({ library_name: 'order_confirmation', language: 'en_US', page_ids: [pages[1].id] }));
    if (other.status !== 201) {
      // Fall back to a direct row if the simulator library has other names.
      await q(`INSERT INTO templates (tenant_id, page_id, name, language, source, meta_status, body_text, example_values, variables_count)
               VALUES ($1,$2,'qa_tpl','en_US','page_owned','approved','Hi {{1}}, your order is ready.','["A"]',1)`, [A.tenantId, pages[1].id]);
    }
    const t = await one('SELECT id FROM templates WHERE tenant_id=$1 AND page_id=$2 LIMIT 1', [A.tenantId, pages[1].id]);
    const emp = await makeEmployee(A.c, ['manage_templates', 'view_pages'], [pages[0].id]);
    expect((await emp.c.del(`/api/templates/${t.id}`)).status).toBe(403);
    expect(await one('SELECT 1 FROM templates WHERE id=$1', [t.id])).toBeTruthy();
  });

  it('inbox-only employees can list their conversations', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const pages = await connectPages(A.c);
    await inbound(A.c, pages[0].id, 'Jordan');
    const emp = await makeEmployee(A.c, ['view_inbox'], [pages[0].id]);
    const r = await emp.c.get('/api/leads');
    expect(r.status).toBe(200);
    expect(r.body.total).toBeGreaterThan(0);
  });

  it('employees with assign_leads can assign only within existing Page access', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const pages = await connectPages(A.c);
    const lead = await inbound(A.c, pages[0].id, 'Sam');
    const lead2 = await inbound(A.c, pages[0].id, 'Lee');
    const assigner = await makeEmployee(A.c, ['view_leads', 'view_inbox', 'assign_leads'], [pages[0].id]);
    const same = await makeEmployee(A.c, ['view_inbox'], [pages[0].id]);
    const outsider = await makeEmployee(A.c, ['view_inbox'], [pages[1].id]);
    expect((await assigner.c.get('/api/leads/assignable-employees')).status).toBe(200);
    expect((await assigner.c.put(`/api/leads/${lead}/assignees`).send({ user_ids: [same.id] })).status).toBe(200);
    expect((await assigner.c.put(`/api/leads/${lead2}/assignees`).send({ user_ids: [outsider.id] })).status).toBe(403);
    expect(await one('SELECT 1 FROM employee_pages WHERE user_id=$1 AND page_id=$2', [outsider.id, pages[0].id])).toBeFalsy();
  });

  it('lead export follows the employee’s own export permission', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const pages = await connectPages(A.c);
    const emp = await makeEmployee(A.c, ['view_leads', 'export_leads'], [pages[0].id]);
    expect((await emp.c.get('/api/auth/me')).body.permissions).toContain('export_leads');
    expect((await emp.c.get('/api/leads/export')).status).toBe(200);
    await A.c.put(`/api/team/employees/${emp.id}`).send({ permissions: ['view_leads'] });
    expect((await emp.c.get('/api/auth/me')).body.permissions).not.toContain('export_leads');
    expect((await emp.c.get('/api/leads/export')).status).toBe(403);
  });

  it('the in-app support number follows the Super Admin setting', async () => {
    const adm = await superAdmin();
    expect((await adm.put('/api/admin/settings/support').send({ whatsapp: '+15550001111', email: 'help@test.local' })).status).toBe(200);
    const A = await signup();
    const me = (await A.c.get('/api/auth/me')).body;
    expect(me.supportWhatsapp).toBe('+15550001111');
    expect(me.supportEmail).toBe('help@test.local');
  });

  it('validation errors read as plain sentences', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const r = await A.c.post('/api/team/employees').send({ email: 'not-an-email', name: 'X', preset: 'agent', page_ids: [] });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('Email: enter a valid email address');
    const s = await client().post('/api/auth/signup').send({ email: uniq('v') + '@qa.test', password: '123', name: 'x', business_name: 'y' });
    expect(s.body.error).toContain('Password: use at least 8 characters');
  });

  it('Messenger attachments get readable labels', () => {
    expect(attachmentLabel({ sticker_id: 369239263222822, attachments: [{ type: 'image' }] })).toBe('👍');
    expect(attachmentLabel({ attachments: [{ type: 'image' }] })).toBe('[Photo]');
    expect(attachmentLabel({ attachments: [{ type: 'image' }, { type: 'image' }] })).toBe('[Photo ×2]');
    expect(attachmentLabel({ attachments: [{ type: 'audio' }] })).toBe('[Voice message]');
  });

  it('keeps only https attachment links from Messenger', () => {
    const list = attachmentList({ attachments: [
      { type: 'image', payload: { url: 'https://scontent.xx.fbcdn.net/a.jpg' } },
      { type: 'image', payload: { url: 'javascript:alert(1)' } },
      { type: 'video', payload: { url: 'http://insecure.example/v.mp4' } },
      { type: 'fallback', payload: {} },
    ] });
    expect(list).toEqual([{ type: 'image', url: 'https://scontent.xx.fbcdn.net/a.jpg' }]);
  });

  it('CLOSE_DEMO_LOGIN shuts out the demo accounts, including open sessions', async () => {
    const email = uniq('owner').replace(/@.*/, '') + '@demo.pagehero.test';
    const c = client();
    expect((await c.post('/api/auth/signup').send({ email, password: 'demo12345', name: 'Demo', business_name: 'Demo' })).status).toBe(201);
    expect((await c.get('/api/auth/me')).status).toBe(200);
    process.env.CLOSE_DEMO_LOGIN = 'true';
    try {
      expect((await c.get('/api/auth/me')).status).toBe(401);
      const r = await client().post('/api/auth/login').send({ email, password: 'demo12345' });
      expect(r.status).toBe(401);
      expect(r.body.error).toMatch(/demo workspace is closed/);
    } finally { delete process.env.CLOSE_DEMO_LOGIN; }
  });

  it('old "[attachment]" messages get their photo links from Meta when the conversation opens', async () => {
    const A = await signup();
    const pages = await connectPages(A.c);
    const leadId = await inbound(A.c, pages[0].id, 'Photo sender');
    await q(`INSERT INTO messages (tenant_id, lead_id, page_id, direction, kind, body, mid) VALUES ($1,$2,$3,'in','attachment','[attachment]','m_old_photo')`, [A.tenantId, leadId, pages[0].id]);
    const spy = vi.spyOn(meta, 'getMessageAttachments').mockResolvedValue([{ type: 'image', url: 'https://scontent.xx.fbcdn.net/p.jpg' }]);
    try {
      const r = await A.c.get(`/api/leads/${leadId}/messages`);
      const m = r.body.messages.find((x: any) => x.kind === 'attachment');
      expect(m.attachments).toEqual([{ type: 'image', url: 'https://scontent.xx.fbcdn.net/p.jpg' }]);
      expect(m.body).toBe('[Photo]');
      expect(spy).toHaveBeenCalledWith('m_old_photo', expect.any(String));
      spy.mockClear();
      await A.c.get(`/api/leads/${leadId}/messages`);
      expect(spy).not.toHaveBeenCalled();
    } finally { spy.mockRestore(); }
  });

  describe('employee invites', () => {
    it('gives the owner a copyable invite link, and tells an invited person who tries to sign up what to do', async () => {
      const A = await signup();
      const email = uniq('inv') ;
      const r = await A.c.post('/api/team/employees').send({ email, name: 'Friend', preset: 'agent', page_ids: [] });
      expect(r.status).toBe(201);
      expect(r.body.invite_url).toMatch(/\/invite\?token=/);
      expect(r.body.email_sent).toBe(false);
      const s = await client().post('/api/auth/signup').send({ email, password: 'qaPass12345', name: 'F', business_name: 'F' });
      expect(s.status).toBe(409);
      expect(s.body.error).toMatch(/invited to join/);
      const again = await A.c.post(`/api/team/employees/${r.body.id}/resend`);
      expect(again.body.invite_url).not.toBe(r.body.invite_url);
      // The old link stops working once a new one is made.
      const old = new URL(r.body.invite_url).searchParams.get('token');
      expect((await client().get(`/api/auth/invite/${old}`)).status).toBe(400);
    });

    it('lets someone who signed up on their own join a team, closing their empty workspace', async () => {
      const A = await signup();
      await setSeats(A.tenantId, 3);
      const pages = await connectPages(A.c);
      const friend = await signup();
      const r = await A.c.post('/api/team/employees').send({ email: friend.email, name: '', preset: 'agent', page_ids: [pages[0].id] });
      expect(r.status).toBe(201);
      expect(r.body.existing_account).toBe(true);
      const list = await A.c.get('/api/team/employees');
      expect(list.body.pending_joins.map((j: any) => j.email)).toContain(friend.email);
      const token = new URL(r.body.invite_url).searchParams.get('token');
      const info = await client().get(`/api/auth/invite/${token}`);
      expect(info.body.existing_account).toBe(true);
      const c = client();
      expect((await c.post('/api/auth/invite/accept').send({ token, password: 'wrong-password' })).status).toBe(401);
      const ok = await c.post('/api/auth/invite/accept').send({ token, password: 'password123' });
      expect(ok.status).toBe(200);
      const me = await c.get('/api/auth/me');
      expect(me.body.user.role).toBe('employee');
      expect(me.body.permissions).toContain('view_inbox');
      expect((await friend.c.get('/api/auth/me')).status).toBe(401);
      const old = await one('SELECT status FROM tenants WHERE id=$1', [friend.tenantId]);
      expect(old.status).toBe('deleted');
      const after = await A.c.get('/api/team/employees');
      expect(after.body.employees.map((e: any) => e.email)).toContain(friend.email);
      expect(after.body.pending_joins).toHaveLength(0);
    });

    it('refuses to pull in an account whose own workspace is in use', async () => {
      const A = await signup();
      const B = await signup();
      await connectPages(B.c);
      const r = await A.c.post('/api/team/employees').send({ email: B.email, preset: 'agent', page_ids: [] });
      expect(r.status).toBe(409);
      expect(r.body.error).toMatch(/runs its own Page Hero workspace/);
    });
  });

  it('renaming a label to a name already used says so', async () => {
    const A = await signup();
    const vip = (await A.c.post('/api/labels').send({ name: 'VIP', color: '#6366f1' })).body;
    const old = (await A.c.post('/api/labels').send({ name: 'Old', color: '#6366f1' })).body;
    const r = await A.c.put(`/api/labels/${old.id}`).send({ name: 'VIP', color: '#6366f1' });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain('already exists');
    expect((await A.c.put(`/api/labels/${vip.id}`).send({ name: 'VIP', color: '#10b981' })).status).toBe(200);
  });

  it('search treats % and _ as normal characters', async () => {
    const A = await signup();
    const pages = await connectPages(A.c);
    await inbound(A.c, pages[0].id, 'Jordan');
    await inbound(A.c, pages[0].id, 'Ann_100%');
    const names = async (term: string) => (await A.c.get(`/api/leads?search=${encodeURIComponent(term)}`)).body.items.map((l: any) => l.name);
    expect(await names('_')).toEqual(['Ann_100%']);
    expect(await names('%')).toEqual(['Ann_100%']);
    expect(await names('jord')).toEqual(['Jordan']);
  });

  it('a chat says when its Page is disconnected', async () => {
    const A = await signup();
    const pages = await connectPages(A.c);
    await inbound(A.c, pages[0].id, 'Jordan');
    const lead = await one('SELECT id FROM leads WHERE page_id=$1', [pages[0].id]);
    expect((await A.c.get(`/api/leads/${lead.id}/messages`)).body.page_active).toBe(true);
    await A.c.del(`/api/pages/${pages[0].id}`);
    expect((await A.c.get(`/api/leads/${lead.id}/messages`)).body.page_active).toBe(false);
  });
});
