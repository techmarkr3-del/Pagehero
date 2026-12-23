import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import QRCode from 'qrcode';
import { generateSecret, generateURI, verifySync } from 'otplib';
import { q, one, tx } from '../db.js';
import { parse, uuid, z, pageQuery } from '../lib/validate.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../lib/errors.js';
import { ADMIN_COOKIE, adminSessionFromRequest, createAdminSession, requireAdmin, revokeTenantSessions, revokeUserSessions } from '../lib/session.js';
import { decryptSecret, encryptSecret, randomToken, sha256 } from '../lib/crypto.js';
import { audit } from '../lib/audit.js';
import { reviewPayment, activateSubscription } from '../services/billing.js';
import { signedUrl } from '../lib/storage.js';
import { closeTenantConnections } from '../lib/realtime.js';
import { config } from '../config.js';
import { issueToken } from '../lib/tokens.js';
import { sendEmail } from '../lib/email.js';
import { SUB_STATUS } from '../lib/quota.js';
import { isTronAddress } from '../lib/tron.js';

export const admin = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: config.isTest ? 1000 : 20 });

const log = (req: any, action: string, extra: { tenantId?: string; resourceType?: string; resourceId?: string; metadata?: any } = {}) =>
  audit({ actorUserId: req.admin?.id, actorRole: 'super_admin', action: `admin.${action}`, req, ...extra });

// ───── Auth (separate identity domain, mandatory TOTP 2FA) ─────
admin.post('/login', limiter, async (req, res) => {
  const b = parse(z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().max(200) }), req.body);
  const u = await one('SELECT * FROM admin_users WHERE email=$1', [b.email]);
  if (u?.locked_until && new Date(u.locked_until) > new Date()) throw unauthorized('Too many attempts. Try later.');
  if (!u || !(await bcrypt.compare(b.password, u.password_hash))) {
    if (u) await q(`UPDATE admin_users SET failed_logins=failed_logins+1, locked_until = CASE WHEN failed_logins+1>=5 THEN now()+interval '30 minutes' END WHERE id=$1`, [u.id]);
    await audit({ actorRole: 'super_admin', actorUserId: u?.id, action: 'admin.login_failed', metadata: { email: b.email }, req });
    throw unauthorized('Incorrect email or password');
  }
  await q('UPDATE admin_users SET failed_logins=0, locked_until=NULL WHERE id=$1', [u.id]);
  await createAdminSession(res, req, u.id, false);
  res.json({ mfa_required: true, mfa_enrolled: u.totp_enabled });
});

admin.post('/2fa/setup', async (req, res) => {
  const s = await adminSessionFromRequest(req);
  if (!s) throw unauthorized();
  if (s.totp_enabled) throw badRequest('Two-factor is already set up');
  const secret = generateSecret();
  await q('UPDATE admin_users SET totp_secret=$2 WHERE id=$1', [s.id, encryptSecret(secret)]);
  const uri = generateURI({ issuer: 'Page Hero Admin', label: s.email, secret });
  res.json({ secret, qr: await QRCode.toDataURL(uri) });
});

admin.post('/2fa/verify', limiter, async (req, res) => {
  const s = await adminSessionFromRequest(req);
  if (!s) throw unauthorized();
  const b = parse(z.object({ code: z.string().regex(/^\d{6}$/) }), req.body);
  if (!s.totp_secret) throw badRequest('Set up two-factor first');
  const ok = verifySync({ secret: decryptSecret(s.totp_secret), token: b.code, epochTolerance: 30 } as any).valid;
  if (!ok) { await audit({ actorRole: 'super_admin', actorUserId: s.id, action: 'admin.mfa_failed', req }); throw unauthorized('Invalid code'); }
  await q('UPDATE admin_users SET totp_enabled=true WHERE id=$1', [s.id]);
  await q('UPDATE admin_sessions SET mfa_passed=true WHERE id=$1', [s.session_id]);
  await audit({ actorRole: 'super_admin', actorUserId: s.id, action: 'admin.login', req });
  res.json({ ok: true });
});

admin.post('/logout', async (req, res) => {
  const token = req.cookies?.[ADMIN_COOKIE];
  if (token) await q('UPDATE admin_sessions SET revoked_at=now() WHERE token_hash=$1', [sha256(token)]);
  res.clearCookie(ADMIN_COOKIE, { path: '/api/admin' });
  res.json({ ok: true });
});

