import { beforeAll, describe, expect, it } from 'vitest';
import { client, connectPages, inbound, makeEmployee, setAccess, setSeats, setup, signup } from './helpers.js';
import { q } from '../src/db.js';
import { period } from '../src/services/dashboard.js';

beforeAll(setup);

const dash = async (c: ReturnType<typeof client>, qs = '') => { const r = await c.get(`/api/dashboard?${qs}`); expect(r.status).toBe(200); return r.body; };
const total = (d: any, key: string) => d.series.reduce((t: number, s: any) => t + s[key], 0);

/** Two Pages: two chats on the first (one answered), one on the second. */
async function workspace() {
  const A = await signup();
  await setSeats(A.tenantId, 5);
  const pages = await connectPages(A.c);
  const answered = await inbound(A.c, pages[0].id, 'Jordan Rivera');
  const open = await inbound(A.c, pages[0].id, 'Sam Lee');
  const other = await inbound(A.c, pages[1].id, 'Kim Park');
  const r = await A.c.post(`/api/leads/${answered}/reply`).send({ text: 'Yes, confirmed' });
  expect(r.status).toBeLessThan(300);
  return { ...A, pages, answered, open, other };
}

describe('dashboard', () => {
  it('counts all Pages together, or one chosen Page', async () => {
    const A = await workspace();
    const all = await dash(A.c);
    expect(all.stats.received.now).toBe(3);
    expect(all.stats.sent.now).toBe(1);
    expect(all.stats.new_leads).toMatchObject({ now: 3, total: 3 });
    expect(all.stats.replies).toMatchObject({ asked: 3, answered: 1 });
    expect(all.waiting.total).toBe(2);
    expect(total(all, 'received')).toBe(3);
    expect(all.pages.find((p: any) => p.id === A.pages[0].id)).toMatchObject({ leads: 2, received: 2, sent: 1 });

    const second = await dash(A.c, `page_id=${A.pages[1].id}`);
    expect(second.stats.received.now).toBe(1);
    expect(second.stats.sent.now).toBe(0);
    expect(second.stats.new_leads.total).toBe(1);
    expect(second.waiting.items.map((l: any) => l.id)).toEqual([A.other]);
    expect(second.team[0].replies).toBe(0);
    expect(second.pages).toHaveLength(all.pages.length);
    expect(JSON.stringify(second)).not.toContain('access_token');
  });

  it('refuses a Page of another workspace or one not assigned to the employee', async () => {
    const A = await workspace(), B = await signup('Other');
    expect((await B.c.get(`/api/dashboard?page_id=${A.pages[0].id}`)).status).toBe(404);
    expect((await A.c.get('/api/dashboard?page_id=nonsense')).status).toBe(404);
    const emp = await makeEmployee(A.c, ['view_dashboard', 'view_inbox'], [A.pages[1].id]);
    expect((await emp.c.get(`/api/dashboard?page_id=${A.pages[0].id}`)).status).toBe(403);
  });

  it('shows employees only their Pages, their own sends and masked names', async () => {
    const A = await workspace();
    const emp = await makeEmployee(A.c, ['view_dashboard', 'view_inbox'], [A.pages[1].id]);
    await setAccess(A.c, emp.id, { customer_name: 'mask', page_name: 'hide' });
    const d = await dash(emp.c);
    expect(d.pages.map((p: any) => p.id)).toEqual([A.pages[1].id]);
    expect(d.stats.received.now).toBe(1);
    expect(d.stats.sent.now).toBe(0);
    expect(d.team).toBeNull();
    expect(d.campaigns).toBeNull();
    const text = JSON.stringify(d);
    for (const hidden of ['Kim Park', 'Jordan', A.pages[1].name]) expect(text).not.toContain(hidden);
  });

  it('an employee who may see others’ activity still gets only sends from their Pages', async () => {
    const A = await workspace();
    const emp = await makeEmployee(A.c, ['view_dashboard', 'view_employee_activity'], [A.pages[1].id]);
    const d = await dash(emp.c);
    expect(d.stats.sent.now).toBe(0);
    expect(d.stats.received).toBeNull();
    expect(d.waiting).toBeNull();
  });

  it('a campaign does not count as a reply', async () => {
    const A = await workspace();
    await q(`INSERT INTO messages (tenant_id, lead_id, page_id, direction, kind, body) VALUES ($1,$2,$3,'out','template','Your order shipped')`, [A.tenantId, A.open, A.pages[0].id]);
    const d = await dash(A.c);
    expect(d.stats.replies.answered).toBe(1);
    expect(d.waiting.total).toBe(2);
  });

  it('compares with the period before', async () => {
    const A = await workspace();
    await q(`UPDATE messages SET created_at = now() - interval '8 days' WHERE lead_id=$1`, [A.other]);
    const d = await dash(A.c, 'range=week');
    expect(d.stats.received).toEqual({ now: 2, before: 1 });
  });

  it('shows only the chosen dates', async () => {
    const A = await workspace();
    await q(`UPDATE messages SET created_at = '2026-03-10T21:00:00Z' WHERE lead_id=$1`, [A.other]);
    const day = (d: string, tz = 0) => dash(A.c, `from=${d}&to=${d}&tz_offset=${tz}`);
    const utc = await day('2026-03-10');
    expect(utc).toMatchObject({ range: 'custom', step: 'hour', past: true, waiting: null });
    expect(utc.stats.received.now).toBe(1);
    expect(utc.stats.sent.now).toBe(0);
    expect(utc.stats.replies).toMatchObject({ asked: 1, answered: 0 });
    expect(utc.series).toHaveLength(24);
    expect(total(utc, 'received')).toBe(1);
    // 21:00 UTC is already the next day in Karachi.
    expect((await day('2026-03-10', 300)).stats.received.now).toBe(0);
    const next = await day('2026-03-11', 300);
    expect(next.stats.received.now).toBe(1);
    // The day after compares with it.
    expect((await day('2026-03-11')).stats.received).toEqual({ now: 0, before: 1 });
    const year = await dash(A.c, 'from=2026-01-01&to=2026-06-30');
    expect(year.step).toBe('week');
    expect(total(year, 'received')).toBe(1);
  });

  it('refuses dates that make no sense', async () => {
    const A = await signup();
    for (const qs of ['from=2026-02-30&to=2026-03-01', 'from=2026-03-02&to=2026-03-01', 'from=2026-03-01', 'from=2024-01-01&to=2026-01-01', 'from=2999-01-01&to=2999-01-02'])
      expect((await A.c.get(`/api/dashboard?${qs}`)).status, qs).toBe(400);
  });

  it('sends bell alerts only for what each person can act on', async () => {
    const A = await workspace();
    // Sam wrote 21 hours ago on the first Page, Kim on the second: both chats are about to pass 24 hours.
    await q(`UPDATE leads SET last_inbound_at = now() - interval '21 hours' WHERE id = ANY($1::uuid[])`, [[A.open, A.other]]);
    await q(`UPDATE messages SET created_at = now() - interval '21 hours' WHERE lead_id = ANY($1::uuid[])`, [[A.open, A.other]]);
    await q(`UPDATE pages SET status='revoked' WHERE id=$1`, [A.pages[0].id]);
    const owner = (await A.c.get('/api/alerts')).body;
    expect(owner).toEqual(expect.arrayContaining([{ kind: 'closing_chats', count: 2 }, { kind: 'lost_pages', count: 1 }]));

    const emp = await makeEmployee(A.c, ['view_inbox'], [A.pages[1].id]);
    const mine = (await emp.c.get('/api/alerts')).body;
    expect(mine).toEqual([{ kind: 'closing_chats', count: 1 }]);
  });

  it('shows how fast customers get an answer, and how fast each person replies', async () => {
    const A = await workspace();
    // The owner answered Jordan 30 minutes after Jordan wrote.
    await q(`UPDATE messages SET created_at = created_at - interval '30 minutes' WHERE lead_id=$1 AND direction='in'`, [A.answered]);
    const d = await dash(A.c);
    expect(d.stats.replies).toMatchObject({ asked: 3, answered: 1, within_5m: 0, within_1h: 1, within_24h: 0, later: 0 });
    expect(d.stats.replies.average_seconds).toBeGreaterThan(1700);
    expect(d.stats.replies.by_user).toBeUndefined();
    const owner = d.team.find((u: any) => u.answered === 1);
    expect(owner.average_seconds).toBeGreaterThan(1700);
    expect(owner.within_1h).toBe(1);

    const emp = await makeEmployee(A.c, ['view_dashboard', 'view_inbox', 'view_employee_activity'], [A.pages[0].id]);
    const mine = await dash(emp.c);
    expect(mine.team).toBeNull();
  });

  it('days follow the viewer’s clock', () => {
    // 22 Dec 01:00 in Karachi is still 21 Dec in UTC.
    const now = Date.parse('2026-12-21T20:00:00Z');
    expect(new Date(period('week', 300, now).start).toISOString()).toBe('2026-12-15T19:00:00.000Z');
    expect(new Date(period('week', 0, now).start).toISOString()).toBe('2026-12-15T00:00:00.000Z');
  });
});
