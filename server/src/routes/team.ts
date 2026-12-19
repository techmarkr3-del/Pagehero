import { Router } from 'express';
import { q, one, tx } from '../db.js';
import { parse, uuid, z, pageQuery } from '../lib/validate.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { ALL_PERMISSIONS, ADMIN_ONLY, PERMISSIONS, PRESETS, type Permission } from '../lib/permissions.js';
import { audit } from '../lib/audit.js';
import { issueToken } from '../lib/tokens.js';
import { sendEmail } from '../lib/email.js';
import { joinableOwner } from '../lib/invites.js';
import { config } from '../config.js';
import { revokeUserSessions } from '../lib/session.js';
import { closeTenantConnections } from '../lib/realtime.js';
import { maskName, presentLead, visibilityFor } from '../lib/masking.js';
import { loadActor } from '../lib/actor.js';

/** Customer Admin only (mounted behind requireCustomerAdmin). */
export const team = Router();

async function loadEmployee(tenantId: string, id: string) {
  const e = await one(`SELECT * FROM users WHERE id::text=$1 AND tenant_id=$2 AND role='employee' AND status<>'deleted'`, [id, tenantId]);
  if (!e) throw notFound('Employee not found');
  return e;
}

team.get('/permissions', (_req, res) => res.json({ permissions: PERMISSIONS, admin_only: ADMIN_ONLY, presets: PRESETS }));

team.get('/employees', async (req, res) => {
  const a = req.actor!;
  const rows = await q(`SELECT u.id, u.email, u.name, u.status, u.created_at, u.last_login_at,
      COALESCE((SELECT json_agg(ep.page_id) FROM employee_pages ep WHERE ep.user_id=u.id), '[]') AS page_ids,
      (SELECT count(*)::int FROM employee_leads el WHERE el.user_id=u.id) AS assigned_leads,
      COALESCE((SELECT json_agg(permission_key) FROM employee_permissions WHERE user_id=u.id AND enabled), '[]') AS permissions,
      (SELECT row_to_json(x) FROM (SELECT max_campaigns_per_day, max_messages_per_campaign, max_messages_per_day, max_scheduled_campaigns FROM employee_limits WHERE user_id=u.id) x) AS limits,
      (SELECT count(*)::int FROM message_logs ml WHERE ml.sent_by_user_id=u.id AND ml.status='sent' AND ml.sent_at > now() - interval '30 days') AS messages_sent_30d,
      (SELECT count(*)::int FROM campaigns c WHERE c.created_by=u.id) AS campaigns,
      (SELECT count(*)::int FROM sessions s WHERE s.user_id=u.id AND s.revoked_at IS NULL AND s.expires_at > now()) AS active_sessions
    FROM users u WHERE u.tenant_id=$1 AND u.role='employee' AND u.status<>'deleted' ORDER BY u.created_at`, [a.tenantId]);
  const t = await one('SELECT employee_limit FROM tenants WHERE id=$1', [a.tenantId]);
  // People with their own (empty) account who were invited to join and haven't accepted yet.
  const pending_joins = await q(`SELECT DISTINCT ON (u.id) u.email, u.name, t.created_at, t.expires_at FROM auth_tokens t JOIN users u ON u.id=t.user_id
      WHERE t.kind='invite' AND t.used_at IS NULL AND t.expires_at > now() AND t.payload->>'join_tenant' = $1 ORDER BY u.id, t.created_at DESC`, [a.tenantId]);
  res.json({ seat_limit: t.employee_limit, seats_used: rows.length, employees: rows, pending_joins });
});

const permsBody = z.array(z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]])).max(ALL_PERMISSIONS.length);

async function setPermissions(db: any, userId: string, perms: Permission[]) {
  await q('DELETE FROM employee_permissions WHERE user_id=$1', [userId], db);
  for (const p of perms.filter((p) => !ADMIN_ONLY.includes(p))) await q('INSERT INTO employee_permissions VALUES ($1,$2,true)', [userId, p], db);
}

