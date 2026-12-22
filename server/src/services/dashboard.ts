import { one, q } from '../db.js';
import { leadScope, pageScope, type Actor } from '../lib/actor.js';
import { campaignScope } from '../lib/campaignScope.js';
import { presentLead, presentPage, visibilityFor } from '../lib/masking.js';
import { workspaceUsage } from '../lib/quota.js';

const HOUR = 3600_000, DAY = 24 * HOUR;
const UNITS = { hour: HOUR, day: DAY, week: 7 * DAY } as const;
const RANGES = { day: { n: 24, step: 'hour' }, week: { n: 7, step: 'day' }, month: { n: 30, step: 'day' } } as const;
/** One of the fixed ranges up to now, or chosen dates (YYYY-MM-DD, both included). */
export type DashboardRange = keyof typeof RANGES | { from: string; to: string };
export const MAX_DAYS = 366;

/** Checks chosen dates. Returns what is wrong with them, or null. */
export function datesProblem(from: string, to: string, offsetMin: number, now = Date.now()): string | null {
  const real = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
  if (!real(from) || !real(to)) return 'Choose a first and a last day';
  if (from > to) return 'The first day must come before the last day';
  if (Date.parse(from) > now + offsetMin * 60_000) return 'Choose dates in the past';
  if ((Date.parse(to) - Date.parse(from)) / DAY >= MAX_DAYS) return 'Choose at most one year';
  return null;
}

/**
 * The period on screen, in whole hours, days or weeks of the viewer's own clock (offset in minutes east of UTC),
 * and the same stretch just before it to compare against. A period that is still running is compared up to the same point.
 */
export function period(range: DashboardRange, offsetMin: number, now = Date.now()) {
  const off = offsetMin * 60_000;
  let start: number, end: number, step: keyof typeof UNITS;
  if (typeof range === 'string') {
    step = RANGES[range].step;
    const unit = UNITS[step], n = RANGES[range].n;
    start = Math.floor((now + off) / unit) * unit - off - (n - 1) * unit;
    end = start + n * unit;
  } else {
    start = Date.parse(range.from) - off;
    end = Date.parse(range.to) + DAY - off;
    const days = (end - start) / DAY;
    step = days === 1 ? 'hour' : days <= 92 ? 'day' : 'week';
  }
  const unit = UNITS[step], length = end - start;
  return { n: Math.ceil(length / unit), unit, step, start, end, prevStart: start - length, prevEnd: Math.min(now, end) - length };
}

interface Row { page_id: string | null; i: number; n: number; status?: string }

