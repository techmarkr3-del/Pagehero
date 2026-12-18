import { one, q, type Queryable, pool } from '../db.js';
import { randomToken, sha256 } from './crypto.js';

export async function issueToken(userId: string, kind: 'invite' | 'reset' | 'verify_email' | 'change_email', hours: number, payload: object = {}, db: Queryable = pool) {
  const token = randomToken();
  await q(`UPDATE auth_tokens SET used_at=now() WHERE user_id=$1 AND kind=$2 AND used_at IS NULL`, [userId, kind], db);
  await q(`INSERT INTO auth_tokens (user_id, kind, token_hash, payload, expires_at) VALUES ($1,$2,$3,$4, now() + ($5 || ' hours')::interval)`,
    [userId, kind, sha256(token), JSON.stringify(payload), String(hours)], db);
  return token;
}

export async function peekToken(token: string, kind: string) {
  return one(`SELECT * FROM auth_tokens WHERE token_hash=$1 AND kind=$2 AND used_at IS NULL AND expires_at > now()`, [sha256(token ?? ''), kind]);
}

export async function consumeToken(token: string, kind: string, db: Queryable = pool) {
  return one(`UPDATE auth_tokens SET used_at=now() WHERE token_hash=$1 AND kind=$2 AND used_at IS NULL AND expires_at > now() RETURNING *`,
    [sha256(token ?? ''), kind], db);
}