admin.use(requireAdmin);

admin.get('/me', (req, res) => res.json(req.admin));

// ───── Overview & system health ─────
admin.get('/overview', async (_req, res) => {
  const [tenants, users, pages, msgs, campaigns, webhooks, queue, payments] = await Promise.all([
    one(`SELECT count(*)::int total, count(*) FILTER (WHERE status='active')::int active, count(*) FILTER (WHERE status='suspended')::int suspended FROM tenants WHERE status<>'deleted'`),
    one(`SELECT count(*) FILTER (WHERE role='employee' AND status IN ('active','invited'))::int employees FROM users`),
    one(`SELECT count(*) FILTER (WHERE status='active')::int n FROM pages`),
    one(`SELECT count(*) FILTER (WHERE status='sent')::int total, count(*) FILTER (WHERE status='sent' AND sent_at > date_trunc('month', now()))::int AS month,
                count(*) FILTER (WHERE status='failed' AND sent_at > now() - interval '24 hours')::int failed_24h FROM message_logs`),
    one(`SELECT count(*)::int total, count(*) FILTER (WHERE status='failed')::int failed, count(*) FILTER (WHERE status='sending')::int sending FROM campaigns`),
    one(`SELECT count(*) FILTER (WHERE received_at > now() - interval '24 hours')::int total, count(*) FILTER (WHERE error IS NOT NULL AND received_at > now() - interval '24 hours')::int errors FROM webhook_events`),
    one(`SELECT count(*)::int pending, min(run_at) FILTER (WHERE run_at <= now()) AS oldest_due, count(*) FILTER (WHERE failed_at IS NOT NULL)::int dead
           FROM jobs WHERE done_at IS NULL`),
    one(`SELECT count(*) FILTER (WHERE status='pending')::int pending, COALESCE(sum(amount_usd) FILTER (WHERE status='approved' AND reviewed_at > date_trunc('month', now())),0)::float revenue_month FROM payments`),
  ]);
  res.json({ tenants, users, pages, msgs, campaigns, webhooks, queue, payments });
});

// ───── Payments queue ─────
admin.get('/payments', async (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(String(req.query.status)) ? String(req.query.status) : 'pending';
  res.json(await q(`SELECT p.id, p.amount_usd, p.method, p.crypto_tx_id, p.status, p.review_note, p.created_at, p.reviewed_at, p.receipt_mime,
                           t.id AS tenant_id, t.name AS tenant_name, u.email AS user_email, pl.name AS plan_name, pl.key AS plan_key, a.email AS reviewed_by
                      FROM payments p JOIN tenants t ON t.id=p.tenant_id LEFT JOIN users u ON u.id=p.user_id JOIN plans pl ON pl.id=p.plan_id
                      LEFT JOIN admin_users a ON a.id=p.reviewed_by_admin_id WHERE p.status=$1 ORDER BY p.created_at ${status === 'pending' ? 'ASC' : 'DESC'} LIMIT 200`, [status]));
});

admin.get('/payments/:id/receipt', async (req, res) => {
  const p = await one('SELECT receipt_key, tenant_id FROM payments WHERE id::text=$1', [req.params.id]);
  if (!p) throw notFound();
  await log(req, 'receipt_viewed', { tenantId: p.tenant_id, resourceType: 'payment', resourceId: req.params.id });
  res.json({ url: signedUrl(p.receipt_key) });
});

admin.post('/payments/:id/review', async (req, res) => {
  const b = parse(z.object({ decision: z.enum(['approved', 'rejected']), note: z.string().max(500).optional() }), req.body);
  const p = await reviewPayment(req.params.id, req.admin!.id, b.decision, b.note, req);
  if (!p) throw badRequest('Payment not found or already reviewed');
  res.json({ ok: true });
});

