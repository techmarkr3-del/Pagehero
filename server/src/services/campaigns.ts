import { q, one, tx, pool, type Queryable } from '../db.js';
import { leadScope, type Actor } from '../lib/actor.js';
import { enqueue, enqueueMany } from '../lib/queue.js';
import { config } from '../config.js';
import { decryptSecret } from '../lib/crypto.js';
import { meta, MetaApiError } from '../meta/client.js';
import { renderTemplate } from '../lib/templateValidation.js';
import { STOP } from '../lib/optOut.js';
import { fillPersonTags } from '../lib/personTags.js';
import { publishLeadEvent, publishTenantEvent } from '../lib/realtime.js';
import { notify } from '../lib/notify.js';
import { loadActor } from '../lib/actor.js';
import { assertCanSend } from '../lib/quota.js';

export interface AudienceSpec { pageIds: string[]; includeLabelIds: string[]; excludeLabelIds: string[] }

/** Customers who wrote STOP or carry the "Opted out" label. No campaign reaches them. `l` is the lead. */
export const OPTED_OUT = `(l.opted_out_at IS NOT NULL OR EXISTS (SELECT 1 FROM lead_labels oll JOIN labels olb ON olb.id=oll.label_id WHERE oll.lead_id=l.id AND lower(olb.name)='opted out'))`;

/** Audience = leads on chosen Pages (within the actor's scope) who didn't opt out, narrowed by include labels, minus exclude labels. */
export function audienceSql(actor: Actor, a: AudienceSpec, params: unknown[]) {
  let sql = `SELECT l.id, l.page_id FROM leads l JOIN pages p ON p.id=l.page_id AND p.status='active' WHERE ${leadScope(actor, params)} AND NOT ${OPTED_OUT}`;
  params.push(a.pageIds); sql += ` AND l.page_id = ANY($${params.length}::uuid[])`;
  if (a.includeLabelIds.length) {
    params.push(a.includeLabelIds);
    sql += ` AND EXISTS (SELECT 1 FROM lead_labels ll WHERE ll.lead_id=l.id AND ll.label_id = ANY($${params.length}::uuid[]))`;
  }
  if (a.excludeLabelIds.length) {
    params.push(a.excludeLabelIds);
    sql += ` AND NOT EXISTS (SELECT 1 FROM lead_labels ll WHERE ll.lead_id=l.id AND ll.label_id = ANY($${params.length}::uuid[]))`;
  }
  return sql;
}

export async function audienceCount(actor: Actor, a: AudienceSpec, db: Queryable = pool) {
  const params: unknown[] = [];
  const r = await one(`SELECT count(*)::int n FROM (${audienceSql(actor, a, params)}) x`, params, db);
  return r.n as number;
}

export async function audienceOf(campaignId: string, db: Queryable = pool): Promise<AudienceSpec> {
  const pages = await q('SELECT page_id FROM campaign_pages WHERE campaign_id=$1', [campaignId], db);
  const labels = await q('SELECT label_id, mode FROM campaign_audience_labels WHERE campaign_id=$1', [campaignId], db);
  return {
    pageIds: pages.map((p) => p.page_id),
    includeLabelIds: labels.filter((l) => l.mode === 'include').map((l) => l.label_id),
    excludeLabelIds: labels.filter((l) => l.mode === 'exclude').map((l) => l.label_id),
  };
}

/**
 * Materialise recipients and enqueue one paced job per recipient. Audience is resolved with the
 * creator's scope at launch time so scheduled campaigns never reach leads the creator can't see.
 */
