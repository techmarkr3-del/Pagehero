import { Router } from 'express';
import { q, one, tx, type Queryable } from '../db.js';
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
import { presentLead, visibilityFor } from '../lib/masking.js';
import { BUILTIN_TEMPLATES, ROLE_COLORS, ROLE_ICONS, accessFromLegacy, accessSchema, cleanPermissions, limitsSchema, saveAccess, saveLimits, type EmployeeAccess } from '../lib/access.js';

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
  const rows = await q(`SELECT u.id, u.email, u.name, u.avatar, u.status, u.created_at, u.last_login_at,
      COALESCE((SELECT json_agg(ep.page_id) FROM employee_pages ep WHERE ep.user_id=u.id), '[]') AS page_ids,
      (SELECT count(*)::int FROM employee_leads el WHERE el.user_id=u.id) AS assigned_leads,
      COALESCE((SELECT json_agg(permission_key) FROM employee_permissions WHERE user_id=u.id AND enabled), '[]') AS permissions,
      (SELECT row_to_json(x) FROM (SELECT max_campaigns_per_day, max_messages_per_campaign, max_messages_per_day, max_scheduled_campaigns FROM employee_limits WHERE user_id=u.id) x) AS limits,
      (SELECT row_to_json(x) FROM (SELECT customer_name, customer_photo, show_phone, show_email, show_psid, page_name, show_page_photo, show_page_link, lead_scope, campaign_approval FROM employee_access WHERE user_id=u.id) x) AS access,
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
  for (const p of cleanPermissions(perms)) await q('INSERT INTO employee_permissions VALUES ($1,$2,true)', [userId, p], db);
}

/**
 * The access an invite or edit asks for. A template sets the starting point; anything sent alongside it wins.
 * Callers that only send the old view_* permissions get the matching visibility.
 */
function resolveAccess(b: { preset?: string; permissions?: Permission[]; access?: EmployeeAccess }) {
  const base = BUILTIN_TEMPLATES.find((t) => t.id === (b.preset ?? 'agent')) ?? BUILTIN_TEMPLATES[0];
  const permissions = b.permissions ?? base.permissions;
  const access = b.access ?? (b.permissions ? accessFromLegacy(b.permissions) : base.access);
  return { permissions, access };
}

async function validPages(tenantId: string, ids: string[]) {
  const rows = await q('SELECT id FROM pages WHERE tenant_id=$1 AND id = ANY($2::uuid[])', [tenantId, ids]);
  if (rows.length !== new Set(ids).size) throw notFound('Page not found');
}

team.post('/employees', async (req, res) => {
  const a = req.actor!;
  const b = parse(z.object({ email: z.string().trim().toLowerCase().email(), name: z.string().trim().max(100).default(''),
    preset: z.enum(['none', 'agent', 'campaigner']).default('agent'), permissions: permsBody.optional(), access: accessSchema.optional(),
    limits: limitsSchema.optional(), page_ids: z.array(uuid).max(200).default([]) }), req.body);
  await validPages(a.tenantId, b.page_ids);
  const { permissions, access } = resolveAccess(b);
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
    const token = await issueToken(owner.id, 'invite', 72, { join_tenant: a.tenantId, permissions, access, limits: b.limits ?? null, page_ids: b.page_ids, invited_by: a.userId });
    const url = `${config.appUrl}/invite?token=${token}`;
    const sent = await sendEmail(b.email, `${inviter} invited you to Page Hero`, `${inviter} invited you to join their Page Hero workspace. Sign in with your existing password to accept: ${url}`);
    await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'employee.invited', metadata: { email: b.email, existing_account: true }, req });
    return res.status(201).json({ id: null, existing_account: true, invite_url: url, email_sent: sent });
  }
  const id = await tx(async (db) => {
    await seatCheck(a.tenantId, db);
    const u = await one(`INSERT INTO users (tenant_id, email, name, role, status) VALUES ($1,$2,$3,'employee','invited') RETURNING id`, [a.tenantId, b.email, b.name], db);
    await setPermissions(db, u.id, permissions);
    await saveAccess(u.id, access, db);
    if (b.limits) await saveLimits(u.id, b.limits, db);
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
    access: accessSchema.optional(), limits: limitsSchema.optional(),
  }), req.body);
  if (b.page_ids) await validPages(a.tenantId, b.page_ids);
  await tx(async (db) => {
    if (b.name !== undefined) await q('UPDATE users SET name=$2 WHERE id=$1', [e.id, b.name], db);
    if (b.permissions) {
      await setPermissions(db, e.id, b.permissions);
      await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'employee.permissions_changed', resourceType: 'user', resourceId: e.id, metadata: { permissions: cleanPermissions(b.permissions) }, req }, db);
    }
    if (b.access) {
      await saveAccess(e.id, b.access, db);
      await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'employee.visibility_changed', resourceType: 'user', resourceId: e.id, metadata: { access: b.access }, req }, db);
    }
    if (b.page_ids) {
      await q('DELETE FROM employee_pages WHERE user_id=$1', [e.id], db);
      for (const p of b.page_ids) await q('INSERT INTO employee_pages VALUES ($1,$2)', [e.id, p], db);
      await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'employee.pages_changed', resourceType: 'user', resourceId: e.id, metadata: { page_ids: b.page_ids }, req }, db);
    }
    if (b.limits) await saveLimits(e.id, b.limits, db);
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
    await q(`UPDATE users SET status='deleted', password_hash=NULL, google_sub=NULL, email = 'deleted+' || id || '@removed.invalid' WHERE id=$1`, [e.id], db);
    await revokeUserSessions(e.id, db);
    await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'employee.removed', resourceType: 'user', resourceId: e.id,
      metadata: { email: e.email, reassigned_leads: b.reassign_to ? leadsN : 0, cancelled_campaigns: cancelled.length }, req }, db);
    return { reassigned_leads: b.reassign_to ? leadsN : 0, cancelled_campaigns: cancelled.length };
  });
  closeTenantConnections(a.tenantId, e.id);
  res.json({ ok: true, ...summary });
});

// Security & privacy moved onto each employee. A tab opened before that change still calls these.
team.all(['/security', '/security/preview'], (_req, res) => res.status(410).json({ error: 'Security & privacy moved to Employees. Reload the page to see the new version.', code: 'moved' }));

// ───── Access templates ─────
function dataImage(max: number) {
  return z.string().max(max, 'That picture is too big. Try a smaller one.').regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Upload a PNG, JPEG or WebP picture.');
}
const templateBody = z.object({ name: z.string().trim().min(1).max(60), permissions: permsBody, access: accessSchema, limits: limitsSchema.default({}),
  icon: z.enum(ROLE_ICONS).default('bookmark'), color: z.enum(ROLE_COLORS).default('stone'),
  // The app resizes pictures to 128px before upload, so a real one is a few KB.
  image: dataImage(40_000).nullable().default(null),
  // The uploaded picture before cropping (at most 512px), kept so it can be cropped again later.
  image_source: dataImage(150_000).nullable().default(null),
  // Left out (e.g. by a tab opened before roles had Pages): the role's Pages stay as they are.
  page_ids: z.array(uuid).max(200).optional() });
const TEMPLATE_COLS = `id, name, permissions, access, limits, icon, color, image, image_source, updated_at,
  COALESCE((SELECT json_agg(tp.page_id) FROM access_template_pages tp WHERE tp.template_id=access_templates.id), '[]') AS page_ids`;

/** Replaces a role's Pages and returns them, or keeps the ones it has when none were sent. */
async function saveTemplatePages(db: Queryable, row: { id: string; page_ids: string[] }, ids?: string[]) {
  if (!ids) return row.page_ids;
  const pages = [...new Set(ids)];
  await q('DELETE FROM access_template_pages WHERE template_id=$1', [row.id], db);
  for (const p of pages) await q('INSERT INTO access_template_pages VALUES ($1,$2)', [row.id, p], db);
  return pages;
}

team.get('/templates', async (req, res) => {
  const saved = await q(`SELECT ${TEMPLATE_COLS} FROM access_templates WHERE tenant_id=$1 ORDER BY lower(name)`, [req.actor!.tenantId]);
  const t = await one<{ hidden_roles: string[] }>('SELECT hidden_roles FROM tenants WHERE id=$1', [req.actor!.tenantId]);
  const hidden = t?.hidden_roles ?? [];
  res.json({
    builtin: BUILTIN_TEMPLATES.filter((b) => !hidden.includes(b.id)),
    hidden: BUILTIN_TEMPLATES.filter((b) => hidden.includes(b.id)),
    saved: saved.map((t) => ({ ...t, builtin: false })),
  });
});

/** Built-in roles can't be changed, but a workspace can take them off its list and bring them back. */
team.post('/templates/:id/restore', async (req, res) => {
  const a = req.actor!;
  const b = BUILTIN_TEMPLATES.find((t) => t.id === req.params.id);
  if (!b) throw notFound('Template not found');
  await one('UPDATE tenants SET hidden_roles = array_remove(hidden_roles, $2) WHERE id=$1 RETURNING id', [a.tenantId, b.id]);
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'access_template.restored', resourceType: 'access_template', resourceId: b.id, metadata: { name: b.name }, req });
  res.json({ ok: true });
});

/** Saving under a name that already exists updates that template. */
team.post('/templates', async (req, res) => {
  const a = req.actor!;
  const b = parse(templateBody, req.body);
  if (BUILTIN_TEMPLATES.some((t) => t.name.toLowerCase() === b.name.toLowerCase())) throw conflict(`"${b.name}" is a built-in template. Choose another name.`);
  if (b.page_ids) await validPages(a.tenantId, b.page_ids);
  const existing = await one('SELECT id FROM access_templates WHERE tenant_id=$1 AND lower(name)=lower($2)', [a.tenantId, b.name]);
  const row = await tx(async (db) => {
    const t = await one(`INSERT INTO access_templates (tenant_id, name, permissions, access, limits, icon, color, image, image_source) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (tenant_id, lower(name)) DO UPDATE SET name=EXCLUDED.name, permissions=EXCLUDED.permissions, access=EXCLUDED.access, limits=EXCLUDED.limits,
        icon=EXCLUDED.icon, color=EXCLUDED.color, image=EXCLUDED.image, image_source=EXCLUDED.image_source, updated_at=now()
      RETURNING ${TEMPLATE_COLS}`,
    [a.tenantId, b.name, JSON.stringify(cleanPermissions(b.permissions)), JSON.stringify(b.access), JSON.stringify(b.limits), b.icon, b.color, b.image, b.image_source], db);
    return { ...t, page_ids: await saveTemplatePages(db, t, b.page_ids) };
  });
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: existing ? 'access_template.updated' : 'access_template.created', resourceType: 'access_template', resourceId: row.id, metadata: { name: b.name }, req });
  res.status(existing ? 200 : 201).json({ ...row, builtin: false, updated: !!existing });
});

/** Edit a saved role in place, including its name and avatar. People who have it keep their current access. */
team.put('/templates/:id', async (req, res) => {
  const a = req.actor!;
  const b = parse(templateBody, req.body);
  if (BUILTIN_TEMPLATES.some((t) => t.id === req.params.id)) throw badRequest('Built-in roles can’t be changed. Save a copy under a new name.');
  if (BUILTIN_TEMPLATES.some((t) => t.name.toLowerCase() === b.name.toLowerCase())) throw conflict(`"${b.name}" is a built-in template. Choose another name.`);
  const clash = await one('SELECT id FROM access_templates WHERE tenant_id=$1 AND lower(name)=lower($2) AND id::text<>$3', [a.tenantId, b.name, req.params.id]);
  if (clash) throw conflict(`You already have a role called "${b.name}".`);
  if (b.page_ids) await validPages(a.tenantId, b.page_ids);
  const row = await tx(async (db) => {
    const t = await one(`UPDATE access_templates SET name=$3, permissions=$4, access=$5, limits=$6, icon=$7, color=$8, image=$9, image_source=$10, updated_at=now()
      WHERE id::text=$1 AND tenant_id=$2 RETURNING ${TEMPLATE_COLS}`,
    [req.params.id, a.tenantId, b.name, JSON.stringify(cleanPermissions(b.permissions)), JSON.stringify(b.access), JSON.stringify(b.limits), b.icon, b.color, b.image, b.image_source], db);
    return t && { ...t, page_ids: await saveTemplatePages(db, t, b.page_ids) };
  });
  if (!row) throw notFound('Template not found');
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'access_template.updated', resourceType: 'access_template', resourceId: row.id, metadata: { name: b.name }, req });
  res.json({ ...row, builtin: false, updated: true });
});

team.delete('/templates/:id', async (req, res) => {
  const a = req.actor!;
  const b = BUILTIN_TEMPLATES.find((t) => t.id === req.params.id);
  if (b) {
    await one('UPDATE tenants SET hidden_roles = array_append(array_remove(hidden_roles, $2), $2) WHERE id=$1 RETURNING id', [a.tenantId, b.id]);
    await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'access_template.deleted', resourceType: 'access_template', resourceId: b.id, metadata: { name: b.name, builtin: true }, req });
    return res.json({ ok: true });
  }
  const row = await one('DELETE FROM access_templates WHERE id::text=$1 AND tenant_id=$2 RETURNING name', [req.params.id, a.tenantId]);
  if (!row) throw notFound('Template not found');
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'access_template.deleted', resourceType: 'access_template', resourceId: req.params.id, metadata: { name: row.name }, req });
  res.json({ ok: true });
});

/** Made-up customers for the preview, so it never shows a real customer's details. */
const SAMPLE_NAMES = ['Emily Carter', 'Jessica Miller', 'Ashley Johnson', 'Madison Brooks', 'Olivia Bennett', 'Hannah Collins', 'Sarah Mitchell', 'Lauren Hayes'];
const SAMPLE_PAGES = ['Real Developers', 'Sunset Realty Group', 'Blue Harbor Dental', 'Maple Street Bakery', 'Summit Fitness Club', 'Golden Gate Auto Care', 'Lakeside Home Builders', 'Pine Valley Pet Clinic'];

/** What an employee with these (unsaved) settings would see, shown on a made-up customer. */
team.post('/employees/preview', async (req, res) => {
  const a = req.actor!;
  const b = parse(z.object({ permissions: permsBody.default([]), access: accessSchema, seed: z.number().int().min(0).max(1_000_000).optional() }), req.body);
  const seed = b.seed ?? 0;
  const name = SAMPLE_NAMES[seed % SAMPLE_NAMES.length];
  const sample = { id: '0000', page_id: '3f2a0000', name, psid: '6029384756102938', phone: `+1212555${String(100 + (seed % 100)).padStart(4, '0')}`, email: `${name.toLowerCase().replace(' ', '.')}@example.com`,
    profile_pic_url: null, notes: '', page_name: SAMPLE_PAGES[Math.floor(seed / SAMPLE_NAMES.length) % SAMPLE_PAGES.length], page_picture_url: null, page_link: null };
  const perms = new Set<Permission>(cleanPermissions(b.permissions));
  const hypothetical = { ...a, role: 'employee' as const, perms, access: b.access, can(p: Permission) { return perms.has(p); }, require() {} };
  res.json({ preview: presentLead({ ...sample, labels: [] }, visibilityFor(hypothetical)) });
});

/** The tabs of the Activity log, each by the first part of an action's name ("auth.login" → "auth"). */
const ACTIVITY_GROUPS: Record<string, string[]> = {
  sign_ins: ['auth'],
  team: ['employee', 'access_template'],
  messaging: ['campaign', 'template', 'lead', 'page'],
  account: ['account', 'profile', 'payment'],
};
team.get('/audit', async (req, res) => {
  const a = req.actor!;
  const { limit, offset } = pageQuery(req.query);
  const params: unknown[] = [a.tenantId];
  let where = `al.tenant_id=$1 AND al.actor_role <> 'super_admin'`;
  if (req.query.group) {
    const group = String(req.query.group);
    if (!Object.hasOwn(ACTIVITY_GROUPS, group)) throw badRequest('Unknown group');
    params.push(ACTIVITY_GROUPS[group]); where += ` AND split_part(al.action, '.', 1) = ANY($${params.length})`;
  }
  const total = (await one(`SELECT count(*)::int n FROM audit_logs al WHERE ${where}`, params)).n;
  // target_name is who or what the action was done to: an employee, lead, Page or campaign.
  const items = await q(`SELECT al.id, al.action, al.actor_role, al.metadata_json, al.ip_address, al.user_agent, al.created_at,
                                u.name AS actor_name, u.email AS actor_email, u.avatar AS actor_avatar, COALESCE(tu.name, l.name, p.name, c.name) AS target_name
                           FROM audit_logs al LEFT JOIN users u ON u.id=al.actor_user_id
                           LEFT JOIN users tu ON al.resource_type='user' AND tu.id::text=al.resource_id AND tu.tenant_id=al.tenant_id
                           LEFT JOIN leads l ON al.resource_type='lead' AND l.id::text=al.resource_id AND l.tenant_id=al.tenant_id
                           LEFT JOIN pages p ON al.resource_type='page' AND p.id::text=al.resource_id AND p.tenant_id=al.tenant_id
                           LEFT JOIN campaigns c ON al.resource_type='campaign' AND c.id::text=al.resource_id AND c.tenant_id=al.tenant_id
                          WHERE ${where} ORDER BY al.created_at DESC, al.id DESC LIMIT ${limit} OFFSET ${offset}`, params);
  res.json({ total, items });
});
