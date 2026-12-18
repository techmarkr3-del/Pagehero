import type { Request } from 'express';
import { q, type Queryable, pool } from '../db.js';

export interface AuditEntry {
  tenantId?: string | null;
  actorUserId?: string | null;
  actorRole: string;
  action: string;
  resourceType?: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  req?: Request;
}

export async function audit(e: AuditEntry, db: Queryable = pool) {
  await q(
    `INSERT INTO audit_logs (tenant_id, actor_user_id, actor_role, action, resource_type, resource_id, metadata_json, ip_address, user_agent)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [e.tenantId ?? null, e.actorUserId ?? null, e.actorRole, e.action, e.resourceType ?? null, e.resourceId ?? null,
     JSON.stringify(e.metadata ?? {}), e.req?.ip ?? null, e.req?.get('user-agent') ?? null],
    db,
  );
}