/** Everything on the dashboard, for all the Pages this person may see or for one of them. The caller checks access to `pageId`. */
export async function dashboard(a: Actor, range: DashboardRange, pageId: string | null, offsetMin: number) {
  const p = period(range, offsetMin);
  const chosen = typeof range === 'string' ? null : range;
  /** Dates that are over: what needs doing right now doesn't belong with them. */
  const past = p.end <= Date.now();
  const v = visibilityFor(a);
  const inbox = a.can('view_inbox');
  const seesCampaigns = a.can('view_campaign_results') || a.can('create_campaigns');
  const ownOnly = a.role === 'employee' && !a.can('view_employee_activity');

  /** Counts per Page and time slot. Slots below 0 belong to the period before. */
  const slots = (col: string, params: unknown[]) => {
    params.push(new Date(p.start), p.unit / 1000, new Date(p.prevStart), new Date(p.prevEnd), new Date(p.end));
    const k = params.length;
    return {
      i: `floor(extract(epoch FROM ${col} - $${k - 4}::timestamptz) / $${k - 3}::int)::int`,
      where: `${col} >= $${k - 2}::timestamptz AND ${col} < $${k}::timestamptz AND (${col} >= $${k - 4}::timestamptz OR ${col} < $${k - 1}::timestamptz)`,
    };
  };
  const onPage = (col: string, params: unknown[]) => { if (!pageId) return ''; params.push(pageId); return ` AND ${col} = $${params.length}::uuid`; };

  const received = async (): Promise<Row[]> => {
    if (!inbox) return [];
    const params: unknown[] = []; const scope = leadScope(a, params); const s = slots('m.created_at', params);
    return q(`SELECT m.page_id, ${s.i} AS i, count(*)::int AS n FROM messages m JOIN leads l ON l.id=m.lead_id
               WHERE ${scope} AND m.tenant_id=$1 AND m.direction='in' AND ${s.where} GROUP BY 1,2`, params);
  };
  const sent = async (): Promise<Row[]> => {
    const params: unknown[] = [a.tenantId]; let scope = 'ml.tenant_id=$1';
    if (a.pageIds) { params.push(a.pageIds); scope += ` AND ml.page_id = ANY($${params.length}::uuid[])`; }
    if (ownOnly) { params.push(a.userId); scope += ` AND ml.sent_by_user_id=$${params.length}`; }
    const s = slots('ml.sent_at', params);
    return q(`SELECT ml.page_id, ml.status, ${s.i} AS i, count(*)::int AS n FROM message_logs ml WHERE ${scope} AND ${s.where} GROUP BY 1,2,3`, params);
  };
  const newLeads = async (): Promise<Row[]> => {
    const params: unknown[] = []; const scope = leadScope(a, params); const s = slots('l.created_at', params);
    return q(`SELECT l.page_id, ${s.i} AS i, count(*)::int AS n FROM leads l WHERE ${scope} AND ${s.where} GROUP BY 1,2`, params);
  };
  const leadTotals = async () => {
    const params: unknown[] = []; const scope = leadScope(a, params);
    return q<{ page_id: string; total: number; unread: number }>(
      `SELECT l.page_id, count(*)::int AS total, (count(*) FILTER (WHERE l.unread_count > 0))::int AS unread FROM leads l WHERE ${scope} GROUP BY 1`, params);
  };
  const pageList = async () => {
    const params: unknown[] = [];
    return q(`SELECT p.id, p.name, p.category, p.picture_url, p.link, p.fb_page_id, p.status, (p.status='revoked' AND p.access_token_encrypted <> '') AS lost
                FROM pages p WHERE ${pageScope(a, params)} ORDER BY p.status, p.name`, params);
  };

  /**
   * How often and how fast customers get an answer. A question is the first message of a run from the customer;
   * its answer is the next message from the business. Templates don't count, so a bulk campaign never looks like a reply.
   */
  const replies = async () => {
    if (!inbox) return null;
    const params: unknown[] = []; const scope = leadScope(a, params) + onPage('l.page_id', params);
    params.push(new Date(p.prevStart), new Date(p.start), new Date(p.end));
    const [k0, k1, k2] = [params.length - 2, params.length - 1, params.length].map((k) => `$${k}::timestamptz`);
    // Each question (first message of a customer's run), with the first answer after it and who sent that answer.
    const rows = `WITH m AS (
        SELECT m.lead_id, m.direction, m.created_at, lag(m.direction) OVER (PARTITION BY m.lead_id ORDER BY m.created_at, m.direction) AS before
          FROM messages m JOIN leads l ON l.id=m.lead_id
         WHERE ${scope} AND m.tenant_id=$1 AND m.created_at >= ${k0} AND m.created_at < ${k2} AND (m.direction='in' OR m.kind <> 'template')),
      q AS (
        SELECT q.created_at >= ${k1} AS now, extract(epoch FROM ans.created_at - q.created_at)::float AS secs, ans.sent_by_user_id AS by
          FROM m q LEFT JOIN LATERAL (
            SELECT o.created_at, o.sent_by_user_id FROM messages o
             WHERE o.lead_id=q.lead_id AND o.direction='out' AND o.kind <> 'template' AND o.created_at >= q.created_at ORDER BY o.created_at LIMIT 1) ans ON true
         WHERE q.direction='in' AND q.before IS DISTINCT FROM 'in')`;
    const [all, people] = await Promise.all([
      one(`${rows}
        SELECT count(*) FILTER (WHERE now)::int AS asked, count(secs) FILTER (WHERE now)::int AS answered,
               (percentile_cont(0.5) WITHIN GROUP (ORDER BY secs) FILTER (WHERE now))::float AS median_seconds,
               (avg(secs) FILTER (WHERE now))::float AS average_seconds,
               count(*) FILTER (WHERE now AND secs < 300)::int AS within_5m,
               count(*) FILTER (WHERE now AND secs >= 300 AND secs < 3600)::int AS within_1h,
               count(*) FILTER (WHERE now AND secs >= 3600 AND secs < 86400)::int AS within_24h,
               count(*) FILTER (WHERE now AND secs >= 86400)::int AS later,
               count(*) FILTER (WHERE NOT now)::int AS asked_before, count(secs) FILTER (WHERE NOT now)::int AS answered_before,
               (avg(secs) FILTER (WHERE NOT now))::float AS average_seconds_before
          FROM q`, params),
      // How fast each person answers. Only the admin sees other people's times.
      a.role === 'customer_admin'
        ? q(`${rows}
            SELECT by AS user_id, count(*)::int AS answered, avg(secs)::float AS average_seconds,
                   (percentile_cont(0.5) WITHIN GROUP (ORDER BY secs))::float AS median_seconds,
                   count(*) FILTER (WHERE secs < 3600)::int AS within_1h
              FROM q WHERE now AND secs IS NOT NULL AND by IS NOT NULL GROUP BY by`, params)
        : Promise.resolve([] as any[]),
    ]);
    return { ...all, by_user: people };
  };

  /** Chats where the customer wrote last and Meta still allows a reply (7 days). The ones about to pass 24 hours come first. */
  const waiting = async () => {
    if (!inbox || past) return null;
    const params: unknown[] = []; const scope = leadScope(a, params) + onPage('l.page_id', params);
    const rows = await q(`WITH w AS (
        SELECT l.id, l.page_id, l.psid, l.name, l.profile_pic_url, l.last_inbound_at, l.last_message_preview, l.unread_count, l.last_inbound_at > now() - interval '24 hours' AS open
          FROM leads l CROSS JOIN LATERAL (SELECT m.direction FROM messages m WHERE m.lead_id=l.id AND (m.direction='in' OR m.kind <> 'template') ORDER BY m.created_at DESC LIMIT 1) last
         WHERE ${scope} AND l.last_inbound_at > now() - interval '7 days' AND last.direction='in')
      SELECT w.*, p.name AS page_name, p.picture_url AS page_picture_url, p.link AS page_link,
             (count(*) OVER ())::int AS total, (count(*) FILTER (WHERE w.open AND w.last_inbound_at < now() - interval '20 hours') OVER ())::int AS closing
        FROM w JOIN pages p ON p.id=w.page_id ORDER BY w.open DESC, w.last_inbound_at LIMIT 5`, params);
    return {
      total: rows[0]?.total ?? 0, closing: rows[0]?.closing ?? 0,
      items: rows.map(({ total, closing, ...r }) => {
        const l = presentLead(r, v);
        return { id: l.id, name: l.name, profile_pic_url: l.profile_pic_url, photo_mode: l.photo_mode, page_name: l.page_name, last_message_preview: l.last_message_preview, last_inbound_at: l.last_inbound_at, open: l.open };
      }),
    };
  };

  const recentCampaigns = async () => {
    if (!seesCampaigns) return null;
    const params: unknown[] = []; let where = campaignScope(a, params);
    if (chosen) { params.push(new Date(p.start), new Date(p.end)); where += ` AND c.created_at >= $${params.length - 1} AND c.created_at < $${params.length}`; }
    let counts = 'c.sent_count, c.failed_count, c.total_recipients';
    if (pageId) {
      params.push(pageId); const k = `$${params.length}::uuid`;
      where += ` AND EXISTS (SELECT 1 FROM campaign_pages cp WHERE cp.campaign_id=c.id AND cp.page_id=${k})`;
      // A campaign can cover several Pages; count only this one's recipients.
      const n = (cond: string) => `(SELECT count(*)::int FROM campaign_recipients cr WHERE cr.campaign_id=c.id AND cr.page_id=${k}${cond})`;
      counts = `${n(` AND cr.status='sent'`)} AS sent_count, ${n(` AND cr.status='failed'`)} AS failed_count, ${n('')} AS total_recipients`;
    }
    return q(`SELECT c.id, c.name, c.status, c.scheduled_at, c.created_at, ${counts} FROM campaigns c WHERE ${where} ORDER BY c.created_at DESC LIMIT 5`, params);
  };

  const team = async () => {
    if (a.role !== 'customer_admin') return null;
    const params: unknown[] = [a.tenantId, new Date(p.start), new Date(p.end)]; const page = onPage('ml.page_id', params);
    return q(`SELECT u.id, u.name, u.email, u.avatar, u.role, count(ml.id)::int AS replies, count(DISTINCT ml.lead_id)::int AS chats
                FROM users u LEFT JOIN message_logs ml ON ml.sent_by_user_id=u.id AND ml.tenant_id=$1 AND ml.status='sent' AND ml.kind='reply' AND ml.sent_at >= $2 AND ml.sent_at < $3${page}
               WHERE u.tenant_id=$1 AND u.status='active' GROUP BY u.id ORDER BY replies DESC, u.created_at LIMIT 5`, params);
  };

  const attention = async () => {
    const out = { approvals: 0, rejected_templates: 0 };
    if (a.role === 'customer_admin') {
      const params: unknown[] = [a.tenantId];
      const page = pageId ? (params.push(pageId), ` AND EXISTS (SELECT 1 FROM campaign_pages cp WHERE cp.campaign_id=c.id AND cp.page_id=$2::uuid)`) : '';
      out.approvals = (await one(`SELECT count(*)::int n FROM campaigns c WHERE c.tenant_id=$1 AND c.status='pending_approval'${page}`, params)).n;
    }
    if (a.can('manage_templates')) {
      const params: unknown[] = [a.tenantId]; let where = `t.tenant_id=$1 AND t.meta_status='rejected' AND t.rejection_reason IS DISTINCT FROM 'Archived'` + onPage('t.page_id', params);
      if (a.pageIds) { params.push(a.pageIds); where += ` AND t.page_id = ANY($${params.length}::uuid[])`; }
      out.rejected_templates = (await one(`SELECT count(*)::int n FROM templates t WHERE ${where}`, params)).n;
    }
    return out;
  };

  const [rec, snt, fresh, totals, pages, reply, wait, campaigns, people, todo, usage] = await Promise.all([
    received(), sent(), newLeads(), leadTotals(), pageList(), replies(), waiting(), recentCampaigns(), team(), attention(), workspaceUsage(a.tenantId)]);

  const mine = (r: { page_id: string | null }) => !pageId || r.page_id === pageId;
  const sum = (rows: Row[], now: boolean) => rows.reduce((t, r) => (mine(r) && r.i >= 0 === now ? t + r.n : t), 0);
  const ok = snt.filter((r) => r.status === 'sent'), failed = snt.filter((r) => r.status === 'failed');
  const series = Array.from({ length: p.n }, (_, i) => ({ at: new Date(p.start + i * p.unit), received: 0, sent: 0, failed: 0 }));
  for (const [key, rows] of [['received', rec], ['sent', ok], ['failed', failed]] as const)
    for (const r of rows) if (mine(r) && series[r.i]) series[r.i][key] += r.n;

  const perPage = (rows: Row[]) => { const m = new Map<string | null, number>(); for (const r of rows) if (r.i >= 0) m.set(r.page_id, (m.get(r.page_id) ?? 0) + r.n); return m; };
  const recBy = perPage(rec), sentBy = perPage(ok), totalBy = new Map(totals.map((t) => [t.page_id, t]));
  return {
    range: chosen ? 'custom' : range, from: chosen?.from ?? null, to: chosen?.to ?? null, step: p.step, past, page_id: pageId, own_only: ownOnly, usage,
    stats: {
      received: inbox ? { now: sum(rec, true), before: sum(rec, false) } : null,
      sent: { now: sum(ok, true), before: sum(ok, false), failed: sum(failed, true) },
      new_leads: { now: sum(fresh, true), before: sum(fresh, false), total: totals.filter(mine).reduce((t, r) => t + r.total, 0) },
      replies: reply && (({ by_user, ...r }) => r)(reply),
    },
    series,
    pages: pages.map(({ lost, ...x }) => ({ ...presentPage(x, v), lost, received: inbox ? recBy.get(x.id) ?? 0 : null, sent: sentBy.get(x.id) ?? 0,
      leads: totalBy.get(x.id)?.total ?? 0, unread: inbox ? totalBy.get(x.id)?.unread ?? 0 : 0 })),
    waiting: wait, campaigns,
    // Each team member's reply count and how fast they answer customers.
    team: people && people.map((u: any) => { const t = reply?.by_user.find((x: any) => x.user_id === u.id);
      return { ...u, answered: t?.answered ?? 0, average_seconds: t?.average_seconds ?? null, median_seconds: t?.median_seconds ?? null, within_1h: t?.within_1h ?? 0 }; }),
    attention: { ...todo, lost_pages: pages.filter((x) => x.lost && (!pageId || x.id === pageId)).length },
  };
}

