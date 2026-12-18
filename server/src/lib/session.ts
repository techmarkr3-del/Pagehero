import type { Request, Response, NextFunction } from 'express';
import { one, q, type Queryable, pool } from '../db.js';
import { config } from '../config.js';
import { randomToken, sha256 } from './crypto.js';
import { loadActor, type Actor } from './actor.js';
import { forbidden, unauthorized } from './errors.js';

export const USER_COOKIE = 'ph_session';
export const ADMIN_COOKIE = 'ph_admin';

const cookieOpts = (hours: number) => ({
  httpOnly: true, secure: config.isProd, sameSite: 'lax' as const, path: '/', maxAge: hours * 3600 * 1000,
});

export async function createUserSession(res: Response, req: Request, userId: string) {
  const token = randomToken();
  await q(`INSERT INTO sessions (user_id, token_hash, ip, user_agent, expires_at)
           VALUES ($1,$2,$3,$4, now() + ($5 || ' hours')::interval)`,
    [userId, sha256(token), req.ip, req.get('user-agent') ?? null, String(config.sessionTtlHours)]);
  res.cookie(USER_COOKIE, token, cookieOpts(config.sessionTtlHours));
}

export async function revokeUserSessions(userId: string, db: Queryable = pool) {
  await q('UPDATE sessions SET revoked_at = now() WHERE user_id=$1 AND revoked_at IS NULL', [userId], db);
}

export async function revokeTenantSessions(tenantId: string, db: Queryable = pool) {
  await q(`UPDATE sessions SET revoked_at = now() WHERE revoked_at IS NULL
           AND user_id IN (SELECT id FROM users WHERE tenant_id=$1)`, [tenantId], db);
}

declare global {
  namespace Express {
    interface Request { actor?: Actor; sessionId?: string; admin?: { id: string; email: string; role: string; sessionId: string } }
  }
}

export async function userFromRequest(req: Request): Promise<{ actor: Actor; sessionId: string } | null> {
  const token = req.cookies?.[USER_COOKIE];
  if (!token) return null;
  const s = await one(`SELECT id, user_id FROM sessions WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at > now()`, [sha256(token)]);
  if (!s) return null;
  const actor = await loadActor(s.user_id);
  if (!actor) return null;
  return { actor, sessionId: s.id };
}

/** Authenticate → identify tenant → identify role. Permission/scope checks happen per route. */
export async function requireUser(req: Request, _res: Response, next: NextFunction) {
  try {
    const r = await userFromRequest(req);
    if (!r) throw unauthorized();
    if (r.actor.tenantStatus !== 'active') throw forbidden('This workspace is suspended. Contact support.');
    req.actor = r.actor;
    req.sessionId = r.sessionId;
    next();
  } catch (e) { next(e); }
}

export function requireCustomerAdmin(req: Request, _res: Response, next: NextFunction) {
  if (req.actor?.role !== 'customer_admin') return next(forbidden('Only the workspace admin can do this'));
  next();
}

// ───── Super Admin sessions (separate cookie, table and identity domain) ─────
export async function createAdminSession(res: Response, req: Request, adminId: string, mfaPassed: boolean) {
  const token = randomToken();
  await q(`INSERT INTO admin_sessions (admin_id, token_hash, mfa_passed, ip, user_agent, expires_at)
           VALUES ($1,$2,$3,$4,$5, now() + ($6 || ' hours')::interval)`,
    [adminId, sha256(token), mfaPassed, req.ip, req.get('user-agent') ?? null, String(config.adminSessionTtlHours)]);
  res.cookie(ADMIN_COOKIE, token, { ...cookieOpts(config.adminSessionTtlHours), path: '/api/admin' });
}

export async function adminSessionFromRequest(req: Request) {
  const token = req.cookies?.[ADMIN_COOKIE];
  if (!token) return null;
  return one(`SELECT s.id AS session_id, s.mfa_passed, a.id, a.email, a.role, a.totp_enabled, a.totp_secret
                FROM admin_sessions s JOIN admin_users a ON a.id=s.admin_id
               WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at > now()`, [sha256(token)]);
}

export async function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  try {
    const s = await adminSessionFromRequest(req);
    if (!s) throw unauthorized('Admin sign-in required');
    if (!s.mfa_passed) throw forbidden('Two-factor verification required');
    req.admin = { id: s.id, email: s.email, role: s.role, sessionId: s.session_id };
    next();
  } catch (e) { next(e); }
}
