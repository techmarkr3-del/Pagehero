import { beforeAll, describe, expect, it } from 'vitest';
import { connectPages, inbound, makeEmployee, setSeats, setup, signup } from './helpers.js';
import { one, q } from '../src/db.js';
import { addTemplatesToPage } from '../src/services/templates.js';
import { applyTemplateStatus } from '../src/services/webhooks.js';
import { runOnce } from '../src/worker.js';

beforeAll(setup);
async function drain() { for (let i = 0; i < 50; i++) { await q(`UPDATE jobs SET run_at=now() WHERE done_at IS NULL AND failed_at IS NULL`); if (!(await runOnce())) break; } }

const A_TEXT = { body: 'Hi {{1}}, your order is ready to collect at the counter.', tags: ['first_name'] };
const B_TEXT = { body: 'Good news {{1}} {{2}}, we packed your order and it is waiting for you here.', tags: ['first_name', 'last_name'] };

async function shop() {
  const S = await signup();
  const pages = await connectPages(S.c);
  const make = async (extra: object = {}) => S.c.post('/api/templates').send({ title: 'Order ready!', messages: [A_TEXT, B_TEXT], submit: true, ...extra });
  const rows = () => q('SELECT * FROM templates WHERE tenant_id=$1 ORDER BY name, page_id', [S.tenantId]);
  return { ...S, pages, make, rows };
}
const campaign = (S: any, template_id: string, page_ids: string[]) => S.c.post('/api/campaigns').send({ name: 'Ready', template_id, page_ids, variable_values: ['{first_name}'], compliance_confirmed: true });

describe('new templates', () => {
  it('go to every connected Page, with a name and samples made for Meta', async () => {
    const S = await shop();
    expect((await S.make()).status).toBe(201);
    const rows = await S.rows();
    expect(rows).toHaveLength(S.pages.length * 2);
    expect([...new Set(rows.map((r) => `${r.variant} ${r.name}`))]).toEqual(['A order_ready', 'B order_ready_b']);
    expect(new Set(rows.map((r) => r.variant_group)).size).toBe(1);
    expect(rows.find((r) => r.variant === 'B').example_values).toEqual(['Alex', 'Khan']);
    expect(rows.every((r) => r.title === 'Order ready!' && r.all_pages && r.meta_status === 'pending')).toBe(true);
    // The same title again gets a name of its own.
    await S.make({ messages: [A_TEXT] });
    expect((await S.rows()).some((r) => r.name === 'order_ready_2' && r.variant === null)).toBe(true);
  });

  it('are refused when a message has a problem, or compared messages need typed details', async () => {
    const S = await shop();
    const bad = await S.make({ messages: [A_TEXT, { body: '{{1}} your order is ready to collect now', tags: ['name'] }] });
    expect(bad.status).toBe(400);
    expect(bad.body.details?.issues ?? bad.body.issues).toEqual([expect.objectContaining({ code: 'leading', message_index: 1 })]);
    expect((await S.make({ messages: [A_TEXT, { body: 'Hi there, order {{1}} is ready to collect now', examples: ['#1'] }] })).status).toBe(400);
    expect(await S.rows()).toHaveLength(0);
    const none = await signup();
    expect((await none.c.post('/api/templates').send({ title: 'x', messages: [A_TEXT], submit: true })).status).toBe(400);
  });

  it('reach a Page connected later, but not the ones a Page-limited employee made', async () => {
    const S = await shop();
    await setSeats(S.tenantId, 5);
    await S.make();
    const emp = await makeEmployee(S.c, ['manage_templates', 'view_pages'], [S.pages[0].id]);
    expect((await emp.c.post('/api/templates').send({ title: 'Mine', messages: [A_TEXT], submit: true })).status).toBe(201);
    expect((await S.rows()).filter((r) => r.name === 'mine').map((r) => r.page_id)).toEqual([S.pages[0].id]);
    const late = await one(`INSERT INTO pages (tenant_id, fb_page_id, name, access_token_encrypted, status) SELECT tenant_id, 'late-' || id, 'Late', access_token_encrypted, 'active' FROM pages WHERE id=$1 RETURNING id`, [S.pages[0].id]);
    await addTemplatesToPage(late.id);
    await addTemplatesToPage(late.id);
    const got = (await S.rows()).filter((r) => r.page_id === late.id);
    expect(got.map((r) => r.name)).toEqual(['order_ready', 'order_ready_b']);
    expect(got.every((r) => r.meta_template_id)).toBe(true);
  });

  it('tell the team once, not once per Page', async () => {
    const S = await shop();
    await S.make({ messages: [A_TEXT] });
    for (const r of await S.rows()) await applyTemplateStatus(r.meta_template_id, 'APPROVED');
    expect(await q(`SELECT title FROM notifications WHERE tenant_id=$1 AND kind='template_status'`, [S.tenantId])).toEqual([{ title: 'Template “Order ready!” approved' }]);
  });
});

