import { beforeAll, describe, expect, it } from 'vitest';
import { client, connectPages, inbound, makeEmployee, setAccess, setSeats, setup, signup, app } from './helpers.js';
import { one, q } from '../src/db.js';
import request from 'supertest';

beforeAll(setup);

describe('tenant isolation', () => {
  it('blocks cross-tenant access to leads, pages and campaigns', async () => {
    const A = await signup('Tenant A');
    const B = await signup('Tenant B');
    const pagesA = await connectPages(A.c);
    const leadA = await inbound(A.c, pagesA[0].id, 'Alice Customer');
    expect((await B.c.get(`/api/leads/${leadA}`)).status).toBe(404);
    expect((await B.c.get(`/api/leads/${leadA}/messages`)).status).toBe(404);
    expect((await B.c.post(`/api/leads/${leadA}/reply`).send({ text: 'hi' })).status).toBe(404);
    expect((await B.c.del(`/api/pages/${pagesA[0].id}`)).status).toBe(404);
    const listB = (await B.c.get('/api/leads')).body;
    expect(listB.items.find((l: any) => l.id === leadA)).toBeUndefined();
    // Tenant id supplied by the client is ignored: filters are derived from the session.
    expect((await B.c.get(`/api/leads?page_id=${pagesA[0].id}`)).body.total).toBe(0);
  });

  it('never returns Page access tokens', async () => {
    const A = await signup();
    const pages = await connectPages(A.c);
    expect(JSON.stringify(pages)).not.toMatch(/access_token|mock-page-token/i);
    const row = await one('SELECT access_token_encrypted FROM pages WHERE id=$1', [pages[0].id]);
    expect(row.access_token_encrypted.startsWith('v1.')).toBe(true);
    expect(row.access_token_encrypted).not.toContain('mock-page-token');
  });
});

describe('employee scope and permissions', () => {
  it('returns 403 for a Page the employee is not assigned to', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const pages = await connectPages(A.c);
    const lead0 = await inbound(A.c, pages[0].id, 'Page Zero Lead');
    const lead1 = await inbound(A.c, pages[1].id, 'Page One Lead');
    const emp = await makeEmployee(A.c, ['view_pages', 'view_leads', 'view_inbox', 'reply_conversations', 'view_full_name', 'view_conversation_history'], [pages[0].id]);
    const list = (await emp.c.get('/api/leads')).body.items.map((l: any) => l.id);
    expect(list).toContain(lead0);
    expect(list).not.toContain(lead1);
    expect((await emp.c.get(`/api/leads/${lead1}`)).status).toBe(403);
    expect((await emp.c.get(`/api/leads/${lead1}/messages`)).status).toBe(403);
    expect((await emp.c.post(`/api/pages/${pages[1].id}/simulate-inbound`).send({ text: 'x' })).status).toBe(403);
    const visiblePages = (await emp.c.get('/api/pages')).body.map((p: any) => p.id);
    expect(visiblePages).toEqual([pages[0].id]);
  });

  it('is deny-by-default and blocks privilege escalation', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const pages = await connectPages(A.c);
    const emp = await makeEmployee(A.c, [], [pages[0].id]);
    expect((await emp.c.get('/api/leads')).status).toBe(403);
    expect((await emp.c.get('/api/pages/connect')).status).toBe(403);
    expect((await emp.c.get('/api/team/employees')).status).toBe(403);
    expect((await emp.c.put(`/api/team/employees/${emp.id}`).send({ permissions: ['view_leads'] })).status).toBe(403);
    expect((await emp.c.post('/api/team/templates').send({ name: 'Mine', permissions: ['view_leads'], access: {} })).status).toBe(403);
    expect((await emp.c.get('/api/billing')).status).toBe(403);
    // Admin-only keys are stripped even if an owner tries to grant them.
    await A.c.put(`/api/team/employees/${emp.id}`).send({ permissions: ['manage_employees', 'billing', 'view_leads'] });
    expect((await emp.c.get('/api/team/employees')).status).toBe(403);
    expect((await emp.c.get('/api/leads')).status).toBe(200);
  });

  it('lets the owner remove a built-in role and bring it back, per workspace', async () => {
    const A = await signup(), B = await signup();
    expect((await A.c.del('/api/team/templates/campaigner')).status).toBe(200);
    let t = (await A.c.get('/api/team/templates')).body;
    expect(t.builtin.map((x: any) => x.id)).not.toContain('campaigner');
    expect(t.hidden.map((x: any) => x.id)).toEqual(['campaigner']);
    expect((await B.c.get('/api/team/templates')).body.builtin.map((x: any) => x.id)).toContain('campaigner');
    expect((await A.c.post('/api/team/templates/campaigner/restore')).status).toBe(200);
    t = (await A.c.get('/api/team/templates')).body;
    expect(t.builtin.map((x: any) => x.id)).toContain('campaigner');
    expect(t.hidden).toEqual([]);
  });

  it('saves a role avatar and edits a role in place', async () => {
    const A = await signup();
    const none = (await A.c.get('/api/team/templates')).body.builtin.find((t: any) => t.id === 'none');
    const r = await A.c.post('/api/team/templates').send({ name: 'Support', icon: 'headset', color: 'violet', permissions: ['view_inbox'], access: none.access });
    expect(r.status).toBe(201);
    expect([r.body.icon, r.body.color]).toEqual(['headset', 'violet']);
    expect((await A.c.post('/api/team/templates').send({ name: 'Bad', icon: 'nope', permissions: [], access: none.access })).status).toBe(400);
    const u = await A.c.put(`/api/team/templates/${r.body.id}`).send({ name: 'Night shift', icon: 'moon', color: 'blue', permissions: [], access: none.access });
    expect(u.status).toBe(200);
    const saved = (await A.c.get('/api/team/templates')).body.saved;
    expect(saved.map((t: any) => [t.name, t.icon, t.color])).toEqual([['Night shift', 'moon', 'blue']]);
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const img = await A.c.put(`/api/team/templates/${r.body.id}`).send({ name: 'Night shift', image: png, permissions: [], access: none.access });
    expect(img.body.image).toBe(png);
    expect((await A.c.put(`/api/team/templates/${r.body.id}`).send({ name: 'Night shift', image: 'javascript:alert(1)', permissions: [], access: none.access })).status).toBe(400);
    expect((await A.c.put('/api/team/templates/agent').send({ name: 'X', permissions: [], access: none.access })).status).toBe(400);
  });

  it('restricts to assigned leads when that scope is configured', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const pages = await connectPages(A.c);
    const l1 = await inbound(A.c, pages[0].id, 'Assigned Person');
    const l2 = await inbound(A.c, pages[0].id, 'Other Person');
    const emp = await makeEmployee(A.c, ['view_leads', 'view_inbox'], [pages[0].id]);
    await setAccess(A.c, emp.id, { lead_scope: 'assigned_leads' });
    await A.c.put(`/api/leads/${l1}/assignees`).send({ user_ids: [emp.id] });
    const ids = (await emp.c.get('/api/leads')).body.items.map((l: any) => l.id);
    expect(ids).toEqual([l1]);
    expect((await emp.c.get(`/api/leads/${l2}`)).status).toBe(403);
  });
});

