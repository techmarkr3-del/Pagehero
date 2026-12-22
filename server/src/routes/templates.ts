import { Router } from 'express';
import { q, one, tx } from '../db.js';
import { meta, MOCK_LIBRARY } from '../meta/client.js';
import { parse, uuid, z } from '../lib/validate.js';
import { badRequest, notFound } from '../lib/errors.js';
import { extractPlaceholders, renderTemplate, validateUtilityTemplate } from '../lib/templateValidation.js';
import { PERSON_TAGS } from '../lib/personTags.js';
import { assertPageAccess, pageScope } from '../lib/actor.js';
import { decryptSecret } from '../lib/crypto.js';
import { pageName, visibilityFor } from '../lib/masking.js';
import { audit } from '../lib/audit.js';
import { enqueue } from '../lib/queue.js';
import { config } from '../config.js';

export const templates = Router();

const TABS: Record<string, string> = { general: `t.source='general_library'`, imported: `t.source='imported'`, new: `t.source IN ('draft','page_owned')` };

templates.get('/', async (req, res) => {
  const a = req.actor!;
  const params: unknown[] = [a.tenantId];
  let where = 't.tenant_id=$1';
  if (TABS[String(req.query.tab)]) where += ` AND ${TABS[String(req.query.tab)]}`;
  if (req.query.status) { params.push(String(req.query.status)); where += ` AND t.meta_status=$${params.length}`; }
  // Employees only see templates for their assigned Pages (plus unattached drafts).
  if (a.pageIds) { params.push(a.pageIds); where += ` AND (t.page_id IS NULL OR t.page_id = ANY($${params.length}::uuid[]))`; }
  const rows = await q(`SELECT t.*, p.name AS page_name FROM templates t LEFT JOIN pages p ON p.id=t.page_id WHERE ${where} ORDER BY t.created_at DESC`, params);
  const v = visibilityFor(a);
  res.json(rows.map((t) => ({ ...t, page_name: t.page_id ? pageName(t.page_name, t.page_id, v) : t.page_name })));
});

/** Meta's template library search takes a Page access token: use any active Page of the workspace. */
async function libraryToken(tenantId: string) {
  const p = await one(`SELECT access_token_encrypted FROM pages WHERE tenant_id=$1 AND status='active' ORDER BY created_at LIMIT 1`, [tenantId]);
  return p ? decryptSecret(p.access_token_encrypted) : undefined;
}

templates.get('/library', async (req, res) => {
  const items = await meta.searchLibrary(String(req.query.q ?? ''), req.query.language ? String(req.query.language) : undefined, await libraryToken(req.actor!.tenantId));
  res.json(items);
});

/** Public, auth-free showcase data for the marketing site. */
export const publicLibrary = () => MOCK_LIBRARY.slice(0, 8).map((t) => ({ topic: t.topic, name: t.name, body: renderTemplate(t.body, t.example) }));

templates.post('/validate', (req, res) => {
  const b = parse(z.object({ name: z.string(), body: z.string(), examples: z.array(z.string()).default([]), header: z.string().nullish() }), req.body);
  res.json({ issues: validateUtilityTemplate(b) });
});

async function resolvePages(a: any, pageIds: string[]) {
  for (const id of pageIds) await assertPageAccess(a, id);
  const rows = await q(`SELECT * FROM pages WHERE id = ANY($1::uuid[]) AND tenant_id=$2 AND status='active'`, [pageIds, a.tenantId]);
  if (rows.length !== pageIds.length) throw badRequest('Every selected Page must be connected');
  return rows;
}

async function submitToMeta(tenantId: string, templateId: string, page: any, t: any, libraryTemplateName?: string) {
  try {
    const r = await meta.createTemplate(page.fb_page_id, decryptSecret(page.access_token_encrypted), {
      name: t.name, language: t.language, body: t.body_text, examples: t.example_values, header: t.header_text, buttons: t.buttons, libraryTemplateName });
    const status = r.status.toLowerCase();
    await q(`UPDATE templates SET meta_template_id=$2, meta_status=$3 WHERE id=$1`, [templateId, r.id, status]);
    if (config.meta.mode === 'mock' && status === 'pending')
      await enqueue('mock_template_review', { metaTemplateId: r.id, event: 'APPROVED' }, { runAt: new Date(Date.now() + 8000) });
  } catch (e) {
    await q(`UPDATE templates SET meta_status='rejected', rejection_reason=$2 WHERE id=$1`, [templateId, (e as Error).message]);
  }
}