// ───── Customer accounts ─────
admin.get('/accounts', async (req, res) => {
  const { limit, offset } = pageQuery(req.query);
  const search = `%${String(req.query.search ?? '').toLowerCase()}%`;
  res.json(await q(`SELECT t.id, t.name, t.status, t.message_quota, t.bonus_message_quota, t.messages_used, t.employee_limit, t.created_at,
        p.key AS plan_key, p.name AS plan_name, p.price_usd,
        (SELECT email FROM users WHERE tenant_id=t.id AND role='customer_admin' ORDER BY created_at LIMIT 1) AS admin_email,
        (SELECT count(*)::int FROM users WHERE tenant_id=t.id AND role='employee' AND status<>'deleted') AS employees,
        (SELECT count(*)::int FROM pages WHERE tenant_id=t.id AND status='active') AS pages,
        (SELECT count(*)::int FROM campaigns WHERE tenant_id=t.id) AS campaigns,
        (SELECT ${SUB_STATUS} FROM subscriptions WHERE tenant_id=t.id ORDER BY created_at DESC LIMIT 1) AS billing_status
      FROM tenants t LEFT JOIN plans p ON p.id=t.plan_id
     WHERE t.status<>'deleted' AND (lower(t.name) LIKE $1 OR EXISTS (SELECT 1 FROM users u WHERE u.tenant_id=t.id AND lower(u.email) LIKE $1))
     ORDER BY t.created_at DESC LIMIT ${limit} OFFSET ${offset}`, [search]));
});

admin.post('/accounts', async (req, res) => {
  const b = parse(z.object({ business_name: z.string().trim().min(1).max(120), email: z.string().trim().toLowerCase().email(), name: z.string().trim().max(100).default(''), plan_key: z.enum(['starter', 'basic', 'premium', 'business', 'custom']).default('starter') }), req.body);
  if (await one('SELECT 1 FROM users WHERE email=$1', [b.email])) throw conflict('Email already in use');
  const r = await tx(async (db) => {
    const plan = await one('SELECT * FROM plans WHERE key=$1', [b.plan_key], db);
    const t = await one(`INSERT INTO tenants (name, plan_id, message_quota, employee_limit) VALUES ($1,$2,$3,$4) RETURNING id`, [b.business_name, plan.id, plan.monthly_message_quota ?? 0, plan.employee_seat_limit ?? 0], db);
    await q('INSERT INTO security_settings (tenant_id) VALUES ($1)', [t.id], db);
    await q('INSERT INTO referrals (tenant_id, code) VALUES ($1,$2)', [t.id, randomToken(6).replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase().padEnd(8, 'X')], db);
    await activateSubscription(db, t.id, plan.id);
    const u = await one(`INSERT INTO users (tenant_id, email, name, role, status) VALUES ($1,$2,$3,'customer_admin','invited') RETURNING id`, [t.id, b.email, b.name], db);
    return { tenantId: t.id, userId: u.id };
  });
  const token = await issueToken(r.userId, 'invite', 72);
  const url = `${config.appUrl}/invite?token=${token}`;
  const sent = await sendEmail(b.email, 'Your Page Hero workspace is ready', `Set your password to get started: ${url}`);
  await log(req, 'account_created', { tenantId: r.tenantId, resourceType: 'tenant', resourceId: r.tenantId, metadata: { email: b.email, plan: b.plan_key } });
  res.status(201).json({ id: r.tenantId, invite_url: url, email_sent: sent });
});

async function loadTenant(id: string) {
  const t = await one(`SELECT * FROM tenants WHERE id::text=$1 AND status<>'deleted'`, [id]);
  if (!t) throw notFound('Account not found');
  return t;
}

admin.get('/accounts/:id', async (req, res) => {
  const t = await loadTenant(req.params.id);
  const users = await q(`SELECT id, email, name, role, status, last_login_at, created_at FROM users WHERE tenant_id=$1 AND status<>'deleted' ORDER BY role, created_at`, [t.id]);
  const pages = await q(`SELECT id, name, status, created_at FROM pages WHERE tenant_id=$1`, [t.id]);
  const campaigns = await q(`SELECT id, name, status, total_recipients, sent_count, failed_count, created_at FROM campaigns WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 20`, [t.id]);
  const payments = await q(`SELECT p.id, p.amount_usd, p.status, p.method, p.created_at, pl.name AS plan_name FROM payments p JOIN plans pl ON pl.id=p.plan_id WHERE p.tenant_id=$1 ORDER BY p.created_at DESC`, [t.id]);
  const plan = await one('SELECT * FROM plans WHERE id=$1', [t.plan_id]);
  const security = await q(`SELECT action, actor_role, created_at, ip_address, metadata_json FROM audit_logs WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 50`, [t.id]);
  await log(req, 'account_viewed', { tenantId: t.id, resourceType: 'tenant', resourceId: t.id });
  res.json({ ...t, plan, users, pages, campaigns, payments, security });
});

