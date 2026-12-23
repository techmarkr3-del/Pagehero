import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { config } from './config.js';
import { HttpError } from './lib/errors.js';
import { requireCustomerAdmin, requireUser } from './lib/session.js';
import { auth } from './routes/auth.js';
import { google } from './routes/google.js';
import { pages, pagesCallback } from './routes/pages.js';
import { leads, labels, canned } from './routes/leads.js';
import { templates, publicLibrary } from './routes/templates.js';
import { campaigns } from './routes/campaigns.js';
import { workspace } from './routes/workspace.js';
import { team } from './routes/team.js';
import { admin } from './routes/admin.js';
import { ingestWebhook, verifySignature } from './services/webhooks.js';
import { storage, verifySignedUrl } from './lib/storage.js';
import { q } from './db.js';
import { devOutbox } from './lib/email.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false }));

  // ───── Meta webhook (raw body needed for X-Hub-Signature-256) ─────
  app.get('/api/webhooks/meta', (req, res) => {
    if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === config.meta.webhookVerifyToken) return res.send(String(req.query['hub.challenge'] ?? ''));
    res.sendStatus(403);
  });
  app.post('/api/webhooks/meta', express.raw({ type: '*/*', limit: '2mb' }), async (req, res) => {
    if (!verifySignature(req.body, req.get('x-hub-signature-256'))) return res.sendStatus(401);
    let body: unknown;
    try { body = JSON.parse(req.body.toString('utf8')); } catch { return res.sendStatus(400); }
    // Acknowledge fast; processing is idempotent so Meta's retries are safe.
    res.sendStatus(200);
    ingestWebhook(body).catch((e) => console.error('[webhook]', e.message));
  });

  app.use(express.json({ limit: '200kb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());

  // Basic CSRF defence on top of SameSite=Lax cookies: state-changing API calls must come from our own JS.
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.path.startsWith('/webhooks/')) return next();
    if (req.get('x-requested-with') !== 'pagehero') return res.status(403).json({ error: 'Missing request header' });
    next();
  });

  // Tells open tabs which web build is live, so a tab still running an older build reloads (web/src/lib/api.ts).
  const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
  const build = (() => { try { return JSON.parse(fs.readFileSync(path.join(distDir, 'version.json'), 'utf8')).build as string; } catch { return ''; } })();
  if (build) app.use('/api', (_req, res, next) => { res.setHeader('x-app-build', build); next(); });

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  app.get('/api/public/plans', async (_req, res) => {
    res.json(await q(`SELECT key, name, price_usd, monthly_message_quota, employee_seat_limit, support_tier, features FROM plans WHERE is_public ORDER BY sort`));
  });
  app.get('/api/public/templates', (_req, res) => res.json(publicLibrary()));
  app.get('/api/public/support', async (_req, res) => {
    const r = await q(`SELECT value FROM platform_settings WHERE key='support'`);
    res.json(r[0]?.value ?? {});
  });

  // The dev outbox holds live reset and invite links: serve it only outside production and only when
  // the app runs on a local address (or DEV_OUTBOX=true), so a missing NODE_ENV can't expose it.
  const localApp = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(config.appUrl);
  if (!config.isProd && (localApp || process.env.DEV_OUTBOX === 'true')) app.get('/api/dev/outbox', (_req, res) => res.json(devOutbox));

  // Private files: only via short-lived HMAC-signed URLs.
  app.get('/api/files', async (req, res) => {
    const { key, exp, sig } = req.query as Record<string, string>;
    if (!verifySignedUrl(key, exp, sig)) return res.sendStatus(403);
    try {
      const buf = await storage.get(key);
      res.setHeader('cache-control', 'private, no-store');
      res.type(key.endsWith('.pdf') ? 'application/pdf' : key.split('.').pop() ?? 'bin').send(buf);
    } catch { res.sendStatus(404); }
  });

  app.use('/api/auth/google', google);
  app.use('/api/auth', auth);
  app.use('/api/pages', pagesCallback);
  app.use('/api/pages', requireUser, pages);
  app.use('/api/leads', requireUser, leads);
  app.use('/api/labels', requireUser, labels);
  app.use('/api/canned-replies', requireUser, canned);
  app.use('/api/templates', requireUser, templates);
  app.use('/api/campaigns', requireUser, campaigns);
  app.use('/api/team', requireUser, requireCustomerAdmin, team);
  // Super Admin routes use their own cookie and must be mounted before the workspace router,
  // whose requireUser would otherwise reject every admin request that has no customer session.
  app.use('/api/admin', admin);
  app.use('/api', requireUser, workspace);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // Serve the built web app in production.
  const dist = distDir;
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false }));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
    if (err instanceof multer.MulterError) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? (_req.originalUrl.includes('/attachment') ? 'File is too large (videos up to 25 MB, photos and PDFs up to 5 MB)' : 'File is too large (max 5 MB)') : err.message });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    console.error('[error]', err);
    res.status(500).json({ error: 'Something went wrong' });
  });
  return app;
}
