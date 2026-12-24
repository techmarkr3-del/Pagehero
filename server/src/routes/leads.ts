import { Router } from 'express';
import { q, one, tx } from '../db.js';
import { assertLeadAccess, leadScope, assertPageAccess } from '../lib/actor.js';
import { hideNameIn, presentLead, visibilityFor } from '../lib/masking.js';
import { likeTerm, pageQuery, parse, uuid, z } from '../lib/validate.js';
import { audit } from '../lib/audit.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { decryptSecret } from '../lib/crypto.js';
import { meta, MetaApiError, metaErrorHint } from '../meta/client.js';
import { assertCanSend } from '../lib/quota.js';
import { publishLeadEvent } from '../lib/realtime.js';
import { renderTemplate } from '../lib/templateValidation.js';
import { fillPersonTags } from '../lib/personTags.js';
import multer from 'multer';
import { config } from '../config.js';
import { storage, newObjectKey, signedUrl, sniffMime } from '../lib/storage.js';
import { ingestWebhook } from '../services/webhooks.js';

export const leads = Router();

const LEAD_COLS = `l.id, l.page_id, l.psid, l.name, l.profile_pic_url, l.phone, l.email, l.notes, l.last_message_at, l.last_inbound_at,
  l.last_message_preview, l.unread_count, l.created_at, l.opted_out_at, p.name AS page_name, p.picture_url AS page_picture_url, p.link AS page_link,
  COALESCE((SELECT json_agg(json_build_object('id', lb.id, 'name', lb.name, 'color', lb.color) ORDER BY lb.name)
              FROM lead_labels ll JOIN labels lb ON lb.id=ll.label_id WHERE ll.lead_id=l.id), '[]') AS labels,
  (SELECT json_agg(json_build_object('id', u.id, 'name', u.name, 'avatar', u.avatar)) FROM employee_leads el JOIN users u ON u.id=el.user_id WHERE el.lead_id=l.id) AS assignees`;

function buildLeadQuery(req: any, params: unknown[]) {
  const a = req.actor!;
  let where = leadScope(a, params);
  const { page_id, label_id, search, unread } = req.query;
  if (page_id) { params.push(String(page_id)); where += ` AND l.page_id::text = $${params.length}`; }
  if (label_id) { params.push(String(label_id)); where += ` AND EXISTS (SELECT 1 FROM lead_labels x WHERE x.lead_id=l.id AND x.label_id::text=$${params.length})`; }
  if (unread === 'true') where += ' AND l.unread_count > 0';
  if (search) {
    const v = visibilityFor(a);
    // Employees without full-name access can only search by PSID, so search can't be used to unmask names.
    if (!v.fullName && !v.psid) where += ' AND false';
    else {
      params.push(`%${likeTerm(search)}%`);
      where += v.fullName ? ` AND (lower(l.name) LIKE $${params.length} OR l.psid LIKE $${params.length})` : ` AND l.psid LIKE $${params.length}`;
    }
  }
  return where;
}

/** The inbox is built on the lead list, so inbox-only employees may read it as well. */
function requireLeadsOrInbox(a: any) { if (!a.can('view_leads') && !a.can('view_inbox')) a.require('view_leads'); }

leads.get('/', async (req, res) => {
  const a = req.actor!;
  requireLeadsOrInbox(a);
  const { limit, offset } = pageQuery(req.query);
  const params: unknown[] = [];
  const where = buildLeadQuery(req, params);
  const total = (await one(`SELECT count(*)::int n FROM leads l WHERE ${where}`, params)).n;
  const rows = await q(`SELECT ${LEAD_COLS} FROM leads l JOIN pages p ON p.id=l.page_id WHERE ${where}
                        ORDER BY l.last_message_at DESC NULLS LAST, l.id LIMIT ${limit} OFFSET ${offset}`, params);
  const v = visibilityFor(a);
  res.json({ total, items: rows.map((r) => presentLead(r, v)) });
});