/** Clone one of Meta's pre-approved library templates onto one or more Pages. */
templates.post('/clone', async (req, res) => {
  const a = req.actor!; a.require('manage_templates');
  const b = parse(z.object({ library_name: z.string().max(512), language: z.string().max(10), page_ids: z.array(uuid).min(1).max(50), examples: z.array(z.string().max(200)).max(20).default([]) }), req.body);
  const lib = (await meta.searchLibrary(b.library_name, b.language, await libraryToken(a.tenantId))).find((t) => t.name === b.library_name && t.language === b.language);
  if (!lib) throw notFound('Library template not found');
  const pages = await resolvePages(a, b.page_ids);
  const examples = b.examples.length ? b.examples : lib.example;
  const out: string[] = [];
  for (const page of pages) {
    const row = await one(`INSERT INTO templates (tenant_id, page_id, name, language, source, library_template_name, meta_status, body_text, example_values, variables_count, created_by)
                           VALUES ($1,$2,$3,$4,'general_library',$5,'pending',$6,$7,$8,$9) RETURNING *`,
      [a.tenantId, page.id, lib.name, lib.language, lib.name, lib.body, JSON.stringify(examples), new Set(extractPlaceholders(lib.body)).size, a.userId]);
    await submitToMeta(a.tenantId, row.id, page, row, lib.name);
    out.push(row.id);
  }
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'template.cloned', metadata: { name: lib.name, pages: b.page_ids.length }, req });
  res.status(201).json({ ids: out });
});

const createBody = z.object({
  name: z.string().trim().max(512), language: z.string().max(10).default('en_US'), body: z.string().max(1024),
  examples: z.array(z.string().max(200)).max(20).default([]), header: z.string().max(60).nullish(),
  tags: z.array(z.enum(PERSON_TAGS).nullable()).max(20).default([]),
  buttons: z.array(z.object({ type: z.enum(['URL', 'POSTBACK']), text: z.string().min(1).max(25), url: z.string().url().optional(), payload: z.string().max(200).optional() })).max(3).default([]),
  page_ids: z.array(uuid).max(50).default([]), submit: z.boolean().default(false),
});

/** Create a custom Utility template. Server-side validation is authoritative (incl. promotional-content check). */
templates.post('/', async (req, res) => {
  const a = req.actor!; a.require('manage_templates');
  const b = parse(createBody, req.body);
  const issues = validateUtilityTemplate({ name: b.name, body: b.body, examples: b.examples, header: b.header });
  if (issues.length) throw badRequest(issues.map((i) => i.message).join('; '), { issues });
  if (b.submit && !b.page_ids.length) throw badRequest('Pick at least one Page to submit this template to');
  const vars = new Set(extractPlaceholders(b.body)).size;
  const pages = b.submit ? await resolvePages(a, b.page_ids) : [];
  const ids: string[] = [];
  if (!b.submit) {
    const row = await one(`INSERT INTO templates (tenant_id, name, language, source, meta_status, header_text, body_text, example_values, buttons, variables_count, created_by, variable_tags)
                           VALUES ($1,$2,$3,'draft','draft',$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [a.tenantId, b.name, b.language, b.header ?? null, b.body, JSON.stringify(b.examples.slice(0, vars)), JSON.stringify(b.buttons), vars, a.userId, JSON.stringify(b.tags.slice(0, vars))]);
    ids.push(row.id);
  }
  for (const page of pages) {
    const row = await one(`INSERT INTO templates (tenant_id, page_id, name, language, source, meta_status, header_text, body_text, example_values, buttons, variables_count, created_by, variable_tags)
                           VALUES ($1,$2,$3,$4,'page_owned','pending',$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [a.tenantId, page.id, b.name, b.language, b.header ?? null, b.body, JSON.stringify(b.examples.slice(0, vars)), JSON.stringify(b.buttons), vars, a.userId, JSON.stringify(b.tags.slice(0, vars))]);
    await submitToMeta(a.tenantId, row.id, page, row);
    ids.push(row.id);
  }
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: b.submit ? 'template.submitted' : 'template.drafted', metadata: { name: b.name }, req });
  res.status(201).json({ ids });
});

