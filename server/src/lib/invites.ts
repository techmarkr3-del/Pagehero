import { one, pool, type Queryable } from '../db.js';

/**
 * An email that already owns a Page Hero workspace can join another workspace as an employee only while its
 * own workspace is still empty: no Pages, no teammates and no payments. Joining closes that empty workspace.
 */
export async function joinableOwner(email: string, db: Queryable = pool): Promise<{ id: string; tenant_id: string; name: string; workspace: string } | null | 'busy' | 'employee'> {
  const u = await one(`SELECT u.id, u.tenant_id, u.name, u.role, u.status, t.name AS workspace FROM users u JOIN tenants t ON t.id=u.tenant_id WHERE u.email=$1`, [email], db);
  if (!u) return null;
  if (u.role === 'employee') return 'employee';
  if (u.status !== 'active') return 'busy';
  const used = await one(`SELECT
      (SELECT count(*)::int FROM pages WHERE tenant_id=$1) AS pages,
      (SELECT count(*)::int FROM users WHERE tenant_id=$1 AND id<>$2 AND status<>'deleted') AS others,
      (SELECT count(*)::int FROM payments WHERE tenant_id=$1) AS payments`, [u.tenant_id, u.id], db);
  if (used.pages || used.others || used.payments) return 'busy';
  return { id: u.id, tenant_id: u.tenant_id, name: u.name, workspace: u.workspace };
}
