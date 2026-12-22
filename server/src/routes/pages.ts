import { Router } from 'express';
import { q, one } from '../db.js';
import { assertPageAccess, pageScope } from '../lib/actor.js';
import { encryptSecret, hmacSign, randomToken, safeEqual } from '../lib/crypto.js';
import { meta } from '../meta/client.js';
import { config } from '../config.js';
import { audit } from '../lib/audit.js';
import { badRequest, forbidden } from '../lib/errors.js';
import { presentPage, visibilityFor } from '../lib/masking.js';
import { ingestWebhook } from '../services/webhooks.js';
import { parse, z } from '../lib/validate.js';
import { requireUser } from '../lib/session.js';
import { enqueue } from '../lib/queue.js';

export const pages = Router();

const redirectUri = () => `${config.appUrl.replace(/\/$/, '')}/api/pages/callback`;

pages.get('/', async (req, res) => {
  const a = req.actor!;
  a.require('view_pages');
  const params: unknown[] = [];
  const rows = await q(`SELECT p.*, (SELECT count(*)::int FROM leads l WHERE l.page_id=p.id) AS lead_count
                          FROM pages p WHERE ${pageScope(a, params)} ORDER BY p.status, p.name`, params);
  const v = visibilityFor(a);
  const canSimulate = config.meta.mode === 'mock';
  res.json(rows.map((p) => ({ ...presentPage(p, v), can_simulate: canSimulate })));
});

/** Step 1 of Facebook Login for Business. State is HMAC-bound to this user and expires in 10 minutes. */
pages.get('/connect', async (req, res) => {
  const a = req.actor!;
  a.require('connect_pages');
  const nonce = randomToken(12);
  const exp = Date.now() + 10 * 60 * 1000;
  const state = `${a.userId}.${exp}.${nonce}.${hmacSign(`${a.userId}.${exp}.${nonce}`)}`;
  res.cookie('ph_oauth', nonce, { httpOnly: true, sameSite: 'lax', secure: config.isProd, maxAge: 10 * 60 * 1000, path: '/api/pages' });
  res.json({ url: meta.oauthUrl(state, redirectUri()), mode: config.meta.mode });
});

/** Step 2: OAuth redirect target. Exchanges the code server-side; tokens never touch the browser. */
export const pagesCallback = Router();
pagesCallback.get('/callback', requireUser, async (req, res) => {
  const a = req.actor!;
  const back = (qs: string) => res.redirect(`${config.appUrl.replace(/\/$/, '')}/pages?${qs}`);
  if (!a.can('connect_pages')) return back('error=forbidden');
  const [uid, exp, nonce, sig] = String(req.query.state ?? '').split('.');
  if (!sig || uid !== a.userId || Number(exp) < Date.now() || !safeEqual(sig, hmacSign(`${uid}.${exp}.${nonce}`)) || req.cookies?.ph_oauth !== nonce)
    return back('error=state');
  if (req.query.error || !req.query.code) return back('error=cancelled');
  try {
    const fbPages = await meta.pagesFromCode(String(req.query.code), redirectUri());
    for (const p of fbPages) {
      const row = await one(`INSERT INTO pages (tenant_id, connected_by_user_id, fb_page_id, name, category, picture_url, link, access_token_encrypted, status, token_created_at)
                             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'active',now())
                             ON CONFLICT (tenant_id, fb_page_id) DO UPDATE SET name=EXCLUDED.name, category=EXCLUDED.category, picture_url=EXCLUDED.picture_url,
                               link=EXCLUDED.link, access_token_encrypted=EXCLUDED.access_token_encrypted, status='active', token_created_at=now()
                             RETURNING id`,
        [a.tenantId, a.userId, p.id, p.name, p.category ?? null, p.picture_url ?? null, p.link ?? null, encryptSecret(p.access_token)]);
      try { await meta.subscribePage(p.id, p.access_token); } catch (e) { console.error('[pages] subscribe failed for', p.id, (e as Error).message); }
      await enqueue('add_templates_to_page', { pageId: row.id });
      await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'page.connected', resourceType: 'page', resourceId: row.id, metadata: { fb_page_id: p.id, name: p.name }, req });
    }
    res.clearCookie('ph_oauth', { path: '/api/pages' });
    back(`connected=${fbPages.length}`);
  } catch (e) {
    console.error('[pages] oauth failed:', (e as Error).message);
    back('error=exchange');
  }
});

pages.delete('/:id', async (req, res) => {
  const a = req.actor!;
  a.require('connect_pages');
  await assertPageAccess(a, req.params.id);
  // Disconnect deletes the stored token immediately (retention policy) but keeps history.
  await q(`UPDATE pages SET status='revoked', access_token_encrypted='' WHERE id=$1 AND tenant_id=$2`, [req.params.id, a.tenantId]);
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'page.disconnected', resourceType: 'page', resourceId: req.params.id, req });
  res.json({ ok: true });
});

/** Development helper: inject an inbound Messenger message through the real webhook pipeline. */
pages.post('/:id/simulate-inbound', async (req, res) => {
  if (config.meta.mode !== 'mock') throw forbidden('Only available in simulator mode');
  const a = req.actor!;
  await assertPageAccess(a, req.params.id);
  const b = parse(z.object({ name: z.string().max(80).default('New customer'), text: z.string().min(1).max(1000), psid: z.string().regex(/^\d{6,20}$/).optional() }), req.body);
  const page = await one('SELECT fb_page_id, status FROM pages WHERE id=$1', [req.params.id]);
  if (page.status !== 'active') throw badRequest('Page is disconnected');
  const psid = b.psid ?? String(Math.floor(1e15 + Math.random() * 9e15));
  const ev = { sender: { id: psid }, recipient: { id: page.fb_page_id }, timestamp: Date.now(), message: { mid: `m_sim_${randomToken(10)}`, text: b.text }, __name: b.name };
  const r = await ingestWebhook({ object: 'page', entry: [{ id: page.fb_page_id, time: Date.now(), messaging: [ev] }] });
  res.json({ ...r, psid });
});