/** Submit an existing draft to Meta for one or more Pages. */
templates.post('/:id/submit', async (req, res) => {
  const a = req.actor!; a.require('manage_templates');
  const b = parse(z.object({ page_ids: z.array(uuid).min(1).max(50) }), req.body);
  const t = await one(`SELECT * FROM templates WHERE id::text=$1 AND tenant_id=$2 AND source='draft'`, [req.params.id, a.tenantId]);
  if (!t) throw notFound();
  const issues = validateUtilityTemplate({ name: t.name, body: t.body_text, examples: t.example_values, header: t.header_text });
  if (issues.length) throw badRequest(issues.map((i) => i.message).join('; '));
  const pages = await resolvePages(a, b.page_ids);
  for (const page of pages) {
    const row = await one(`INSERT INTO templates (tenant_id, page_id, name, language, source, meta_status, header_text, body_text, example_values, buttons, variables_count, variable_tags, created_by)
                           SELECT tenant_id, $2, name, language, 'page_owned', 'pending', header_text, body_text, example_values, buttons, variables_count, variable_tags, $3 FROM templates WHERE id=$1 RETURNING *`,
      [t.id, page.id, a.userId]);
    await submitToMeta(a.tenantId, row.id, page, row);
  }
  await q('DELETE FROM templates WHERE id=$1', [t.id]);
  res.json({ ok: true });
});

/** Pull a Page's existing Utility templates from Meta into the Imported tab. */
templates.post('/import', async (req, res) => {
  const a = req.actor!; a.require('manage_templates');
  const b = parse(z.object({ page_id: uuid }), req.body);
  const [page] = await resolvePages(a, [b.page_id]);
  const list = await meta.listPageTemplates(page.fb_page_id, decryptSecret(page.access_token_encrypted));
  let n = 0;
  for (const t of list) {
    const exists = await one('SELECT 1 FROM templates WHERE tenant_id=$1 AND page_id=$2 AND meta_template_id=$3', [a.tenantId, page.id, t.id]);
    if (exists) continue;
    const status = ({ APPROVED: 'approved', REJECTED: 'rejected' } as Record<string, string>)[t.status] ?? 'pending';
    await q(`INSERT INTO templates (tenant_id, page_id, name, language, source, meta_template_id, meta_status, body_text, variables_count, created_by)
             VALUES ($1,$2,$3,$4,'imported',$5,$6,$7,$8,$9)`, [a.tenantId, page.id, t.name, t.language, t.id, status, t.body, new Set(extractPlaceholders(t.body)).size, a.userId]);
    n++;
  }
  res.json({ imported: n });
});

templates.delete('/:id', async (req, res) => {
  const a = req.actor!; a.require('manage_templates');
  const owned = await one(`SELECT page_id FROM templates WHERE id::text=$1 AND tenant_id=$2`, [req.params.id, a.tenantId]);
  if (!owned) throw notFound();
  // Employees may only remove templates on their assigned Pages (unattached drafts are shared).
  if (owned.page_id) await assertPageAccess(a, owned.page_id);
  const inUse = await one(`SELECT 1 FROM campaigns WHERE template_id::text=$1 AND tenant_id=$2 AND status IN ('scheduled','sending','paused','pending_approval')`, [req.params.id, a.tenantId]);
  if (inUse) throw badRequest('This template is used by an active campaign');
  const r = await tx(async (db) => {
    const t = await one(`SELECT id FROM templates WHERE id::text=$1 AND tenant_id=$2`, [req.params.id, a.tenantId], db);
    if (!t) return null;
    if (await one('SELECT 1 FROM campaigns WHERE template_id=$1', [t.id], db)) {
      await q(`UPDATE templates SET meta_status='rejected', rejection_reason='Archived' WHERE id=$1`, [t.id], db);
    } else await q('DELETE FROM templates WHERE id=$1', [t.id], db);
    return t;
  });
  if (!r) throw notFound();
  res.json({ ok: true });
});

export { pageScope };