export async function launchCampaign(campaignId: string) {
  const c = await one('SELECT * FROM campaigns WHERE id=$1', [campaignId]);
  if (!c || c.status !== 'scheduled') return;
  const t = await one('SELECT status FROM tenants WHERE id=$1', [c.tenant_id]);
  if (t.status !== 'active') { await q(`UPDATE campaigns SET status='failed' WHERE id=$1`, [campaignId]); return; }
  const creator = c.created_by ? await loadActor(c.created_by) : null;
  if (!creator) { await q(`UPDATE campaigns SET status='failed' WHERE id=$1`, [campaignId]); return; }
  try {
    const started = await tx(async (db) => {
      // Only one start wins, and a pause or cancel that got in first is respected.
      if (!(await one(`SELECT 1 FROM campaigns WHERE id=$1 AND status='scheduled' FOR UPDATE`, [campaignId], db))) return false;
      const a = await audienceOf(campaignId, db);
      // A label deleted since would widen the audience, up to everyone. Better to send nothing.
      if (a.includeLabelIds.length + a.excludeLabelIds.length < (c.audience_labels ?? 0)) throw new Error('A label it uses was deleted, so nothing was sent. Create it again with the right audience.');
      const params: unknown[] = [];
      const ids = await q(audienceSql(creator, a, params), params, db);
      await assertCanSend(creator, ids.length, { campaign: true, campaignId }, db);
      await q(`INSERT INTO campaign_recipients (campaign_id, lead_id, page_id)
               SELECT $1, x.lead, x.page FROM unnest($2::uuid[], $3::uuid[]) AS x(lead, page) ON CONFLICT DO NOTHING`,
        [campaignId, ids.map((r) => r.id), ids.map((r) => r.page_id)], db);
      await shareOutMessages(campaignId, c.template_id, db);
      const recips = await q(`SELECT id FROM campaign_recipients WHERE campaign_id=$1 AND status='queued' ORDER BY id`, [campaignId], db);
      await q(`UPDATE campaigns SET status='sending', started_at=COALESCE(started_at, now()), total_recipients=$2 WHERE id=$1`, [campaignId, recips.length], db);
      // Steady pacing: spread sends at SEND_RATE_PER_SECOND so we stay well under Meta rate limits.
      const start = Date.now();
      await enqueueMany('send_campaign_message', c.tenant_id, recips.map((r) => ({ recipientId: r.id })),
        recips.map((_, i) => new Date(start + Math.floor((i / config.sendRatePerSecond) * 1000))), db);
      return true;
    });
    if (!started) return;
  } catch (e: any) {
    await q(`UPDATE campaigns SET status='failed' WHERE id=$1`, [campaignId]);
    await notify(c.tenant_id, { userId: c.created_by, kind: 'campaign_failed', title: `Campaign “${c.name}” could not start`, body: e.message, link: '/campaigns' });
    return;
  }
  await finishIfDone(campaignId);
  publishTenantEvent(c.tenant_id, 'campaign', { id: campaignId }, 'view_campaign_results').catch(() => {});
}

/** With two or more messages to compare, deals them out at random and in equal shares, using each Page's own approved copies. */
async function shareOutMessages(campaignId: string, templateId: string, db: Queryable) {
  const t = await one('SELECT variant_group FROM templates WHERE id=$1', [templateId], db);
  if (!t?.variant_group) return;
  await q(`UPDATE campaign_recipients cr SET template_id=x.template_id, variant=x.variant
             FROM (SELECT r.id, v.id AS template_id, v.variant
                     FROM (SELECT id, page_id, row_number() OVER (ORDER BY page_id, random()) AS n FROM campaign_recipients WHERE campaign_id=$1 AND status='queued') r
                     JOIN (SELECT id, page_id, variant, row_number() OVER (PARTITION BY page_id ORDER BY variant) AS k, count(*) OVER (PARTITION BY page_id) AS of
                             FROM templates WHERE variant_group=$2 AND meta_status='approved' AND NOT variant_off) v
                       ON v.page_id=r.page_id AND v.k = (r.n - 1) % v.of + 1) x
            WHERE cr.id=x.id`, [campaignId, t.variant_group], db);
}

/** A reply within this many days of the message counts for it. */
const REPLY_DAYS = 7;

/** How each message did in a campaign: sent, and how many customers wrote back. Asking to stop is not a reply. */
export async function messageResults(campaignId: string, templateId: string) {
  const t = await one('SELECT variant_group FROM templates WHERE id=$1', [templateId]);
  if (!t?.variant_group) return null;
  const rows = await q(`SELECT cr.variant, count(*) FILTER (WHERE cr.status='sent')::int AS sent, count(*) FILTER (WHERE cr.status='queued')::int AS queued,
                               count(*) FILTER (WHERE cr.status='sent' AND EXISTS (SELECT 1 FROM messages m WHERE m.lead_id=cr.lead_id AND m.direction='in'
                                 AND m.created_at > cr.sent_at AND m.created_at < cr.sent_at + make_interval(days => ${REPLY_DAYS}) AND m.body !~* $2))::int AS replied
                          FROM campaign_recipients cr WHERE cr.campaign_id=$1 AND cr.variant IS NOT NULL GROUP BY cr.variant`, [campaignId, STOP.source]);
  const texts = await q(`SELECT DISTINCT ON (variant) variant, body_text, variables_count, variable_tags, example_values, variant_off FROM templates WHERE variant_group=$1 ORDER BY variant, created_at`, [t.variant_group]);
  return texts.map((x) => ({ ...x, sent: 0, replied: 0, queued: 0, ...rows.find((r) => r.variant === x.variant) }));
}

