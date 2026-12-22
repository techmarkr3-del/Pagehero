import { one, type Queryable, pool } from '../db.js';
import type { Actor } from './actor.js';
import { HttpError } from './errors.js';

/** A trial or paid plan counts as expired from its end date on. For SELECTs on `subscriptions`. */
export const SUB_STATUS = `CASE WHEN status IN ('trial','active') AND renews_at < now() THEN 'expired' ELSE status END`;

/** Campaigns and templates need a running trial or plan. Replying to customers in Chats stays possible. */
export async function assertPlanActive(tenantId: string, db: Queryable = pool) {
  const s = await one(`SELECT ${SUB_STATUS} AS status FROM subscriptions WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 1`, [tenantId], db);
  if (s?.status === 'expired') throw new HttpError(402, 'Your plan has ended. Renew it in Billing to send campaigns and templates.', 'plan_expired');
}

export async function workspaceUsage(tenantId: string, db: Queryable = pool) {
  const t = await one(`SELECT message_quota, bonus_message_quota, messages_used, cycle_started_at, employee_limit
                         FROM tenants WHERE id=$1`, [tenantId], db);
  const limit = t.message_quota + t.bonus_message_quota;
  return { used: t.messages_used, limit, remaining: Math.max(0, limit - t.messages_used), cycleStartedAt: t.cycle_started_at, employeeLimit: t.employee_limit };
}

/** Messages already reserved by queued recipients of in-flight campaigns. */
async function reserved(tenantId: string, db: Queryable) {
  const r = await one(`SELECT count(*)::int AS n FROM campaign_recipients cr JOIN campaigns c ON c.id=cr.campaign_id
                        WHERE c.tenant_id=$1 AND cr.status='queued' AND c.status IN ('scheduled','sending','paused')`, [tenantId], db);
  return r.n as number;
}

/**
 * Server-side quota gate. Workspace quota is shared by every employee; optional per-employee
 * limits are checked too. The stricter limit always wins. `campaignId` is the campaign being started,
 * which must not count against its own daily limit.
 */
export async function assertCanSend(actor: Actor, count: number, opts: { campaign?: boolean; scheduled?: boolean; campaignId?: string } = {}, db: Queryable = pool) {
  await assertPlanActive(actor.tenantId, db);
  const u = await workspaceUsage(actor.tenantId, db);
  const res = await reserved(actor.tenantId, db);
  if (u.used + res + count > u.limit) {
    throw new HttpError(402, `Not enough message quota: ${u.limit - u.used - res} remaining, ${count} needed`, 'quota_exceeded');
  }
  if (actor.role !== 'employee') return;
  const lim = await one('SELECT * FROM employee_limits WHERE user_id=$1', [actor.userId], db);
  if (!lim) return;
  if (opts.campaign && lim.max_messages_per_campaign != null && count > lim.max_messages_per_campaign)
    throw new HttpError(429, `Your limit is ${lim.max_messages_per_campaign} messages per campaign`, 'employee_limit');
  if (opts.campaign && lim.max_campaigns_per_day != null) {
    const r = await one(`SELECT count(*)::int n FROM campaigns WHERE created_by=$1 AND created_at > now() - interval '1 day'
                          AND status NOT IN ('draft','cancelled') AND id IS DISTINCT FROM $2::uuid`, [actor.userId, opts.campaignId ?? null], db);
    if (r.n >= lim.max_campaigns_per_day) throw new HttpError(429, `Your limit is ${lim.max_campaigns_per_day} campaigns per day`, 'employee_limit');
  }
  if (lim.max_messages_per_day != null) {
    const r = await one(`SELECT count(*)::int n FROM message_logs WHERE sent_by_user_id=$1 AND sent_at > now() - interval '1 day'`, [actor.userId], db);
    const pending = await one(`SELECT count(*)::int n FROM campaign_recipients cr JOIN campaigns c ON c.id=cr.campaign_id
                                WHERE c.created_by=$1 AND cr.status='queued' AND c.status IN ('scheduled','sending','paused')`, [actor.userId], db);
    if (r.n + pending.n + count > lim.max_messages_per_day)
      throw new HttpError(429, `Your daily limit is ${lim.max_messages_per_day} messages`, 'employee_limit');
  }
  if (opts.scheduled && lim.max_scheduled_campaigns != null) {
    const r = await one(`SELECT count(*)::int n FROM campaigns WHERE created_by=$1 AND status='scheduled'`, [actor.userId], db);
    if (r.n >= lim.max_scheduled_campaigns) throw new HttpError(429, `Your limit is ${lim.max_scheduled_campaigns} scheduled campaigns`, 'employee_limit');
  }
}
