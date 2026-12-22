import { q, one, tx } from '../db.js';
import { audit } from '../lib/audit.js';
import { notify } from '../lib/notify.js';

/**
 * Activates/renews a subscription for a tenant. Provider-agnostic: a future payment gateway calls
 * this exact function from its webhook instead of an admin approving a receipt.
 */
export async function activateSubscription(db: any, tenantId: string, planId: number, extraDays = 0) {
  const plan = await one('SELECT * FROM plans WHERE id=$1', [planId], db);
  await q(`UPDATE subscriptions SET status='expired' WHERE tenant_id=$1 AND status IN ('trial','active','pending')`, [tenantId], db);
  await q(`INSERT INTO subscriptions (tenant_id, plan_id, status, renews_at) VALUES ($1,$2,'active', now() + interval '30 days' + $3 * interval '1 day')`, [tenantId, planId, extraDays], db);
  const t = await one('SELECT * FROM tenants WHERE id=$1', [tenantId], db);
  // Custom plans keep whatever quota the Super Admin assigned to this tenant.
  const quota = plan.monthly_message_quota ?? t.message_quota;
  const seats = plan.employee_seat_limit ?? t.employee_limit;
  await q(`UPDATE tenants SET plan_id=$2, message_quota=$3, employee_limit=$4, messages_used=0, cycle_started_at=now() WHERE id=$1`,
    [tenantId, planId, quota, seats], db);
  return plan;
}

/**
 * Days a paid plan still has, worth carrying over when it is paid for early. On a dearer plan they shrink
 * by the price difference, so cheap months can't be turned into expensive ones; they never grow.
 */
export async function carriedDays(tenantId: string, plan: { id: number; price_usd: string | number | null }, db: any = undefined) {
  const s = await one(`SELECT p.id, p.price_usd, EXTRACT(EPOCH FROM s.renews_at - now()) / 86400 AS days FROM subscriptions s JOIN plans p ON p.id=s.plan_id
                        WHERE s.tenant_id=$1 AND s.status='active' AND s.renews_at > now() ORDER BY s.created_at DESC LIMIT 1`, [tenantId], db);
  if (!s) return 0;
  const from = Number(s.price_usd), to = Number(plan.price_usd);
  return Number(s.days) * (s.id === plan.id || !from || !to ? 1 : Math.min(1, from / to));
}

export async function reviewPayment(paymentId: string, adminId: string, decision: 'approved' | 'rejected', note: string | undefined, req?: any) {
  return tx(async (db) => {
    const p = await one(`SELECT * FROM payments WHERE id=$1 FOR UPDATE`, [paymentId], db);
    if (!p || p.status !== 'pending') return null;
    await q(`UPDATE payments SET status=$2, review_note=$3, reviewed_by_admin_id=$4, reviewed_at=now() WHERE id=$1`, [paymentId, decision, note ?? null, adminId], db);
    if (decision === 'approved') {
      const paid = await one('SELECT id, price_usd FROM plans WHERE id=$1', [p.plan_id], db);
      const plan = await activateSubscription(db, p.tenant_id, p.plan_id, await carriedDays(p.tenant_id, paid, db));
      await awardReferral(db, p.tenant_id, plan.key);
    } else {
      await q(`UPDATE subscriptions SET status='expired' WHERE tenant_id=$1 AND status='pending'`, [p.tenant_id], db);
    }
    await audit({ tenantId: p.tenant_id, actorUserId: adminId, actorRole: 'super_admin', action: `payment.${decision}`, resourceType: 'payment', resourceId: paymentId, metadata: { note, amount: p.amount_usd }, req }, db);
    await notify(p.tenant_id, { userId: p.user_id, kind: 'payment', title: decision === 'approved' ? 'Payment approved — your plan is active' : 'Payment was not approved',
      body: note ?? '', link: '/billing' }, db);
    return p;
  });
}

/** First paid conversion of a referred workspace credits the referrer per the bonus lookup table. */
async function awardReferral(db: any, referredTenantId: string, planKey: string) {
  const red = await one(`SELECT * FROM referral_redemptions WHERE referred_tenant_id=$1 AND converted_at IS NULL FOR UPDATE`, [referredTenantId], db);
  if (!red) return;
  const bonus = (await one('SELECT bonus_messages FROM referral_bonus_table WHERE plan_key=$1', [planKey], db))?.bonus_messages ?? 0;
  await q(`UPDATE referral_redemptions SET converted_plan=$2, bonus_awarded=$3, converted_at=now() WHERE id=$1`, [red.id, planKey, bonus], db);
  const ref = await one(`UPDATE referrals SET bonus_balance=bonus_balance+$2 WHERE id=$1 RETURNING tenant_id`, [red.referral_id, bonus], db);
  await q(`UPDATE tenants SET bonus_message_quota = bonus_message_quota + $2 WHERE id=$1`, [ref.tenant_id, bonus], db);
  await notify(ref.tenant_id, { kind: 'referral', title: `Referral converted: +${bonus.toLocaleString()} bonus messages`, link: '/referrals' }, db);
}
