import { Router } from 'express';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'node:path';
import { q, one, tx } from '../db.js';
import { assertPageAccess, leadScope } from '../lib/actor.js';
import { alerts, dashboard, datesProblem, type DashboardRange } from '../services/dashboard.js';
import { SUB_STATUS, workspaceUsage } from '../lib/quota.js';
import { REPLY_ALERT_MINUTES } from '../services/replyAlerts.js';
import { likeTerm, pageQuery, parse, z } from '../lib/validate.js';
import { ROLE_COLORS } from '../lib/access.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { presentLead, visibilityFor } from '../lib/masking.js';
import { audit } from '../lib/audit.js';
import { carriedDays } from '../services/billing.js';
import { explainLogError } from '../meta/client.js';
import { issueToken } from '../lib/tokens.js';
import { sendEmail } from '../lib/email.js';
import { config } from '../config.js';
import { revokeUserSessions } from '../lib/session.js';
import { newObjectKey, signedUrl, sniffMime, storage } from '../lib/storage.js';
import { requireCustomerAdmin } from '../lib/session.js';
import QRCode from 'qrcode';

export const workspace = Router();

// ───── Dashboard ─────
workspace.get('/dashboard', async (req, res) => {
  const a = req.actor!; a.require('view_dashboard');
  const pageId = req.query.page_id ? String(req.query.page_id) : null;
  if (pageId) await assertPageAccess(a, pageId);
  const given = Math.trunc(Number(req.query.tz_offset));
  const offset = Math.abs(given) <= 14 * 60 ? given : 0;
  let range: DashboardRange = (['day', 'week', 'month'] as const).find((r) => r === req.query.range) ?? 'month';
  if (req.query.from || req.query.to) {
    const from = String(req.query.from ?? ''), to = String(req.query.to ?? '');
    const problem = datesProblem(from, to, offset);
    if (problem) throw badRequest(problem);
    range = { from, to };
  }
  res.json(await dashboard(a, range, pageId, offset));
});

workspace.get('/search', async (req, res) => {
  const a = req.actor!;
  const term = String(req.query.q ?? '').trim().toLowerCase();
  if (term.length < 2) return res.json({ leads: [], templates: [], campaigns: [] });
  const v = visibilityFor(a);
  let leadsOut: any[] = [];
  if ((a.can('view_leads') || a.can('view_inbox')) && (v.fullName || v.psid)) {
    const params: unknown[] = []; const scope = leadScope(a, params);
    params.push(`%${likeTerm(term)}%`);
    const cond = v.fullName ? `(lower(l.name) LIKE $${params.length} OR l.psid LIKE $${params.length})` : `l.psid LIKE $${params.length}`;
    leadsOut = (await q(`SELECT l.id, l.name, l.psid, l.page_id, l.profile_pic_url FROM leads l WHERE ${scope} AND ${cond} LIMIT 8`, params)).map((l) => presentLead({ ...l, labels: [] }, v));
  }
  const templatesOut = await q(`SELECT id, COALESCE(title, name) AS name, meta_status FROM templates WHERE tenant_id=$1 AND rejection_reason IS DISTINCT FROM 'Archived' AND (lower(COALESCE(title, name)) LIKE $2 OR lower(body_text) LIKE $2) LIMIT 5`, [a.tenantId, `%${likeTerm(term)}%`]);
  const ownOnly = a.role === 'employee' && !a.can('view_employee_activity');
  const campaignsOut = a.can('view_campaign_results') ? await q(`SELECT id, name, status FROM campaigns WHERE tenant_id=$1 AND lower(name) LIKE $2 ${ownOnly ? 'AND created_by=$3' : ''} LIMIT 5`,
    [a.tenantId, `%${likeTerm(term)}%`, ...(ownOnly ? [a.userId] : [])]) : [];
  res.json({ leads: leadsOut, templates: templatesOut, campaigns: campaignsOut });
});

