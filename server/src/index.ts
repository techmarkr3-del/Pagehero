import { createApp } from './app.js';
import { config } from './config.js';
import { migrate } from './migrate.js';
import { startWorker } from './worker.js';

await migrate();
// RUN_WORKER=false lets you run web and worker as separate processes in production.
if (process.env.RUN_WORKER !== 'false') startWorker();
if (process.env.RUN_WEB !== 'false') {
  createApp().listen(config.port, () => console.log(`[api] Page Hero listening on :${config.port} (Meta mode: ${config.meta.mode})`));
}
