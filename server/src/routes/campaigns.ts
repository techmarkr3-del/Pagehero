import { Router, type Request } from 'express';
import { q, one, tx } from '../db.js';
import { parse, uuid, z, pageQuery } from '../lib/validate.js';
import { assertPageAccess, type Actor } from '../lib/actor.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { audienceCount, audienceOf, messageResults, resumeCampaign, scheduleLaunch, useOnlyMessage } from '../services/campaigns.js';
import { assertCanSend, assertPlanActive } from '../lib/quota.js';
import { audit } from '../lib/audit.js';
import { detectPromotional } from '../lib/templateValidation.js';
import { config } from '../config.js';
import { pageName, presentLead, visibilityFor } from '../lib/masking.js';
import { notify } from '../lib/notify.js';
import { campaignScope } from '../lib/campaignScope.js';

export const campaigns = Router();

async function loadCampaign(a: Actor, id: string) {
  const params: unknown[] = [id];
  const c = await one(`SELECT c.* FROM campaigns c WHERE c.id::text=$1 AND ${campaignScope(a, params)}`, params);
  if (!c) throw notFound('Campaign not found');
  return c;
}

campaigns.get('/', async (req, res) => {
  const a = req.actor!;
  if (!a.can('view_campaign_results') && !a.can('create_campaigns')) throw forbidden();
  const { limit, offset } = pageQuery(req.query);
  const params: unknown[] = [];
  const rows = await q(`SELECT c.*, COALESCE(t.title, t.name) AS template_name, u.name AS created_by_name,
                          (SELECT json_agg(json_build_object('id', p.id, 'name', p.name)) FROM campaign_pages cp JOIN pages p ON p.id=cp.page_id WHERE cp.campaign_id=c.id) AS page_names
                          FROM campaigns c JOIN templates t ON t.id=c.template_id LEFT JOIN users u ON u.id=c.created_by
                         WHERE ${campaignScope(a, params)} ORDER BY c.created_at DESC LIMIT ${limit} OFFSET ${offset}`, params);
  const v = visibilityFor(a);
  res.json(rows.map((r) => ({ ...r, page_names: (r.page_names ?? []).map((p: any) => pageName(p.name, p.id, v)) })));
});

const audienceBody = z.object({ page_ids: z.array(uuid).min(1).max(100), include_label_ids: z.array(uuid).max(50).default([]), exclude_label_ids: z.array(uuid).max(50).default([]) });

async function checkAudience(a: Actor, b: z.infer<typeof audienceBody>) {
  for (const id of b.page_ids) await assertPageAccess(a, id);
  const labels = [...b.include_label_ids, ...b.exclude_label_ids];
  const ok = await q('SELECT id FROM labels WHERE tenant_id=$1 AND id = ANY($2::uuid[])', [a.tenantId, labels]);
  if (ok.length !== new Set(labels).size) throw notFound('Label not found');
  return { pageIds: b.page_ids, includeLabelIds: b.include_label_ids, excludeLabelIds: b.exclude_label_ids };
}

campaigns.post('/audience-preview', async (req, res) => {
  const a = req.actor!; a.require('create_campaigns');
  const spec = await checkAudience(a, parse(audienceBody, req.body));
  res.json({ count: await audienceCount(a, spec) });
});

