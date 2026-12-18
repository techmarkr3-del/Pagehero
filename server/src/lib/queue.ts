import { q, type Queryable, pool } from '../db.js';

/** Durable Postgres-backed job queue. Workers claim with FOR UPDATE SKIP LOCKED, so many can run. */
export async function enqueue(kind: string, payload: unknown, opts: { runAt?: Date; maxAttempts?: number } = {}, db: Queryable = pool) {
  await q('INSERT INTO jobs (kind, payload, run_at, max_attempts) VALUES ($1,$2,$3,$4)',
    [kind, JSON.stringify(payload), opts.runAt ?? new Date(), opts.maxAttempts ?? 3], db);
}

export async function enqueueMany(kind: string, payloads: unknown[], runAts: Date[], db: Queryable = pool) {
  if (!payloads.length) return;
  await q(`INSERT INTO jobs (kind, payload, run_at) SELECT $1, p, r FROM unnest($2::jsonb[], $3::timestamptz[]) AS t(p, r)`,
    [kind, payloads.map((p) => JSON.stringify(p)), runAts], db);
}

export interface Job { id: string; kind: string; payload: any; attempts: number; max_attempts: number }

export async function claim(limit: number): Promise<Job[]> {
  return q<Job>(`UPDATE jobs SET locked_at = now(), attempts = attempts + 1
                  WHERE id IN (SELECT id FROM jobs WHERE done_at IS NULL AND failed_at IS NULL AND run_at <= now()
                                 AND (locked_at IS NULL OR locked_at < now() - interval '5 minutes')
                               ORDER BY run_at, id LIMIT $1 FOR UPDATE SKIP LOCKED)
                RETURNING id, kind, payload, attempts, max_attempts`, [limit]);
}

export const complete = (id: string) => q('UPDATE jobs SET done_at = now() WHERE id=$1', [id]);

export async function fail(job: Job, err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  if (job.attempts >= job.max_attempts) await q('UPDATE jobs SET failed_at = now(), last_error=$2 WHERE id=$1', [job.id, msg]);
  else await q(`UPDATE jobs SET locked_at = NULL, last_error=$2, run_at = now() + ($3 || ' seconds')::interval WHERE id=$1`,
    [job.id, msg, String(2 ** job.attempts * 5)]);
}