/**
 * What needs someone to act right now, for the bell at the top of every screen.
 * Each kind is shown only to people who can act on it, and only for their own Pages.
 */
export async function alerts(a: Actor) {
  const out: { kind: string; count: number }[] = [];
  const add = (kind: string, count: number) => { if (count > 0) out.push({ kind, count }); };
  await Promise.all([
    (async () => {
      if (!a.can('view_inbox')) return;
      const params: unknown[] = []; const scope = leadScope(a, params);
      const r = await one(`SELECT count(*)::int n FROM leads l
          CROSS JOIN LATERAL (SELECT m.direction FROM messages m WHERE m.lead_id=l.id AND (m.direction='in' OR m.kind <> 'template') ORDER BY m.created_at DESC LIMIT 1) last
         WHERE ${scope} AND last.direction='in' AND l.last_inbound_at > now() - interval '24 hours' AND l.last_inbound_at < now() - interval '20 hours'`, params);
      add('closing_chats', r.n);
    })(),
    (async () => {
      const params: unknown[] = [];
      const r = await one(`SELECT count(*)::int n FROM pages p WHERE ${pageScope(a, params)} AND p.status='revoked' AND p.access_token_encrypted <> ''`, params);
      add('lost_pages', r.n);
    })(),
    (async () => {
      if (a.role !== 'customer_admin') return;
      add('approvals', (await one(`SELECT count(*)::int n FROM campaigns WHERE tenant_id=$1 AND status='pending_approval'`, [a.tenantId])).n);
    })(),
    (async () => {
      if (!a.can('manage_templates')) return;
      const params: unknown[] = [a.tenantId]; let where = `tenant_id=$1 AND meta_status='rejected' AND rejection_reason IS DISTINCT FROM 'Archived'`;
      if (a.pageIds) { params.push(a.pageIds); where += ` AND page_id = ANY($${params.length}::uuid[])`; }
      add('rejected_templates', (await one(`SELECT count(*)::int n FROM templates WHERE ${where}`, params)).n);
    })(),
    (async () => {
      const u = await workspaceUsage(a.tenantId);
      if (u.limit > 0 && u.remaining < u.limit * 0.1) out.push({ kind: 'low_messages', count: u.remaining });
    })(),
  ]);
  const order = ['closing_chats', 'lost_pages', 'approvals', 'rejected_templates', 'low_messages'];
  return out.sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind));
}