admin.put('/accounts/:id', async (req, res) => {
  const t = await loadTenant(req.params.id);
  const b = parse(z.object({ name: z.string().trim().min(1).max(120).optional(), message_quota: z.number().int().min(0).optional(), employee_limit: z.number().int().min(0).optional(),
    add_bonus_messages: z.number().int().min(-10_000_000).max(10_000_000).optional(), plan_key: z.enum(['starter', 'basic', 'premium', 'business', 'custom']).optional() }), req.body);
  await tx(async (db) => {
    if (b.plan_key) {
      const plan = await one('SELECT id FROM plans WHERE key=$1', [b.plan_key], db);
      await activateSubscription(db, t.id, plan.id);
    }
    if (b.name) await q('UPDATE tenants SET name=$2 WHERE id=$1', [t.id, b.name], db);
    if (b.message_quota !== undefined) await q('UPDATE tenants SET message_quota=$2 WHERE id=$1', [t.id, b.message_quota], db);
    if (b.employee_limit !== undefined) await q('UPDATE tenants SET employee_limit=$2 WHERE id=$1', [t.id, b.employee_limit], db);
    if (b.add_bonus_messages) await q('UPDATE tenants SET bonus_message_quota=GREATEST(bonus_message_quota+$2,0) WHERE id=$1', [t.id, b.add_bonus_messages], db);
  });
  await log(req, 'account_updated', { tenantId: t.id, resourceType: 'tenant', resourceId: t.id, metadata: b });
  res.json({ ok: true });
});

admin.post('/accounts/:id/reset-usage', async (req, res) => {
  const t = await loadTenant(req.params.id);
  await q('UPDATE tenants SET messages_used=0, cycle_started_at=now() WHERE id=$1', [t.id]);
  await log(req, 'usage_reset', { tenantId: t.id, resourceType: 'tenant', resourceId: t.id });
  res.json({ ok: true });
});

admin.post('/accounts/:id/status', async (req, res) => {
  const t = await loadTenant(req.params.id);
  const b = parse(z.object({ status: z.enum(['active', 'suspended']), reason: z.string().max(500).optional() }), req.body);
  await tx(async (db) => {
    await q('UPDATE tenants SET status=$2 WHERE id=$1', [t.id, b.status], db);
    if (b.status === 'suspended') {
      // Suspension: revoke sessions, stop sending, pause scheduled work. Data is retained.
      await revokeTenantSessions(t.id, db);
      await q(`UPDATE campaigns SET status='paused' WHERE tenant_id=$1 AND status IN ('sending','scheduled')`, [t.id], db);
    }
  });
  if (b.status === 'suspended') closeTenantConnections(t.id);
  await log(req, b.status === 'suspended' ? 'customer_suspended' : 'customer_reactivated', { tenantId: t.id, resourceType: 'tenant', resourceId: t.id, metadata: { reason: b.reason } });
  res.json({ ok: true });
});

admin.delete('/accounts/:id', async (req, res) => {
  const t = await loadTenant(req.params.id);
  await tx(async (db) => {
    await q(`UPDATE tenants SET status='deleted' WHERE id=$1`, [t.id], db);
    await revokeTenantSessions(t.id, db);
    await q(`UPDATE pages SET status='revoked', access_token_encrypted='' WHERE tenant_id=$1`, [t.id], db);
    // Free the emails so these people can sign up again or be invited elsewhere.
    await q(`UPDATE users SET status='deleted', password_hash=NULL, google_sub=NULL, email = 'deleted+' || id || '@removed.invalid' WHERE tenant_id=$1`, [t.id], db);
    await q(`UPDATE campaigns SET status='cancelled' WHERE tenant_id=$1 AND status IN ('sending','scheduled','paused','pending_approval')`, [t.id], db);
  });
  closeTenantConnections(t.id);
  await log(req, 'account_deleted', { tenantId: t.id, resourceType: 'tenant', resourceId: t.id });
  res.json({ ok: true });
});