describe('library cards', () => {
  it('duplicate as a draft, submit it, and remove from every Page', async () => {
    const S = await shop();
    await S.make();
    const [first] = await S.rows();
    const copy = await S.c.post(`/api/templates/${first.id}/duplicate`);
    expect(copy.body.ids).toHaveLength(2);
    expect((await S.rows()).filter((r) => r.source === 'draft').map((r) => [r.title, r.name, r.page_id])).toEqual([['Order ready! copy', 'order_ready_copy', null], ['Order ready! copy', 'order_ready_copy_b', null]]);
    expect((await S.c.post(`/api/templates/${copy.body.ids[0]}/submit`).send({})).status).toBe(200);
    const sent = (await S.rows()).filter((r) => r.name.startsWith('order_ready_copy'));
    expect(sent).toHaveLength(S.pages.length * 2);
    expect(sent.every((r) => r.source === 'page_owned')).toBe(true);
    expect((await S.c.del(`/api/templates/${sent[0].id}?all=1`)).status).toBe(200);
    expect(await S.rows()).toHaveLength(S.pages.length * 2);
  });

  it('a ready-made template goes to all Pages once', async () => {
    const S = await shop();
    const add = () => S.c.post('/api/templates/clone').send({ library_name: 'order_confirmation', language: 'en_US' });
    expect((await add()).body.ids).toHaveLength(S.pages.length);
    expect((await add()).status).toBe(400);
  });

  it('another workspace cannot duplicate, submit or remove it', async () => {
    const S = await shop(); const O = await signup();
    await S.make();
    const [r] = await S.rows();
    for (const go of [O.c.post(`/api/templates/${r.id}/duplicate`), O.c.post(`/api/templates/${r.id}/submit`).send({}), O.c.del(`/api/templates/${r.id}?all=1`)]) expect((await go).status).toBe(404);
  });
});

describe('comparing messages in a campaign', () => {
  async function started(customers = 6) {
    const S = await shop();
    const page = S.pages[0].id;
    for (let i = 0; i < customers; i++) await inbound(S.c, page, `Sara${i} Khan`);
    await S.make();
    await q(`UPDATE templates SET meta_status='approved' WHERE tenant_id=$1`, [S.tenantId]);
    const a = (await S.rows()).find((r) => r.variant === 'A' && r.page_id === page);
    const c = await campaign(S, a.id, [page]);
    expect(c.status).toBe(201);
    return { S, page, id: c.body.id as string };
  }

  it('splits customers evenly, fills in each name, and counts replies per message', async () => {
    const { S, page, id } = await started();
    await drain();
    const got = await q(`SELECT cr.variant, cr.lead_id, m.body, l.psid FROM campaign_recipients cr JOIN messages m ON m.mid=cr.message_id JOIN leads l ON l.id=cr.lead_id WHERE cr.campaign_id=$1`, [id]);
    expect(got.filter((r) => r.variant === 'A')).toHaveLength(3);
    const b = got.filter((r) => r.variant === 'B');
    expect(b).toHaveLength(3);
    for (const r of b) expect(r.body).toMatch(/^Good news Sara\d Khan, we packed/);
    // One real answer counts. Asking to stop does not.
    for (const [r, text] of [[b[0], 'Thanks!'], [b[1], 'STOP']] as const) await S.c.post(`/api/pages/${page}/simulate-inbound`).send({ name: 'x', text, psid: r.psid });
    const detail = (await S.c.get(`/api/campaigns/${id}`)).body;
    expect(detail.messages.map((m: any) => [m.variant, m.sent, m.replied])).toEqual([['A', 3, 0], ['B', 3, 1]]);
  });

  it('can go on with only one message, and back', async () => {
    const { S, page, id } = await started();
    await q(`UPDATE jobs SET run_at=now() WHERE kind='launch_campaign' AND payload->>'campaignId'=$1`, [id]);
    const { launchCampaign } = await import('../src/services/campaigns.js');
    await launchCampaign(id);
    await q(`UPDATE campaigns SET status='paused' WHERE id=$1`, [id]);
    expect((await S.c.post(`/api/campaigns/${id}/use-message`).send({ variant: 'C' })).status).toBe(400);
    expect((await S.c.post(`/api/campaigns/${id}/use-message`).send({ variant: 'B' })).status).toBe(200);
    expect((await q(`SELECT DISTINCT variant FROM campaign_recipients WHERE campaign_id=$1`, [id]))).toEqual([{ variant: 'B' }]);
    // What is still waiting to go out cannot be removed.
    const b = (await S.rows()).find((r) => r.variant === 'B' && r.page_id === page);
    expect((await S.c.del(`/api/templates/${b.id}`)).status).toBe(400);
    expect((await S.rows()).filter((r) => r.variant_off).every((r) => r.variant === 'A')).toBe(true);
    await S.c.post(`/api/campaigns/${id}/use-message`).send({ variant: null });
    expect((await S.rows()).some((r) => r.variant_off)).toBe(false);
  });

  it('uses only the approved message when Meta refused the other', async () => {
    const S = await shop(); const page = S.pages[0].id;
    for (let i = 0; i < 3; i++) await inbound(S.c, page, `Omar${i} Ali`);
    await S.make();
    // The simulator would approve them all in a moment.
    await q(`DELETE FROM jobs WHERE kind='mock_template_review'`);
    await q(`UPDATE templates SET meta_status=CASE WHEN variant='A' THEN 'approved' ELSE 'rejected' END WHERE tenant_id=$1`, [S.tenantId]);
    const a = (await S.rows()).find((r) => r.variant === 'A' && r.page_id === page);
    const c = await campaign(S, a.id, [page]);
    await drain();
    expect(await q(`SELECT DISTINCT variant, status FROM campaign_recipients WHERE campaign_id=$1`, [c.body.id])).toEqual([{ variant: 'A', status: 'sent' }]);
  });
});