// ───── Logs ─────
workspace.get('/logs', async (req, res) => {
  const a = req.actor!; a.require('view_logs');
  const { limit, offset } = pageQuery(req.query);
  const params: unknown[] = [a.tenantId];
  let where = 'ml.tenant_id=$1';
  if (a.pageIds) { params.push(a.pageIds); where += ` AND ml.page_id = ANY($${params.length}::uuid[])`; }
  if (a.role === 'employee' && !a.can('view_employee_activity')) { params.push(a.userId); where += ` AND ml.sent_by_user_id=$${params.length}`; }
  if (req.query.page_id) { const id = String(req.query.page_id); await assertPageAccess(a, id); params.push(id); where += ` AND ml.page_id=$${params.length}`; }
  if (req.query.campaign_id) { params.push(String(req.query.campaign_id)); where += ` AND ml.campaign_id::text=$${params.length}`; }
  // Counted before the status filter, so each status tab can show its own number.
  const counts = await one(`SELECT count(*)::int AS all, count(*) FILTER (WHERE ml.status='sent')::int AS sent, count(*) FILTER (WHERE ml.status='failed')::int AS failed FROM message_logs ml WHERE ${where}`, params);
  let total = counts.all;
  if (req.query.status) {
    params.push(String(req.query.status)); where += ` AND ml.status=$${params.length}`;
    total = (await one(`SELECT count(*)::int n FROM message_logs ml WHERE ${where}`, params)).n;
  }
  const rows = await q(`SELECT ml.id, ml.page_id, ml.lead_id, ml.campaign_id, ml.kind, ml.status, ml.message_id, ml.error, ml.sent_at,
                               p.name AS page_name, p.picture_url AS page_picture_url, l.name, l.psid, l.profile_pic_url,
                               COALESCE(t.title, t.name) AS template_name, c.name AS campaign_name, u.name AS sent_by
                          FROM message_logs ml LEFT JOIN pages p ON p.id=ml.page_id LEFT JOIN leads l ON l.id=ml.lead_id
                          LEFT JOIN templates t ON t.id=ml.template_id LEFT JOIN campaigns c ON c.id=ml.campaign_id LEFT JOIN users u ON u.id=ml.sent_by_user_id
                         WHERE ${where} ORDER BY ml.sent_at DESC LIMIT ${limit} OFFSET ${offset}`, params);
  const v = visibilityFor(a);
  res.json({ total, counts, items: rows.map((r) => {
    // The lead's own name is dropped: only the name this viewer may see is sent.
    const { name, ...p } = presentLead({ ...r, name: r.name ?? '', psid: r.psid ?? '' }, v);
    return { ...p, lead_name: name, psid: r.psid ? p.psid : null, ...(r.error ? explainLogError(r.error) : {}) };
  }) });
});

// ───── Notifications ─────
/** What needs someone to act now, shown at the top of the bell on every screen. */
workspace.get('/alerts', async (req, res) => { res.json(await alerts(req.actor!)); });
workspace.get('/notifications', async (req, res) => {
  const a = req.actor!;
  res.json(await q(`SELECT * FROM notifications WHERE tenant_id=$1 AND (user_id IS NULL OR user_id=$2)
                     ${a.role === 'employee' ? `AND kind NOT IN ('payment','referral')` : ''} ORDER BY created_at DESC LIMIT 30`, [a.tenantId, a.userId]));
});
workspace.post('/notifications/read', async (req, res) => {
  const a = req.actor!;
  await q(`UPDATE notifications SET read_at=now() WHERE tenant_id=$1 AND (user_id IS NULL OR user_id=$2) AND read_at IS NULL`, [a.tenantId, a.userId]);
  res.json({ ok: true });
});

/** How long a customer may wait for a reply before this person is told. null is off. */
workspace.get('/profile/reply-alert', async (req, res) => {
  const a = req.actor!; a.require('view_inbox');
  res.json({ minutes: (await one('SELECT reply_alert_minutes AS m FROM users WHERE id=$1', [a.userId])).m });
});
workspace.put('/profile/reply-alert', async (req, res) => {
  const a = req.actor!; a.require('view_inbox');
  const { minutes } = parse(z.object({ minutes: z.number().refine((m) => REPLY_ALERT_MINUTES.includes(m), 'Pick one of the listed times').nullable() }), req.body);
  await q(`UPDATE users SET reply_alert_since = CASE WHEN $2::int IS NULL THEN NULL ELSE COALESCE(reply_alert_since, now()) END, reply_alert_minutes=$2 WHERE id=$1`, [a.userId, minutes]);
  res.json({ minutes });
});

// ───── Profile ─────
/** The uncropped photo is only needed when cropping again, so it isn't sent with every /me. */
workspace.get('/profile/avatar', async (req, res) => {
  const u = await one('SELECT avatar, avatar_source FROM users WHERE id=$1', [req.actor!.userId]);
  res.json({ avatar: u?.avatar ?? null, avatar_source: u?.avatar_source ?? null });
});