leads.get('/export', async (req, res) => {
  const a = req.actor!;
  a.require('export_leads');
  const params: unknown[] = [];
  const rows = await q(`SELECT ${LEAD_COLS} FROM leads l JOIN pages p ON p.id=l.page_id WHERE ${buildLeadQuery(req, params)} ORDER BY l.created_at`, params);
  const v = visibilityFor(a);
  const esc = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const lines = ['name,psid,page,labels,last_message_at'];
  for (const r of rows.map((x) => presentLead(x, v))) lines.push([r.name, r.psid, r.page_name, r.labels.map((l: any) => l.name).join('|'), r.last_message_at?.toISOString?.() ?? ''].map(esc).join(','));
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'lead.exported', metadata: { count: rows.length }, req });
  res.type('text/csv').attachment('leads.csv').send(lines.join('\n'));
});

/** Active employees who can be assigned leads (for employees holding assign_leads; admins use the team API). */
leads.get('/assignable-employees', async (req, res) => {
  const a = req.actor!;
  a.require('assign_leads');
  res.json(await q(`SELECT u.id, u.name, u.email, u.avatar, COALESCE((SELECT json_agg(ep.page_id) FROM employee_pages ep WHERE ep.user_id=u.id), '[]') AS page_ids
                      FROM users u WHERE u.tenant_id=$1 AND u.role='employee' AND u.status='active' ORDER BY u.name, u.email`, [a.tenantId]));
});

leads.get('/:id', async (req, res) => {
  const a = req.actor!;
  requireLeadsOrInbox(a);
  await assertLeadAccess(a, req.params.id);
  const lead = await one(`SELECT ${LEAD_COLS} FROM leads l JOIN pages p ON p.id=l.page_id WHERE l.id=$1`, [req.params.id]);
  res.json(presentLead(lead, visibilityFor(a)));
});

const MSG_COLS = `m.id, (m.mid IS NOT NULL) AS has_mid, m.direction, m.kind, m.body, m.attachments, m.status, m.tag, m.created_at, m.customer_reaction, m.page_reaction,
  CASE WHEN r.id IS NULL THEN NULL ELSE json_build_object('id', r.id, 'direction', r.direction, 'kind', r.kind, 'body', r.body) END AS reply_to`;
const MSG_FROM = `messages m LEFT JOIN messages r ON m.reply_to_mid IS NOT NULL AND r.page_id=m.page_id AND r.mid=m.reply_to_mid`;

/**
 * What the Inbox shows for one message. Photos and files sent from Page Hero are private files, so they get a fresh
 * signed link; the quoted message of a reply has the customer's name hidden like the message itself.
 */
export function presentMessage(m: any, leadName: string | null, fullName: boolean) {
  const out = { ...m };
  out.attachments = (m.attachments ?? []).map((x: any) => (x.key ? { type: x.type, name: x.name, url: signedUrl(x.key, 6 * 3600) } : x));
  if (!fullName) {
    out.body = hideNameIn(m.body, leadName);
    if (m.reply_to) out.reply_to = { ...m.reply_to, body: hideNameIn(m.reply_to.body, leadName) };
  }
  return out;
}

async function loadMessage(id: string) {
  return one(`SELECT ${MSG_COLS}, u.name AS sent_by FROM ${MSG_FROM} LEFT JOIN users u ON u.id=m.sent_by_user_id WHERE m.id=$1`, [id]);
}

leads.get('/:id/messages', async (req, res) => {
  const a = req.actor!;
  a.require('view_inbox');
  await assertLeadAccess(a, req.params.id);
  const v = visibilityFor(a);
  // Without history permission an employee only sees the latest inbound message they need to answer.
  const rows = v.history
    ? await q(`SELECT ${MSG_COLS}, u.name AS sent_by FROM ${MSG_FROM} LEFT JOIN users u ON u.id=m.sent_by_user_id WHERE m.lead_id=$1 ORDER BY m.created_at`, [req.params.id])
    : await q(`SELECT ${MSG_COLS} FROM ${MSG_FROM} WHERE m.lead_id=$1 AND m.direction='in' ORDER BY m.created_at DESC LIMIT 1`, [req.params.id]);
  // Without history, a quoted earlier message would show history they may not see.
  if (!v.history) for (const m of rows) m.reply_to = null;
  await backfillAttachments(req.params.id, rows);
  const lead = await one('SELECT l.last_inbound_at, l.name, p.status AS page_status FROM leads l JOIN pages p ON p.id=l.page_id WHERE l.id=$1', [req.params.id]);
  // Campaigns fill in {name}, so the message text can hold the full name an employee may not see.
  res.json({ messages: rows.map((m) => presentMessage(m, lead.name, v.fullName)), page_active: lead.page_status === 'active', window_open: !!lead.last_inbound_at && Date.now() - new Date(lead.last_inbound_at).getTime() < 24 * 3600 * 1000 });
});