async function validPages(tenantId: string, ids: string[]) {
  const rows = await q('SELECT id FROM pages WHERE tenant_id=$1 AND id = ANY($2::uuid[])', [tenantId, ids]);
  if (rows.length !== new Set(ids).size) throw notFound('Page not found');
}

team.post('/employees', async (req, res) => {
  const a = req.actor!;
  const b = parse(z.object({ email: z.string().trim().toLowerCase().email(), name: z.string().trim().max(100).default(''),
    preset: z.enum(['none', 'agent', 'campaigner']).default('agent'), permissions: permsBody.optional(), page_ids: z.array(uuid).max(200).default([]) }), req.body);
  await validPages(a.tenantId, b.page_ids);
  const permissions = b.permissions ?? PRESETS[b.preset];
  const inviter = a.name || a.email;
  const existing = await one('SELECT id, tenant_id, status FROM users WHERE email=$1', [b.email]);
  if (existing) {
    if (existing.id === a.userId) throw conflict('That is your own email. Invite your teammate with their email address.');
    if (existing.tenant_id === a.tenantId) throw conflict('That person is already on your team. Use "Invite link" on their row if they haven\'t joined yet.');
    // Someone who signed up on their own can still join, as long as their own workspace is empty.
    const owner = await joinableOwner(b.email);
    await seatCheck(a.tenantId);
    if (owner === 'employee') throw conflict('That email is already an employee in another Page Hero workspace. They need to be removed there first, or use a different email.');
    if (owner === 'busy' || !owner) throw conflict('That email already runs its own Page Hero workspace with Pages, teammates or payments, so it can\'t join yours. Ask them to use a different email.');
    const token = await issueToken(owner.id, 'invite', 72, { join_tenant: a.tenantId, permissions, page_ids: b.page_ids, invited_by: a.userId });
    const url = `${config.appUrl}/invite?token=${token}`;
    const sent = await sendEmail(b.email, `${inviter} invited you to Page Hero`, `${inviter} invited you to join their Page Hero workspace. Sign in with your existing password to accept: ${url}`);
    await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'employee.invited', metadata: { email: b.email, existing_account: true }, req });
    return res.status(201).json({ id: null, existing_account: true, invite_url: url, email_sent: sent });
  }
  const id = await tx(async (db) => {
    await seatCheck(a.tenantId, db);
    const u = await one(`INSERT INTO users (tenant_id, email, name, role, status) VALUES ($1,$2,$3,'employee','invited') RETURNING id`, [a.tenantId, b.email, b.name], db);
    await setPermissions(db, u.id, permissions);
    for (const p of b.page_ids) await q('INSERT INTO employee_pages VALUES ($1,$2)', [u.id, p], db);
    await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'employee.invited', resourceType: 'user', resourceId: u.id, metadata: { email: b.email }, req }, db);
    return u.id as string;
  });
  const { url, sent } = await sendInvite(id, b.email, inviter);
  res.status(201).json({ id, invite_url: url, email_sent: sent });
});

/** Seats count active and invited employees. Inside a transaction it locks the tenant row so parallel invites can't overshoot. */
async function seatCheck(tenantId: string, db?: Parameters<typeof one>[2]) {
  const t = await one(`SELECT employee_limit FROM tenants WHERE id=$1 ${db ? 'FOR UPDATE' : ''}`, [tenantId], db);
  const used = await one(`SELECT count(*)::int n FROM users WHERE tenant_id=$1 AND role='employee' AND status<>'deleted'`, [tenantId], db);
  if (used.n >= t.employee_limit) throw badRequest(`Your plan includes ${t.employee_limit} employee seat(s). Upgrade to add more.`);
}

async function sendInvite(userId: string, email: string, inviter: string) {
  const token = await issueToken(userId, 'invite', 72);
  const url = `${config.appUrl}/invite?token=${token}`;
  const sent = await sendEmail(email, `${inviter} invited you to Page Hero`, `You've been invited to a Page Hero workspace. Set your password to get started: ${url}`);
  return { url, sent };
}