const dataImage = (max: number) => z.string().max(max, 'That photo is too big. Try a smaller one.').regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Upload a PNG, JPEG or WebP photo.');
// One of the animal avatars on a background color, as "animal:fox:blue".
const ANIMAL_AVATAR = new RegExp(`^animal:(${['tiger', 'cat', 'monkey', 'fox', 'rabbit', 'elephant', 'panda', 'dog', 'koala', 'penguin'].join('|')}):(${ROLE_COLORS.join('|')})$`);
workspace.put('/profile/avatar', async (req, res) => {
  const a = req.actor!;
  const b = parse(z.object({ avatar: z.string().nullable(), avatar_source: dataImage(150_000).nullable().default(null) }), req.body);
  if (b.avatar && !ANIMAL_AVATAR.test(b.avatar)) parse(dataImage(40_000), b.avatar);
  await q('UPDATE users SET avatar=$2, avatar_source=$3 WHERE id=$1', [a.userId, b.avatar, b.avatar?.startsWith('data:') ? b.avatar_source : null]);
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: b.avatar ? 'profile.photo_changed' : 'profile.photo_removed', req });
  res.json({ ok: true });
});

workspace.put('/profile', async (req, res) => {
  const a = req.actor!;
  const b = parse(z.object({ name: z.string().trim().min(1).max(100) }), req.body);
  await q('UPDATE users SET name=$2 WHERE id=$1', [a.userId, b.name]);
  res.json({ ok: true });
});

workspace.post('/profile/password', async (req, res) => {
  const a = req.actor!;
  const b = parse(z.object({ current_password: z.string(), new_password: z.string().min(8).max(200) }), req.body);
  const u = await one('SELECT password_hash FROM users WHERE id=$1', [a.userId]);
  if (!u.password_hash) throw badRequest('You sign in with Google, so you have no password yet. Use "Email me a reset link" to set one.');
  if (!(await bcrypt.compare(b.current_password, u.password_hash))) throw badRequest('Current password is incorrect');
  await q('UPDATE users SET password_hash=$2 WHERE id=$1', [a.userId, await bcrypt.hash(b.new_password, 12)]);
  // Revoke every other session; keep this one.
  await q('UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL', [a.userId, req.sessionId]);
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'auth.password_changed', req });
  res.json({ ok: true });
});

workspace.post('/profile/email', async (req, res) => {
  const a = req.actor!;
  const b = parse(z.object({ email: z.string().trim().toLowerCase().email() }), req.body);
  if (await one('SELECT 1 FROM users WHERE email=$1', [b.email])) throw conflict('That email is already in use');
  const token = await issueToken(a.userId, 'change_email', 24, { email: b.email });
  // Confirmation goes to the NEW address; the switch only happens once it is clicked.
  await sendEmail(b.email, 'Confirm your new Page Hero email', `Confirm this address for your Page Hero account: ${config.appUrl}/confirm-email?token=${token}`);
  res.json({ ok: true });
});

workspace.post('/profile/password-reset-email', async (req, res) => {
  const a = req.actor!;
  const token = await issueToken(a.userId, 'reset', 1);
  await sendEmail(a.email, 'Reset your Page Hero password', `Reset your password (valid 1 hour): ${config.appUrl}/reset-password?token=${token}`);
  res.json({ ok: true });
});

// ───── Referrals ─────
workspace.get('/referrals', requireCustomerAdmin, async (req, res) => {
  const a = req.actor!;
  const r = await one('SELECT * FROM referrals WHERE tenant_id=$1', [a.tenantId]);
  const reds = await q(`SELECT rr.created_at, rr.converted_plan, rr.bonus_awarded, rr.converted_at, t.name FROM referral_redemptions rr
                         JOIN tenants t ON t.id=rr.referred_tenant_id WHERE rr.referral_id=$1 ORDER BY rr.created_at DESC`, [r.id]);
  const table = await q(`SELECT b.plan_key, b.bonus_messages, p.name FROM referral_bonus_table b LEFT JOIN plans p ON p.key=b.plan_key ORDER BY b.bonus_messages`);
  // Referred workspaces are shown by initials only — they are other customers.
  res.json({ code: r.code, link: `${config.appUrl}/auth?ref=${r.code}`, bonus_balance: r.bonus_balance,
    referred: reds.length, converted: reds.filter((x) => x.converted_at).length,
    history: reds.map((x) => ({ ...x, name: x.name.slice(0, 2) + '•••' })), bonus_table: table });
});