describe('privacy masking', () => {
  it('masks names server-side and blocks name search when masked', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const pages = await connectPages(A.c);
    const lead = await inbound(A.c, pages[0].id, 'Muhammad Ahmed Khan');
    const emp = await makeEmployee(A.c, ['view_leads', 'view_inbox', 'view_full_name', 'view_profile_picture', 'view_psid', 'view_pages', 'view_page_identity'], [pages[0].id]);
    expect((await emp.c.get(`/api/leads/${lead}`)).body.name).toBe('Muhammad Ahmed Khan');
    await setAccess(A.c, emp.id, { customer_name: 'mask', show_psid: false });
    const r = await emp.c.get(`/api/leads/${lead}`);
    expect(r.body.name).not.toContain('Ahmed');
    expect(r.body.name.startsWith('Mu******')).toBe(true);
    expect(JSON.stringify(r.body)).not.toContain('Khan');
    expect(r.body.psid).toMatch(/^•+\d{4}$/);
    const sr = await emp.c.get('/api/leads?search=khan');
    expect(sr.body, JSON.stringify(sr.body)).toHaveProperty('total', 0);
    expect((await emp.c.get('/api/search?q=khan')).body.leads).toHaveLength(0);
    // Owner still sees the original.
    expect((await A.c.get(`/api/leads/${lead}`)).body.name).toBe('Muhammad Ahmed Khan');
    // Page identity masking.
    await setAccess(A.c, emp.id, { page_name: 'mask', show_page_link: false });
    const p = (await emp.c.get('/api/pages')).body[0];
    expect(p.name).not.toBe(pages[0].name);
    expect(p.name).toContain('*');
    expect(p.link).toBeNull();
    expect(p.fb_page_id).toBeNull();
    // Masking now shows part of the name; hiding swaps it for a short code everywhere it appears.
    const full = pages[0].name as string;
    const masked = (await emp.c.get('/api/pages')).body[0].name as string;
    expect(masked).toContain('*');
    expect(masked.slice(0, 1)).toBe(full.slice(0, 1));
    await setAccess(A.c, emp.id, { page_name: 'hide' });
    const code = `Page ${String(pages[0].id).slice(0, 4).toUpperCase()}`;
    expect((await emp.c.get('/api/pages')).body[0].name).toBe(code);
    expect((await emp.c.get(`/api/leads/${lead}`)).body.page_name).toBe(code);
    for (const path of ['/api/pages', `/api/leads/${lead}`, '/api/leads', '/api/templates', '/api/campaigns']) {
      const body = JSON.stringify((await emp.c.get(path)).body);
      expect(body, path).not.toContain(full);
    }
    // The owner still sees the real name.
    expect((await A.c.get('/api/pages')).body[0].name).toBe(full);
  });
});

