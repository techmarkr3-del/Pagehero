import { beforeAll, describe, expect, it, vi } from 'vitest';
import { meta } from '../src/meta/client.js';
import { client, connectPages, inbound, makeEmployee, setAccess, setSeats, setup, signup } from './helpers.js';
import { one } from '../src/db.js';
import { ingestWebhook, reactionEmoji } from '../src/services/webhooks.js';

beforeAll(setup);

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5f4d5d30000000049454e44ae426082', 'hex');

async function chat() {
  const A = await signup();
  await setSeats(A.tenantId, 5);
  const pages = await connectPages(A.c);
  const lead = await inbound(A.c, pages[0].id, 'Sara Lopez Garcia');
  const msgs = (await A.c.get(`/api/leads/${lead}/messages`)).body.messages;
  return { A, pages, lead, first: msgs[0] };
}

describe('Messenger chat features', () => {
  it('replies to a specific message and shows the quote', async () => {
    const { A, lead, first } = await chat();
    const spy = vi.spyOn(meta, 'sendText');
    const r = await A.c.post(`/api/leads/${lead}/reply`).send({ text: 'Sure!', reply_to: first.id });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const mid = (await one('SELECT mid FROM messages WHERE id=$1', [first.id])).mid;
    expect(spy.mock.calls.at(-1)?.[5]).toBe(mid);
    expect(r.body.reply_to).toMatchObject({ id: first.id, body: 'Hello there', direction: 'in' });
    const list = (await A.c.get(`/api/leads/${lead}/messages`)).body.messages;
    expect(list.at(-1).reply_to.id).toBe(first.id);
    spy.mockRestore();
  });

  it('will not quote a message from another chat', async () => {
    const { A, pages, lead } = await chat();
    const other = await inbound(A.c, pages[0].id, 'Other person');
    const otherMsg = (await A.c.get(`/api/leads/${other}/messages`)).body.messages[0];
    expect((await A.c.post(`/api/leads/${lead}/reply`).send({ text: 'x', reply_to: otherMsg.id })).status).toBe(404);
  });

  it('stores incoming replies that quote an earlier message', async () => {
    const { A, pages, lead, first } = await chat();
    const row = await one('SELECT l.psid, m.mid FROM leads l JOIN messages m ON m.lead_id=l.id WHERE m.id=$1', [first.id]);
    await ingestWebhook({ object: 'page', entry: [{ id: pages[0].fb_page_id ?? (await one('SELECT fb_page_id FROM pages WHERE id=$1', [pages[0].id])).fb_page_id, time: Date.now(), messaging: [
      { sender: { id: row.psid }, recipient: { id: 'x' }, timestamp: Date.now(), message: { mid: `m_r_${Date.now()}`, text: 'About that', reply_to: { mid: row.mid } } }] }] });
    const list = (await A.c.get(`/api/leads/${lead}/messages`)).body.messages;
    expect(list.at(-1)).toMatchObject({ body: 'About that', reply_to: { id: first.id } });
  });

  it('the Page reacts and un-reacts with any emoji', async () => {
    const { A, lead, first } = await chat();
    const spy = vi.spyOn(meta, 'react');
    const r = await A.c.put(`/api/leads/${lead}/messages/${first.id}/reaction`).send({ emoji: '🥰' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(spy.mock.calls.at(-1)?.[4]).toBe('🥰');
    expect((await A.c.get(`/api/leads/${lead}/messages`)).body.messages[0].page_reaction).toBe('🥰');
    expect((await A.c.put(`/api/leads/${lead}/messages/${first.id}/reaction`).send({ emoji: null })).status).toBe(200);
    expect(spy.mock.calls.at(-1)?.[4]).toBeNull();
    expect((await A.c.get(`/api/leads/${lead}/messages`)).body.messages[0].page_reaction).toBeNull();
    expect((await A.c.put(`/api/leads/${lead}/messages/${first.id}/reaction`).send({ emoji: 'hello' })).status).toBe(400);
    spy.mockRestore();
  });

  it('shows the customer’s reaction from the message_reactions webhook', async () => {
    const { A, lead } = await chat();
    const sent = (await A.c.post(`/api/leads/${lead}/reply`).send({ text: 'Your order shipped' })).body;
    expect((await A.c.post(`/api/leads/${lead}/simulate-reaction`).send({ message_id: sent.id, emoji: '❤️' })).status).toBe(200);
    let m = (await A.c.get(`/api/leads/${lead}/messages`)).body.messages.find((x: any) => x.id === sent.id);
    expect(m.customer_reaction).toBe('❤️');
    await A.c.post(`/api/leads/${lead}/simulate-reaction`).send({ message_id: sent.id, emoji: null });
    m = (await A.c.get(`/api/leads/${lead}/messages`)).body.messages.find((x: any) => x.id === sent.id);
    expect(m.customer_reaction).toBeNull();
    expect(reactionEmoji({ reaction: 'love' })).toBe('❤️');
    expect(reactionEmoji({ reaction: 'other', emoji: '🔥' })).toBe('🔥');
  });

  it('sends a photo, checking the file by its bytes', async () => {
    const { A, lead } = await chat();
    const spy = vi.spyOn(meta, 'sendAttachment');
    const r = await A.c.post(`/api/leads/${lead}/attachment`).attach('file', PNG, 'pic.png');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(spy.mock.calls.at(-1)?.[3]).toMatchObject({ type: 'image', mime: 'image/png' });
    expect(r.body.attachments[0].type).toBe('image');
    expect(r.body.attachments[0].url).toMatch(/^\/api\/files\?/);
    expect(r.body.attachments[0]).not.toHaveProperty('key');
    const file = await client().agent.get(r.body.attachments[0].url);
    expect(file.status).toBe(200);
    const bad = await A.c.post(`/api/leads/${lead}/attachment`).attach('file', Buffer.from('<script>alert(1)</script>'), 'pic.png');
    expect(bad.status).toBe(400);
    spy.mockRestore();
  });

  it('hides the customer’s name inside quoted messages for employees who see it masked', async () => {
    const { A, pages, lead } = await chat();
    const emp = await makeEmployee(A.c, ['view_inbox', 'view_conversation_history', 'reply_conversations'], [pages[0].id]);
    await setAccess(A.c, emp.id, { customer_name: 'mask' });
    const sent = (await A.c.post(`/api/leads/${lead}/reply`).send({ text: 'Thanks Sara Lopez Garcia, all set' })).body;
    await A.c.post(`/api/leads/${lead}/reply`).send({ text: 'One more thing', reply_to: sent.id });
    const list = (await emp.c.get(`/api/leads/${lead}/messages`)).body.messages;
    expect(JSON.stringify(list)).not.toContain('Garcia');
    expect(list.at(-1).reply_to.id).toBe(sent.id);
  });

  it('employees without reply access cannot react or send files', async () => {
    const { A, pages, lead, first } = await chat();
    const emp = await makeEmployee(A.c, ['view_inbox', 'view_conversation_history'], [pages[0].id]);
    expect((await emp.c.put(`/api/leads/${lead}/messages/${first.id}/reaction`).send({ emoji: '👍' })).status).toBe(403);
    expect((await emp.c.post(`/api/leads/${lead}/attachment`).attach('file', PNG, 'a.png')).status).toBe(403);
    expect((await emp.c.post(`/api/leads/${lead}/typing`).send({})).status).toBe(403);
  });
});

describe('Meta error hints', () => {
  it('explains when Meta has cut the app off from the account that connected the Page', async () => {
    const { MetaApiError, metaErrorHint } = await import('../src/meta/client.js');
    expect(metaErrorHint(new MetaApiError('Cannot call API for app 2212271719677252 on behalf of user 122098699545590303', 200))).toMatch(/Reconnect the Page/);
    expect(metaErrorHint(new MetaApiError('Cannot call API for app 1 on behalf of user 2', 200), 'HUMAN_AGENT')).toMatch(/Human Agent feature/);
    expect(metaErrorHint(new MetaApiError('(#551) This person isn\'t available right now.', 551))).toBe('(#551) This person isn\'t available right now.');
  });

  it('shows the hint in Chats when a reply fails that way', async () => {
    const { MetaApiError } = await import('../src/meta/client.js');
    const { A, lead } = await chat();
    const spy = vi.spyOn(meta, 'sendText').mockRejectedValueOnce(new MetaApiError('Cannot call API for app 1 on behalf of user 2', 200, undefined, 'TRACE1'));
    const r = await A.c.post(`/api/leads/${lead}/reply`).send({ text: 'Hi' });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/Reconnect the Page/);
    const log = await one(`SELECT error FROM message_logs WHERE lead_id=$1 AND status='failed' LIMIT 1`, [lead]);
    expect(log.error).toContain('code 200');
    expect(log.error).toContain('TRACE1');
    spy.mockRestore();
  });
});

describe('message logs', () => {
  it('counts each status, filters by Page and explains failures in plain words', async () => {
    const { MetaApiError } = await import('../src/meta/client.js');
    const { A, pages, lead } = await chat();
    await A.c.post(`/api/leads/${lead}/reply`).send({ text: 'Hi' });
    const spy = vi.spyOn(meta, 'sendText')
      .mockRejectedValueOnce(new MetaApiError('Cannot call API for app 1 on behalf of user 2', 200, undefined, 'TRACE1'))
      .mockRejectedValueOnce(new MetaApiError('(#551) This person isn\'t available right now.', 551, 1545041));
    await A.c.post(`/api/leads/${lead}/reply`).send({ text: 'Hi' });
    await A.c.post(`/api/leads/${lead}/reply`).send({ text: 'Hi' });
    spy.mockRestore();
    const failed = (await A.c.get('/api/logs?status=failed')).body;
    expect(failed.total).toBe(2);
    expect(failed.counts).toEqual({ all: 3, sent: 1, failed: 2 });
    expect(failed.items[0]).toMatchObject({ reason: 'This person isn\'t available right now.', reconnect: false, sent_by: 'Owner' });
    expect(failed.items[1]).toMatchObject({ reason: expect.stringMatching(/Reconnect the Page/), reconnect: true, error: expect.stringContaining('TRACE1') });
    expect((await A.c.get(`/api/logs?page_id=${pages[0].id}`)).body.total).toBe(3);
    expect((await A.c.get(`/api/logs?page_id=${pages[1].id}`)).body.counts.all).toBe(0);
  });

  it('never sends a hidden customer name, ID or Page to an employee', async () => {
    const { A, pages, lead } = await chat();
    const emp = await makeEmployee(A.c, ['view_inbox', 'view_conversation_history', 'reply_conversations', 'view_logs'], [pages[0].id]);
    await setAccess(A.c, emp.id, { customer_name: 'mask', show_psid: false, page_name: 'hide' });
    expect((await emp.c.post(`/api/leads/${lead}/reply`).send({ text: 'Hi' })).status).toBe(200);
    const { psid } = (await one('SELECT psid FROM leads WHERE id=$1', [lead]))!;
    const r = await emp.c.get('/api/logs');
    expect(r.body.total).toBe(1);
    for (const secret of ['Garcia', psid, pages[0].name]) expect(JSON.stringify(r.body)).not.toContain(secret);
    expect((await emp.c.get(`/api/logs?page_id=${pages[1].id}`)).status).toBe(403);
  });
});

describe('videos and voice messages', () => {
  const MP4 = Buffer.concat([Buffer.from('0000001866747970', 'hex'), Buffer.from('isom'), Buffer.alloc(64)]);
  const MOV = Buffer.concat([Buffer.from('0000001466747970', 'hex'), Buffer.from('qt  '), Buffer.alloc(64)]);
  const wav = () => { const b = Buffer.alloc(44 + 32); b.write('RIFF', 0); b.writeUInt32LE(36 + 32, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.write('data', 36); return b; };

  it('sends MP4 and MOV videos and WAV voice messages with the right Messenger type', async () => {
    const { A, lead } = await chat();
    const spy = vi.spyOn(meta, 'sendAttachment');
    for (const [buf, name, type, mime, label] of [[MP4, 'clip.mp4', 'video', 'video/mp4', '[Video]'], [MOV, 'clip.mov', 'video', 'video/quicktime', '[Video]'], [wav(), 'voice.wav', 'audio', 'audio/wav', '[Voice message]']] as const) {
      const r = await A.c.post(`/api/leads/${lead}/attachment`).attach('file', buf, name);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(spy.mock.calls.at(-1)?.[3]).toMatchObject({ type, mime });
      expect(r.body).toMatchObject({ body: label, attachments: [{ type }] });
    }
    spy.mockRestore();
  });

  it('lets videos be up to 25 MB but keeps photos at 5 MB', async () => {
    const { A, lead } = await chat();
    const bigPhoto = Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]);
    expect((await A.c.post(`/api/leads/${lead}/attachment`).attach('file', bigPhoto, 'big.png')).status).toBe(400);
    const bigVideo = Buffer.concat([MP4, Buffer.alloc(6 * 1024 * 1024)]);
    expect((await A.c.post(`/api/leads/${lead}/attachment`).attach('file', bigVideo, 'big.mp4')).status).toBe(200);
    const tooBig = Buffer.concat([MP4, Buffer.alloc(26 * 1024 * 1024)]);
    const r = await A.c.post(`/api/leads/${lead}/attachment`).attach('file', tooBig, 'huge.mp4');
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/25 MB/);
  });

  it('does not take a video as a payment receipt', async () => {
    const A = await signup();
    const r = await A.c.post('/api/billing/payments').field('plan_key', 'basic').field('method', 'bank_transfer').attach('receipt', MP4, 'r.mp4');
    expect(r.status).toBe(400);
  });
});
