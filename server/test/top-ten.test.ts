import { beforeAll, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import { generateSync } from 'otplib';
import { client, connectPages, inbound, makeEmployee, setSeats, setup, signup, uniq } from './helpers.js';
import { one, q } from '../src/db.js';
import { claimBulk } from '../src/lib/queue.js';
import { fillPersonTags } from '../src/lib/personTags.js';
import { isTronAddress } from '../src/lib/tron.js';
import { launchCampaign } from '../src/services/campaigns.js';
import { runOnce } from '../src/worker.js';

beforeAll(setup);

const later = () => new Date(Date.now() + 3600_000).toISOString();
async function drain() { for (let i = 0; i < 50; i++) { await q(`UPDATE jobs SET run_at=now() WHERE done_at IS NULL AND failed_at IS NULL`); if (!(await runOnce())) break; } }

async function shop(customers = 2) {
  const A = await signup();
  const [page] = await connectPages(A.c);
  const leads: string[] = [];
  for (let i = 0; i < customers; i++) leads.push(await inbound(A.c, page.id, `Customer ${i}`));
  const t = await A.c.post('/api/templates/clone').send({ library_name: 'shipping_update', language: 'en_US', page_ids: [page.id] });
  const send = (extra: object = {}, c = A.c) => c.post('/api/campaigns').send({ name: 'Notice', template_id: t.body.ids[0], page_ids: [page.id], variable_values: ['{name}', '#1', 'Friday'], compliance_confirmed: true, ...extra });
  const label = async (name: string, ids: string[]) => {
    const l = (await A.c.post('/api/labels').send({ name, color: '#ff0000' })).body;
    for (const id of ids) await A.c.put(`/api/leads/${id}/labels`).send({ label_ids: [l.id] });
    return l.id as string;
  };
  const row = (id: string) => one('SELECT * FROM campaigns WHERE id=$1', [id]);
  const recipients = async (id: string) => (await q('SELECT lead_id, status FROM campaign_recipients WHERE campaign_id=$1', [id]));
  const says = async (lead: string, text: string) => {
    const l = await one('SELECT psid FROM leads WHERE id=$1', [lead]);
    expect((await A.c.post(`/api/pages/${page.id}/simulate-inbound`).send({ name: 'x', text, psid: l.psid })).status).toBe(200);
  };
  return { ...A, page, leads, templateId: t.body.ids[0] as string, send, label, row, recipients, says };
}

async function superAdmin() {
  const email = uniq('admin');
  await q(`INSERT INTO admin_users (email, password_hash, role) VALUES ($1,$2,'super_admin')`, [email, await bcrypt.hash('adminpass123', 4)]);
  const c = client();
  await c.post('/api/admin/login').send({ email, password: 'adminpass123' });
  const { secret } = (await c.post('/api/admin/2fa/setup')).body;
  expect((await c.post('/api/admin/2fa/verify').send({ code: generateSync({ secret }) })).status).toBe(200);
  return c;
}

describe('deleted labels', () => {
  it('a label a waiting campaign uses cannot be deleted, until the campaign is cancelled', async () => {
    const S = await shop();
    const vip = await S.label('VIP', [S.leads[0]]);
    const c = await S.send({ include_label_ids: [vip], schedule_at: later() });
    expect(c.status).toBe(201);
    const no = await S.c.del(`/api/labels/${vip}`);
    expect(no.status).toBe(400);
    expect(no.body.error).toContain('Notice');
    expect((await S.c.post(`/api/campaigns/${c.body.id}/cancel`)).status).toBe(200);
    expect((await S.c.del(`/api/labels/${vip}`)).status).toBe(200);
  });

  it('a campaign whose label is gone anyway sends nothing instead of going to everyone', async () => {
    const S = await shop();
    const vip = await S.label('VIP', [S.leads[0]]);
    const c = await S.send({ include_label_ids: [vip] });
    await q('DELETE FROM labels WHERE id=$1', [vip]);
    await drain();
    expect((await S.row(c.body.id)).status).toBe('failed');
    expect(await S.recipients(c.body.id)).toHaveLength(0);
  });
});

describe('opted-out customers', () => {
  it('STOP keeps a customer out of campaigns and START brings them back', async () => {
    const S = await shop(2);
    await S.says(S.leads[0], ' Stop. ');
    await S.says(S.leads[1], 'please stop by at 5');
    const lead = (await S.c.get(`/api/leads/${S.leads[0]}`)).body;
    expect(lead.opted_out_at).toBeTruthy();
    expect(lead.labels.map((l: any) => l.name)).toEqual(['Opted out']);
    const c = await S.send();
    await drain();
    expect((await S.recipients(c.body.id)).map((r) => r.lead_id)).toEqual([S.leads[1]]);
    await S.says(S.leads[0], 'START');
    expect((await S.c.post('/api/campaigns/audience-preview').send({ page_ids: [S.page.id] })).body.count).toBe(2);
  });

  it('the "Opted out" label counts on its own, in any case', async () => {
    const S = await shop(2);
    await S.label('opted OUT', [S.leads[0]]);
    expect((await S.c.post('/api/campaigns/audience-preview').send({ page_ids: [S.page.id] })).body.count).toBe(1);
  });

  it('STOP during a campaign stops the messages still waiting, and the campaign does not hang', async () => {
    const S = await shop(2);
    const c = await S.send();
    await launchCampaign(c.body.id); // starts it, before any message has gone out
    await S.says(S.leads[0], 'STOP'); await S.says(S.leads[1], 'STOP');
    await drain();
    const row = await S.row(c.body.id);
    expect([row.status, row.sent_count, row.failed_count]).toEqual(['failed', 0, 2]) // nobody left to send to;
  });
});

describe('ended plan', () => {
  it('blocks campaigns and templates but not replies', async () => {
    const S = await shop();
    const waiting = await S.send({ schedule_at: later() });
    await q(`UPDATE subscriptions SET renews_at=now()-interval '1 day' WHERE tenant_id=$1`, [S.tenantId]);
    expect((await S.c.get('/api/auth/me')).body.subscription.status).toBe('expired');
    const no = await S.send();
    expect(no.status).toBe(402);
    expect(no.body.error).toContain('Billing');
    expect((await S.c.post(`/api/leads/${S.leads[0]}/send-template`).send({ template_id: S.templateId, values: ['a', 'b', 'c'] })).status).toBe(402);
    expect((await S.c.post(`/api/leads/${S.leads[0]}/reply`).send({ text: 'hello' })).status).toBeLessThan(300);
    await drain();
    expect((await S.row(waiting.body.id)).status).toBe('failed');
    expect(await S.recipients(waiting.body.id)).toHaveLength(0);
  });
});

describe('stuck campaigns and the daily limit', () => {
  it('a campaign suspended before it started still goes out after resume', async () => {
    const S = await shop();
    const c = await S.send({ schedule_at: later() });
    const adm = await superAdmin();
    await adm.post(`/api/admin/accounts/${S.tenantId}/status`).send({ status: 'suspended' });
    await adm.post(`/api/admin/accounts/${S.tenantId}/status`).send({ status: 'active' });
    expect((await S.row(c.body.id)).status).toBe('paused');
    await S.c.post('/api/auth/login').send({ email: S.email, password: 'password123' });
    expect((await S.c.post(`/api/campaigns/${c.body.id}/resume`)).status).toBe(200);
    expect((await S.row(c.body.id)).status).toBe('scheduled');
    await drain();
    const row = await S.row(c.body.id);
    expect([row.status, row.sent_count]).toEqual(['completed', 2]);
  });

  it('an employee allowed 1 campaign a day can send 1', async () => {
    const S = await shop();
    await setSeats(S.tenantId, 3);
    const e = await makeEmployee(S.c, ['create_campaigns', 'run_campaigns', 'view_leads', 'view_inbox'], [S.page.id]);
    expect((await S.c.put(`/api/team/employees/${e.id}`).send({ limits: { max_campaigns_per_day: 1 } })).status).toBe(200);
    const c = await S.send({}, e.c);
    expect(c.status).toBe(201);
    await drain();
    expect((await S.row(c.body.id)).status).toBe('completed');
    expect((await S.send({}, e.c)).status).toBeGreaterThanOrEqual(400);
  });
});

describe('drafts and template values', () => {
  it('a draft can be opened, changed and sent', async () => {
    const S = await shop();
    const vip = await S.label('VIP', [S.leads[0]]);
    const d = await S.send({ launch: false, include_label_ids: [vip] });
    expect(d.status).toBe(201);
    const open = (await S.c.get(`/api/campaigns/${d.body.id}/draft`)).body;
    expect(open).toMatchObject({ page_ids: [S.page.id], include_label_ids: [vip], template_id: S.templateId, labels_missing: false });
    const B = await signup('Other');
    expect((await B.c.get(`/api/campaigns/${d.body.id}/draft`)).status).toBe(404);
    const body = { name: 'Renamed', template_id: S.templateId, page_ids: [S.page.id], variable_values: ['{name}', '#2', 'Monday'], compliance_confirmed: true };
    expect((await S.c.put(`/api/campaigns/${d.body.id}`).send(body)).status).toBe(200);
    expect((await S.c.put(`/api/campaigns/${d.body.id}`).send(body)).status).toBe(400);
    await drain();
    const row = await S.row(d.body.id);
    expect([row.name, row.status, row.sent_count]).toEqual(['Renamed', 'completed', 2]);
  });

  it('a single template needs every value, and {name} becomes the customer', async () => {
    const S = await shop(1);
    const send = (values: string[]) => S.c.post(`/api/leads/${S.leads[0]}/send-template`).send({ template_id: S.templateId, values });
    expect((await send(['Sam', ' ', 'Friday'])).status).toBe(400);
    expect((await send(['{name}', '#1', 'Friday'])).status).toBeLessThan(300);
    const m = await one(`SELECT body FROM messages WHERE lead_id=$1 AND direction='out' ORDER BY created_at DESC LIMIT 1`, [S.leads[0]]);
    expect(m.body).toContain('Customer 0');
  });

  it('first and last name tags are kept with the template and filled in for each customer', async () => {
    const S = await shop(1);
    const body = 'Hi {{1}}, your order {{2}} is ready. It is booked under the family name {{3}} at our counter.';
    const make = (tags: unknown) => S.c.post('/api/templates').send({ name: uniq('tagged').replace(/[^a-z0-9_]/gi, '_').toLowerCase(), body, examples: ['Alex', '#1', 'Khan'], tags, page_ids: [S.page.id], submit: true });
    expect((await make(['city', null, null])).status).toBe(400);
    const id = (await make(['first_name', null, 'last_name'])).body.ids[0];
    expect((await S.c.get('/api/templates')).body.find((t: any) => t.id === id).variable_tags).toEqual(['first_name', null, 'last_name']);
    await q(`UPDATE templates SET meta_status='approved' WHERE id=$1`, [id]);
    const c = await S.send({ template_id: id, variable_values: ['{first_name}', '#7', '{last_name}'] });
    expect(c.status).toBe(201);
    await drain();
    const m = await one(`SELECT body FROM messages WHERE lead_id=$1 AND direction='out' ORDER BY created_at DESC LIMIT 1`, [S.leads[0]]);
    expect(m.body).toBe('Hi Customer, your order #7 is ready. It is booked under the family name 0 at our counter.');
  });

  it('someone with one name, or none, never gets an empty value', () => {
    expect(fillPersonTags('{first_name}|{last_name}|{name}', 'Cher')).toBe('Cher|Cher|Cher');
    expect(fillPersonTags('{first_name}|{last_name}|{name}', ' Ana  de Souza ')).toBe('Ana|de Souza|Ana de Souza');
    expect(fillPersonTags('{first_name}|{name}', '')).toBe('there|there');
  });
});

describe('fair sending', () => {
  it('a small campaign does not wait behind a big one', async () => {
    await q(`UPDATE jobs SET done_at=now() WHERE done_at IS NULL`);
    const [big, small] = [crypto.randomUUID(), crypto.randomUUID()];
    await q(`INSERT INTO jobs (kind, tenant_id, payload, run_at) SELECT 'send_campaign_message', $1, '{}', now()-interval '1 minute' FROM generate_series(1,50)`, [big]);
    await q(`INSERT INTO jobs (kind, tenant_id, payload, run_at) VALUES ('send_campaign_message', $1, '{}', now())`, [small]);
    expect((await claimBulk(3, 1)).map((j) => j.length)).toEqual([3]);
    expect((await claimBulk(3, 1)).map((j) => j.length)).toEqual([1]); // the small one's turn
    expect((await claimBulk(3, 1)).map((j) => j.length)).toEqual([3]);
    await q(`UPDATE jobs SET done_at=now() WHERE done_at IS NULL`);
  });
});

describe('payments', () => {
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const pay = (c: any, fields: Record<string, string>) => {
    const r = c.post('/api/billing/payments');
    for (const [k, v] of Object.entries(fields)) r.field(k, v);
    return r.attach('receipt', PNG, 'r.png');
  };
  const txid = () => crypto.randomUUID().replaceAll('-', '').repeat(2);

  it('paying early keeps the days left, and a transaction ID works once', async () => {
    const S = await shop(0), B = await signup('Other');
    const adm = await superAdmin();
    const basic = { plan_key: 'basic', method: 'crypto' };
    const id = txid();
    const first = await pay(S.c, { ...basic, crypto_tx_id: id });
    expect(first.status).toBe(201);
    expect((await pay(B.c, { ...basic, crypto_tx_id: `0x${id.toUpperCase()}` })).status).toBe(409);
    expect((await adm.post(`/api/admin/payments/${first.body.id}/review`).send({ decision: 'approved' })).status).toBe(200);
    const days = async () => Number((await one(`SELECT EXTRACT(EPOCH FROM renews_at-now())/86400 AS d FROM subscriptions WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 1`, [S.tenantId])).d);
    expect(await days()).toBeCloseTo(30, 1); // trial days are free, so they don't carry over
    await q(`UPDATE subscriptions SET renews_at=now()+interval '20 days 1 hour' WHERE tenant_id=$1 AND status='active'`, [S.tenantId]);
    expect((await S.c.get('/api/billing')).body.carried_days.basic).toBe(20);
    const second = await pay(S.c, { ...basic, crypto_tx_id: txid() });
    await adm.post(`/api/admin/payments/${second.body.id}/review`).send({ decision: 'approved' });
    expect(await days()).toBeCloseTo(50, 0);
  });

  it('a rejected payment frees its transaction ID', async () => {
    const S = await signup();
    const adm = await superAdmin();
    const f = { plan_key: 'basic', method: 'crypto', crypto_tx_id: txid() };
    const p = await pay(S.c, f);
    expect((await adm.post(`/api/admin/payments/${p.body.id}/review`).send({ decision: 'rejected', note: 'Not received' })).status).toBe(200);
    expect((await pay(S.c, f)).status).toBe(201);
  });

  it('only a real TRON wallet address can be saved', async () => {
    expect(isTronAddress('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t')).toBe(true); // USDT's own contract
    expect(isTronAddress('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6u')).toBe(false);
    const adm = await superAdmin();
    const before = await one(`SELECT value FROM platform_settings WHERE key='crypto'`);
    expect((await adm.put('/api/admin/settings/crypto').send({ network: 'USDT (TRC20)', wallet_address: 'hello' })).status).toBe(400);
    expect((await one(`SELECT value FROM platform_settings WHERE key='crypto'`))).toEqual(before);
  });
});