/** Uses only one message from now on, in what is still waiting and in later campaigns. With null, all of them again in later ones. */
export async function useOnlyMessage(campaignId: string, templateId: string, variant: string | null) {
  await tx(async (db) => {
    const t = await one('SELECT variant_group FROM templates WHERE id=$1', [templateId], db);
    await q(`UPDATE templates SET variant_off = ($2::text IS NOT NULL AND variant <> $2) WHERE variant_group=$1`, [t.variant_group, variant], db);
    if (variant) await q(`UPDATE campaign_recipients cr SET template_id=v.id, variant=v.variant FROM templates v
                           WHERE cr.campaign_id=$1 AND cr.status='queued' AND v.variant_group=$2 AND v.variant=$3 AND v.page_id=cr.page_id AND v.meta_status='approved'`, [campaignId, t.variant_group, variant], db);
  });
}

const TRANSIENT = new Set([1, 2, 4, 17, 32, 613]);

export async function sendCampaignRecipient(recipientId: string) {
  const r = await one(`SELECT cr.*, c.tenant_id, c.status AS campaign_status, t.id AS template_id, t.variable_tags, ct.variant AS campaign_variant, c.variable_values, c.created_by, c.name AS campaign_name,
                              l.psid, l.name AS lead_name, ${OPTED_OUT} AS opted_out, p.fb_page_id, p.access_token_encrypted, p.status AS page_status,
                              t.meta_template_id, t.name AS template_name, t.language, t.body_text, t.meta_status, tn.status AS tenant_status
                         FROM campaign_recipients cr JOIN campaigns c ON c.id=cr.campaign_id JOIN leads l ON l.id=cr.lead_id
                         JOIN pages p ON p.id=cr.page_id JOIN templates ct ON ct.id=c.template_id JOIN templates t ON t.id=COALESCE(cr.template_id, c.template_id) JOIN tenants tn ON tn.id=c.tenant_id
                        WHERE cr.id=$1`, [recipientId]);
  if (!r || r.status !== 'queued') return;
  if (r.campaign_status === 'paused') return; // stays queued; resume re-enqueues
  if (r.campaign_status !== 'sending') { await q(`UPDATE campaign_recipients SET status='cancelled' WHERE id=$1`, [recipientId]); return finishIfDone(r.campaign_id); }

  const failRecipient = async (error: string) => {
    await q(`UPDATE campaign_recipients SET status='failed', error=$2, attempts=attempts+1 WHERE id=$1`, [recipientId, error]);
    await q(`UPDATE campaigns SET failed_count=failed_count+1 WHERE id=$1`, [r.campaign_id]);
    await q(`INSERT INTO message_logs (tenant_id, page_id, lead_id, template_id, campaign_id, sent_by_user_id, status, error)
             VALUES ($1,$2,$3,$4,$5,$6,'failed',$7)`, [r.tenant_id, r.page_id, r.lead_id, r.template_id, r.campaign_id, r.created_by, error]);
  };

  if (r.tenant_status !== 'active') { await failRecipient('Workspace suspended'); return finishIfDone(r.campaign_id); }
  if (r.page_status !== 'active') { await failRecipient('Page disconnected or token revoked'); return finishIfDone(r.campaign_id); }
  if (r.meta_status !== 'approved') { await failRecipient('Template is not approved'); return finishIfDone(r.campaign_id); }

  // Wrote STOP after the campaign started.
  if (r.opted_out) { await failRecipient('Customer opted out'); return finishIfDone(r.campaign_id); }

  // Reserve one message from the shared workspace quota atomically.
  const reserved = await one(`UPDATE tenants SET messages_used = messages_used + 1
                               WHERE id=$1 AND messages_used < message_quota + bonus_message_quota RETURNING id`, [r.tenant_id]);
  if (!reserved) { await failRecipient('Workspace message quota exhausted'); return finishIfDone(r.campaign_id); }

  // The campaign's values belong to the message it was made with. Any other one only has name tags.
  const own: string[] = r.variant && r.variant !== r.campaign_variant ? r.variable_tags.map((t: string) => `{${t}}`) : r.variable_values;
  const values = own.map((v) => fillPersonTags(v, r.lead_name));
  try {
    const res = await meta.sendUtilityTemplate(r.fb_page_id, decryptSecret(r.access_token_encrypted), r.psid,
      { name: r.template_name, language: r.language, values });
    await tx(async (db) => {
      await q(`UPDATE campaign_recipients SET status='sent', message_id=$2, sent_at=now(), attempts=attempts+1 WHERE id=$1`, [recipientId, res.message_id], db);
      await q(`UPDATE campaigns SET sent_count=sent_count+1 WHERE id=$1`, [r.campaign_id], db);
      await q(`INSERT INTO message_logs (tenant_id, page_id, lead_id, template_id, campaign_id, sent_by_user_id, status, message_id)
               VALUES ($1,$2,$3,$4,$5,$6,'sent',$7)`, [r.tenant_id, r.page_id, r.lead_id, r.template_id, r.campaign_id, r.created_by, res.message_id], db);
      const body = renderTemplate(r.body_text, values);
      await q(`INSERT INTO messages (tenant_id, lead_id, page_id, direction, kind, body, mid, sent_by_user_id)
               VALUES ($1,$2,$3,'out','template',$4,$5,$6) ON CONFLICT DO NOTHING`, [r.tenant_id, r.lead_id, r.page_id, body, res.message_id, r.created_by], db);
      await q(`UPDATE leads SET last_message_at=now(), last_message_preview=$2 WHERE id=$1`, [r.lead_id, body.slice(0, 140)], db);
    });
  } catch (e) {
    await q('UPDATE tenants SET messages_used = GREATEST(messages_used - 1, 0) WHERE id=$1', [r.tenant_id]);
    if (e instanceof MetaApiError && e.code && TRANSIENT.has(e.code) && r.attempts < 2) {
      await q('UPDATE campaign_recipients SET attempts=attempts+1 WHERE id=$1', [recipientId]);
      throw e; // let the queue retry with backoff
    }
    const msg = e instanceof MetaApiError ? `${e.message}${e.code ? ` (code ${e.code}${e.subcode ? `/${e.subcode}` : ''})` : ''}` : (e as Error).message;
    await failRecipient(msg);
    if (e instanceof MetaApiError && e.code === 190) await q(`UPDATE pages SET status='revoked' WHERE id=$1`, [r.page_id]);
  }
  await finishIfDone(r.campaign_id);
  publishTenantEvent(r.tenant_id, 'campaign', { id: r.campaign_id }, 'view_campaign_results').catch(() => {});
}

