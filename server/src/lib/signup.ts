import type { Request } from 'express';
import { one, q, tx } from '../db.js';
import { config } from '../config.js';
import { audit } from './audit.js';
import { randomToken } from './crypto.js';

function makeCode() { return randomToken(6).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase().padEnd(8, 'X'); }

/** Creates a trial workspace and its owner, who signs in with a password or with Google. Returns the owner's id. */
export async function createWorkspace(o: { email: string; name: string; businessName: string; ref?: string; passwordHash?: string; googleSub?: string; req: Request }): Promise<string> {
  return tx(async (db) => {
    const starter = await one(`SELECT id FROM plans WHERE key='starter'`, [], db);
    const t = await one(`INSERT INTO tenants (name, plan_id, message_quota, employee_limit) VALUES ($1,$2,$3,$4) RETURNING id`,
      [o.businessName, starter.id, config.trial.messages, config.trial.employees], db);
    await q('INSERT INTO security_settings (tenant_id) VALUES ($1)', [t.id], db);
    await q(`INSERT INTO subscriptions (tenant_id, plan_id, status, renews_at) VALUES ($1,$2,'trial', now() + ($3 || ' days')::interval)`, [t.id, starter.id, String(config.trial.days)], db);
    await q('INSERT INTO referrals (tenant_id, code) VALUES ($1,$2)', [t.id, makeCode()], db);
    if (o.ref) {
      const ref = await one('SELECT id, tenant_id FROM referrals WHERE code=$1', [o.ref.toUpperCase()], db);
      if (ref && ref.tenant_id !== t.id) await q('INSERT INTO referral_redemptions (referral_id, referred_tenant_id) VALUES ($1,$2)', [ref.id, t.id], db);
    }
    // Google has already verified the email of someone who signs up with it.
    const u = await one(`INSERT INTO users (tenant_id, email, name, password_hash, google_sub, email_verified_at, role)
                         VALUES ($1,$2,$3,$4,$5, CASE WHEN $5::text IS NULL THEN NULL ELSE now() END, 'customer_admin') RETURNING id`,
      [t.id, o.email, o.name, o.passwordHash ?? null, o.googleSub ?? null], db);
    await audit({ tenantId: t.id, actorUserId: u.id, actorRole: 'customer_admin', action: 'account.signup', resourceType: 'tenant', resourceId: t.id, metadata: o.googleSub ? { method: 'google' } : {}, req: o.req }, db);
    return u.id as string;
  });
}