team.post('/employees/:id/resend', async (req, res) => {
  const a = req.actor!;
  const e = await loadEmployee(a.tenantId, req.params.id);
  if (e.status !== 'invited') throw badRequest('This employee already accepted their invite');
  // A fresh link each time: the owner can copy it when the email doesn't arrive.
  const { url, sent } = await sendInvite(e.id, e.email, a.name || a.email);
  res.json({ ok: true, invite_url: url, email_sent: sent });
});

/** A new link for a pending join invite (the old one stops working), or cancel it. */
team.post('/joins/resend', async (req, res) => {
  const a = req.actor!;
  const b = parse(z.object({ email: z.string().trim().toLowerCase().email() }), req.body);
  const prev = await one(`SELECT t.user_id, t.payload FROM auth_tokens t JOIN users u ON u.id=t.user_id
      WHERE u.email=$1 AND t.kind='invite' AND t.used_at IS NULL AND t.expires_at > now() AND t.payload->>'join_tenant'=$2 ORDER BY t.created_at DESC LIMIT 1`, [b.email, a.tenantId]);
  if (!prev) throw notFound('No pending invite for that email');
  const token = await issueToken(prev.user_id, 'invite', 72, prev.payload);
  const url = `${config.appUrl}/invite?token=${token}`;
  const inviter = a.name || a.email;
  const sent = await sendEmail(b.email, `${inviter} invited you to Page Hero`, `${inviter} invited you to join their Page Hero workspace. Sign in with your existing password to accept: ${url}`);
  res.json({ ok: true, invite_url: url, email_sent: sent });
});

team.post('/joins/cancel', async (req, res) => {
  const a = req.actor!;
  const b = parse(z.object({ email: z.string().trim().toLowerCase().email() }), req.body);
  await q(`UPDATE auth_tokens SET used_at=now() WHERE kind='invite' AND used_at IS NULL AND payload->>'join_tenant'=$2
             AND user_id=(SELECT id FROM users WHERE email=$1)`, [b.email, a.tenantId]);
  res.json({ ok: true });
});

team.put('/employees/:id', async (req, res) => {
  const a = req.actor!;
  const e = await loadEmployee(a.tenantId, req.params.id);
  const b = parse(z.object({
    name: z.string().trim().max(100).optional(), permissions: permsBody.optional(), page_ids: z.array(uuid).max(200).optional(),
    limits: z.object({ max_campaigns_per_day: z.number().int().min(0).nullable(), max_messages_per_campaign: z.number().int().min(0).nullable(),
      max_messages_per_day: z.number().int().min(0).nullable(), max_scheduled_campaigns: z.number().int().min(0).nullable() }).partial().optional(),
  }), req.body);
  if (b.page_ids) await validPages(a.tenantId, b.page_ids);
  await tx(async (db) => {
    if (b.name !== undefined) await q('UPDATE users SET name=$2 WHERE id=$1', [e.id, b.name], db);
    if (b.permissions) {
      await setPermissions(db, e.id, b.permissions);
      await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'employee.permissions_changed', resourceType: 'user', resourceId: e.id, metadata: { permissions: b.permissions }, req }, db);
    }
    if (b.page_ids) {
      await q('DELETE FROM employee_pages WHERE user_id=$1', [e.id], db);
      for (const p of b.page_ids) await q('INSERT INTO employee_pages VALUES ($1,$2)', [e.id, p], db);
      await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'employee.pages_changed', resourceType: 'user', resourceId: e.id, metadata: { page_ids: b.page_ids }, req }, db);
    }
    if (b.limits) {
      await q(`INSERT INTO employee_limits (user_id, max_campaigns_per_day, max_messages_per_campaign, max_messages_per_day, max_scheduled_campaigns)
               VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id) DO UPDATE SET max_campaigns_per_day=$2, max_messages_per_campaign=$3, max_messages_per_day=$4, max_scheduled_campaigns=$5`,
        [e.id, b.limits.max_campaigns_per_day ?? null, b.limits.max_messages_per_campaign ?? null, b.limits.max_messages_per_day ?? null, b.limits.max_scheduled_campaigns ?? null], db);
    }
  });
  res.json({ ok: true });
});

