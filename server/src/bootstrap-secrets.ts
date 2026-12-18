import crypto from 'node:crypto';
import pg from 'pg';

/**
 * AUTO_SECRETS=true: when SESSION_SECRET or TOKEN_ENCRYPTION_KEY is not set, generate it once,
 * keep it in the database, and reuse it on every later boot. Meant for demo deploys on hosts that
 * can't generate secrets for you. Keeping the encryption key next to the data it protects is weaker
 * than a host-managed secret, so set both variables yourself before connecting real Facebook Pages.
 * Must run before config.ts is imported, so it reads process.env directly.
 */
export async function bootstrapSecrets() {
  if (process.env.AUTO_SECRETS !== 'true') return;
  const wanted = ['SESSION_SECRET', 'TOKEN_ENCRYPTION_KEY'].filter((k) => !process.env[k]);
  if (!wanted.length) return;
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query('CREATE TABLE IF NOT EXISTS app_secrets (key text PRIMARY KEY, value text NOT NULL)');
    for (const k of wanted) {
      await client.query('INSERT INTO app_secrets (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING',
        [k, crypto.randomBytes(32).toString('base64')]);
      const r = await client.query('SELECT value FROM app_secrets WHERE key = $1', [k]);
      process.env[k] = r.rows[0].value;
    }
    console.log(`[boot] using database-stored ${wanted.join(' and ')} (AUTO_SECRETS=true)`);
  } finally {
    await client.end();
  }
}
