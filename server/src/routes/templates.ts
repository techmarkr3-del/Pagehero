import { Router } from 'express';
import { q, one, tx } from '../db.js';
import { meta, MOCK_LIBRARY } from '../meta/client.js';
import { parse, uuid, z } from '../lib/validate.js';
import { badRequest, notFound } from '../lib/errors.js';
import { extractPlaceholders, renderTemplate, validateUtilityTemplate } from '../lib/templateValidation.js';
import { PERSON_SAMPLES, PERSON_TAGS } from '../lib/personTags.js';
import { assertPageAccess, pageScope } from '../lib/actor.js';
import { decryptSecret } from '../lib/crypto.js';
import { pageName, visibilityFor } from '../lib/masking.js';
import { audit } from '../lib/audit.js';
import { freeName, insertTemplates, MAX_MESSAGES, metaName, submitAll, variantName, type NewMessage } from '../services/templates.js';

export const templates = Router();

const TABS: Record<string, string> = { general: `t.source='general_library'`, imported: `t.source='imported'`, new: `t.source IN ('draft','page_owned')` };

templates.get('/', async (req, res) => {
  const a = req.actor!;
  const params: unknown[] = [a.tenantId];
  // A removed template a campaign still points at is kept for its results, out of sight.
  let where = `t.tenant_id=$1 AND t.rejection_reason IS DISTINCT FROM 'Archived'`;
  if (TABS[String(req.query.tab)]) where += ` AND ${TABS[String(req.query.tab)]}`;
  if (req.query.status) { params.push(String(req.query.status)); where += ` AND t.meta_status=$${params.length}`; }
  // Employees only see templates for their assigned Pages (plus unattached drafts).
  if (a.pageIds) { params.push(a.pageIds); where += ` AND (t.page_id IS NULL OR t.page_id = ANY($${params.length}::uuid[]))`; }
  const rows = await q(`SELECT t.*, p.name AS page_name FROM templates t LEFT JOIN pages p ON p.id=t.page_id WHERE ${where} ORDER BY t.created_at DESC, t.name, p.name`, params);
  const v = visibilityFor(a);
  res.json(rows.map((t) => ({ ...t, page_name: t.page_id ? pageName(t.page_name, t.page_id, v) : t.page_name })));
});

/** Meta's template library search takes a Page access token: use any active Page of the workspace. */
async function libraryToken(tenantId: string) {
  const p = await one(`SELECT access_token_encrypted FROM pages WHERE tenant_id=$1 AND status='active' ORDER BY created_at LIMIT 1`, [tenantId]);
  return p ? decryptSecret(p.access_token_encrypted) : undefined;
}

/** Order and shipping messages from Meta's library are left out: the product has no shipping. */
const SHIPPING = /shipp|deliver|dispatch|courier|\border[_ ]|ORDER_|\bships\b|pedido|enviado/i;

templates.get('/library', async (req, res) => {
  const items = await meta.searchLibrary(String(req.query.q ?? ''), req.query.language ? String(req.query.language) : undefined, await libraryToken(req.actor!.tenantId));
  res.json(items.filter((t) => !SHIPPING.test(`${t.name} ${t.topic} ${t.body}`)));
});

/** Public, auth-free showcase data for the marketing site. */
export const publicLibrary = () => MOCK_LIBRARY.filter((t) => !SHIPPING.test(`${t.name} ${t.topic} ${t.body}`)).slice(0, 8).map((t) => ({ topic: t.topic, name: t.name, body: renderTemplate(t.body, t.example) }));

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

/** The chosen Pages, or with none chosen every connected Page this person can use. */
async function targetPages(a: any, pageIds: string[]) {
  if (pageIds.length) return resolvePages(a, pageIds);
  const params: unknown[] = [];
  const rows = await q(`SELECT p.* FROM pages p WHERE ${pageScope(a, params)} AND p.status='active' ORDER BY p.created_at`, params);
  if (!rows.length) throw badRequest('Connect a Facebook Page first. Meta approves templates for each Page.');
  return rows;
}

/** Someone limited to certain Pages can't decide what later Pages get. */
const forEveryPage = (a: any, pageIds: string[]) => !pageIds.length && !a.pageIds;

