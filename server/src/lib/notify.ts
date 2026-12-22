import { q, type Queryable, pool } from '../db.js';
import { publishTenantEvent } from './realtime.js';

export async function notify(tenantId: string, n: { userId?: string | null; kind: string; title: string; body?: string; link?: string }, db: Queryable = pool) {
  const [row] = await q(`INSERT INTO notifications (tenant_id, user_id, kind, title, body, link) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [tenantId, n.userId ?? null, n.kind, n.title, n.body ?? '', n.link ?? null], db);
  publishTenantEvent(tenantId, 'notification', row, undefined, n.userId).catch(() => {});
  return row;
}
