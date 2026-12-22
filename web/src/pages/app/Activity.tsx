import { useState, type ReactNode } from 'react';
import { History } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { Avatar, Button, Card, Empty, Loading, PageHeader, SlideTabs } from '../../components/ui';
import { byDay, dt, fmt } from '../../lib/format';

type Group = '' | 'sign_ins' | 'team' | 'messaging' | 'account';
const SIZE = 50;
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const list = (v: unknown): string[] => (Array.isArray(v) ? v : []);

/** One action as a sentence that follows the person's name, with an optional second line. */
function describe(a: any): { text: ReactNode; note?: string } {
  const m = a.metadata_json ?? {};
  const b = (name: unknown, fallback: string) => (name ? <strong className="font-medium text-stone-900 dark:text-stone-100">{String(name)}</strong> : fallback);
  const who = b(a.target_name || m.email, 'an employee');
  const campaign = b(a.target_name, 'a campaign');
  const page = b(a.target_name || m.name, 'a Page');
  const named = b(m.name, 'one');
  switch (a.action) {
    case 'auth.login': return { text: 'signed in' };
    case 'auth.logout': return { text: 'signed out' };
    case 'auth.password_changed': return { text: 'changed their password' };
    case 'auth.password_reset': return { text: 'reset their password' };
    case 'account.signup': return { text: 'created this workspace' };
    case 'account.invite_accepted': case 'employee.invite_accepted': return { text: 'accepted the invite and joined' };
    case 'profile.photo_changed': return { text: 'changed their profile photo' };
    case 'profile.photo_removed': return { text: 'removed their profile photo' };
    case 'profile.email_changed': return { text: <>changed their email to {b(m.email, 'a new address')}</> };
    case 'payment.submitted': return { text: <>sent a payment for the {b(m.plan, 'new')} plan</>, note: m.method === 'crypto' ? 'Paid with USDT' : m.method ? 'Paid by bank transfer' : undefined };
    case 'employee.invited': return { text: <>invited {b(m.email || a.target_name, 'an employee')}</> };
    case 'employee.permissions_changed': { const p = list(m.permissions); return { text: <>changed what {who} can do</>, note: p.length ? `${plural(p.length, 'permission')} on: ${p.map((k) => k.replace(/_/g, ' ')).join(', ')}` : 'All permissions off' }; }
    case 'employee.visibility_changed': return { text: <>changed what {who} can see</> };
    case 'employee.pages_changed': { const n = list(m.page_ids).length; return { text: <>changed the Pages {who} can use</>, note: n ? `Now ${plural(n, 'Page')}` : 'Now no Pages' }; }
    case 'employee.reactivated': return { text: <>turned {who}’s account back on</> };
    case 'employee.deactivated': return { text: <>turned off {who}’s account</> };
    case 'employee.sessions_revoked': return { text: <>signed {who} out of every device</> };
    case 'employee.removed': return { text: <>removed {who} from the team</>,
      note: [m.reassigned_leads && `${plural(m.reassigned_leads, 'lead')} moved to someone else`, m.cancelled_campaigns && `${plural(m.cancelled_campaigns, 'campaign')} cancelled`].filter(Boolean).join(', ') || undefined };
    case 'access_template.created': return { text: <>created the role {named}</> };
    case 'access_template.updated': return { text: <>edited the role {named}</> };
    case 'access_template.deleted': return { text: <>deleted the role {named}</> };
    case 'access_template.restored': return { text: <>brought back the role {named}</> };
    case 'campaign.created': return { text: <>created the campaign {campaign}</>, note: m.audience != null ? `For ${plural(m.audience, 'person', 'people')}${m.status === 'pending_approval' ? ', waiting for approval' : ''}` : undefined };
    case 'campaign.launched': return { text: m.approved ? <>approved and started the campaign {campaign}</> : <>started the campaign {campaign}</> };
    case 'campaign.paused': return { text: <>paused the campaign {campaign}</> };
    case 'campaign.cancelled': return { text: <>cancelled the campaign {campaign}</> };
    case 'campaign.exported': return { text: <>downloaded the results of {campaign}</> };
    case 'template.cloned': return { text: <>added the template {named} from Meta’s library</>, note: m.pages ? `On ${plural(m.pages, 'Page')}` : undefined };
    case 'template.submitted': return { text: <>sent the template {named} to Meta for approval</> };
    case 'template.drafted': return { text: <>saved a draft of the template {named}</> };
    case 'lead.assigned': { const n = list(m.user_ids).length; const lead = b(a.target_name, 'a lead'); return { text: n ? <>assigned {lead} to {plural(n, 'employee')}</> : <>unassigned {lead}</> }; }
    case 'lead.exported': return { text: m.count != null ? `downloaded ${plural(m.count, 'lead')}` : 'downloaded leads' };
    case 'page.connected': return { text: <>connected the Page {page}</> };
    case 'page.disconnected': return { text: <>disconnected the Page {page}</> };
    // An action added later still reads as words: "invoice.sent_again" → "invoice sent again".
    default: return { text: String(a.action).replace(/[._]/g, ' ') };
  }
}

