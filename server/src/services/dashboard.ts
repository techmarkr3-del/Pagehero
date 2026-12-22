import { one, q } from '../db.js';
import { leadScope, pageScope, type Actor } from '../lib/actor.js';
import { campaignScope } from '../lib/campaignScope.js';
import { presentLead, presentPage, visibilityFor } from '../lib/masking.js';
import { workspaceUsage } from '../lib/quota.js';

const HOUR = 3600_000, DAY = 24 * HOUR;
const RANGES = { day: { n: 24, unit: HOUR }, week: { n: 7, unit: DAY }, month: { n: 30, unit: DAY } } as const;
export type DashboardRange = keyof typeof RANGES;

/**
 * The period on screen, in whole hours or days of the viewer's own clock (offset in minutes east of UTC),
 * and the same stretch just before it to compare against.
 */
export function period(range: DashboardRange, offsetMin: number, now = Date.now()) {
  const { n, unit } = RANGES[range];
  const off = offsetMin * 60_000;
  const start = Math.floor((now + off) / unit) * unit - off - (n - 1) * unit;
  return { n, unit, start, prevStart: start - n * unit, prevEnd: now - n * unit };
}

interface Row { page_id: string | null; i: number; n: number; status?: string }

/** Everything on the dashboard, for all the Pages this person may see or for one of them. The caller checks access to `pageId`. */
export async function dashboard(a: Actor, range: DashboardRange, pageId: string | null, offsetMin: number) {
  const p = period(range, offsetMin);
  const v = visibilityFor(a);
  const inbox = a.can('view_inbox');
  const seesCampaigns = a.can('view_campaign_results') || a.can('create_campaigns');
  const ownOnly = a.role === 'employee' && !a.can('view_employee_activity');

  /** Counts per Page and time slot. Slots below 0 belong to the period before. */
  const slots = (col: string, params: unknown[]) => {
    params.push(new Date(p.start), p.unit / 1000, new Date(p.prevStart), new Date(p.prevEnd));
    const k = params.length;
    return {
      i: `floor(extract(epoch FROM ${col} - $${k - 3}::timestamptz) / $${k - 2}::int)::int`,
      where: `${col} >= $${k - 1}::timestamptz AND (${col} >= $${k - 3}::timestamptz OR ${col} < $${k}::timestamptz)`,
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
    params.push(new Date(p.start));
    return one(`WITH m AS (
        SELECT m.direction, m.created_at, lag(m.direction) OVER w AS before,
               min(m.created_at) FILTER (WHERE m.direction='out') OVER (w ROWS BETWEEN CURRENT ROW AND UNBOUNDED FOLLOWING) AS answered_at
          FROM messages m JOIN leads l ON l.id=m.lead_id
         WHERE ${scope} AND m.tenant_id=$1 AND m.created_at >= $${params.length}::timestamptz AND (m.direction='in' OR m.kind <> 'template')
        WINDOW w AS (PARTITION BY m.lead_id ORDER BY m.created_at, m.direction))
      SELECT count(*)::int AS asked, count(answered_at)::int AS answered,
             (percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM answered_at - created_at)))::float AS median_seconds
        FROM m WHERE direction='in' AND before IS DISTINCT FROM 'in'`, params);
  };

  /** Chats where the customer wrote last and Meta still allows a reply (7 days). The ones about to pass 24 hours come first. */
  const waiting = async () => {
    if (!inbox) return null;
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
    const params: unknown[] = [a.tenantId, new Date(p.start)]; const page = onPage('ml.page_id', params);
    return q(`SELECT u.id, u.name, u.email, u.avatar, u.role, count(ml.id)::int AS replies, count(DISTINCT ml.lead_id)::int AS chats
                FROM users u LEFT JOIN message_logs ml ON ml.sent_by_user_id=u.id AND ml.tenant_id=$1 AND ml.status='sent' AND ml.kind='reply' AND ml.sent_at >= $2${page}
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
      const params: unknown[] = [a.tenantId]; let where = `t.tenant_id=$1 AND t.meta_status='rejected'` + onPage('t.page_id', params);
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
    range, page_id: pageId, own_only: ownOnly, usage,
    stats: {
      received: inbox ? { now: sum(rec, true), before: sum(rec, false) } : null,
      sent: { now: sum(ok, true), before: sum(ok, false), failed: sum(failed, true) },
      new_leads: { now: sum(fresh, true), before: sum(fresh, false), total: totals.filter(mine).reduce((t, r) => t + r.total, 0) },
      replies: reply,
    },
    series,
    pages: pages.map(({ lost, ...x }) => ({ ...presentPage(x, v), lost, received: inbox ? recBy.get(x.id) ?? 0 : null, sent: sentBy.get(x.id) ?? 0,
      leads: totalBy.get(x.id)?.total ?? 0, unread: inbox ? totalBy.get(x.id)?.unread ?? 0 : 0 })),
    waiting: wait, campaigns, team: people,
    attention: { ...todo, lost_pages: pages.filter((x) => x.lost && (!pageId || x.id === pageId)).length },
  };
}