/** Creates a campaign, or saves a draft again (and sends it) when `draftId` is given. */
async function saveCampaign(req: Request, draftId?: string) {
  const a = req.actor!; a.require('create_campaigns');
  const b = parse(audienceBody.extend({
    name: z.string().trim().min(1).max(120), template_id: uuid, variable_values: z.array(z.string().max(300)).max(20).default([]),
    schedule_at: z.string().datetime({ offset: true }).nullish(), compliance_confirmed: z.literal(true, { errorMap: () => ({ message: 'You must confirm this is a compliant Utility message' }) }),
    launch: z.boolean().default(true),
  }), req.body);
  const spec = await checkAudience(a, b);
  const t = await one(`SELECT * FROM templates WHERE id=$1 AND tenant_id=$2`, [b.template_id, a.tenantId]);
  if (!t) throw notFound('Template not found');
  if (t.meta_status !== 'approved') throw badRequest('Only approved templates can be sent');
  // Templates are Page-owned on Meta: each selected Page needs its own approved copy.
  const covered = await q(`SELECT DISTINCT page_id FROM templates WHERE tenant_id=$1 AND name=$2 AND language=$3 AND meta_status='approved' AND page_id = ANY($4::uuid[])`,
    [a.tenantId, t.name, t.language, b.page_ids]);
  if (covered.length !== b.page_ids.length) throw badRequest(`Template “${t.name}” is not approved on every selected Page. Clone or submit it to those Pages first.`);
  if (b.variable_values.length < t.variables_count || b.variable_values.slice(0, t.variables_count).some((v) => !v.trim()))
    throw badRequest(`Fill in all ${t.variables_count} template values`);
  const promo = detectPromotional(b.variable_values.join(' '));
  if (promo.length) throw badRequest(`Values read as promotional (${promo.join(', ')}). Utility messages must be transactional.`);

  let scheduledAt: Date | null = null;
  if (b.schedule_at) {
    a.require('schedule_campaigns');
    scheduledAt = new Date(b.schedule_at);
    if (scheduledAt.getTime() < Date.now() - 60000) throw badRequest('Schedule time is in the past');
    if (scheduledAt.getTime() > Date.now() + config.campaignScheduleMaxDays * 86400000) throw badRequest(`Campaigns can be scheduled at most ${config.campaignScheduleMaxDays} days ahead`);
  }
  const count = await audienceCount(a, spec);
  if (!count) throw badRequest('This audience has no leads');
  if (b.launch) await assertCanSend(a, count, { campaign: true, scheduled: !!scheduledAt });

  const needsApproval = b.launch && a.role === 'employee' && (!a.can('run_campaigns') || a.access.campaign_approval);
  const status = !b.launch ? 'draft' : needsApproval ? 'pending_approval' : 'scheduled';
  const c = await tx(async (db) => {
    const values = [a.tenantId, a.userId, b.name, t.id, JSON.stringify(b.variable_values.slice(0, t.variables_count)), status, scheduledAt, count, b.include_label_ids.length + b.exclude_label_ids.length];
    // Whoever saves a draft owns it from then on: the audience was checked with their access. It counts for the day it is sent.
    const c = draftId
      ? await one(`UPDATE campaigns SET created_by=$2, name=$3, template_id=$4, variable_values=$5, status=$6, scheduled_at=$7, total_recipients=$8, audience_labels=$9, created_at=now()
                    WHERE tenant_id=$1 AND id=$10 AND status='draft' RETURNING *`, [...values, draftId], db)
      : await one(`INSERT INTO campaigns (tenant_id, created_by, name, template_id, variable_values, status, scheduled_at, total_recipients, audience_labels)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, values, db);
    if (!c) throw badRequest('This campaign is no longer a draft');
    if (draftId) for (const table of ['campaign_pages', 'campaign_audience_labels']) await q(`DELETE FROM ${table} WHERE campaign_id=$1`, [c.id], db);
    for (const p of b.page_ids) await q('INSERT INTO campaign_pages VALUES ($1,$2)', [c.id, p], db);
    for (const l of b.include_label_ids) await q(`INSERT INTO campaign_audience_labels VALUES ($1,$2,'include')`, [c.id, l], db);
    for (const l of b.exclude_label_ids) await q(`INSERT INTO campaign_audience_labels VALUES ($1,$2,'exclude')`, [c.id, l], db);
    await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: draftId ? 'campaign.draft_saved' : 'campaign.created', resourceType: 'campaign', resourceId: c.id, metadata: { status, audience: count }, req }, db);
    return c;
  });
  if (status === 'scheduled') {
    await scheduleLaunch(c.id, scheduledAt);
    await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'campaign.launched', resourceType: 'campaign', resourceId: c.id, req });
  }
  if (status === 'pending_approval') {
    const admins = await q(`SELECT id FROM users WHERE tenant_id=$1 AND role='customer_admin' AND status='active'`, [a.tenantId]);
    for (const ad of admins) await notify(a.tenantId, { userId: ad.id, kind: 'campaign_approval', title: `${a.name || a.email} needs approval for “${b.name}”`, link: '/campaigns' });
  }
  return c;
}

campaigns.post('/', async (req, res) => { res.status(201).json(await saveCampaign(req)); });

async function loadDraft(a: Actor, id: string) {
  a.require('create_campaigns');
  const c = await loadCampaign(a, id);
  if (c.status !== 'draft') throw badRequest('This campaign is no longer a draft');
  return c;
}

/** Everything the campaign steps need to carry on with a draft. */
campaigns.get('/:id/draft', async (req, res) => {
  const c = await loadDraft(req.actor!, req.params.id);
  const spec = await audienceOf(c.id);
  res.json({ id: c.id, name: c.name, template_id: c.template_id, variable_values: c.variable_values, scheduled_at: c.scheduled_at,
    page_ids: spec.pageIds, include_label_ids: spec.includeLabelIds, exclude_label_ids: spec.excludeLabelIds,
    labels_missing: spec.includeLabelIds.length + spec.excludeLabelIds.length < (c.audience_labels ?? 0) });
});

campaigns.put('/:id', async (req, res) => {
  const c = await loadDraft(req.actor!, req.params.id);
  res.json(await saveCampaign(req, c.id));
});

/** Customer Admin approval step for create → review → run separation. */
campaigns.post('/:id/approve', async (req, res) => {
  const a = req.actor!;
  if (a.role !== 'customer_admin') throw forbidden('Only the workspace admin can approve campaigns');
  const c = await loadCampaign(a, req.params.id);
  if (!['pending_approval', 'draft'].includes(c.status)) throw badRequest('Campaign is not awaiting approval');
  if (c.scheduled_at && new Date(c.scheduled_at).getTime() > Date.now() + config.campaignScheduleMaxDays * 86400000) throw badRequest('Schedule is too far ahead');
  await assertCanSend(a, c.total_recipients, { campaign: true, campaignId: c.id });
  await q(`UPDATE campaigns SET status='scheduled', approved_by=$2 WHERE id=$1`, [c.id, a.userId]);
  await scheduleLaunch(c.id, c.scheduled_at && new Date(c.scheduled_at) > new Date() ? new Date(c.scheduled_at) : null);
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'campaign.launched', resourceType: 'campaign', resourceId: c.id, metadata: { approved: true }, req });
  res.json({ ok: true });
});

campaigns.post('/:id/pause', async (req, res) => {
  const a = req.actor!; a.require('cancel_campaigns');
  const c = await loadCampaign(a, req.params.id);
  if (c.status !== 'sending') throw badRequest('Only sending campaigns can be paused');
  await q(`UPDATE campaigns SET status='paused' WHERE id=$1`, [c.id]);
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'campaign.paused', resourceType: 'campaign', resourceId: c.id, req });
  res.json({ ok: true });
});

campaigns.post('/:id/resume', async (req, res) => {
  const a = req.actor!; a.require('run_campaigns');
  const c = await loadCampaign(a, req.params.id);
  if (c.status !== 'paused') throw badRequest('Campaign is not paused');
  await assertPlanActive(a.tenantId);
  await resumeCampaign(c.id);
  res.json({ ok: true });
});

campaigns.post('/:id/cancel', async (req, res) => {
  const a = req.actor!; a.require('cancel_campaigns');
  const c = await loadCampaign(a, req.params.id);
  if (!['scheduled', 'sending', 'paused', 'pending_approval'].includes(c.status)) throw badRequest('Campaign cannot be cancelled');
  await q(`UPDATE campaigns SET status='cancelled', completed_at=now() WHERE id=$1`, [c.id]);
  await q(`UPDATE campaign_recipients SET status='cancelled' WHERE campaign_id=$1 AND status='queued'`, [c.id]);
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'campaign.cancelled', resourceType: 'campaign', resourceId: c.id, req });
  res.json({ ok: true });
});

campaigns.delete('/:id', async (req, res) => {
  const a = req.actor!; a.require('delete_draft_campaigns');
  const c = await loadCampaign(a, req.params.id);
  if (!['draft', 'pending_approval'].includes(c.status)) throw badRequest('Only drafts can be deleted');
  await q('DELETE FROM campaigns WHERE id=$1', [c.id]);
  res.json({ ok: true });
});

campaigns.get('/:id', async (req, res) => {
  const a = req.actor!; a.require('view_campaign_results');
  const c = await loadCampaign(a, req.params.id);
  const breakdown = await q(`SELECT error, count(*)::int n FROM campaign_recipients WHERE campaign_id=$1 AND status='failed' GROUP BY error ORDER BY n DESC LIMIT 10`, [c.id]);
  let recipients: any[] = [];
  if (a.can('view_campaign_recipients')) {
    const v = visibilityFor(a);
    const rows = await q(`SELECT cr.id, cr.status, cr.error, cr.message_id, cr.sent_at, l.id AS lead_id, l.name, l.psid, l.page_id, l.profile_pic_url
                            FROM campaign_recipients cr JOIN leads l ON l.id=cr.lead_id WHERE cr.campaign_id=$1 ORDER BY cr.sent_at DESC NULLS LAST LIMIT 500`, [c.id]);
    recipients = rows.map((r) => { const p = presentLead({ ...r, labels: [] }, v); return { ...r, name: p.name, psid: p.psid, profile_pic_url: p.profile_pic_url }; });
  }
  res.json({ ...c, failure_reasons: breakdown, recipients, messages: await messageResults(c.id, c.template_id) });
});

/** Picks the message that did better, or goes back to comparing them all. */
campaigns.post('/:id/use-message', async (req, res) => {
  const a = req.actor!; a.require('manage_templates');
  const b = parse(z.object({ variant: z.enum(['A', 'B', 'C', 'D']).nullable() }), req.body);
  const c = await loadCampaign(a, req.params.id);
  const all = await messageResults(c.id, c.template_id);
  if (!all || (b.variant && !all.some((m) => m.variant === b.variant))) throw badRequest('This campaign has no such message');
  await useOnlyMessage(c.id, c.template_id, b.variant);
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'template.message_picked', resourceType: 'campaign', resourceId: c.id, metadata: { variant: b.variant }, req });
  res.json({ ok: true });
});

campaigns.get('/:id/export', async (req, res) => {
  const a = req.actor!; a.require('export_campaign_results');
  const c = await loadCampaign(a, req.params.id);
  const v = visibilityFor(a);
  const rows = await q(`SELECT cr.status, cr.error, cr.message_id, cr.sent_at, l.name, l.psid FROM campaign_recipients cr JOIN leads l ON l.id=cr.lead_id WHERE cr.campaign_id=$1`, [c.id]);
  const esc = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const lines = ['name,psid,status,message_id,error,sent_at', ...rows.map((r) => {
    const p = presentLead({ ...r, labels: [] }, v);
    return [p.name, p.psid, r.status, r.message_id, r.error, r.sent_at?.toISOString?.() ?? ''].map(esc).join(',');
  })];
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'campaign.exported', resourceType: 'campaign', resourceId: c.id, req });
  res.type('text/csv').attachment(`campaign-${c.id}.csv`).send(lines.join('\n'));
});