/** "Chrome on Windows" from the browser's own description of itself. */
function device(ua: string | null) {
  if (!ua) return null;
  const pick = (all: [RegExp, string][]) => all.find(([r]) => r.test(ua))?.[1];
  const browser = pick([[/Edg/, 'Edge'], [/OPR|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']]);
  const os = pick([[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS X/, 'Mac'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux']]);
  return browser && os ? `${browser} on ${os}` : browser ?? os ?? null;
}

export function Activity() {
  const [group, setGroup] = useState<Group>('');
  const [offset, setOffset] = useState(0);
  const { data, loading, error, reload } = useApi<any>(`/api/team/audit?limit=${SIZE}&offset=${offset}${group ? `&group=${group}` : ''}`);
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Activity log" subtitle="Who did what in your workspace, and when." />
      <div className="-mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <SlideTabs<Group> label="Kind of activity" value={group} onChange={(g) => { setGroup(g); setOffset(0); }}
          items={[{ value: '', label: 'All' }, { value: 'sign_ins', label: 'Sign-ins' }, { value: 'team', label: 'Team' }, { value: 'messaging', label: 'Messaging' }, { value: 'account', label: 'Account' }]} />
      </div>
      <Card pad={false} className="overflow-hidden">
        {!data || error ? <Loading error={error} retry={reload} /> : !data.items.length ? (
          <Empty icon={<History className="h-5 w-5" />} title="Nothing here yet" body={group ? 'Try another tab.' : 'Sign-ins and changes to your workspace show up here.'} />
        ) : (
          <div className={`transition-opacity duration-150 ${loading ? 'opacity-60' : ''}`}>
            {byDay<any>(data.items, (a) => a.created_at).map((d) => (
              <section key={d.label} className="border-stone-200 not-last:border-b dark:border-stone-800">
                <h2 className="muted border-b border-stone-200 bg-stone-50 px-4 py-2 text-xs font-medium sm:px-5 dark:border-stone-800 dark:bg-stone-950/40">{d.label}</h2>
                <ul className="divide-y divide-stone-200 dark:divide-stone-800">{d.items.map((a) => <Row key={a.id} entry={a} />)}</ul>
              </section>
            ))}
          </div>
        )}
        {data && data.total > SIZE && (
          <div className="flex items-center justify-between border-t border-stone-200 px-5 py-3 text-sm dark:border-stone-800">
            <span className="muted tabular-nums">{offset + 1}–{Math.min(offset + SIZE, data.total)} of {fmt(data.total)}</span>
            <div className="flex gap-2"><Button variant="secondary" size="sm" disabled={!offset} onClick={() => setOffset(offset - SIZE)}>Previous</Button><Button variant="secondary" size="sm" disabled={offset + SIZE >= data.total} onClick={() => setOffset(offset + SIZE)}>Next</Button></div>
          </div>
        )}
      </Card>
    </div>
  );
}

function Row({ entry: a }: { entry: any }) {
  const name = a.actor_name || a.actor_email || (a.actor_role === 'employee' ? 'An employee' : 'An admin');
  const { text, note } = describe(a);
  const from = device(a.user_agent);
  // Whoever typed the wrong password may not be the account's owner, so the sentence doesn't say it was.
  const failed = a.action === 'auth.login_failed';
  const person = <strong className="font-medium text-stone-900 dark:text-stone-100">{name}</strong>;
  return (
    <li className="flex items-center gap-3 px-4 py-3 sm:px-5">
      <Avatar name={name} src={a.actor_avatar} size={36} />
      <div className="min-w-0 flex-1 text-sm">
        <p className="wrap-anywhere text-stone-600 dark:text-stone-300">{failed ? <><span className="font-medium text-rose-600 dark:text-rose-400">Failed sign-in</span> to {person}’s account</> : <>{person} {text}</>}</p>
        {note && <p className="muted mt-0.5 line-clamp-2 text-xs" title={note}>{note}</p>}
        <p className="muted mt-0.5 text-xs sm:hidden">{[from, a.ip_address].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="muted hidden w-40 shrink-0 text-xs sm:block">{from && <p>{from}</p>}{a.ip_address && <p className="truncate tabular-nums" title={`IP address ${a.ip_address}`}>{a.ip_address}</p>}</div>
      <time dateTime={a.created_at} title={dt(a.created_at)} className="muted w-16 shrink-0 whitespace-nowrap text-right text-xs tabular-nums">{new Date(a.created_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time>
    </li>
  );
}
