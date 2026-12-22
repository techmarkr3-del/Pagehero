import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Building2, ChevronRight, Gift, Layers, Megaphone, Search, Table2 } from 'lucide-react';
import { useApi, useRealtime } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Button, Card, Empty, Loading, StatusBadge, Tabs, usePageTitle } from '../../components/ui';
import { MessageChart } from '../../components/MessageChart';
import { ago, fmt } from '../../lib/format';

type Range = 'day' | 'week' | 'month';
const RANGE_TEXT: Record<Range, string> = { day: '24 hours', week: '7 days', month: '30 days' };
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const duration = (s: number) => (s < 60 ? 'under 1 min' : s < 3600 ? `${Math.round(s / 60)} min` : s < 86400 ? `${(s / 3600).toFixed(1).replace('.0', '')} h` : `${(s / 86400).toFixed(1).replace('.0', '')} days`);

export function Dashboard() {
  const [sp, setSp] = useSearchParams();
  const page = sp.get('page') ?? '';
  const setPage = (id: string) => setSp(id ? { page: id } : {}, { replace: true });
  const [range, setRange] = useState<Range>('month');
  const [table, setTable] = useState(false);
  const { data, error, loading, reload } = useApi<any>(`/api/dashboard?range=${range}&tz_offset=${-new Date().getTimezoneOffset()}${page ? `&page_id=${encodeURIComponent(page)}` : ''}`);
  const { isAdmin, me, can } = useAuth();
  const nav = useNavigate();
  usePageTitle('Dashboard');

  // New messages refresh the numbers, at most once every few seconds when a campaign sends many.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const soon = () => { timer.current ??= setTimeout(() => { timer.current = null; latest.current(); }, 3000); };
  const latest = useRef(reload); latest.current = reload;
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useRealtime('message', soon);
  useRealtime('campaign', soon);

  const stale = !!data && (data.range !== range || (data.page_id ?? '') !== page);
  if (!data || (stale && error && !loading)) return <Loading error={loading ? null : error} retry={page ? () => setPage('') : reload} />;

  const current = data.pages.find((p: any) => p.id === data.page_id);
  const { stats, waiting, campaigns, team, usage } = data;
  const asked = stats.replies?.asked ?? 0;
  const openChats = (id?: string) => {
    if (id) localStorage.chatPage = id; else localStorage.removeItem('chatPage');
    nav('/inbox');
  };
  const lower = [campaigns, team].filter(Boolean).length;

  return (
    <div className="mx-auto max-w-[1400px] pb-10 lg:-m-3 2xl:mx-auto">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-medium tracking-[-0.01em]">Dashboard <span className="muted ml-1 text-sm font-normal tracking-normal">{me?.tenant.name}</span></h1>
        <Tabs value={range} onChange={setRange} items={(['day', 'week', 'month'] as const).map((r) => ({ value: r, label: RANGE_TEXT[r] }))} />
      </div>
      {data.pages.length === 0 ? (
        <Card><Empty icon={<Building2 className="h-5 w-5" />} title="No Pages yet" body={can('connect_pages') ? 'Connect a Facebook Page to see its numbers here.' : 'Ask your admin to give you a Page.'} action={can('connect_pages') && <Link to="/pages"><Button>Connect a Page</Button></Link>} /></Card>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[272px_minmax(0,1fr)]">
          <aside className="lg:sticky lg:top-0 lg:space-y-4">
            <PageList pages={data.pages} value={page} onChange={setPage} />
            <div className="hidden lg:block"><Quota usage={usage} isAdmin={isAdmin} /></div>
          </aside>
          <div className={`min-w-0 space-y-4 transition-opacity ${stale ? 'opacity-50' : ''}`}>
            {current && (
              <div className="flex flex-wrap items-center gap-3">
                <Avatar name={current.name} src={current.picture_url} size={36} />
                <div className="min-w-0 flex-1"><p className="truncate font-medium">{current.name}</p><p className="muted text-xs">{current.status === 'revoked' ? 'Disconnected' : current.category ?? 'Page'}</p></div>
                {can('view_inbox') && <Button variant="secondary" size="sm" onClick={() => openChats(current.id)}>Open chats</Button>}
                {can('view_leads') && <Link to={`/leads?page_id=${current.id}`}><Button variant="secondary" size="sm">See leads</Button></Link>}
              </div>
            )}
            <Attention data={data} openChats={() => openChats(data.page_id ?? undefined)} renewsAt={isAdmin ? me?.subscription?.renews_at : null} />
            <div className={`grid grid-cols-2 gap-3 ${stats.received ? 'xl:grid-cols-4' : ''}`}>
              {stats.received && <Tile label="Messages received" value={fmt(stats.received.now)} change={stats.received} range={range} />}
              <Tile label={data.own_only ? 'Messages you sent' : 'Messages sent'} value={fmt(stats.sent.now)} change={stats.sent} range={range} note={stats.sent.failed > 0 && `${fmt(stats.sent.failed)} failed`} />
              <Tile label="New leads" value={fmt(stats.new_leads.now)} change={stats.new_leads} range={range} note={`${fmt(stats.new_leads.total)} in total`} />
              {stats.replies && <Tile label="Reply rate" value={asked ? `${Math.round((stats.replies.answered / asked) * 100)}%` : '—'}
                note={!asked ? 'No customer messages yet' : stats.replies.median_seconds == null ? 'None answered yet' : `Usually answered in ${duration(stats.replies.median_seconds)}`} />}
            </div>
            <div className={`grid gap-4 ${waiting?.total ? 'xl:grid-cols-[minmax(0,1fr)_320px]' : ''}`}>
              <Card title="Messages over time" actions={<div className="flex items-center gap-4 text-xs">
                {stats.received && <Key color="var(--chart-in)">Received</Key>}<Key color="var(--chart-out)">Sent</Key>
                <button onClick={() => setTable(!table)} aria-pressed={table} title={table ? 'Show chart' : 'Show as table'} aria-label={table ? 'Show chart' : 'Show as table'} className={`rounded p-1 hover:bg-stone-100 dark:hover:bg-stone-800 ${table ? 'text-brand-600' : 'text-stone-400'}`}><Table2 className="h-4 w-4" /></button>
              </div>}>
                <MessageChart series={data.series} hourly={data.range === 'day'} showReceived={!!stats.received} table={table} />
              </Card>
              {/* With nobody waiting, the chart gets the whole row. */}
              {waiting?.total > 0 && (
                <Card title={<>Waiting for a reply <span className="muted ml-1 font-normal tabular-nums">{fmt(waiting.total)}</span></>} pad={false}
                  actions={<button onClick={() => openChats(data.page_id ?? undefined)} className="text-xs font-medium text-brand-600">Open chats</button>}>
                    <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                      {waiting.items.map((l: any) => (
                        <li key={l.id}><Link to={`/inbox?lead=${l.id}`} onClick={() => localStorage.removeItem('chatPage')} className="flex h-[54px] items-center gap-3 px-4 hover:bg-stone-50 dark:hover:bg-stone-800/60">
                          <Avatar name={l.name} src={l.profile_pic_url} size={30} blur={l.photo_mode === 'blur'} />
                          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{l.name}</span><span className="muted block truncate text-xs">{current ? l.last_message_preview : l.page_name}</span></span>
                          <TimeLeft at={l.last_inbound_at} open={l.open} />
                        </Link></li>
                      ))}
                    </ul>
                </Card>
              )}
            </div>
            {lower > 0 && (
              <div className={`grid items-start gap-4 ${lower > 1 ? 'xl:grid-cols-2' : ''}`}>
                {campaigns && (
                  <Card title="Latest campaigns" pad={false} actions={<Link to="/campaigns" className="text-xs font-medium text-brand-600">All campaigns</Link>}>
                    {campaigns.length === 0 ? (
                      <p className="flex items-center gap-3 px-5 py-4 text-sm"><Megaphone className="h-4 w-4 text-stone-400" /><span className="muted flex-1">No campaigns yet.</span>{can('create_campaigns') && <Link to="/campaigns/new" className="font-medium text-brand-600">Create one</Link>}</p>
                    ) : (
                      <ul className="divide-y divide-stone-100 dark:divide-stone-800">{campaigns.map((c: any) => <CampaignRow key={c.id} c={c} />)}</ul>
                    )}
                  </Card>
                )}
                {team && (
                  <Card title="Replies by team" pad={false} actions={<Link to="/employees" className="text-xs font-medium text-brand-600">Manage team</Link>}>
                    <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                      {team.map((u: any) => (
                        <li key={u.id} className="flex h-12 items-center gap-3 px-5 text-sm">
                          <Avatar name={u.name || u.email} src={u.avatar} size={28} />
                          <span className="min-w-0 flex-1 truncate font-medium">{u.name || u.email}</span>
                          <span className="muted text-xs tabular-nums">{u.replies ? `${plural(u.replies, 'reply', 'replies')} in ${plural(u.chats, 'chat')}` : 'No replies'}</span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}
              </div>
            )}
            <div className="lg:hidden"><Quota usage={usage} isAdmin={isAdmin} /></div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Pick one Page, or all of them. A list beside the numbers on wide screens, a dropdown on phones. */
function PageList({ pages, value, onChange }: { pages: any[]; value: string; onChange: (id: string) => void }) {
  const { can } = useAuth();
  const [term, setTerm] = useState('');
  const shown = pages.filter((p) => p.name.toLowerCase().includes(term.trim().toLowerCase()));
  const row = (on: boolean) => `flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors ${on ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-stone-100 dark:hover:bg-stone-800'}`;
  const total = pages.reduce((t, p) => t + p.unread, 0);
  const count = (n: number) => n > 0 && <span title={`${n} unread`} className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-rose-600 px-1.5 text-[11px] font-semibold tabular-nums text-white">{n > 99 ? '99+' : n}</span>;
  return (
    <>
      <select aria-label="Page" className="input lg:hidden" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">All Pages</option>
        {pages.map((p) => <option key={p.id} value={p.id}>{p.name}{p.status === 'revoked' ? ' (disconnected)' : ''}</option>)}
      </select>
      <Card title="Pages" pad={false} className="hidden lg:block" actions={can('view_pages') && <Link to="/pages" className="text-xs font-medium text-brand-600">Manage</Link>}>
        {pages.length > 7 && <label className="relative mx-2 mt-2 block"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-stone-400" /><input className="input !pl-8" placeholder="Find a Page" value={term} onChange={(e) => setTerm(e.target.value)} /></label>}
        <div className="max-h-[420px] space-y-0.5 overflow-y-auto p-2">
          {!term && <button className={row(!value)} aria-pressed={!value} onClick={() => onChange('')}>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-300"><Layers className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-medium">All Pages</span><span className="muted block text-xs">{plural(pages.length, 'Page')}</span></span>{count(total)}
          </button>}
          {shown.map((p) => (
            <button key={p.id} className={row(value === p.id)} aria-pressed={value === p.id} onClick={() => onChange(p.id)}>
              <Avatar name={p.name} src={p.picture_url} size={32} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium" title={p.name}>{p.name}</span>
                <span className="muted block truncate text-xs">{p.status === 'revoked' ? 'Disconnected' : plural(p.leads, 'lead')}</span></span>{count(p.unread)}
            </button>
          ))}
          {shown.length === 0 && <p className="muted p-2 text-sm">No Page with that name.</p>}
        </div>
      </Card>
    </>
  );
}

function Tile({ label, value, change, range, note }: { label: string; value: ReactNode; change?: { now: number; before: number }; range?: Range; note?: ReactNode }) {
  const pct = change?.before ? Math.round(((change.now - change.before) / change.before) * 100) : null;
  return (
    <div className="card px-4 py-3.5">
      <p className="muted text-sm">{label}</p>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2"><span className="text-2xl font-medium leading-none tracking-[-0.01em]">{value}</span>
        {pct !== null && <span className="muted inline-flex items-center text-xs" title={`${fmt(change!.before)} in the ${RANGE_TEXT[range!]} before`}>{pct > 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : pct < 0 ? <ArrowDownRight className="h-3.5 w-3.5" /> : null}{pct === 0 ? 'No change' : `${Math.abs(pct)}%`}</span>}</p>
      <p className="muted mt-2 min-h-4 text-xs">{note || (pct !== null ? `${fmt(change!.before)} in the ${RANGE_TEXT[range!]} before` : null)}</p>
    </div>
  );
}

function Key({ color, children }: { color: string; children: ReactNode }) {
  return <span className="muted flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: color }} />{children}</span>;
}

/** Meta lets a business reply freely for 24 hours after the customer's last message. */
function TimeLeft({ at, open }: { at: string; open: boolean }) {
  const left = 24 - (Date.now() - new Date(at).getTime()) / 3600_000;
  if (!open || left <= 0) return <span className="muted shrink-0 text-xs" title="More than 24 hours since the customer wrote">{ago(at)}</span>;
  return <span title="Time left to reply freely (Meta's 24-hour window)" className={`shrink-0 text-xs tabular-nums ${left < 4 ? 'font-medium text-rose-600 dark:text-rose-400' : 'muted'}`}>{left < 1 ? 'under 1h left' : `${Math.floor(left)}h left`}</span>;
}

function CampaignRow({ c }: { c: any }) {
  const pct = c.total_recipients ? Math.round(((c.sent_count + c.failed_count) / c.total_recipients) * 100) : 0;
  return (
    <li><Link to={`/campaigns/${c.id}`} className="flex h-12 items-center gap-3 px-5 text-sm hover:bg-stone-50 dark:hover:bg-stone-800/60">
      <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
      {c.total_recipients > 0 && <span className="muted hidden text-xs tabular-nums sm:inline">{fmt(c.sent_count)} of {fmt(c.total_recipients)} sent{c.failed_count > 0 && `, ${fmt(c.failed_count)} failed`}{c.status === 'sending' && ` (${pct}%)`}</span>}
      <StatusBadge status={c.status} />
    </Link></li>
  );
}

/** Things that need someone to act. Takes no room when there are none. */
function Attention({ data, openChats, renewsAt }: { data: any; openChats: () => void; renewsAt?: string | null }) {
  const { attention: t, waiting, usage } = data;
  const days = renewsAt ? Math.ceil((new Date(renewsAt).getTime() - Date.now()) / 86400_000) : null;
  const items: { text: string; to: string | (() => void) }[] = [];
  if (waiting?.closing) items.push({ text: `${plural(waiting.closing, 'chat')} about to pass Meta’s 24-hour reply limit`, to: openChats });
  if (t.lost_pages) items.push({ text: `${plural(t.lost_pages, 'Page')} lost the Facebook connection`, to: '/pages' });
  if (t.approvals) items.push({ text: `${plural(t.approvals, 'campaign')} waiting for your approval`, to: '/campaigns' });
  if (t.rejected_templates) items.push({ text: `${plural(t.rejected_templates, 'template')} rejected by Meta`, to: '/library' });
  if (usage.limit > 0 && usage.remaining < usage.limit * 0.1) items.push({ text: `Only ${fmt(usage.remaining)} messages left this cycle`, to: '/billing' });
  if (days !== null && days <= 7) items.push({ text: days < 0 ? 'Your plan has expired' : days === 0 ? 'Your plan ends today' : `Your plan ends in ${plural(days, 'day')}`, to: '/billing' });
  const { isAdmin } = useAuth();
  const cls = 'flex w-full items-center gap-2.5 px-4 py-2 text-left hover:bg-amber-100/60 dark:hover:bg-amber-500/10';
  if (!items.length) return null;
  return (
    <div className="divide-y divide-amber-200/70 overflow-hidden rounded-xl border border-amber-200 bg-amber-50 text-sm text-amber-900 dark:divide-amber-500/20 dark:border-amber-500/25 dark:bg-amber-500/5 dark:text-amber-200">
      {items.map((i) => {
        const body = <><AlertTriangle className="h-4 w-4 shrink-0" /><span className="flex-1">{i.text}</span></>;
        const arrow = <ChevronRight className="h-4 w-4 shrink-0 opacity-60" />;
        if (typeof i.to !== 'string') return <button key={i.text} onClick={i.to} className={cls}>{body}{arrow}</button>;
        // Employees can't open Billing, so they only see the note.
        if (i.to === '/billing' && !isAdmin) return <p key={i.text} className="flex items-center gap-2.5 px-4 py-2">{body}</p>;
        return <Link key={i.text} to={i.to} className={cls}>{body}{arrow}</Link>;
      })}
    </div>
  );
}

function Quota({ usage, isAdmin }: { usage: any; isAdmin: boolean }) {
  const pct = usage.limit ? Math.min(100, (usage.used / usage.limit) * 100) : 0;
  return (
    <div className="card p-4 text-sm">
      <p className="flex items-baseline justify-between"><span className="font-medium">Messages left</span><span className="tabular-nums">{fmt(usage.remaining)}</span></p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700"><div className={`h-full rounded-full ${pct > 90 ? 'bg-rose-500' : 'bg-brand-600'}`} style={{ width: `${pct}%` }} /></div>
      <p className="muted mt-1.5 text-xs tabular-nums">{fmt(usage.used)} of {fmt(usage.limit)} used, all Pages</p>
      {isAdmin && <Link to="/referrals" className="mt-3 flex items-start gap-2 border-t border-stone-200 pt-3 text-xs font-medium text-brand-600 dark:border-stone-800"><Gift className="h-4 w-4 shrink-0" />Invite a business, get up to 100,000 messages</Link>}
    </div>
  );
}
