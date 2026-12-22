import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Building2, ChevronDown, ChevronRight, Layers, Megaphone, Search, Table2 } from 'lucide-react';
import { useApi, useRealtime } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Button, Card, Empty, Loading, StatusBadge, useDismiss, usePageTitle, usePresence } from '../../components/ui';
import { MessageChart } from '../../components/MessageChart';
import { DateRange, fromYmd, type Dates } from '../../components/DateRange';
import { ago, fmt } from '../../lib/format';

type Range = 'day' | 'week' | 'month';
const RANGE_TEXT: Record<Range, string> = { day: '24 hours', week: '7 days', month: '30 days' };
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const duration = (s: number) => (s < 60 ? 'under 1 min' : s < 3600 ? `${Math.round(s / 60)} min` : s < 86400 ? `${(s / 3600).toFixed(1).replace('.0', '')} h` : `${(s / 86400).toFixed(1).replace('.0', '')} days`);

export function Dashboard() {
  const [sp, setSp] = useSearchParams();
  const page = sp.get('page') ?? '';
  const from = sp.get('from'), to = sp.get('to');
  const dates: Dates | null = from && to ? { from, to } : null;
  // The Page and the chosen dates live in the address, so a refresh or a shared link keeps them.
  const go = (id: string, d: Dates | null) => setSp({ ...(id ? { page: id } : {}), ...(d ?? {}) }, { replace: true });
  const setPage = (id: string) => go(id, dates);
  const setDates = (d: Dates | null) => go(page, d);
  const [range, setRange] = useState<Range>('month');
  const [table, setTable] = useState(false);
  const { data, error, loading, reload } = useApi<any>(`/api/dashboard?${dates ? `from=${encodeURIComponent(dates.from)}&to=${encodeURIComponent(dates.to)}` : `range=${range}`}&tz_offset=${-((dates && fromYmd(dates.from).getTimezoneOffset()) || new Date().getTimezoneOffset())}${page ? `&page_id=${encodeURIComponent(page)}` : ''}`);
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

  const stale = !!data && (data.range !== (dates ? 'custom' : range) || (data.from ?? null) !== (dates?.from ?? null) || (data.to ?? null) !== (dates?.to ?? null) || (data.page_id ?? '') !== page);
  if (!data || (stale && error && !loading)) return <Loading error={loading ? null : error} retry={page || dates ? () => go('', null) : reload} />;

  const current = data.pages.find((p: any) => p.id === data.page_id);
  const { stats, waiting, campaigns, team } = data;
  const asked = stats.replies?.asked ?? 0;
  const openChats = (id?: string) => {
    if (id) localStorage.chatPage = id; else localStorage.removeItem('chatPage');
    nav('/inbox');
  };
  const span = data.from ? Math.round((fromYmd(data.to).getTime() - fromYmd(data.from).getTime()) / 86400_000) + 1 : 0;
  const before = `in the ${data.from ? (span === 1 ? 'day' : `${span} days`) : RANGE_TEXT[data.range as Range]} before`;
  const lower = [campaigns, team].filter(Boolean).length;

  return (
    <div className="mx-auto max-w-[1400px] pb-10 lg:-m-3 2xl:mx-auto">
      {/* On phones the Page picker takes its own row below the title. */}
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 md:flex-nowrap">
        <h1 className="flex-1 text-xl font-medium tracking-[-0.01em] md:flex-none">Dashboard</h1>
        {data.pages.length > 0 && (
          <div className="order-last w-full min-w-0 md:order-none md:w-auto md:flex-1">
            <PagePicker pages={data.pages} value={page} onChange={setPage} />
          </div>
        )}
        <DateRange value={dates} onChange={setDates} range={range} onRange={(r) => { setRange(r); if (dates) setDates(null); }}
          ranges={(['day', 'week', 'month'] as const).map((r) => ({ value: r, label: `Last ${RANGE_TEXT[r]}` }))} />
      </div>
      {data.pages.length === 0 ? (
        <Card><Empty icon={<Building2 className="h-5 w-5" />} title="No Pages yet" body={can('connect_pages') ? 'Connect a Facebook Page to see its numbers here.' : 'Ask your admin to give you a Page.'} action={can('connect_pages') && <Link to="/pages"><Button>Connect a Page</Button></Link>} /></Card>
      ) : (
        <div className={`min-w-0 space-y-4 transition-opacity duration-200 ${stale ? 'opacity-50' : ''}`}>
            {!data.past && <Attention data={data} openChats={() => openChats(data.page_id ?? undefined)} renewsAt={isAdmin ? me?.subscription?.renews_at : null} />}
            <div className={`grid grid-cols-2 gap-3 ${stats.received ? 'xl:grid-cols-4' : ''}`}>
              {stats.received && <Tile label="Messages received" value={fmt(stats.received.now)} change={stats.received} before={before} />}
              <Tile label={data.own_only ? 'Messages you sent' : 'Messages sent'} value={fmt(stats.sent.now)} change={stats.sent} before={before} note={stats.sent.failed > 0 && `${fmt(stats.sent.failed)} failed`} />
              <Tile label="New leads" value={fmt(stats.new_leads.now)} change={stats.new_leads} before={before} note={`${fmt(stats.new_leads.total)} in total`} />
              {stats.replies && <Tile label="Reply rate" value={asked ? `${Math.round((stats.replies.answered / asked) * 100)}%` : '—'}
                note={!asked ? 'No customer messages yet' : stats.replies.median_seconds == null ? 'None answered yet' : `Usually answered in ${duration(stats.replies.median_seconds)}`} />}
            </div>
            <div className={`grid gap-4 ${waiting?.total ? 'xl:grid-cols-[minmax(0,1fr)_320px]' : ''}`}>
              <Card title="Messages over time" actions={<div className="flex items-center gap-4 text-xs">
                {stats.received && <Key color="var(--chart-in)">Received</Key>}<Key color="var(--chart-out)">Sent</Key>
                <button onClick={() => setTable(!table)} aria-pressed={table} title={table ? 'Show chart' : 'Show as table'} aria-label={table ? 'Show chart' : 'Show as table'} className={`rounded p-1 hover:bg-stone-100 dark:hover:bg-stone-800 ${table ? 'text-brand-600' : 'text-stone-400'}`}><Table2 className="h-4 w-4" /></button>
              </div>}>
                <MessageChart series={data.series} step={data.step} showReceived={!!stats.received} table={table} />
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
                  <Card title={dates ? 'Campaigns created in this period' : 'Latest campaigns'} pad={false} actions={<Link to="/campaigns" className="text-xs font-medium text-brand-600">All campaigns</Link>}>
                    {campaigns.length === 0 ? (
                      <p className="flex items-center gap-3 px-5 py-4 text-sm"><Megaphone className="h-4 w-4 text-stone-400" /><span className="muted flex-1">{dates ? 'No campaigns in this period.' : 'No campaigns yet.'}</span>{can('create_campaigns') && <Link to="/campaigns/new" className="font-medium text-brand-600">Create one</Link>}</p>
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
        </div>
      )}
    </div>
  );
}

/** Pick one Page, or all of them: a button with the current Page that opens a list of pictures and names. */
function PagePicker({ pages, value, onChange }: { pages: any[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const close = () => { setOpen(false); setTerm(''); };
  const box = useDismiss(open, close);
  const panel = usePresence(open);
  const shown = pages.filter((p) => p.name.toLowerCase().includes(term.trim().toLowerCase()));
  const current = pages.find((p) => p.id === value);
  const all = (size: string) => <span className={`grid shrink-0 place-items-center rounded-full bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-300 ${size}`}><Layers className="h-4 w-4" /></span>;
  const count = (n: number) => n > 0 && <span title={`${n} unread`} className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-rose-600 px-1.5 text-[11px] font-semibold tabular-nums text-white">{n > 99 ? '99+' : n}</span>;
  const row = (id: string, picture: ReactNode, name: string, unread: number, off = false) => (
    <button key={id} aria-pressed={value === id} onClick={() => { onChange(id); close(); }}
      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${value === id ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-stone-100 dark:hover:bg-stone-800'}`}>
      {picture}<span className="min-w-0 flex-1"><span className="block truncate" title={name}>{name}</span>{off && <span className="muted block text-xs font-normal">Disconnected</span>}</span>{count(unread)}
    </button>
  );
  return (
    <div className="relative min-w-0 md:max-w-72" ref={box}>
      <button onClick={() => (open ? close() : setOpen(true))} aria-expanded={open} aria-label={`Page: ${current?.name ?? 'All Pages'}`}
        className="flex h-10 w-full items-center gap-2.5 rounded-xl border border-stone-200 bg-surface pl-1.5 pr-3 text-left text-sm font-medium shadow-sm transition-colors hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:hover:bg-stone-800">
        {current ? <Avatar name={current.name} src={current.picture_url} size={28} /> : all('h-7 w-7')}
        <span className="min-w-0 flex-1 truncate">{current?.name ?? 'All Pages'}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-stone-400 transition-transform duration-200 ease-out ${open ? 'rotate-180' : ''}`} />
      </button>
      {panel.shown && (
        <div className={`absolute left-0 top-full z-20 mt-2 w-full min-w-72 origin-top-left rounded-2xl border border-stone-200/70 bg-surface p-2 shadow-xl shadow-stone-900/10 dark:border-stone-800 dark:bg-stone-900 dark:shadow-black/40 ${panel.closing ? 'anim-pop-out' : 'anim-pop'}`}>
          {pages.length > 7 && <label className="relative mb-1 block"><Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" /><input autoFocus aria-label="Find a Page" className="input !pl-9" placeholder="Find a Page" value={term} onChange={(e) => setTerm(e.target.value)} /></label>}
          <div className="max-h-80 space-y-0.5 overflow-y-auto">
            {!term && row('', all('h-9 w-9'), 'All Pages', pages.reduce((t, p) => t + p.unread, 0))}
            {shown.map((p) => row(p.id, <Avatar name={p.name} src={p.picture_url} size={36} />, p.name, p.unread, p.status === 'revoked'))}
            {shown.length === 0 && <p className="muted px-3 py-2 text-sm">No Page with that name.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function Tile({ label, value, change, before, note }: { label: string; value: ReactNode; change?: { now: number; before: number }; before?: string; note?: ReactNode }) {
  const pct = change?.before ? Math.round(((change.now - change.before) / change.before) * 100) : null;
  return (
    <div className="card px-4 py-3.5">
      <p className="muted text-sm">{label}</p>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2"><span className="text-2xl font-medium leading-none tracking-[-0.01em]">{value}</span>
        {pct !== null && <span className="muted inline-flex items-center text-xs" title={`${fmt(change!.before)} ${before}`}>{pct > 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : pct < 0 ? <ArrowDownRight className="h-3.5 w-3.5" /> : null}{pct === 0 ? 'No change' : `${Math.abs(pct)}%`}</span>}</p>
      <p className="muted mt-2 min-h-4 text-xs">{note || (pct !== null ? `${fmt(change!.before)} ${before}` : null)}</p>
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
  // Small chips in the card style: an amber dot carries the warning, the text stays in the normal ink.
  const cls = 'group inline-flex items-center gap-2 rounded-full border border-stone-200 bg-surface py-1.5 pl-2.5 pr-3 text-sm text-stone-700 shadow-sm dark:bg-stone-900 transition hover:border-amber-300 hover:text-stone-900 dark:border-stone-800 dark:text-stone-200 dark:hover:border-amber-500/40 dark:hover:text-white';
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" role="list" aria-label="Needs your attention">
      {items.map((i) => {
        const body = <><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"><AlertTriangle className="h-3 w-3" /></span><span>{i.text}</span></>;
        const arrow = <ChevronRight className="h-3.5 w-3.5 shrink-0 text-stone-400 transition group-hover:translate-x-0.5" />;
        if (typeof i.to !== 'string') return <button key={i.text} role="listitem" onClick={i.to} className={cls}>{body}{arrow}</button>;
        // Employees can't open Billing, so they only see the note.
        if (i.to === '/billing' && !isAdmin) return <span key={i.text} role="listitem" className={cls.replace('group ', '')}>{body}</span>;
        return <Link key={i.text} role="listitem" to={i.to} className={cls}>{body}{arrow}</Link>;
      })}
    </div>
  );
}
