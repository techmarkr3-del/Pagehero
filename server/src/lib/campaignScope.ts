import type { Actor } from './actor.js';

/** SQL fragment for the campaigns (alias `c`) this person may see: all of them, or only their own. Pushes params onto `params`. */
export function campaignScope(a: Actor, params: unknown[]): string {
  params.push(a.tenantId);
  let s = `c.tenant_id=$${params.length}`;
  if (a.role === 'employee' && !a.can('view_employee_activity')) { params.push(a.userId); s += ` AND c.created_by=$${params.length}`; }
  return s;
}