/** Clone one of Meta's pre-approved library templates onto the chosen Pages, or onto all of them. */
templates.post('/clone', async (req, res) => {
  const a = req.actor!; a.require('manage_templates');
  const b = parse(z.object({ library_name: z.string().max(512), language: z.string().max(10), page_ids: z.array(uuid).max(50).default([]), examples: z.array(z.string().max(200)).max(20).default([]) }), req.body);
  const lib = (await meta.searchLibrary(b.library_name, b.language, await libraryToken(a.tenantId))).find((t) => t.name === b.library_name && t.language === b.language);
  if (!lib) throw notFound('Library template not found');
  let pages = await targetPages(a, b.page_ids);
  if (!b.page_ids.length) {
    const have = new Set((await q(`SELECT page_id FROM templates WHERE tenant_id=$1 AND name=$2 AND language=$3 AND meta_status IN ('approved','pending')`, [a.tenantId, lib.name, lib.language])).map((r) => r.page_id));
    pages = pages.filter((p) => !have.has(p.id));
    if (!pages.length) throw badRequest('This template is already in your Library');
  }
  const vars = new Set(extractPlaceholders(lib.body)).size;
  const rows = await insertTemplates({ tenantId: a.tenantId, userId: a.userId, title: null, language: lib.language, source: 'general_library', libraryName: lib.name, allPages: forEveryPage(a, b.page_ids),
    messages: [{ name: lib.name, body: lib.body, examples: b.examples.length ? b.examples : lib.example, tags: [], variables: vars, variant: null }] }, pages.map((p) => p.id));
  await submitAll(rows, pages);
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'template.cloned', metadata: { name: lib.name, pages: pages.length }, req });
  res.status(201).json({ ids: rows.map((r) => r.id) });
});

const messageBody = z.object({
  body: z.string().max(1024), examples: z.array(z.string().max(200)).max(20).default([]), tags: z.array(z.enum(PERSON_TAGS).nullable()).max(20).default([]),
});
const createBody = messageBody.partial({ body: true }).extend({
  /** What the team calls it. Meta's own name is made from it unless `name` is given. */
  title: z.string().trim().min(1).max(100).nullish(),
  name: z.string().trim().max(512).optional(), language: z.string().max(10).default('en_US'), header: z.string().max(60).nullish(),
  /** Two or more to compare; otherwise `body` on its own is enough. */
  messages: z.array(messageBody).min(1).max(MAX_MESSAGES).optional(),
  buttons: z.array(z.object({ type: z.enum(['URL', 'POSTBACK']), text: z.string().min(1).max(25), url: z.string().url().optional(), payload: z.string().max(200).optional() })).max(3).default([]),
  page_ids: z.array(uuid).max(50).default([]), submit: z.boolean().default(false),
});

/** Create a custom Utility template. Server-side validation is authoritative (incl. promotional-content check). */
templates.post('/', async (req, res) => {
  const a = req.actor!; a.require('manage_templates');
  const b = parse(createBody, req.body);
  const base = b.name ?? (b.title ? await freeName(a.tenantId, metaName(b.title)) : '');
  const given = b.messages ?? [{ body: b.body ?? '', examples: b.examples, tags: b.tags }];
  const messages: NewMessage[] = given.map((m, i) => {
    const variables = new Set(extractPlaceholders(m.body)).size;
    const tags = Array.from({ length: variables }, (_, n) => m.tags[n] ?? null);
    // Meta wants a sample for every placeholder. For a name we have one, so nobody has to type it.
    const examples = tags.map((t, n) => m.examples[n]?.trim() || (t ? PERSON_SAMPLES[t] : ''));
    return { name: variantName(base, i), body: m.body, examples, tags, variables, variant: given.length > 1 ? 'ABCD'[i] : null };
  });
  const issues = messages.flatMap((m, i) => validateUtilityTemplate({ name: m.name, body: m.body, examples: m.examples, header: b.header }).map((x) => ({ ...x, message_index: i })));
  if (issues.length) throw badRequest([...new Set(issues.map((i) => i.message))].join('; '), { issues });
  // The campaign fills in one set of values, so the other messages can only use what each customer brings along.
  if (messages.length > 1 && messages.some((m) => m.tags.includes(null))) throw badRequest('Messages you compare can only use name tags');
  const pages = b.submit ? await targetPages(a, b.page_ids) : [];
  const rows = await insertTemplates({ tenantId: a.tenantId, userId: a.userId, title: b.title ?? null, language: b.language, source: b.submit ? 'page_owned' : 'draft', header: b.header, buttons: b.buttons,
    allPages: b.submit && forEveryPage(a, b.page_ids), messages }, b.submit ? pages.map((p) => p.id) : [null]);
  if (b.submit) await submitAll(rows, pages);
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: b.submit ? 'template.submitted' : 'template.drafted', metadata: { name: b.title ?? base }, req });
  res.status(201).json({ ids: rows.map((r) => r.id) });
});