describe('sessions and admin separation', () => {
  it('rejects revoked sessions', async () => {
    const A = await signup();
    const cookie = (await A.c.get('/api/auth/me')).request.cookies;
    expect((await A.c.get('/api/auth/me')).status).toBe(200);
    await A.c.post('/api/auth/logout');
    expect((await A.c.get('/api/auth/me')).status).toBe(401);
    void cookie;
  });

  it('customer credentials cannot reach Super Admin endpoints', async () => {
    const A = await signup();
    expect((await A.c.get('/api/admin/accounts')).status).toBe(401);
    expect((await A.c.post('/api/admin/payments/x/review').send({ decision: 'approved' })).status).toBe(401);
  });

  it('suspension revokes access and deactivated employees lose sessions', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const pages = await connectPages(A.c);
    const emp = await makeEmployee(A.c, ['view_leads'], [pages[0].id]);
    expect((await emp.c.get('/api/leads')).status).toBe(200);
    await A.c.post(`/api/team/employees/${emp.id}/status`).send({ active: false });
    expect((await emp.c.get('/api/leads')).status).toBe(401);
    expect((await emp.c.post('/api/auth/login').send({ email: emp.email, password: 'password123' })).status).toBe(401);
    await q(`UPDATE tenants SET status='suspended' WHERE id=$1`, [A.tenantId]);
    expect((await A.c.get('/api/leads')).status).toBe(403);
  });

  it('requires the CSRF header on state-changing requests', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: 'a@b.c', password: 'x' });
    expect(r.status).toBe(403);
  });

  it('private files need a valid signature', async () => {
    expect((await request(app).get('/api/files?key=receipts/x.png')).status).toBe(403);
    expect((await request(app).get('/api/files?key=../../etc/passwd&exp=9999999999&sig=abc')).status).toBe(403);
  });
});

describe('webhooks', () => {
  it('verifies the subscription handshake and processes duplicate events once', async () => {
    const ok = await request(app).get('/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=dev-verify-token&hub.challenge=42');
    expect(ok.text).toBe('42');
    expect((await request(app).get('/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1')).status).toBe(403);
    const A = await signup();
    const pages = await connectPages(A.c);
    const page = await one('SELECT fb_page_id FROM pages WHERE id=$1', [pages[0].id]);
    const body = { object: 'page', entry: [{ id: page.fb_page_id, time: Date.now(), messaging: [{ sender: { id: '7777000011112222' }, recipient: { id: page.fb_page_id }, timestamp: Date.now(), message: { mid: 'm_dup_test_1', text: 'dup?' } }] }] };
    const { ingestWebhook } = await import('../src/services/webhooks.js');
    const r1 = await ingestWebhook(body);
    const r2 = await ingestWebhook(body);
    expect(r1.processed).toBe(1);
    expect(r2.duplicates).toBe(1);
    const n = await one(`SELECT count(*)::int n FROM messages WHERE mid='m_dup_test_1' AND page_id=$1`, [pages[0].id]);
    expect(n.n).toBe(1);
  });
});