admin.post('/accounts/:id/users', async (req, res) => {
  const t = await loadTenant(req.params.id);
  const b = parse(z.object({ email: z.string().trim().toLowerCase().email(), name: z.string().trim().max(100).default('') }), req.body);
  if (await one('SELECT 1 FROM users WHERE email=$1', [b.email])) throw conflict('Email already in use');
  const u = await one(`INSERT INTO users (tenant_id, email, name, role, status) VALUES ($1,$2,$3,'customer_admin','invited') RETURNING id`, [t.id, b.email, b.name]);
  const token = await issueToken(u.id, 'invite', 72);
  const url = `${config.appUrl}/invite?token=${token}`;
  const sent = await sendEmail(b.email, 'You were added to a Page Hero workspace', `Set your password: ${url}`);
  await log(req, 'customer_user_added', { tenantId: t.id, resourceType: 'user', resourceId: u.id, metadata: { email: b.email } });
  res.status(201).json({ id: u.id, invite_url: url, email_sent: sent });
});

admin.post('/accounts/:id/users/:userId/status', async (req, res) => {
  const t = await loadTenant(req.params.id);
  const b = parse(z.object({ active: z.boolean() }), req.body);
  const u = await one(`UPDATE users SET status=$3 WHERE id::text=$1 AND tenant_id=$2 AND status IN ('active','suspended') RETURNING id`, [req.params.userId, t.id, b.active ? 'active' : 'suspended']);
  if (!u) throw notFound();
  if (!b.active) { await revokeUserSessions(u.id); closeTenantConnections(t.id, u.id); }
  await log(req, b.active ? 'user_enabled' : 'user_disabled', { tenantId: t.id, resourceType: 'user', resourceId: u.id });
  res.json({ ok: true });
});

// ───── Plans & pricing ─────
admin.get('/plans', async (_req, res) => {
  res.json({ plans: await q('SELECT * FROM plans ORDER BY sort'), referral_bonus: await q('SELECT * FROM referral_bonus_table ORDER BY bonus_messages') });
});

admin.put('/plans/:key', async (req, res) => {
  const b = parse(z.object({ name: z.string().trim().min(1).max(40).optional(), price_usd: z.number().min(0).nullable().optional(), monthly_message_quota: z.number().int().min(0).nullable().optional(),
    employee_seat_limit: z.number().int().min(0).nullable().optional(), is_public: z.boolean().optional(), features: z.array(z.string().max(80)).max(12).optional() }), req.body);
  const keys = Object.keys(b);
  if (!keys.length) throw badRequest('Nothing to update');
  const r = await one(`UPDATE plans SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(', ')} WHERE key=$1 RETURNING *`, [req.params.key, ...keys.map((k) => (k === 'features' ? JSON.stringify((b as any)[k]) : (b as any)[k]))]);
  if (!r) throw notFound();
  await log(req, 'plan_changed', { resourceType: 'plan', resourceId: req.params.key, metadata: b });
  res.json(r);
});

admin.put('/referral-bonus/:key', async (req, res) => {
  const b = parse(z.object({ bonus_messages: z.number().int().min(0).max(10_000_000) }), req.body);
  await q(`INSERT INTO referral_bonus_table VALUES ($1,$2) ON CONFLICT (plan_key) DO UPDATE SET bonus_messages=$2`, [req.params.key, b.bonus_messages]);
  await log(req, 'referral_bonus_changed', { resourceType: 'plan', resourceId: req.params.key, metadata: b });
  res.json({ ok: true });
});

// ───── Platform settings (payment details, support) ─────
admin.get('/settings', async (_req, res) => res.json(Object.fromEntries((await q('SELECT key, value FROM platform_settings')).map((r) => [r.key, r.value]))));
admin.put('/settings/:key', async (req, res) => {
  if (!['bank', 'crypto', 'support'].includes(req.params.key)) throw forbidden();
  const value = parse(z.record(z.string().trim().max(200)), req.body);
  // Customers send real money to this address, so a typo must not be saved.
  if (req.params.key === 'crypto' && !isTronAddress(value.wallet_address ?? '')) throw badRequest('This is not a valid TRON (TRC20) wallet address. Copy it again from your wallet.');
  await q(`INSERT INTO platform_settings VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2`, [req.params.key, JSON.stringify(value)]);
  await log(req, 'settings_changed', { resourceType: 'settings', resourceId: req.params.key });
  res.json({ ok: true });
});

admin.get('/audit', async (req, res) => {
  const { limit, offset } = pageQuery(req.query);
  res.json(await q(`SELECT al.*, t.name AS tenant_name FROM audit_logs al LEFT JOIN tenants t ON t.id=al.tenant_id ORDER BY al.created_at DESC LIMIT ${limit} OFFSET ${offset}`));
});

export { uuid };