export async function finishIfDone(campaignId: string) {
  const c = await one(`UPDATE campaigns SET status = CASE WHEN sent_count = 0 AND failed_count > 0 THEN 'failed' ELSE 'completed' END,
                         completed_at = now()
                        WHERE id=$1 AND status='sending'
                          AND NOT EXISTS (SELECT 1 FROM campaign_recipients WHERE campaign_id=$1 AND status='queued')
                      RETURNING *`, [campaignId]);
  if (c) await notify(c.tenant_id, { userId: c.created_by, kind: 'campaign_done', title: `Campaign “${c.name}” ${c.status}`,
    body: `${c.sent_count} sent, ${c.failed_count} failed`, link: '/campaigns' });
}

export async function resumeCampaign(campaignId: string) {
  const c = await one('SELECT tenant_id, started_at, scheduled_at FROM campaigns WHERE id=$1', [campaignId]);
  if (!c.started_at) {
    // Paused by a suspension before it ever started: start it now, or at its time if that is still ahead.
    await q(`UPDATE campaigns SET status='scheduled' WHERE id=$1 AND status='paused'`, [campaignId]);
    return scheduleLaunch(campaignId, c.scheduled_at && new Date(c.scheduled_at) > new Date() ? new Date(c.scheduled_at) : null);
  }
  await q(`UPDATE campaigns SET status='sending' WHERE id=$1 AND status='paused'`, [campaignId]);
  const recips = await q(`SELECT id FROM campaign_recipients WHERE campaign_id=$1 AND status='queued'`, [campaignId]);
  const start = Date.now();
  await enqueueMany('send_campaign_message', c.tenant_id, recips.map((r) => ({ recipientId: r.id })),
    recips.map((_, i) => new Date(start + Math.floor((i / config.sendRatePerSecond) * 1000))));
}

export async function scheduleLaunch(campaignId: string, at: Date | null) {
  await enqueue('launch_campaign', { campaignId }, { runAt: at ?? new Date(), maxAttempts: 1 });
}

export { publishLeadEvent };
