import type { Response } from 'express';
import { loadActor, leadScope, type Actor } from './actor.js';
import { one } from '../db.js';
import { hideNameIn, presentLead, visibilityFor } from './masking.js';

/**
 * Server-Sent Events hub. Each connection is bound to an authenticated actor; every event is
 * re-checked against that actor's tenant + Page/lead scope and masked per-recipient before sending.
 */
interface Conn { res: Response; actor: Actor; loadedAt: number }
const conns = new Map<string, Set<Conn>>(); // tenantId → connections

export function addConnection(actor: Actor, res: Response) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no' });
  res.write(`event: ready\ndata: {}\n\n`);
  const c: Conn = { res, actor, loadedAt: Date.now() };
  if (!conns.has(actor.tenantId)) conns.set(actor.tenantId, new Set());
  conns.get(actor.tenantId)!.add(c);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  res.on('close', () => { clearInterval(ping); conns.get(actor.tenantId)?.delete(c); });
}

async function fresh(c: Conn): Promise<Actor | null> {
  if (Date.now() - c.loadedAt > 30000) {
    const a = await loadActor(c.actor.userId);
    if (!a || a.tenantStatus !== 'active') { c.res.end(); return null; }
    c.actor = a; c.loadedAt = Date.now();
  }
  return c.actor;
}

function send(c: Conn, event: string, data: unknown) {
  c.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/** Publish an inbox event about one lead to every session allowed to see that lead. */
export async function publishLeadEvent(tenantId: string, leadId: string, event: string, extra: Record<string, unknown> = {}) {
  const set = conns.get(tenantId);
  if (!set?.size) return;
  for (const c of [...set]) {
    const actor = await fresh(c);
    if (!actor || !actor.can('view_inbox')) continue;
    const params: unknown[] = [leadId];
    const lead = await one(`SELECT l.*, p.name AS page_name, p.picture_url AS page_picture_url, p.link AS page_link,
        COALESCE((SELECT json_agg(json_build_object('id', lb.id, 'name', lb.name, 'color', lb.color)) FROM lead_labels ll JOIN labels lb ON lb.id=ll.label_id WHERE ll.lead_id=l.id), '[]') AS labels
                              FROM leads l JOIN pages p ON p.id=l.page_id WHERE l.id=$1 AND ${leadScope(actor, params)}`, params);
    if (!lead) continue;
    const v = visibilityFor(actor);
    const msg = extra.message as { body?: string; reply_to?: { body?: string } | null } | undefined;
    const shown = !v.fullName && msg ? { ...extra, message: { ...msg, body: hideNameIn(msg.body, lead.name),
      ...(msg.reply_to ? { reply_to: { ...msg.reply_to, body: hideNameIn(msg.reply_to.body, lead.name) } } : {}) } } : extra;
    send(c, event, { lead: presentLead(lead, v), ...(v.history ? shown : {}) });
  }
}

/** Tenant-wide event (campaign progress, notifications). `perm` filters who receives it, and `userId` keeps it to one person. */
export async function publishTenantEvent(tenantId: string, event: string, data: unknown, perm?: Parameters<Actor['can']>[0], userId?: string | null) {
  const set = conns.get(tenantId);
  if (!set?.size) return;
  for (const c of [...set]) {
    if (userId && c.actor.userId !== userId) continue;
    const actor = await fresh(c);
    if (!actor || (perm && !actor.can(perm))) continue;
    send(c, event, data);
  }
}

export function closeTenantConnections(tenantId: string, userId?: string) {
  for (const c of conns.get(tenantId) ?? []) if (!userId || c.actor.userId === userId) c.res.end();
}
