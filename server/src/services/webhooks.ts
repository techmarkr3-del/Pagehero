import crypto from 'node:crypto';
import { STOP } from '../lib/optOut.js';
import { q, one } from '../db.js';
import { config } from '../config.js';
import { decryptSecret, safeEqual, sha256 } from '../lib/crypto.js';
import { meta } from '../meta/client.js';
import { publishLeadEvent, publishTenantEvent } from '../lib/realtime.js';
import { notify } from '../lib/notify.js';

export function verifySignature(rawBody: Buffer, header: string | undefined): boolean {
  if (config.meta.mode === 'mock' && !config.meta.appSecret) return true;
  if (!header?.startsWith('sha256=')) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', config.meta.appSecret).update(rawBody).digest('hex');
  return safeEqual(expected, header);
}

/** Idempotent: each messaging event is keyed (mid / watermark / template event) and processed once. */
export async function ingestWebhook(body: any): Promise<{ processed: number; duplicates: number }> {
  let processed = 0, duplicates = 0;
  if (body?.object !== 'page') return { processed, duplicates };
  for (const entry of body.entry ?? []) {
    for (const ev of entry.messaging ?? []) {
      const key = eventKey(entry.id, ev);
      const ins = await one(`INSERT INTO webhook_events (event_key, object, payload) VALUES ($1,'page',$2) ON CONFLICT (event_key) DO NOTHING RETURNING id`,
        [key, JSON.stringify(ev)]);
      if (!ins) { duplicates++; continue; }
      try {
        await handleMessaging(entry.id, ev);
        await q('UPDATE webhook_events SET processed_at=now() WHERE id=$1', [ins.id]);
        processed++;
      } catch (e) {
        await q('UPDATE webhook_events SET error=$2 WHERE id=$1', [ins.id, (e as Error).message]);
      }
    }
    for (const ch of entry.changes ?? []) {
      if (ch.field !== 'message_template_status_update') continue;
      const v = ch.value ?? {};
      // Meta's Messenger docs don't show this payload; this follows the WhatsApp shape and tolerates `status`.
      const event = String(v.event ?? v.status ?? '');
      const key = sha256(`tmpl:${v.message_template_id}:${event}:${entry.time ?? ''}`);
      const ins = await one(`INSERT INTO webhook_events (event_key, object, payload) VALUES ($1,'page',$2) ON CONFLICT (event_key) DO NOTHING RETURNING id`, [key, JSON.stringify(ch)]);
      if (!ins) { duplicates++; continue; }
      await applyTemplateStatus(String(v.message_template_id), event, v.reason);
      await q('UPDATE webhook_events SET processed_at=now() WHERE id=$1', [ins.id]);
      processed++;
    }
  }
  return { processed, duplicates };
}

function eventKey(pageId: string, ev: any) {
  if (ev.message?.mid) return `msg:${ev.message.mid}`;
  if (ev.postback) return `pb:${ev.postback.mid ?? sha256(JSON.stringify(ev))}`;
  if (ev.read) return `read:${pageId}:${ev.sender?.id}:${ev.read.watermark}`;
  if (ev.reaction) return `rx:${pageId}:${ev.sender?.id}:${ev.reaction.mid}:${ev.reaction.action}:${ev.reaction.emoji ?? ''}:${ev.timestamp ?? ''}`;
  if (ev.delivery) return `dlv:${pageId}:${sha256(JSON.stringify(ev.delivery))}`;
  return `evt:${sha256(JSON.stringify(ev))}`;
}

export async function applyTemplateStatus(metaTemplateId: string, event: string, reason?: string) {
  const status = ({ APPROVED: 'approved', REJECTED: 'rejected', PENDING: 'pending', DISABLED: 'rejected', PAUSED: 'rejected' } as Record<string, string>)[event.toUpperCase()];
  if (!status) return;
  const rows = await q(`UPDATE templates SET meta_status=$2, rejection_reason=$3 WHERE meta_template_id=$1 RETURNING tenant_id, id, name, language, variant_group, COALESCE(title, name) AS title`,
    [metaTemplateId, status, status === 'rejected' ? reason ?? 'Rejected by Meta' : null]);
  for (const t of rows) {
    // Each Page and each compared message has its own copy, so say it once for them all.
    const said = await one(`SELECT 1 FROM templates WHERE tenant_id=$1 AND (name=$2 AND language=$3 OR variant_group=$6) AND meta_status=$4 AND id<>$5`, [t.tenant_id, t.name, t.language, status, t.id, t.variant_group]);
    if (!said) await notify(t.tenant_id, { kind: 'template_status', title: `Template “${t.title}” ${status}`, body: reason ?? '', link: '/library' });
    publishTenantEvent(t.tenant_id, 'template', { id: t.id, status }).catch(() => {});
  }
}

