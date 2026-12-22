import { q } from '../db.js';
import { leadScope, loadActor } from '../lib/actor.js';
import { presentLead, visibilityFor } from '../lib/masking.js';
import { notify } from '../lib/notify.js';

/** The time limits a person can pick from, in minutes. */
export const REPLY_ALERT_MINUTES = [5, 10, 15, 30, 60, 120, 240];
/** More late chats than this at once become one notification. */
const EACH_UP_TO = 3;
const words = (m: number) => (m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : `${m / 60} hours`);

/**
 * Tells each person who asked about chats that passed their time limit with no reply, only for chats they can open
 * and with names hidden the way they see them. The wait starts at the first message the customer sent since the
 * business last answered. Templates don't count as an answer, as on the dashboard.
 */
export async function sendReplyAlerts() {
  const people = await q(`SELECT u.id, u.reply_alert_minutes AS minutes FROM users u JOIN tenants t ON t.id=u.tenant_id
                           WHERE u.reply_alert_minutes IS NOT NULL AND u.status='active' AND t.status='active'`);
  for (const person of people) {
    // One person's problem must not stop the others' alerts.
    try { await alertPerson(person.id, person.minutes); } catch (e) { console.error('[reply alerts]', (e as Error).message); }
  }
}

async function alertPerson(userId: string, minutes: number) {
  const actor = await loadActor(userId);
  if (!actor?.can('view_inbox')) return;
  const params: unknown[] = [userId, minutes];
  const scope = leadScope(actor, params);
  // Finding and marking happen in one statement, so two workers never alert about the same wait.
  const late = await q(`
    WITH waiting AS (
      SELECT l.id, w.since FROM leads l JOIN pages p ON p.id=l.page_id JOIN users u ON u.id=$1
        CROSS JOIN LATERAL (SELECT min(m.created_at) AS since FROM messages m WHERE m.lead_id=l.id AND m.direction='in'
          AND m.created_at > COALESCE((SELECT max(o.created_at) FROM messages o WHERE o.lead_id=l.id AND o.direction='out' AND o.kind <> 'template'), '-infinity')) w
       WHERE ${scope} AND p.status='active' AND l.last_inbound_at >= u.reply_alert_since
         AND w.since >= u.reply_alert_since AND w.since <= now() - make_interval(mins => $2::int)),
    marked AS (
      INSERT INTO reply_alerts AS r (user_id, lead_id) SELECT $1, id FROM waiting
      ON CONFLICT (user_id, lead_id) DO UPDATE SET alerted_at=now() WHERE r.alerted_at < (SELECT since FROM waiting WHERE id=r.lead_id)
      RETURNING lead_id)
    SELECT l.*, p.name AS page_name FROM marked JOIN leads l ON l.id=marked.lead_id JOIN pages p ON p.id=l.page_id ORDER BY l.last_inbound_at`, params);
  const wait = words(minutes);
  if (late.length > EACH_UP_TO) {
    await notify(actor.tenantId, { userId, kind: 'late_reply', title: `${late.length} customers have waited over ${wait} for a reply`, link: '/inbox' });
    return;
  }
  const v = visibilityFor(actor);
  for (const row of late) {
    const l = presentLead(row, v);
    await notify(actor.tenantId, { userId, kind: 'late_reply', title: `${l.name || 'A customer'} has waited over ${wait} for a reply`, body: l.page_name ?? '', link: `/inbox?lead=${l.id}` });
  }
}
