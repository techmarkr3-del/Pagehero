import { beforeAll, describe, expect, it } from 'vitest';
import { connectPages, inbound, makeEmployee, setSeats, setup, signup } from './helpers.js';
import { one, q } from '../src/db.js';
import { runOnce } from '../src/worker.js';
import { validateUtilityTemplate } from '../src/lib/templateValidation.js';

beforeAll(setup);

async function drain() { for (let i = 0; i < 50; i++) { await q(`UPDATE jobs SET run_at=now() WHERE done_at IS NULL AND failed_at IS NULL`); if (!(await runOnce())) break; } }

async function approvedTemplate(c: any, pageIds: string[]) {
  const r = await c.post('/api/templates/clone').send({ library_name: 'shipping_update', language: 'en_US', page_ids: pageIds });
  expect(r.status).toBe(201);
  return r.body.ids[0] as string;
}

describe('template validation', () => {
  it('rejects structural problems and promotional content', () => {
    const codes = (body: string, ex: string[] = ['a', 'b', 'c']) => validateUtilityTemplate({ name: 'x_y', body, examples: ex }).map((i) => i.code);
    expect(codes('Hi {{1}}, your order {{2}} has shipped today.')).toEqual([]);
    expect(codes('{{1}} your order has shipped and will arrive soon.')).toContain('leading');
    expect(codes('Your order has shipped and will arrive on {{1}}')).toContain('trailing');
    expect(codes('Hi {{1}}, your order {{3}} has shipped today.')).toContain('sequence');
    expect(codes('Hi {{name}}, your order has shipped today.')).toContain('placeholder_chars');
    expect(codes('Hi {{1}, your order has shipped today.')).toContain('braces');
    expect(codes('Hi {{1}}, flash sale today: 50% off everything in store.')).toContain('promotional');
    expect(codes('Hi {{1}}, your order {{2}} has shipped today.', ['Alex'])).toContain('examples');
  });
});

describe('campaign engine', () => {
  it('sends through the queue with per-recipient results, logs and quota usage', async () => {
    const A = await signup();
    const pages = await connectPages(A.c);
    const leads = [];
    for (let i = 0; i < 4; i++) leads.push(await inbound(A.c, pages[0].id, `Customer ${i}`, `55500000000${i}`));
    await inbound(A.c, pages[0].id, 'Unreachable', '555000000013'); // simulator fails PSIDs ending in 13
    const tpl = await approvedTemplate(A.c, [pages[0].id]);
    const label = (await A.c.post('/api/labels').send({ name: 'Skip', color: '#ff0000' })).body;
    await A.c.put(`/api/leads/${leads[3]}/labels`).send({ label_ids: [label.id] });
    const prev = await A.c.post('/api/campaigns/audience-preview').send({ page_ids: [pages[0].id], exclude_label_ids: [label.id] });
    expect(prev.body.count).toBe(4);
    const noConfirm = await A.c.post('/api/campaigns').send({ name: 'x', template_id: tpl, page_ids: [pages[0].id], variable_values: ['{name}', '#1', 'Friday'] });
    expect(noConfirm.status).toBe(400);
    const promo = await A.c.post('/api/campaigns').send({ name: 'x', template_id: tpl, page_ids: [pages[0].id], variable_values: ['{name}', 'flash sale', 'Friday'], compliance_confirmed: true });
    expect(promo.status).toBe(400);
    const tooFar = await A.c.post('/api/campaigns').send({ name: 'x', template_id: tpl, page_ids: [pages[0].id], variable_values: ['{name}', '#1', 'Friday'], compliance_confirmed: true, schedule_at: new Date(Date.now() + 5 * 86400000).toISOString() });
    expect(tooFar.status).toBe(400);
    const c = await A.c.post('/api/campaigns').send({ name: 'Ship notice', template_id: tpl, page_ids: [pages[0].id], exclude_label_ids: [label.id], variable_values: ['{name}', '#1', 'Friday'], compliance_confirmed: true });
    expect(c.status).toBe(201);
    await drain();
    const detail = (await A.c.get(`/api/campaigns/${c.body.id}`)).body;
    expect(detail.status).toBe('completed');
    expect(detail.sent_count).toBe(3);
    expect(detail.failed_count).toBe(1);
    expect(detail.failure_reasons[0].error).toMatch(/551/);
    const logs = (await A.c.get(`/api/logs?campaign_id=${c.body.id}`)).body;
    expect(logs.total).toBe(4);
    const t = await one('SELECT messages_used FROM tenants WHERE id=$1', [A.tenantId]);
    expect(t.messages_used).toBe(3); // failed sends are refunded
    const msg = await one(`SELECT body FROM messages WHERE lead_id=$1 AND kind='template'`, [leads[0]]);
    expect(msg.body).toContain('Customer 0');
  });

  it('enforces the shared workspace quota server-side', async () => {
    const A = await signup();
    const pages = await connectPages(A.c);
    for (let i = 0; i < 3; i++) await inbound(A.c, pages[0].id, `Q ${i}`);
    const tpl = await approvedTemplate(A.c, [pages[0].id]);
    await setSeats(A.tenantId, 1, 2);
    const r = await A.c.post('/api/campaigns').send({ name: 'Too big', template_id: tpl, page_ids: [pages[0].id], variable_values: ['a', 'b', 'c'], compliance_confirmed: true });
    expect(r.status).toBe(402);
  });

  it('requires approval when an employee cannot run campaigns, and applies employee limits', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const pages = await connectPages(A.c);
    for (let i = 0; i < 3; i++) await inbound(A.c, pages[0].id, `E ${i}`);
    const tpl = await approvedTemplate(A.c, [pages[0].id]);
    const emp = await makeEmployee(A.c, ['create_campaigns', 'view_campaign_results'], [pages[0].id]);
    const r = await emp.c.post('/api/campaigns').send({ name: 'Needs ok', template_id: tpl, page_ids: [pages[0].id], variable_values: ['a', 'b', 'c'], compliance_confirmed: true });
    expect(r.status).toBe(201);
    expect(r.body.status).toBe('pending_approval');
    expect((await emp.c.post(`/api/campaigns/${r.body.id}/approve`)).status).toBe(403);
    expect((await A.c.post(`/api/campaigns/${r.body.id}/approve`)).status).toBe(200);
    await drain();
    expect((await one('SELECT status, sent_count FROM campaigns WHERE id=$1', [r.body.id])).sent_count).toBe(3);
    // Employee cannot target a Page outside their assignment.
    const other = await emp.c.post('/api/campaigns').send({ name: 'x', template_id: tpl, page_ids: [pages[1].id], variable_values: ['a', 'b', 'c'], compliance_confirmed: true });
    expect(other.status).toBe(403);
    await A.c.put(`/api/team/employees/${emp.id}`).send({ limits: { max_messages_per_campaign: 2 } });
    const lim = await emp.c.post('/api/campaigns').send({ name: 'lim', template_id: tpl, page_ids: [pages[0].id], variable_values: ['a', 'b', 'c'], compliance_confirmed: true });
    expect(lim.status).toBe(429);
  });
});

