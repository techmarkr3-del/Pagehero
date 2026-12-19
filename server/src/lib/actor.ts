import { q, one } from '../db.js';
import { ADMIN_ONLY, type Permission } from './permissions.js';
import { forbidden, notFound } from './errors.js';

export interface SecuritySettings {
  mask_customer_names: boolean; customer_photo_mode: 'show' | 'blur' | 'hide'; hide_customer_profiles: boolean;
  hide_phone: boolean; hide_email: boolean; hide_psid: boolean; mask_page_names: boolean; hide_page_names: boolean; hide_page_photos: boolean;
  hide_page_links: boolean; employee_lead_scope: 'all' | 'assigned_pages' | 'assigned_leads';
  require_campaign_approval: boolean; restrict_lead_export: boolean;
}

export interface Actor {
  userId: string;
  tenantId: string;
  email: string;
  name: string;
  role: 'customer_admin' | 'employee';
  tenantStatus: string;
  perms: Set<Permission>;
  settings: SecuritySettings;
  /** null = all Pages in the tenant (Customer Admin). */
  pageIds: string[] | null;
  can(p: Permission): boolean;
  require(p: Permission): void;
}

export async function loadActor(userId: string): Promise<Actor | null> {
  const u = await one(
    `SELECT u.id, u.tenant_id, u.email, u.name, u.role, u.status, t.status AS tenant_status
       FROM users u JOIN tenants t ON t.id = u.tenant_id WHERE u.id = $1`, [userId]);
  if (!u || u.status !== 'active' || demoClosed(u.email)) return null;
  const settings = (await one<SecuritySettings>('SELECT * FROM security_settings WHERE tenant_id=$1', [u.tenant_id]))!;
  let perms = new Set<Permission>();
  let pageIds: string[] | null = null;
  if (u.role === 'employee') {
    const rows = await q<{ permission_key: Permission }>(
      'SELECT permission_key FROM employee_permissions WHERE user_id=$1 AND enabled', [userId]);
    perms = new Set(rows.map((r) => r.permission_key).filter((p) => !ADMIN_ONLY.includes(p)));
    pageIds = (await q<{ page_id: string }>(
      `SELECT ep.page_id FROM employee_pages ep JOIN pages p ON p.id=ep.page_id
        WHERE ep.user_id=$1 AND p.tenant_id=$2`, [userId, u.tenant_id])).map((r) => r.page_id);
  }
  const actor: Actor = {
    userId: u.id, tenantId: u.tenant_id, email: u.email, name: u.name, role: u.role, tenantStatus: u.tenant_status,
    perms, settings, pageIds,
    can(p) { return this.role === 'customer_admin' || this.perms.has(p); },
    require(p) { if (!this.can(p)) throw forbidden(`Missing permission: ${p}`); },
  };
  return actor;
}

/**
 * SQL fragment restricting leads (alias `l`) to the actor's scope. Pushes params onto `params`.
 * Tenant filter is always applied; employees are additionally limited by Page and lead assignment.
 */
export function leadScope(actor: Actor, params: unknown[], alias = 'l'): string {
  params.push(actor.tenantId);
  let sql = `${alias}.tenant_id = $${params.length}`;
  if (actor.role === 'customer_admin') return sql;
  const scope = actor.settings.employee_lead_scope;
  if (scope === 'all') return sql;
  params.push(actor.pageIds ?? []);
  sql += ` AND ${alias}.page_id = ANY($${params.length}::uuid[])`;
  if (scope === 'assigned_leads') {
    params.push(actor.userId);
    sql += ` AND EXISTS (SELECT 1 FROM employee_leads el WHERE el.lead_id = ${alias}.id AND el.user_id = $${params.length})`;
  }
  return sql;
}

export function pageScope(actor: Actor, params: unknown[], alias = 'p'): string {
  params.push(actor.tenantId);
  let sql = `${alias}.tenant_id = $${params.length}`;
  if (actor.pageIds) { params.push(actor.pageIds); sql += ` AND ${alias}.id = ANY($${params.length}::uuid[])`; }
  return sql;
}

/** 404 if the Page belongs to another tenant; 403 if it is ours but outside the employee's assignment. */
export async function assertPageAccess(actor: Actor, pageId: string) {
  const p = await one('SELECT id, tenant_id FROM pages WHERE id::text=$1', [pageId]);
  if (!p || p.tenant_id !== actor.tenantId) throw notFound();
  if (actor.pageIds && !actor.pageIds.includes(p.id)) throw forbidden('This Page is not assigned to you');
}

export async function assertLeadAccess(actor: Actor, leadId: string) {
  const exists = await one('SELECT tenant_id FROM leads WHERE id::text=$1', [leadId]);
  if (!exists || exists.tenant_id !== actor.tenantId) throw notFound();
  const params: unknown[] = [leadId];
  const ok = await one(`SELECT 1 FROM leads l WHERE l.id=$1 AND ${leadScope(actor, params)}`, params);
  if (!ok) throw forbidden('This conversation is not assigned to you');
}

/** CLOSE_DEMO_LOGIN=true shuts the seeded demo accounts (public password) out of this server: no sign-in, and open sessions end. */
export function demoClosed(email: string): boolean {
  return process.env.CLOSE_DEMO_LOGIN === 'true' && /@demo\.pagehero\.test$/i.test(email);
}