async function handleMessaging(fbPageId: string, ev: any) {
  const isEcho = !!ev.message?.is_echo;
  const psid: string = isEcho ? ev.recipient?.id : ev.sender?.id;
  if (!psid) return;
  // The same Facebook Page may be connected in several workspaces: fan out to each active one.
  const pages = await q(`SELECT * FROM pages WHERE fb_page_id=$1 AND status='active'`, [fbPageId]);
  for (const page of pages) {
    if (ev.read) {
      await q(`UPDATE messages SET status='read' WHERE page_id=$1 AND direction='out' AND status<>'read'
                 AND lead_id IN (SELECT id FROM leads WHERE page_id=$1 AND psid=$2) AND created_at <= to_timestamp($3/1000.0)`,
        [page.id, psid, ev.read.watermark]);
      continue;
    }
    if (ev.delivery) {
      if (ev.delivery.mids?.length) await q(`UPDATE messages SET status='delivered' WHERE page_id=$1 AND mid = ANY($2) AND status='sent'`, [page.id, ev.delivery.mids]);
      continue;
    }
    if (ev.reaction) {
      // The customer added, changed or removed an emoji reaction on a message (message_reactions field).
      const r = ev.reaction;
      const emoji = r.action === 'unreact' ? null : reactionEmoji(r);
      if (!r.mid) continue;
      const m = await one(`UPDATE messages SET customer_reaction=$3 WHERE page_id=$1 AND mid=$2 RETURNING id, lead_id`, [page.id, String(r.mid), emoji]);
      if (m) await publishLeadEvent(page.tenant_id, m.lead_id, 'reaction', { reaction: { id: m.id, customer_reaction: emoji } });
      continue;
    }
    const text: string = ev.message?.text ?? (ev.postback ? `▶ ${ev.postback.title ?? ev.postback.payload}` : ev.message?.attachments ? attachmentLabel(ev.message) : '');
    const kind = ev.postback ? 'postback' : ev.message?.attachments && !ev.message?.text ? 'attachment' : 'text';
    const at = new Date(ev.timestamp ?? Date.now());
    const attachments = attachmentList(ev.message);

    let lead = await one('SELECT * FROM leads WHERE page_id=$1 AND psid=$2', [page.id, psid]);
    if (!lead) {
      let profile: { name: string; profile_pic?: string } = { name: '' };
      try { profile = await meta.getUserProfile(psid, decryptSecret(page.access_token_encrypted)); } catch { /* profile is best-effort */ }
      lead = await one(`INSERT INTO leads (tenant_id, page_id, psid, name, profile_pic_url) VALUES ($1,$2,$3,$4,$5)
                        ON CONFLICT (page_id, psid) DO UPDATE SET psid=EXCLUDED.psid RETURNING *`,
        [page.tenant_id, page.id, psid, ev.__name ?? profile.name, profile.profile_pic ?? null]);
    }
    const replyMid = typeof ev.message?.reply_to?.mid === 'string' ? ev.message.reply_to.mid : null;
    const ins = await one(`INSERT INTO messages (tenant_id, lead_id, page_id, direction, kind, body, mid, created_at, attachments, reply_to_mid)
                           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING id`,
      [page.tenant_id, lead.id, page.id, isEcho ? 'out' : 'in', kind, text, ev.message?.mid ?? ev.postback?.mid ?? null, at, JSON.stringify(attachments), replyMid]);
    if (!ins) continue;
    // Read back with the quoted message, so a reply shows what it answers.
    const msg = await one(`SELECT m.*, CASE WHEN r.id IS NULL THEN NULL ELSE json_build_object('id', r.id, 'direction', r.direction, 'kind', r.kind, 'body', r.body) END AS reply_to
                             FROM messages m LEFT JOIN messages r ON m.reply_to_mid IS NOT NULL AND r.page_id=m.page_id AND r.mid=m.reply_to_mid WHERE m.id=$1`, [ins.id]);
    if (isEcho) {
      await q(`UPDATE leads SET last_message_at=$2, last_message_preview=$3 WHERE id=$1`, [lead.id, at, text.slice(0, 140)]);
    } else {
      await q(`UPDATE leads SET last_message_at=$2, last_inbound_at=$2, last_message_preview=$3, unread_count=unread_count+1 WHERE id=$1`,
        [lead.id, at, text.slice(0, 140)]);
    }
    if (!isEcho && kind === 'text') await noteOptOut(page.tenant_id, lead.id, text, at);
    await publishLeadEvent(page.tenant_id, lead.id, 'message', { message: msg });
  }
}

