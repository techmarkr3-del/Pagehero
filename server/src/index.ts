import { createApp } from './app.js';
import { config } from './config.js';
import { migrate } from './migrate.js';
import { startWorker } from './worker.js';

await migrate();
// SEED_ON_START=true creates plans, settings and the first Super Admin on boot (idempotent).
// Useful on hosts without a shell or pre-deploy step. SEED_DEMO=true also adds the demo workspace.
if (process.env.SEED_ON_START === 'true') {
  const { seedBase, seedDemo } = await import('./seed.js');
  await seedBase();
  if (process.env.SEED_DEMO === 'true') await seedDemo();
}
// RUN_WORKER=false lets you run web and worker as separate processes in production.
if (process.env.RUN_WORKER !== 'false') startWorker();
if (process.env.RUN_WEB !== 'false') {
  createApp().listen(config.port, () => console.log(`[api] Page Hero listening on :${config.port} (Meta mode: ${config.meta.mode})`));
}