team.post('/employees/:id/status', async (req, res) => {
  const a = req.actor!;
  const e = await loadEmployee(a.tenantId, req.params.id);
  const b = parse(z.object({ active: z.boolean() }), req.body);
  if (e.status === 'invited') throw badRequest('Employee has not accepted their invite yet');
  await q(`UPDATE users SET status=$2 WHERE id=$1`, [e.id, b.active ? 'active' : 'suspended']);
  if (!b.active) {
    await revokeUserSessions(e.id);
    closeTenantConnections(a.tenantId, e.id);
    // Deactivation stops any of their scheduled/awaiting-approval campaigns.
    await q(`UPDATE campaigns SET status='cancelled' WHERE created_by=$1 AND status IN ('scheduled','pending_approval')`, [e.id]);
  }
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: b.active ? 'employee.reactivated' : 'employee.deactivated', resourceType: 'user', resourceId: e.id, req });
  res.json({ ok: true });
});

team.post('/employees/:id/revoke-sessions', async (req, res) => {
  const a = req.actor!;
  const e = await loadEmployee(a.tenantId, req.params.id);
  await revokeUserSessions(e.id);
  closeTenantConnections(a.tenantId, e.id);
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'employee.sessions_revoked', resourceType: 'user', resourceId: e.id, req });
  res.json({ ok: true });
});

/** Removal never deletes business data: leads are reassigned, history keeps the employee reference. */
team.delete('/employees/:id', async (req, res) => {
  const a = req.actor!;
  const e = await loadEmployee(a.tenantId, req.params.id);
  const b = parse(z.object({ reassign_to: uuid.nullish() }), req.body ?? {});
  if (b.reassign_to) await loadEmployee(a.tenantId, b.reassign_to);
  const summary = await tx(async (db) => {
    const leadsN = (await one('SELECT count(*)::int n FROM employee_leads WHERE user_id=$1', [e.id], db)).n;
    if (b.reassign_to) {
      await q(`INSERT INTO employee_leads (user_id, lead_id) SELECT $2, lead_id FROM employee_leads WHERE user_id=$1 ON CONFLICT DO NOTHING`, [e.id, b.reassign_to], db);
      await q(`INSERT INTO employee_pages (user_id, page_id) SELECT $2, page_id FROM employee_pages WHERE user_id=$1 ON CONFLICT DO NOTHING`, [e.id, b.reassign_to], db);
    }
    const cancelled = await q(`UPDATE campaigns SET status='cancelled' WHERE created_by=$1 AND status IN ('scheduled','pending_approval') RETURNING id`, [e.id], db);
    await q('DELETE FROM employee_leads WHERE user_id=$1', [e.id], db);
    await q('DELETE FROM employee_pages WHERE user_id=$1', [e.id], db);
    await q('DELETE FROM employee_permissions WHERE user_id=$1', [e.id], db);
    // Free the email for reuse while keeping the row for historical references.
    await q(`UPDATE users SET status='deleted', password_hash=NULL, email = 'deleted+' || id || '@removed.invalid' WHERE id=$1`, [e.id], db);
    await revokeUserSessions(e.id, db);
    await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'employee.removed', resourceType: 'user', resourceId: e.id,
      metadata: { email: e.email, reassigned_leads: b.reassign_to ? leadsN : 0, cancelled_campaigns: cancelled.length }, req }, db);
    return { reassigned_leads: b.reassign_to ? leadsN : 0, cancelled_campaigns: cancelled.length };
  });
  closeTenantConnections(a.tenantId, e.id);
  res.json({ ok: true, ...summary });
});

