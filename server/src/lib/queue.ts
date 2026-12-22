import { q, type Queryable, pool } from '../db.js';

/** Durable Postgres-backed job queue. Workers claim with FOR UPDATE SKIP LOCKED, so many can run. */
export async function enqueue(kind: string, payload: unknown, opts: { runAt?: Date; maxAttempts?: number } = {}, db: Queryable = pool) {
  await q('INSERT INTO jobs (kind, payload, run_at, max_attempts) VALUES ($1,$2,$3,$4)',
    [kind, JSON.stringify(payload), opts.runAt ?? new Date(), opts.maxAttempts ?? 3], db);
}

/** Queue many jobs of one workspace. Its id lets the worker take turns between workspaces (see claim). */
export async function enqueueMany(kind: string, tenantId: string, payloads: unknown[], runAts: Date[], db: Queryable = pool) {
  if (!payloads.length) return;
  await q(`INSERT INTO jobs (kind, tenant_id, payload, run_at) SELECT $1, $2, p, r FROM unnest($3::jsonb[], $4::timestamptz[]) AS t(p, r)`,
    [kind, tenantId, payloads.map((p) => JSON.stringify(p)), runAts], db);
}

export interface Job { id: string; kind: string; payload: any; attempts: number; max_attempts: number }

const DUE = `done_at IS NULL AND failed_at IS NULL AND run_at <= now() AND (locked_at IS NULL OR locked_at < now() - interval '5 minutes')`;
const BULK = 'send_campaign_message';

async function take(where: string, limit: number, params: unknown[] = []) {
  const jobs = await q<Job>(`UPDATE jobs SET locked_at = now(), attempts = attempts + 1
                              WHERE id IN (SELECT id FROM jobs WHERE ${DUE} AND ${where} ORDER BY run_at, id LIMIT $1 FOR UPDATE SKIP LOCKED)
                            RETURNING id, kind, payload, attempts, max_attempts`, [limit, ...params]);
  return jobs.sort((a, b) => Number(a.id) - Number(b.id));
}

/** Campaign starts and other single jobs. They never wait behind anyone's campaign messages. */
export const claimSingles = (limit: number) => take(`kind <> '${BULK}'`, limit);

const lastTurn = new Map<string | null, number>();
let turn = 0;

/**
 * Campaign messages for this tick: up to `perTenant` for each of up to `lanes` workspaces. Whoever waited
 * longest since their last turn goes first, so one big campaign can't hold up everyone else's.
 */
export async function claimBulk(perTenant: number, lanes: number): Promise<Job[][]> {
  const waiting = await q<{ tenant_id: string | null }>(`SELECT tenant_id FROM jobs WHERE ${DUE} AND kind = '${BULK}' GROUP BY tenant_id ORDER BY min(run_at)`);
  if (!waiting.length) { lastTurn.clear(); return []; }
  waiting.sort((a, b) => (lastTurn.get(a.tenant_id) ?? 0) - (lastTurn.get(b.tenant_id) ?? 0));
  const out: Job[][] = [];
  for (const { tenant_id } of waiting.slice(0, lanes)) {
    lastTurn.set(tenant_id, ++turn);
    const jobs = await take(`kind = '${BULK}' AND tenant_id IS NOT DISTINCT FROM $2::uuid`, perTenant, [tenant_id]);
    if (jobs.length) out.push(jobs);
  }
  return out;
}

export const complete = (id: string) => q('UPDATE jobs SET done_at = now() WHERE id=$1', [id]);

export async function fail(job: Job, err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  if (job.attempts >= job.max_attempts) await q('UPDATE jobs SET failed_at = now(), last_error=$2 WHERE id=$1', [job.id, msg]);
  else await q(`UPDATE jobs SET locked_at = NULL, last_error=$2, run_at = now() + ($3 || ' seconds')::interval WHERE id=$1`,
    [job.id, msg, String(2 ** job.attempts * 5)]);
}