describe('billing and referrals', () => {
  it('manual payment approval activates the plan, resets quota and credits the referrer', async () => {
    const { client, uniq } = await import('./helpers.js');
    const ref = await signup('Referrer');
    const code = (await ref.c.get('/api/referrals')).body.code;
    const c = client();
    await c.post('/api/auth/signup').send({ email: uniq('r'), password: 'password123', name: 'New', business_name: 'Referred', ref: code });
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const bad = await c.agent.post('/api/billing/payments').set('x-requested-with', 'pagehero').field('plan_key', 'basic').field('method', 'bank_transfer').attach('receipt', Buffer.from('not an image'), 'r.png');
    expect(bad.status).toBe(400);
    const pay = await c.agent.post('/api/billing/payments').set('x-requested-with', 'pagehero').field('plan_key', 'basic').field('method', 'bank_transfer').attach('receipt', png, 'r.png');
    expect(pay.status).toBe(201);
    const { reviewPayment } = await import('../src/services/billing.js');
    const adminId = (await one(`INSERT INTO admin_users (email, password_hash) VALUES ($1,'x') RETURNING id`, [uniq('adm')])).id;
    await reviewPayment(pay.body.id, adminId, 'approved', 'ok');
    const me = (await c.get('/api/auth/me')).body;
    expect(me.tenant.plan_key).toBe('basic');
    expect(me.usage.limit).toBe(270000);
    const r = (await ref.c.get('/api/referrals')).body;
    expect(r.converted).toBe(1);
    expect(r.bonus_balance).toBe(20000);
  });
});

describe('names inside messages', () => {
  it('hides a {name} filled in by a campaign from employees who see names partly hidden', async () => {
    const A = await signup();
    await setSeats(A.tenantId, 5);
    const pages = await connectPages(A.c);
    const lead = await inbound(A.c, pages[0].id, 'Muhammad Ahmed Khan', '555000000901');
    const tpl = await approvedTemplate(A.c, [pages[0].id]);
    const c = await A.c.post('/api/campaigns').send({ name: 'Ship', template_id: tpl, page_ids: [pages[0].id], variable_values: ['{name}', '#7', 'Friday'], compliance_confirmed: true });
    expect(c.status).toBe(201);
    await drain();
    const owner = (await A.c.get(`/api/leads/${lead}/messages`)).body.messages.find((m: any) => m.direction === 'out');
    expect(owner.body).toContain('Muhammad Ahmed Khan');

    const masked = await makeEmployee(A.c, ['view_inbox', 'view_leads', 'view_conversation_history'], [pages[0].id]);
    const msgs = (await masked.c.get(`/api/leads/${lead}/messages`)).body.messages;
    const out = msgs.find((m: any) => m.direction === 'out');
    expect(out.body).toContain('Mu******');
    for (const word of ['Muhammad', 'Ahmed', 'Khan']) {
      expect(JSON.stringify(msgs)).not.toContain(word);
      expect(JSON.stringify((await masked.c.get('/api/leads')).body)).not.toContain(word);
      expect(JSON.stringify((await masked.c.get(`/api/leads/${lead}`)).body)).not.toContain(word);
    }

    const full = await makeEmployee(A.c, ['view_inbox', 'view_conversation_history', 'view_full_name'], [pages[0].id]);
    expect((await full.c.get(`/api/leads/${lead}/messages`)).body.messages.find((m: any) => m.direction === 'out').body).toContain('Muhammad Ahmed Khan');
  });

  it('also hides just the first name and ignores case, without touching other words', async () => {
    const { hideNameIn } = await import('../src/lib/masking.js');
    expect(hideNameIn('Hi muhammad, Mr KHAN called. Khanate is a word.', 'Muhammad Ahmed Khan')).toBe('Hi Mu******, Mr Kh** called. Khanate is a word.');
    expect(hideNameIn('Hello there', '')).toBe('Hello there');
    expect(hideNameIn('Price (USD) $5', 'A (B)')).toBe('Price (USD) $5');
  });
});