describe('employee access in one place', () => {
  const agentAccess = { customer_name: 'show', customer_photo: 'show', show_phone: false, show_email: false, show_psid: false,
    page_name: 'show', show_page_photo: true, show_page_link: true, lead_scope: 'assigned_pages', campaign_approval: false };

  it('invites with visibility settings and applies them on the server', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const pages = await connectPages(A.c);
    const lead = await inbound(A.c, pages[0].id, 'Muhammad Ahmed Khan');
    void lead;
    const r = await A.c.post('/api/team/employees').send({ email: `${Date.now()}x@example.com`, permissions: ['view_leads', 'view_inbox', 'view_pages'],
      access: { ...agentAccess, customer_name: 'mask', page_name: 'hide', show_phone: true }, page_ids: [pages[0].id] });
    expect(r.status).toBe(201);
    const row = (await A.c.get('/api/team/employees')).body.employees.find((e: any) => e.id === r.body.id);
    expect(row.access).toMatchObject({ customer_name: 'mask', page_name: 'hide', show_phone: true });
    // The preview shows the same thing the employee would get.
    const pv = (await A.c.post('/api/team/employees/preview').send({ permissions: row.permissions, access: row.access })).body.preview;
    expect(pv.name).not.toContain('Khan');
    expect(pv.page_name).toMatch(/^Page [0-9A-F]{4}$/);
  });

  it('old view_* permissions still map to visibility, and are not stored as permissions', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const pages = await connectPages(A.c);
    const emp = await makeEmployee(A.c, ['view_leads', 'view_full_name', 'view_phone'], [pages[0].id]);
    const row = (await A.c.get('/api/team/employees')).body.employees.find((e: any) => e.id === emp.id);
    expect(row.permissions).toEqual(['view_leads']);
    expect(row.access).toMatchObject({ customer_name: 'show', show_phone: true, show_email: false, page_name: 'hide' });
  });

  it('per-employee campaign approval and lead scope', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const pages = await connectPages(A.c);
    const l1 = await inbound(A.c, pages[0].id, 'One');
    await inbound(A.c, pages[1].id, 'Two');
    const a = await makeEmployee(A.c, ['view_leads'], [pages[0].id]);
    const b = await makeEmployee(A.c, ['view_leads'], [pages[0].id]);
    await setAccess(A.c, a.id, { lead_scope: 'all' });
    expect((await a.c.get('/api/leads')).body.total).toBe(2);
    expect((await b.c.get('/api/leads')).body.items.map((l: any) => l.id)).toEqual([l1]);
  });

  it('saves, updates, lists and deletes access templates', async () => {
    const A = await signup();
    const body = { name: 'Support agent', permissions: ['view_inbox', 'reply_conversations', 'view_full_name'], access: { ...agentAccess, page_name: 'hide' }, limits: { max_messages_per_day: 50 } };
    const c = await A.c.post('/api/team/templates').send(body);
    expect(c.status).toBe(201);
    expect(c.body.permissions).toEqual(['view_inbox', 'reply_conversations']);
    const u = await A.c.post('/api/team/templates').send({ ...body, name: 'support AGENT', access: { ...agentAccess, page_name: 'mask' } });
    expect(u.status).toBe(200);
    expect(u.body.updated).toBe(true);
    const list = (await A.c.get('/api/team/templates')).body;
    expect(list.builtin.map((t: any) => t.id)).toEqual(['agent', 'campaigner', 'none']);
    expect(list.saved).toHaveLength(1);
    expect(list.saved[0]).toMatchObject({ name: 'support AGENT', access: { page_name: 'mask' }, limits: { max_messages_per_day: 50 } });
    expect((await A.c.post('/api/team/templates').send({ ...body, name: 'Inbox agent' })).status).toBe(409);
    // Another workspace can't see or delete it.
    const B = await signup();
    expect((await B.c.get('/api/team/templates')).body.saved).toHaveLength(0);
    expect((await B.c.del(`/api/team/templates/${c.body.id}`)).status).toBe(404);
    expect((await A.c.del(`/api/team/templates/${c.body.id}`)).status).toBe(200);
    expect((await A.c.get('/api/team/templates')).body.saved).toHaveLength(0);
  });

  it('keeps Pages on a role, only from the same workspace', async () => {
    const A = await signup(), B = await signup();
    const [p1, p2] = await connectPages(A.c);
    const [other] = await connectPages(B.c);
    const body = { name: 'Page team', permissions: ['view_inbox'], access: agentAccess };
    const pagesOf = async () => (await A.c.get('/api/team/templates')).body.saved[0].page_ids.sort();
    const c = await A.c.post('/api/team/templates').send({ ...body, page_ids: [p1.id] });
    expect(c.status).toBe(201);
    expect(c.body.page_ids).toEqual([p1.id]);
    const url = `/api/team/templates/${c.body.id}`;
    expect((await A.c.put(url).send({ ...body, page_ids: [p1.id, p2.id] })).status).toBe(200);
    expect(await pagesOf()).toEqual([p1.id, p2.id].sort());
    // A tab from before roles had Pages doesn't send them, and must not clear them.
    expect((await A.c.put(url).send(body)).body.page_ids).toHaveLength(2);
    expect((await A.c.post('/api/team/templates').send(body)).body.page_ids).toHaveLength(2);
    expect((await A.c.put(url).send({ ...body, page_ids: [other.id] })).status).toBe(404);
    expect((await A.c.post('/api/team/templates').send({ ...body, name: 'Sneaky', page_ids: [other.id] })).status).toBe(404);
    expect(await pagesOf()).toEqual([p1.id, p2.id].sort());
    expect((await A.c.put(url).send({ ...body, page_ids: [] })).body.page_ids).toEqual([]);
    expect(await pagesOf()).toEqual([]);
  });

  it('the old Security & privacy endpoints tell an old tab to reload', async () => {
    const A = await signup();
    for (const r of [await A.c.get('/api/team/security'), await A.c.put('/api/team/security').send({ hide_phone: true }), await A.c.post('/api/team/security/preview').send({})]) {
      expect(r.status).toBe(410);
      expect(r.body.error).toMatch(/moved to Employees.*Reload/);
    }
  });
});