leads.post('/:id/read', async (req, res) => {
  const a = req.actor!;
  a.require('view_inbox');
  await assertLeadAccess(a, req.params.id);
  await q('UPDATE leads SET unread_count=0 WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
  // Show the customer "Seen", as Messenger does. Best effort and after the response, so a Meta hiccup never blocks the Inbox.
  if (a.can('reply_conversations')) pageAction(req.params.id, 'mark_seen');
});

/** The customer sees "typing…" while someone writes a reply. The browser sends this at most every few seconds. */
leads.post('/:id/typing', async (req, res) => {
  const a = req.actor!;
  a.require('reply_conversations');
  await assertLeadAccess(a, req.params.id);
  const on = req.body?.on !== false;
  res.json({ ok: true });
  pageAction(req.params.id, on ? 'typing_on' : 'typing_off');
});

async function pageAction(leadId: string, action: 'typing_on' | 'typing_off' | 'mark_seen') {
  try {
    const l = await one(`SELECT l.psid, l.last_inbound_at, p.fb_page_id, p.access_token_encrypted, p.status FROM leads l JOIN pages p ON p.id=l.page_id WHERE l.id=$1`, [leadId]);
    // Sender actions follow the 24-hour rule like any other message.
    if (!l || l.status !== 'active' || !l.last_inbound_at || Date.now() - new Date(l.last_inbound_at).getTime() > 24 * 3600 * 1000) return;
    await meta.senderAction(l.fb_page_id, decryptSecret(l.access_token_encrypted), l.psid, action);
  } catch { /* best effort */ }
}

type Lead = any;
/** The checks every reply makes: Page connected, 24-hour window or a confirmed human agent reply within 7 days. */
async function replyContext(a: any, leadId: string, humanAgent?: boolean, replyTo?: string) {
  const lead: Lead = await one(`SELECT l.*, p.fb_page_id, p.access_token_encrypted, p.status AS page_status FROM leads l JOIN pages p ON p.id=l.page_id WHERE l.id=$1`, [leadId]);
  if (lead.page_status !== 'active') throw badRequest('This Page is disconnected. Reconnect it to reply.');
  const inWindow = lead.last_inbound_at && Date.now() - new Date(lead.last_inbound_at).getTime() < 24 * 3600 * 1000;
  const humanAgentWindow = lead.last_inbound_at && Date.now() - new Date(lead.last_inbound_at).getTime() < 7 * 24 * 3600 * 1000;
  let tag: 'HUMAN_AGENT' | undefined;
  if (!inWindow) {
    if (!humanAgentWindow) throw badRequest('This customer last wrote more than 7 days ago. Use an approved Utility template instead.');
    if (!humanAgent) throw badRequest('The 24-hour window has closed. Confirm this is a human agent reply to send with the HUMAN_AGENT tag.', { needs_human_agent: true });
    tag = 'HUMAN_AGENT';
  }
  let replyMid: string | undefined;
  if (replyTo) {
    // Only a message in this same chat, and only one Meta knows (it has a message id).
    const r = await one<{ mid: string | null }>('SELECT mid FROM messages WHERE id=$1 AND lead_id=$2', [replyTo, leadId]);
    if (!r) throw notFound('Message not found');
    if (!r.mid) throw badRequest('This message can’t be replied to');
    if (!visibilityFor(a).history) throw forbidden('You can only reply to the latest message');
    replyMid = r.mid;
  }
  return { lead, tag, replyMid, token: decryptSecret(lead.access_token_encrypted) };
}

/** Store a sent reply, log it, move the chat to the top and tell every open Inbox. */
async function recordReply(a: any, lead: Lead, m: { kind: string; body: string; mid: string; tag?: string; replyMid?: string; attachments?: unknown[] }) {
  const row = await tx(async (db) => {
    const r = await one(`INSERT INTO messages (tenant_id, lead_id, page_id, direction, kind, body, mid, tag, sent_by_user_id, reply_to_mid, attachments)
                         VALUES ($1,$2,$3,'out',$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [a.tenantId, lead.id, lead.page_id, m.kind, m.body, m.mid, m.tag ?? null, a.userId, m.replyMid ?? null, JSON.stringify(m.attachments ?? [])], db);
    await q(`UPDATE leads SET last_message_at=now(), last_message_preview=$2, unread_count=0 WHERE id=$1`, [lead.id, m.body.slice(0, 140)], db);
    await q(`INSERT INTO message_logs (tenant_id, page_id, lead_id, sent_by_user_id, kind, status, message_id) VALUES ($1,$2,$3,$4,'reply','sent',$5)`,
      [a.tenantId, lead.page_id, lead.id, a.userId, m.mid], db);
    return r;
  });
  const msg = presentMessage(await loadMessage(row.id), lead.name, true);
  // publishLeadEvent hides names per recipient; the quote is re-masked there too.
  publishLeadEvent(a.tenantId, lead.id, 'message', { message: msg }).catch(() => {});
  return presentMessage(await loadMessage(row.id), lead.name, visibilityFor(a).fullName);
}

async function logFailure(a: any, lead: Lead, e: unknown, tag?: string) {
  // Keep Meta's code and trace id, so a failure can be looked up later.
  const detail = e instanceof MetaApiError ? `${tag ? `[${tag}] ` : ''}${e.message}${e.code ? ` (code ${e.code}${e.subcode ? `/${e.subcode}` : ''})` : ''}${e.fbtraceId ? ` trace ${e.fbtraceId}` : ''}` : (e as Error).message;
  await q(`INSERT INTO message_logs (tenant_id, page_id, lead_id, sent_by_user_id, kind, status, error) VALUES ($1,$2,$3,$4,'reply','failed',$5)`,
    [a.tenantId, lead.page_id, lead.id, a.userId, detail]);
  return badRequest(e instanceof MetaApiError ? `Meta rejected the message: ${metaErrorHint(e, tag)}` : 'Message could not be sent');
}

/**
 * Inbox reply. Inside the 24h window this is a standard RESPONSE. Outside it, it may only be sent as a
 * HUMAN_AGENT-tagged reply typed by a person (the client must confirm) — never automated.
 */
leads.post('/:id/reply', async (req, res) => {
  const a = req.actor!;
  a.require('reply_conversations');
  await assertLeadAccess(a, req.params.id);
  const b = parse(z.object({ text: z.string().trim().min(1).max(2000), human_agent: z.boolean().optional(), reply_to: uuid.optional() }), req.body);
  const { lead, tag, replyMid, token } = await replyContext(a, req.params.id, b.human_agent, b.reply_to);
  let result;
  try {
    result = await meta.sendText(lead.fb_page_id, token, lead.psid, b.text, tag, replyMid);
  } catch (e) { throw await logFailure(a, lead, e, tag); }
  res.json(await recordReply(a, lead, { kind: 'text', body: b.text, mid: result.message_id, tag, replyMid }));
});

/** A photo (JPEG, PNG, WebP, GIF), video (MP4, MOV) or PDF sent from the Inbox. The file type is read from its bytes, never from the browser. */
const chatUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.storage.maxChatVideoBytes, files: 1 } });
leads.post('/:id/attachment', chatUpload.single('file'), async (req, res) => {
  const a = req.actor!;
  const leadId = String(req.params.id);
  a.require('reply_conversations');
  await assertLeadAccess(a, leadId);
  const f = req.file;
  if (!f) throw badRequest('Choose a photo or file');
  const mime = sniffMime(f.buffer);
  if (!mime) throw badRequest('Send a photo (JPEG, PNG, WebP, GIF), a video (MP4, MOV), a voice message or a PDF');
  if (!mime.startsWith('video/') && !mime.startsWith('audio/') && f.size > config.storage.maxReceiptBytes) throw badRequest('Photos and PDFs can be up to 5 MB');
  const b = parse(z.object({ human_agent: z.enum(['true', 'false']).optional(), reply_to: uuid.optional() }), req.body ?? {});
  const { lead, tag, replyMid, token } = await replyContext(a, leadId, b.human_agent === 'true', b.reply_to);
  const type = mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'file';
  const ext = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'application/pdf': '.pdf', 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'audio/wav': '.wav' }[mime] ?? '';
  const name = (f.originalname || `file${ext}`).replace(/[^\w.\- ]+/g, '_').slice(-80);
  let result;
  try {
    result = await meta.sendAttachment(lead.fb_page_id, token, lead.psid, { type, data: f.buffer, mime, name }, tag, replyMid);
  } catch (e) { throw await logFailure(a, lead, e, tag); }
  const key = newObjectKey(`chat/${a.tenantId}`, ext);
  await storage.put(key, f.buffer, mime);
  const body = type === 'image' ? '[Photo]' : type === 'video' ? '[Video]' : type === 'audio' ? '[Voice message]' : `[File] ${name}`;
  res.json(await recordReply(a, lead, { kind: 'attachment', body, mid: result.message_id, tag, replyMid, attachments: [{ type, key, name }] }));
});

/** The Page's emoji reaction on a message, like long-pressing a message in Messenger. emoji null removes it. */
leads.put('/:id/messages/:messageId/reaction', async (req, res) => {
  const a = req.actor!;
  a.require('reply_conversations');
  await assertLeadAccess(a, req.params.id);
  const b = parse(z.object({ emoji: z.string().max(16).regex(/\p{Extended_Pictographic}/u, 'Pick an emoji').nullable() }), req.body);
  const m = await one(`SELECT m.id, m.mid, m.direction FROM messages m WHERE m.id::text=$1 AND m.lead_id=$2`, [req.params.messageId, req.params.id]);
  if (!m) throw notFound('Message not found');
  if (!m.mid) throw badRequest('This message can’t take a reaction');
  if (!visibilityFor(a).history) {
    const last = await one(`SELECT id FROM messages WHERE lead_id=$1 AND direction='in' ORDER BY created_at DESC LIMIT 1`, [req.params.id]);
    if (last?.id !== m.id) throw forbidden('You can only react to the latest message');
  }
  const lead = await one(`SELECT l.id, l.psid, l.name, p.fb_page_id, p.access_token_encrypted, p.status FROM leads l JOIN pages p ON p.id=l.page_id WHERE l.id=$1`, [req.params.id]);
  if (lead.status !== 'active') throw badRequest('This Page is disconnected. Reconnect it to react.');
  try {
    await meta.react(lead.fb_page_id, decryptSecret(lead.access_token_encrypted), lead.psid, m.mid, b.emoji);
  } catch (e) {
    throw badRequest(e instanceof MetaApiError ? `Meta rejected the reaction: ${metaErrorHint(e)}` : 'Reaction could not be sent');
  }
  await q('UPDATE messages SET page_reaction=$2, page_reaction_by=$3 WHERE id=$1', [m.id, b.emoji, b.emoji ? a.userId : null]);
  const payload = { id: m.id, page_reaction: b.emoji };
  publishLeadEvent(a.tenantId, lead.id, 'reaction', { reaction: payload }).catch(() => {});
  res.json(payload);
});

/** Simulator only: the customer reacts to a message, through the real message_reactions webhook path. */
leads.post('/:id/simulate-reaction', async (req, res) => {
  if (config.meta.mode !== 'mock') throw forbidden('Only available in simulator mode');
  const a = req.actor!;
  a.require('view_inbox');
  await assertLeadAccess(a, req.params.id);
  const b = parse(z.object({ message_id: uuid, emoji: z.string().max(16).nullable() }), req.body);
  const m = await one(`SELECT m.mid, l.psid, p.fb_page_id FROM messages m JOIN leads l ON l.id=m.lead_id JOIN pages p ON p.id=l.page_id WHERE m.id=$1 AND m.lead_id=$2`, [b.message_id, req.params.id]);
  if (!m?.mid) throw notFound('Message not found');
  const reaction = b.emoji ? { mid: m.mid, action: 'react', emoji: b.emoji, reaction: ({ '❤️': 'love', '😆': 'smile', '😮': 'wow', '😢': 'sad', '😠': 'angry', '👍': 'like' } as Record<string, string>)[b.emoji] ?? 'other' }
    : { mid: m.mid, action: 'unreact' };
  const r = await ingestWebhook({ object: 'page', entry: [{ id: m.fb_page_id, time: Date.now(), messaging: [{ sender: { id: m.psid }, recipient: { id: m.fb_page_id }, timestamp: Date.now(), reaction }] }] });
  res.json(r);
});

/** Single-recipient Utility template send (Inbox → pick lead → send template → logged). */
leads.post('/:id/send-template', async (req, res) => {
  const a = req.actor!;
  a.require('send_individual');
  await assertLeadAccess(a, req.params.id);
  const b = parse(z.object({ template_id: uuid, values: z.array(z.string().max(300)).max(20) }), req.body);
  const lead = await one(`SELECT l.*, p.fb_page_id, p.access_token_encrypted, p.status AS page_status FROM leads l JOIN pages p ON p.id=l.page_id WHERE l.id=$1`, [req.params.id]);
  const t = await one(`SELECT * FROM templates WHERE id=$1 AND tenant_id=$2`, [b.template_id, a.tenantId]);
  if (!t) throw notFound('Template not found');
  if (t.meta_status !== 'approved') throw badRequest('Template is not approved yet');
  // {name}, {first_name} and {last_name} stand for the customer's name, for people who may not see it themselves.
  const values = b.values.slice(0, t.variables_count).map((v) => fillPersonTags(v.trim(), lead.name));
  if (values.length < t.variables_count || values.some((v) => !v)) throw badRequest(t.variables_count === 1 ? 'Fill in the template value' : `Fill in all ${t.variables_count} template values`);
  if (lead.page_status !== 'active') throw badRequest('Page is disconnected');
  await assertCanSend(a, 1);
  const used = await one(`UPDATE tenants SET messages_used=messages_used+1 WHERE id=$1 AND messages_used < message_quota + bonus_message_quota RETURNING id`, [a.tenantId]);
  if (!used) throw badRequest('Message quota exhausted');
  try {
    const r = await meta.sendUtilityTemplate(lead.fb_page_id, decryptSecret(lead.access_token_encrypted), lead.psid, { name: t.name, language: t.language, values });
    const body = renderTemplate(t.body_text, values);
    const m = await one(`INSERT INTO messages (tenant_id, lead_id, page_id, direction, kind, body, mid, sent_by_user_id) VALUES ($1,$2,$3,'out','template',$4,$5,$6) RETURNING *`,
      [a.tenantId, lead.id, lead.page_id, body, r.message_id, a.userId]);
    await q(`INSERT INTO message_logs (tenant_id, page_id, lead_id, template_id, sent_by_user_id, status, message_id) VALUES ($1,$2,$3,$4,$5,'sent',$6)`,
      [a.tenantId, lead.page_id, lead.id, t.id, a.userId, r.message_id]);
    await q(`UPDATE leads SET last_message_at=now(), last_message_preview=$2 WHERE id=$1`, [lead.id, body.slice(0, 140)]);
    publishLeadEvent(a.tenantId, lead.id, 'message', { message: { ...m, sent_by: a.name } }).catch(() => {});
    res.json(m);
  } catch (e) {
    await q('UPDATE tenants SET messages_used=GREATEST(messages_used-1,0) WHERE id=$1', [a.tenantId]);
    await q(`INSERT INTO message_logs (tenant_id, page_id, lead_id, template_id, sent_by_user_id, status, error) VALUES ($1,$2,$3,$4,$5,'failed',$6)`,
      [a.tenantId, lead.page_id, lead.id, t.id, a.userId, (e as Error).message]);
    throw badRequest(`Send failed: ${(e as Error).message}`);
  }
});

leads.put('/:id/labels', async (req, res) => {
  const a = req.actor!;
  a.require('manage_labels');
  await assertLeadAccess(a, req.params.id);
  const b = parse(z.object({ label_ids: z.array(uuid).max(50) }), req.body);
  const valid = await q('SELECT id FROM labels WHERE tenant_id=$1 AND id = ANY($2::uuid[])', [a.tenantId, b.label_ids]);
  if (valid.length !== b.label_ids.length) throw notFound('Label not found');
  await tx(async (db) => {
    await q('DELETE FROM lead_labels WHERE lead_id=$1', [req.params.id], db);
    for (const l of valid) await q('INSERT INTO lead_labels (lead_id, label_id) VALUES ($1,$2)', [req.params.id, l.id], db);
  });
  res.json({ ok: true });
});

leads.put('/:id/notes', async (req, res) => {
  const a = req.actor!;
  a.require('add_notes');
  await assertLeadAccess(a, req.params.id);
  const b = parse(z.object({ notes: z.string().max(5000) }), req.body);
  await q('UPDATE leads SET notes=$2 WHERE id=$1', [req.params.id, b.notes]);
  res.json({ ok: true });
});

/** Assign a lead to employees (who must have access to its Page). */
leads.put('/:id/assignees', async (req, res) => {
  const a = req.actor!;
  a.require('assign_leads');
  await assertLeadAccess(a, req.params.id);
  const b = parse(z.object({ user_ids: z.array(uuid).max(50) }), req.body);
  const lead = await one('SELECT page_id FROM leads WHERE id=$1', [req.params.id]);
  const users = await q(`SELECT u.id FROM users u WHERE u.tenant_id=$1 AND u.role='employee' AND u.id = ANY($2::uuid[])`, [a.tenantId, b.user_ids]);
  if (users.length !== b.user_ids.length) throw notFound('Employee not found');
  // Only the workspace admin may widen Page access by assigning; employees can assign within existing access.
  if (a.role === 'employee' && b.user_ids.length) {
    const withPage = await q('SELECT user_id FROM employee_pages WHERE page_id=$1 AND user_id = ANY($2::uuid[])', [lead.page_id, b.user_ids]);
    if (withPage.length !== new Set(b.user_ids).size) throw forbidden('You can only assign this lead to employees who already have its Page');
  }
  await tx(async (db) => {
    await q('DELETE FROM employee_leads WHERE lead_id=$1', [req.params.id], db);
    for (const u of users) {
      await q('INSERT INTO employee_leads (user_id, lead_id) VALUES ($1,$2)', [u.id, req.params.id], db);
      await q('INSERT INTO employee_pages (user_id, page_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [u.id, lead.page_id], db);
    }
  });
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'lead.assigned', resourceType: 'lead', resourceId: req.params.id, metadata: { user_ids: b.user_ids }, req });
  res.json({ ok: true });
});

// ───── Labels ─────
export const labels = Router();
labels.get('/', async (req, res) => {
  const a = req.actor!;
  const params: unknown[] = [];
  const scope = leadScope(a, params);
  params.push(a.tenantId);
  const rows = await q(`SELECT lb.*, (SELECT count(*)::int FROM lead_labels ll JOIN leads l ON l.id=ll.lead_id WHERE ll.label_id=lb.id AND ${scope}) AS lead_count
                          FROM labels lb WHERE lb.tenant_id=$${params.length} ORDER BY lb.name`, params);
  res.json(rows);
});
const labelBody = z.object({ name: z.string().trim().min(1).max(40), color: z.string().regex(/^#[0-9a-fA-F]{6}$/) });
labels.post('/', async (req, res) => {
  const a = req.actor!; a.require('manage_labels');
  const b = parse(labelBody, req.body);
  const r = await one(`INSERT INTO labels (tenant_id, name, color) VALUES ($1,$2,$3) ON CONFLICT (tenant_id, name) DO NOTHING RETURNING *`, [a.tenantId, b.name, b.color]);
  if (!r) throw badRequest('A label with that name already exists');
  res.status(201).json(r);
});
labels.put('/:id', async (req, res) => {
  const a = req.actor!; a.require('manage_labels');
  const b = parse(labelBody, req.body);
  const r = await one(`UPDATE labels SET name=$3, color=$4 WHERE id::text=$1 AND tenant_id=$2 RETURNING *`, [req.params.id, a.tenantId, b.name, b.color])
    .catch((e) => { throw e.code === '23505' ? badRequest('A label with that name already exists') : e; });
  if (!r) throw notFound();
  res.json(r);
});
labels.delete('/:id', async (req, res) => {
  const a = req.actor!; a.require('manage_labels');
  // A waiting campaign would lose this label from its audience and could go to people it wasn't meant for.
  const used = await one(`SELECT c.name FROM campaigns c JOIN campaign_audience_labels al ON al.campaign_id=c.id
                           WHERE al.label_id::text=$1 AND c.tenant_id=$2 AND (c.status IN ('scheduled','pending_approval') OR (c.status='paused' AND c.started_at IS NULL)) LIMIT 1`, [req.params.id, a.tenantId]);
  if (used) throw badRequest(`The campaign “${used.name}” is waiting to send and uses this label. Cancel the campaign first.`);
  const r = await one(`DELETE FROM labels WHERE id::text=$1 AND tenant_id=$2 RETURNING id`, [req.params.id, a.tenantId]);
  if (!r) throw notFound();
  res.json({ ok: true });
});

// ───── Canned replies ─────
export const canned = Router();
canned.get('/', async (req, res) => res.json(await q('SELECT * FROM canned_replies WHERE tenant_id=$1 ORDER BY title', [req.actor!.tenantId])));
canned.post('/', async (req, res) => {
  const a = req.actor!; a.require('reply_conversations');
  const b = parse(z.object({ title: z.string().trim().min(1).max(60), body: z.string().trim().min(1).max(2000) }), req.body);
  res.status(201).json(await one('INSERT INTO canned_replies (tenant_id, title, body) VALUES ($1,$2,$3) RETURNING *', [a.tenantId, b.title, b.body]));
});
canned.delete('/:id', async (req, res) => {
  const a = req.actor!; a.require('reply_conversations');
  await q('DELETE FROM canned_replies WHERE id::text=$1 AND tenant_id=$2', [req.params.id, a.tenantId]);
  res.json({ ok: true });
});

export { assertPageAccess };

/**
 * Messages received before Page Hero stored attachment links show only a label like "[attachment]".
 * Ask Meta for their links once, by message id, and keep them (a few per request so the Inbox stays fast).
 */
async function backfillAttachments(leadId: string, rows: any[]) {
  const missing = rows.filter((m) => m.kind === 'attachment' && m.direction === 'in' && !(m.attachments?.length)).slice(-5);
  if (!missing.length) return;
  const page = await one(`SELECT p.access_token_encrypted, p.status FROM leads l JOIN pages p ON p.id=l.page_id WHERE l.id=$1`, [leadId]);
  if (!page || page.status !== 'active') return;
  const token = decryptSecret(page.access_token_encrypted);
  for (const m of missing) {
    const full = await one<{ mid: string | null }>('SELECT mid FROM messages WHERE id=$1', [m.id]);
    if (!full?.mid) continue;
    try {
      const list = (await meta.getMessageAttachments(full.mid, token)).filter((x) => /^https:\/\//.test(x.url)).slice(0, 10);
      if (!list.length) continue;
      const names: Record<string, string> = { image: 'Photo', sticker: 'Sticker', video: 'Video', audio: 'Voice message', file: 'File' };
      const label = m.body === '[attachment]' ? `[${[...new Set(list.map((x) => names[x.type] ?? 'Attachment'))].join(', ')}]` : m.body;
      await q('UPDATE messages SET attachments=$2, body=$3 WHERE id=$1', [m.id, JSON.stringify(list), label]);
      m.attachments = list; m.body = label;
    } catch { /* best effort: the label stays */ }
  }
}
