import { beforeAll, describe, expect, it } from 'vitest';
import type { Response } from 'express';
import { client, connectPages, inbound, makeEmployee, setAccess, setSeats, setup, signup } from './helpers.js';
import { one, q } from '../src/db.js';
import { sendReplyAlerts } from '../src/services/replyAlerts.js';
import { addConnection } from '../src/lib/realtime.js';
import { loadActor } from '../src/lib/actor.js';

beforeAll(setup);

const late = async (c: ReturnType<typeof client>) => (await c.get('/api/notifications')).body.filter((n: any) => n.kind === 'late_reply');
/** Move everything in the workspace back in time, as if the minutes had passed. */
const pass = async (tenantId: string, minutes: number) => {
  await q(`UPDATE messages SET created_at = created_at - make_interval(mins => $2) WHERE tenant_id=$1`, [tenantId, minutes]);
  await q(`UPDATE leads SET last_inbound_at = last_inbound_at - make_interval(mins => $2) WHERE tenant_id=$1`, [tenantId, minutes]);
  await q(`UPDATE users SET reply_alert_since = reply_alert_since - make_interval(mins => $2) WHERE tenant_id=$1`, [tenantId, minutes]);
  await q(`UPDATE reply_alerts r SET alerted_at = alerted_at - make_interval(mins => $2) FROM users u WHERE u.id=r.user_id AND u.tenant_id=$1`, [tenantId, minutes]);
};
async function workspace(minutes: number | null = 15) {
  const A = await signup();
  await setSeats(A.tenantId, 5);
  const pages = await connectPages(A.c);
  if (minutes) expect((await A.c.put('/api/profile/reply-alert').send({ minutes })).status).toBe(200);
  return { ...A, pages };
}

describe('late reply alert', () => {
  it('tells the person once when nobody replies in time', async () => {
    const A = await workspace();
    const lead = await inbound(A.c, A.pages[0].id, 'Jordan Rivera');
    await pass(A.tenantId, 14); await sendReplyAlerts();
    expect(await late(A.c)).toHaveLength(0);
    await pass(A.tenantId, 2); await sendReplyAlerts(); await sendReplyAlerts();
    const notes = await late(A.c);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ title: 'Jordan Rivera has waited over 15 minutes for a reply', body: A.pages[0].name, link: `/inbox?lead=${lead}`, user_id: A.userId });
  });

  it('counts from the first unanswered message, and does not repeat when the customer writes again', async () => {
    const A = await workspace();
    const lead = await inbound(A.c, A.pages[0].id, 'Sam Lee');
    const { psid } = await one('SELECT psid FROM leads WHERE id=$1', [lead]);
    await pass(A.tenantId, 10); await inbound(A.c, A.pages[0].id, 'Sam Lee', psid);
    await pass(A.tenantId, 6); await sendReplyAlerts();
    expect(await late(A.c)).toHaveLength(1);
    await inbound(A.c, A.pages[0].id, 'Sam Lee', psid);
    await pass(A.tenantId, 20); await sendReplyAlerts();
    expect(await late(A.c)).toHaveLength(1);
  });

  it('stays quiet after a reply, and starts again with the next question', async () => {
    const A = await workspace();
    const lead = await inbound(A.c, A.pages[0].id, 'Kim Park');
    const { psid } = await one('SELECT psid FROM leads WHERE id=$1', [lead]);
    await pass(A.tenantId, 5);
    expect((await A.c.post(`/api/leads/${lead}/reply`).send({ text: 'Hi' })).status).toBeLessThan(300);
    await pass(A.tenantId, 30); await sendReplyAlerts();
    expect(await late(A.c)).toHaveLength(0);
    await inbound(A.c, A.pages[0].id, 'Kim Park', psid);
    await pass(A.tenantId, 16); await sendReplyAlerts();
    expect(await late(A.c)).toHaveLength(1);
  });

  it('is off by default, skips chats already waiting when switched on, and stops when switched off', async () => {
    const A = await workspace(null);
    expect((await A.c.get('/api/profile/reply-alert')).body).toEqual({ minutes: null });
    await inbound(A.c, A.pages[0].id, 'Old Chat');
    await pass(A.tenantId, 60); await sendReplyAlerts();
    await A.c.put('/api/profile/reply-alert').send({ minutes: 5 }); await sendReplyAlerts();
    expect(await late(A.c)).toHaveLength(0);
    await inbound(A.c, A.pages[0].id, 'New Chat');
    await A.c.put('/api/profile/reply-alert').send({ minutes: null });
    await pass(A.tenantId, 60); await sendReplyAlerts();
    expect(await late(A.c)).toHaveLength(0);
  });

  it('sends one summary when many chats are late together', async () => {
    const A = await workspace(60);
    for (let i = 0; i < 4; i++) await inbound(A.c, A.pages[0].id, `Customer ${i}`);
    await pass(A.tenantId, 61); await sendReplyAlerts();
    expect((await late(A.c)).map((n: any) => n.title)).toEqual(['4 customers have waited over 1 hour for a reply']);
  });

  it('is personal: each employee sets their own, for chats they may see, with names hidden their way', async () => {
    const A = await workspace(null);
    const emp = await makeEmployee(A.c, ['view_inbox'], [A.pages[0].id]);
    await setAccess(A.c, emp.id, { customer_name: 'mask', lead_scope: 'assigned_pages' });
    expect((await emp.c.put('/api/profile/reply-alert').send({ minutes: 7 })).status).toBe(400);
    expect((await emp.c.put('/api/profile/reply-alert').send({ minutes: 5 })).status).toBe(200);
    expect((await A.c.get('/api/profile/reply-alert')).body).toEqual({ minutes: null });

    const closers: (() => void)[] = [];
    const listen = async (id: string) => { let out = ''; addConnection((await loadActor(id))!, { writeHead() {}, write(s: string) { out += s; }, on(_: string, f: () => void) { closers.push(f); } } as unknown as Response); return () => out; };
    const owner = await listen(A.userId), employee = await listen(emp.id);
    await inbound(A.c, A.pages[0].id, 'Private Name');
    await inbound(A.c, A.pages[1].id, 'Other Page');
    await pass(A.tenantId, 6); await sendReplyAlerts();
    await new Promise((r) => setTimeout(r, 100));
    closers.forEach((f) => f());
    const notes = await late(emp.c);
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toMatch(/^Pr\*+ \*+ has waited over 5 minutes/);
    expect(employee()).toContain('event: notification');
    expect(owner()).not.toContain('event: notification');
    expect(await late(A.c)).toHaveLength(0);
  });

  it('gives each person their own alert for the same chat', async () => {
    const A = await workspace(30);
    const emp = await makeEmployee(A.c, ['view_inbox'], [A.pages[0].id]);
    await emp.c.put('/api/profile/reply-alert').send({ minutes: 5 });
    await inbound(A.c, A.pages[0].id, 'Shared Chat');
    await pass(A.tenantId, 6); await sendReplyAlerts();
    expect([(await late(emp.c)).length, (await late(A.c)).length]).toEqual([1, 0]);
    await pass(A.tenantId, 25); await sendReplyAlerts();
    expect([(await late(emp.c)).length, (await late(A.c)).length]).toEqual([1, 1]);
  });

  it('needs access to Chats', async () => {
    const A = await workspace(null);
    const emp = await makeEmployee(A.c, ['view_dashboard'], [A.pages[0].id]);
    expect((await emp.c.get('/api/profile/reply-alert')).status).toBe(403);
    expect((await emp.c.put('/api/profile/reply-alert').send({ minutes: 5 })).status).toBe(403);
  });
});