// ───── Security & privacy ─────
const settingsBody = z.object({
  mask_customer_names: z.boolean(), customer_photo_mode: z.enum(['show', 'blur', 'hide']), hide_customer_profiles: z.boolean(),
  hide_phone: z.boolean(), hide_email: z.boolean(), hide_psid: z.boolean(), mask_page_names: z.boolean(), hide_page_names: z.boolean(), hide_page_photos: z.boolean(),
  hide_page_links: z.boolean(), employee_lead_scope: z.enum(['all', 'assigned_pages', 'assigned_leads']),
  require_campaign_approval: z.boolean(), restrict_lead_export: z.boolean(),
}).partial();

team.get('/security', async (req, res) => res.json(await one('SELECT * FROM security_settings WHERE tenant_id=$1', [req.actor!.tenantId])));

team.put('/security', async (req, res) => {
  const a = req.actor!;
  const b = parse(settingsBody, req.body);
  const keys = Object.keys(b);
  if (!keys.length) throw badRequest('Nothing to update');
  const before = await one('SELECT * FROM security_settings WHERE tenant_id=$1', [a.tenantId]);
  // Only real changes are saved and logged, so the Activity log isn't filled with no-op entries.
  const changed = keys.filter((k) => before[k] !== (b as any)[k]);
  if (!changed.length) return res.json(before);
  keys.splice(0, keys.length, ...changed);
  const sets = keys.map((k, i) => `${k}=$${i + 2}`).join(', ');
  const after = await one(`UPDATE security_settings SET ${sets}, updated_at=now() WHERE tenant_id=$1 RETURNING *`, [a.tenantId, ...keys.map((k) => (b as any)[k])]);
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'privacy.settings_changed',
    metadata: Object.fromEntries(keys.map((k) => [k, { from: before[k], to: after[k] }])), req });
  res.json(after);
});

/** Preview what an employee would see, using proposed (unsaved) settings and that employee's permissions. */
team.post('/security/preview', async (req, res) => {
  const a = req.actor!;
  const b = parse(z.object({ settings: settingsBody, employee_id: uuid.nullish() }), req.body);
  const sample = await one(`SELECT l.*, p.name AS page_name, p.picture_url AS page_picture_url, p.link AS page_link FROM leads l JOIN pages p ON p.id=l.page_id
                             WHERE l.tenant_id=$1 ORDER BY l.last_message_at DESC NULLS LAST LIMIT 1`, [a.tenantId])
    ?? { id: '0000', page_id: '0000', name: 'Muhammad Ahmed Khan', psid: '6029384756102938', phone: '+15551234567', email: 'customer@example.com', profile_pic_url: null, notes: 'VIP customer', page_name: 'Your Page', page_picture_url: null, page_link: 'https://facebook.com/yourpage' };
  let perms = new Set<Permission>(PRESETS.agent);
  if (b.employee_id) {
    const e = await loadEmployee(a.tenantId, b.employee_id);
    const loaded = e.status === 'active' ? await loadActor(e.id) : null;
    perms = loaded ? loaded.perms : new Set((await q('SELECT permission_key FROM employee_permissions WHERE user_id=$1 AND enabled', [e.id])).map((r) => r.permission_key));
  }
  const hypothetical = { ...a, role: 'employee' as const, perms, settings: { ...a.settings, ...b.settings },
    can(p: Permission) { return perms.has(p); }, require() {} };
  res.json({ preview: presentLead({ ...sample, labels: [] }, visibilityFor(hypothetical)), example_mask: maskName('Muhammad Ahmed Khan') });
});

team.get('/audit', async (req, res) => {
  const a = req.actor!;
  const { limit, offset } = pageQuery(req.query);
  const rows = await q(`SELECT al.id, al.action, al.actor_role, al.resource_type, al.resource_id, al.metadata_json, al.ip_address, al.created_at, u.name AS actor_name, u.email AS actor_email
                          FROM audit_logs al LEFT JOIN users u ON u.id=al.actor_user_id
                         WHERE al.tenant_id=$1 AND al.actor_role <> 'super_admin' ORDER BY al.created_at DESC LIMIT ${limit} OFFSET ${offset}`, [a.tenantId]);
  res.json(rows);
});