/** One template as the Library shows it: the same text on several Pages, and every message it compares. */
async function family(a: any, id: string) {
  const t = await one(`SELECT * FROM templates WHERE id::text=$1 AND tenant_id=$2`, [id, a.tenantId]);
  if (!t) throw notFound();
  if (t.page_id) await assertPageAccess(a, t.page_id);
  const params: unknown[] = [a.tenantId, t.id, t.variant_group, t.name, t.language];
  let where = `tenant_id=$1 AND (id=$2 OR variant_group=$3::uuid OR ($3::uuid IS NULL AND variant_group IS NULL AND $6 AND source<>'draft' AND name=$4 AND language=$5))`;
  params.push(t.source !== 'draft');
  if (a.pageIds) { params.push(a.pageIds); where += ` AND (page_id IS NULL OR page_id = ANY($7::uuid[]))`; }
  return { t, rows: await q(`SELECT * FROM templates WHERE ${where} ORDER BY variant, created_at`, params) };
}

/** Its messages, once each. */
function messagesOf(rows: any[]) {
  const seen = new Map<string, any>();
  for (const r of rows) if (!seen.has(r.variant ?? '')) seen.set(r.variant ?? '', r);
  return [...seen.values()];
}

/** Save a copy as a draft, to send to Meta later. */
templates.post('/:id/duplicate', async (req, res) => {
  const a = req.actor!; a.require('manage_templates');
  const { t, rows } = await family(a, req.params.id);
  const title = `${(t.title ?? t.name.replace(/_/g, ' ')).slice(0, 95)} copy`;
  const base = await freeName(a.tenantId, metaName(title));
  const from = messagesOf(rows);
  const out = await insertTemplates({ tenantId: a.tenantId, userId: a.userId, title, language: t.language, source: 'draft', header: t.header_text, buttons: t.buttons,
    messages: from.map((m, i) => ({ name: variantName(base, i), body: m.body_text, examples: m.example_values, tags: m.variable_tags, variables: m.variables_count, variant: from.length > 1 ? 'ABCD'[i] : null })) }, [null]);
  await audit({ tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'template.drafted', metadata: { name: title }, req });
  res.status(201).json({ ids: out.map((r) => r.id) });
});

/** Submit an existing draft to Meta, for the chosen Pages or for all of them. */
templates.post('/:id/submit', async (req, res) => {
  const a = req.actor!; a.require('manage_templates');
  const b = parse(z.object({ page_ids: z.array(uuid).max(50).default([]) }), req.body ?? {});
  const { t, rows: drafts } = await family(a, req.params.id);
  if (t.source !== 'draft') throw notFound();
  const issues = drafts.flatMap((d) => validateUtilityTemplate({ name: d.name, body: d.body_text, examples: d.example_values, header: d.header_text }));
  if (issues.length) throw badRequest([...new Set(issues.map((i) => i.message))].join('; '));
  const pages = await targetPages(a, b.page_ids);
  const rows = await insertTemplates({ tenantId: a.tenantId, userId: a.userId, title: t.title, language: t.language, source: 'page_owned', header: t.header_text, buttons: t.buttons, allPages: forEveryPage(a, b.page_ids),
    messages: drafts.map((d) => ({ name: d.name, body: d.body_text, examples: d.example_values, tags: d.variable_tags, variables: d.variables_count, variant: d.variant })) }, pages.map((p) => p.id));
  await q('DELETE FROM templates WHERE id = ANY($1::uuid[])', [drafts.map((d) => d.id)]);
  await submitAll(rows, pages);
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

/** Removes one Page's copy, or with ?all=1 the template from every Page this person can use. */
templates.delete('/:id', async (req, res) => {
  const a = req.actor!; a.require('manage_templates');
  const { t, rows } = await family(a, req.params.id);
  const ids: string[] = req.query.all ? rows.map((r) => r.id) : [t.id];
  const inUse = await one(`SELECT 1 FROM campaigns c WHERE c.tenant_id=$2 AND c.status IN ('scheduled','sending','paused','pending_approval')
                              AND (c.template_id = ANY($1::uuid[]) OR EXISTS (SELECT 1 FROM campaign_recipients cr WHERE cr.campaign_id=c.id AND cr.status='queued' AND cr.template_id = ANY($1::uuid[])))`, [ids, a.tenantId]);
  if (inUse) throw badRequest('This template is used by an active campaign');
  await tx(async (db) => {
    await q(`UPDATE templates SET meta_status='rejected', rejection_reason='Archived', all_pages=false WHERE id = ANY($1::uuid[]) AND EXISTS (SELECT 1 FROM campaigns c WHERE c.template_id=templates.id)`, [ids], db);
    await q(`DELETE FROM templates WHERE id = ANY($1::uuid[]) AND NOT EXISTS (SELECT 1 FROM campaigns c WHERE c.template_id=templates.id)`, [ids], db);
  });
  res.json({ ok: true });
});