// ───── Billing ─────
workspace.get('/billing', requireCustomerAdmin, async (req, res) => {
  const a = req.actor!;
  const plans = await q(`SELECT * FROM plans ORDER BY sort`);
  const sub = await one(`SELECT s.*, ${SUB_STATUS.replaceAll('status', 's.status')} AS status, p.key, p.name FROM subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.tenant_id=$1 ORDER BY s.created_at DESC LIMIT 1`, [a.tenantId]);
  const payments = await q(`SELECT p.id, p.amount_usd, p.method, p.status, p.review_note, p.created_at, p.reviewed_at, pl.name AS plan_name
                             FROM payments p JOIN plans pl ON pl.id=p.plan_id WHERE p.tenant_id=$1 ORDER BY p.created_at DESC`, [a.tenantId]);
  const settings = Object.fromEntries((await q(`SELECT key, value FROM platform_settings WHERE key IN ('bank','crypto','support')`)).map((r) => [r.key, r.value]));
  const t = await one('SELECT plan_id FROM tenants WHERE id=$1', [a.tenantId]);
  const wallet = (settings as any).crypto?.wallet_address;
  const crypto_qr = wallet ? await QRCode.toDataURL(wallet, { margin: 1, width: 320 }) : null;
  // What an early payment adds on top of its 30 days, per plan.
  const carried = Object.fromEntries(await Promise.all(plans.map(async (p) => [p.key, Math.floor(await carriedDays(a.tenantId, p))])));
  res.json({ crypto_qr, carried_days: carried, plans: plans.map((p) => (p.key === 'custom' ? { ...p, price_usd: null, is_current: p.id === t.plan_id } : { ...p, is_current: p.id === t.plan_id })),
    subscription: sub, payments, usage: await workspaceUsage(a.tenantId), payment_details: settings });
});

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.storage.maxReceiptBytes, files: 1 } });

workspace.post('/billing/payments', requireCustomerAdmin, upload.single('receipt'), async (req, res) => {
  const a = req.actor!;
  const b = parse(z.object({ plan_key: z.enum(['starter', 'basic', 'premium', 'business']), method: z.enum(['bank_transfer', 'crypto']), crypto_tx_id: z.string().trim().max(128).optional() }), req.body);
  if (!req.file) throw badRequest('Upload your payment receipt (image or PDF, max 5 MB)');
  const mime = sniffMime(req.file.buffer);
  if (!mime || !['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(mime)) throw badRequest('Receipt must be a PNG, JPEG, WEBP or PDF file');
  if (b.method === 'crypto' && !b.crypto_tx_id) throw badRequest('Enter the transaction ID (TXID) for crypto payments');
  if (await one(`SELECT 1 FROM payments WHERE tenant_id=$1 AND status='pending'`, [a.tenantId])) throw conflict('You already have a payment under review');
  // One transfer pays once. A rejected payment frees its ID, so a mistake can be corrected.
  const txid = b.method === 'crypto' ? b.crypto_tx_id!.replace(/^0x/i, '').toLowerCase() : null;
  const usedTxid = (db?: any) => one(`SELECT 1 FROM payments WHERE regexp_replace(lower(crypto_tx_id), '^0x', '')=$1 AND status<>'rejected'`, [txid], db);
  if (txid && await usedTxid()) throw conflict('This transaction ID was already used for a payment. Check it, or contact support.');
  const plan = await one('SELECT * FROM plans WHERE key=$1', [b.plan_key]);
  const key = newObjectKey(`receipts/${a.tenantId}`, mime === 'application/pdf' ? '.pdf' : path.extname(`x.${mime.split('/')[1]}`));
  await storage.put(key, req.file.buffer, mime);
  const p = await tx(async (db) => {
    // Two submissions at the same moment wait for each other here.
    if (txid) {
      await q('SELECT pg_advisory_xact_lock(hashtext($1))', [`txid:${txid}`], db);
      if (await usedTxid(db)) throw conflict('This transaction ID was already used for a payment. Check it, or contact support.');
    }
    return one(`INSERT INTO payments (tenant_id, user_id, plan_id, amount_usd, method, receipt_key, receipt_mime, crypto_tx_id)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, status, created_at`,
      [a.tenantId, a.userId, plan.id, plan.price_usd, b.method, key, mime, txid ? b.crypto_tx_id : null], db);
  });
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'payment.submitted', resourceType: 'payment', resourceId: p.id, metadata: { plan: b.plan_key, method: b.method }, req });
  res.status(201).json(p);
});

workspace.get('/billing/payments/:id/receipt', requireCustomerAdmin, async (req, res) => {
  const p = await one('SELECT receipt_key FROM payments WHERE id::text=$1 AND tenant_id=$2', [req.params.id, req.actor!.tenantId]);
  if (!p) throw notFound();
  res.json({ url: signedUrl(p.receipt_key) });
});

export { forbidden, tx, revokeUserSessions };
