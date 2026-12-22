import { randomUUID } from 'node:crypto';
import { q, one, tx } from '../db.js';
import { config } from '../config.js';
import { decryptSecret } from '../lib/crypto.js';
import { enqueue } from '../lib/queue.js';
import { meta } from '../meta/client.js';

/** Messages one template can compare. */
export const MAX_MESSAGES = 4;

export interface NewMessage { name: string; body: string; examples: string[]; tags: (string | null)[]; variables: number; variant: string | null }
export interface NewTemplate {
  tenantId: string; userId: string; title: string | null; language: string; source: 'draft' | 'page_owned' | 'general_library';
  header?: string | null; buttons?: unknown[]; libraryName?: string; allPages?: boolean; messages: NewMessage[];
}

/** "Order ready!" becomes order_ready. Meta allows only a-z, 0-9 and _, so a name in another script gets a plain stand-in. */
export const metaName = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 100) || 'template';

export const variantName = (name: string, i: number) => (i ? `${name}_${'abcd'[i]}` : name);

/** The name itself, or with _2, _3… after it, so none of the template's messages clash with one already in the workspace. */
export async function freeName(tenantId: string, wanted: string) {
  const taken = new Set((await q(`SELECT DISTINCT name FROM templates WHERE tenant_id=$1 AND starts_with(name, $2)`, [tenantId, wanted])).map((r) => r.name as string));
  for (let n = 1; ; n++) {
    const name = n === 1 ? wanted : `${wanted}_${n}`;
    if (!Array.from({ length: MAX_MESSAGES }, (_, i) => variantName(name, i)).some((x) => taken.has(x))) return name;
  }
}

/** Saves a template once per Page (or once with no Page, for a draft) and returns the new rows. */
export async function insertTemplates(t: NewTemplate, pageIds: (string | null)[]) {
  const group = t.messages.length > 1 ? randomUUID() : null;
  return tx(async (db) => {
    const rows: any[] = [];
    for (const pageId of pageIds) for (const m of t.messages)
      rows.push(await one(`INSERT INTO templates (tenant_id, page_id, name, title, language, source, library_template_name, meta_status, header_text, body_text, example_values, buttons, variables_count, variable_tags, created_by, variant_group, variant, all_pages)
                           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
        [t.tenantId, pageId, m.name, t.title, t.language, t.source, t.libraryName ?? null, t.source === 'draft' ? 'draft' : 'pending', t.header ?? null, m.body, JSON.stringify(m.examples),
          JSON.stringify(t.buttons ?? []), m.variables, JSON.stringify(m.tags), t.userId, group, m.variant, !!t.allPages], db));
    return rows;
  });
}

async function submitToMeta(t: any, page: any) {
  try {
    const r = await meta.createTemplate(page.fb_page_id, decryptSecret(page.access_token_encrypted), {
      name: t.name, language: t.language, body: t.body_text, examples: t.example_values, header: t.header_text, buttons: t.buttons, libraryTemplateName: t.library_template_name ?? undefined });
    const status = r.status.toLowerCase();
    await q(`UPDATE templates SET meta_template_id=$2, meta_status=$3 WHERE id=$1`, [t.id, r.id, status]);
    if (config.meta.mode === 'mock' && status === 'pending')
      await enqueue('mock_template_review', { metaTemplateId: r.id, event: 'APPROVED' }, { runAt: new Date(Date.now() + 8000) });
  } catch (e) {
    await q(`UPDATE templates SET meta_status='rejected', rejection_reason=$2 WHERE id=$1`, [t.id, (e as Error).message]);
  }
}

/** Sends saved rows to Meta, a few at a time. Someone with many Pages should not wait for each in turn. */
export async function submitAll(rows: any[], pages: any[]) {
  const byId = new Map(pages.map((p) => [p.id, p]));
  const queue = [...rows];
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let t = queue.shift(); t; t = queue.shift()) await submitToMeta(t, byId.get(t.page_id));
  }));
}

/** A newly connected Page gets every template that was made for all Pages. */
export async function addTemplatesToPage(pageId: string) {
  const page = await one(`SELECT * FROM pages WHERE id=$1 AND status='active'`, [pageId]);
  if (!page) return;
  const rows = await q(`INSERT INTO templates (tenant_id, page_id, name, title, language, source, library_template_name, meta_status, header_text, body_text, example_values, buttons, variables_count, variable_tags, created_by, variant_group, variant, variant_off, all_pages)
                        SELECT DISTINCT ON (t.name, t.language) t.tenant_id, $1::uuid, t.name, t.title, t.language, t.source, t.library_template_name, 'pending', t.header_text, t.body_text, t.example_values, t.buttons, t.variables_count, t.variable_tags, t.created_by, t.variant_group, t.variant, t.variant_off, true
                          FROM templates t WHERE t.tenant_id=$2 AND t.all_pages AND t.meta_status IN ('approved','pending') AND t.page_id <> $1
                           AND NOT EXISTS (SELECT 1 FROM templates x WHERE x.page_id=$1 AND x.name=t.name AND x.language=t.language)
                         ORDER BY t.name, t.language, t.created_at
                        RETURNING *`, [page.id, page.tenant_id]);
  await submitAll(rows, [page]);
}