const START = /^\s*(start|unstop|subscribe)\s*[.!]*\s*$/i;

/** STOP takes the customer out of all campaigns and labels them "Opted out", so the team sees it. START undoes both. */
async function noteOptOut(tenantId: string, leadId: string, text: string, at: Date) {
  if (STOP.test(text)) {
    await q('UPDATE leads SET opted_out_at=$2 WHERE id=$1', [leadId, at]);
    await q(`INSERT INTO labels (tenant_id, name, color) SELECT $1,'Opted out','#64748b'
              WHERE NOT EXISTS (SELECT 1 FROM labels WHERE tenant_id=$1 AND lower(name)='opted out') ON CONFLICT DO NOTHING`, [tenantId]);
    await q(`INSERT INTO lead_labels (lead_id, label_id) SELECT $2, id FROM labels WHERE tenant_id=$1 AND lower(name)='opted out' ON CONFLICT DO NOTHING`, [tenantId, leadId]);
  } else if (START.test(text)) {
    const was = await one('UPDATE leads SET opted_out_at=NULL WHERE id=$1 AND opted_out_at IS NOT NULL RETURNING id', [leadId]);
    if (was) await q(`DELETE FROM lead_labels WHERE lead_id=$2 AND label_id IN (SELECT id FROM labels WHERE tenant_id=$1 AND lower(name)='opted out')`, [tenantId, leadId]);
  }
}

/** Meta sends the emoji itself, plus a name for the six classic reactions. */
const REACTION_NAMES: Record<string, string> = { love: '❤️', smile: '😆', wow: '😮', sad: '😢', angry: '😠', like: '👍', dislike: '👎' };
export function reactionEmoji(r: any): string | null {
  const e = typeof r?.emoji === 'string' && r.emoji.length <= 16 && /\p{Extended_Pictographic}/u.test(r.emoji) ? r.emoji : null;
  return e ?? REACTION_NAMES[String(r?.reaction)] ?? null;
}

/** Attachments worth showing in the Inbox: type plus an https link from Meta's CDN. Anything else is dropped. */
export function attachmentList(message: any): { type: string; url: string }[] {
  const out: { type: string; url: string }[] = [];
  for (const x of message?.attachments ?? []) {
    const url = x?.payload?.url;
    if (typeof url !== 'string' || url.length > 2000) continue;
    try { if (new URL(url).protocol !== 'https:') continue; } catch { continue; }
    const type = message?.sticker_id ? 'sticker' : ['image', 'video', 'audio', 'file'].includes(x?.type) ? x.type : 'file';
    out.push({ type, url });
  }
  return out.slice(0, 10);
}

/** A readable text stand-in for a Messenger attachment, used in previews, search and exports. */
export function attachmentLabel(message: any): string {
  if (message?.sticker_id) return String(message.sticker_id) === '369239263222822' ? '👍' : '[Sticker]';
  const names: Record<string, string> = { image: 'Photo', video: 'Video', audio: 'Voice message', file: 'File', location: 'Location' };
  const kinds = (message?.attachments ?? []).map((x: any) => names[x?.type] ?? 'Attachment');
  const uniq = [...new Set(kinds)];
  return uniq.length ? `[${uniq.join(', ')}${kinds.length > 1 ? ` ×${kinds.length}` : ''}]` : '[Attachment]';
}
