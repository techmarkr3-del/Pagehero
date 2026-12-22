import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Building2, ChevronDown, Layers, Megaphone, Search, Table2 } from 'lucide-react';
import { useApi, useRealtime } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Button, Card, Empty, Loading, StatusBadge, useDismiss, usePageTitle, usePresence } from '../../components/ui';
import { MessageChart } from '../../components/MessageChart';
import { DateRange, fromYmd, type Dates } from '../../components/DateRange';
import { ago, fmt } from '../../lib/format';

type Range = 'day' | 'week' | 'month';
const RANGE_TEXT: Record<Range, string> = { day: '24 hours', week: '7 days', month: '30 days' };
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
  const { can } = useAuth();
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
        <div className={`min-w-0 space-y-4 transition-opacity ${stale ? 'opacity-50' : ''}`}>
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
            {stats.replies && asked > 0 && <ReplySpeed r={stats.replies} before={before} />}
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
                  <Card title="Team reply times" pad={false} actions={<Link to="/employees" className="text-xs font-medium text-brand-600">Manage team</Link>}>
                    <table className="w-full text-sm">
                      <thead><tr className="border-b border-stone-100 text-left text-xs text-stone-500 dark:border-stone-800">
                        <th className="px-5 py-2 font-medium">Person</th><th className="px-2 py-2 text-right font-medium">Replies</th>
                        <th className="px-2 py-2 text-right font-medium" title="Average time from a customer's message to this person's answer">Average time</th>
                        <th className="hidden px-2 py-2 text-right font-medium sm:table-cell" title="Half of this person's answers were faster than this">Usually</th>
                        <th className="px-5 py-2 text-right font-medium" title="Share of this person's answers sent within 1 hour">In 1 hour</th>
                      </tr></thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {team.map((u: any) => (
                          <tr key={u.id}>
                            <td className="px-5 py-2.5"><span className="flex min-w-0 items-center gap-3"><Avatar name={u.name || u.email} src={u.avatar} size={28} /><span className="min-w-0 truncate font-medium">{u.name || u.email}</span></span></td>
                            <td className="px-2 text-right tabular-nums">{fmt(u.replies)}</td>
                            <td className="px-2 text-right tabular-nums">{u.average_seconds == null ? <span className="muted">—</span> : duration(u.average_seconds)}</td>
                            <td className="hidden px-2 text-right tabular-nums sm:table-cell">{u.median_seconds == null ? <span className="muted">—</span> : duration(u.median_seconds)}</td>
                            <td className="px-5 text-right tabular-nums">{u.answered ? `${Math.round((u.within_1h / u.answered) * 100)}%` : <span className="muted">—</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Card>
                )}
              </div>
            )}
        </div>
      )}
    </div>
  );
}

const SPEED = [
  { key: 'within_5m', label: 'Under 5 min', cls: 'bg-brand-700 dark:bg-brand-600' },
  { key: 'within_1h', label: '5 to 60 min', cls: 'bg-brand-500' },
  { key: 'within_24h', label: '1 to 24 hours', cls: 'bg-brand-200 dark:bg-brand-800' },
  { key: 'later', label: 'Over 24 hours', cls: 'bg-amber-400 dark:bg-amber-500/70' },
  { key: 'open', label: 'Not answered', cls: 'bg-stone-300 dark:bg-stone-700' },
] as const;

/** How often and how fast customers get an answer, and how that compares with the period before. */
function ReplySpeed({ r, before }: { r: any; before: string }) {
  const counts: Record<string, number> = { ...r, open: r.asked - r.answered };
  const rate = r.answered / r.asked;
  const rateBefore = r.asked_before ? r.answered_before / r.asked_before : null;
  const pts = rateBefore == null ? null : Math.round((rate - rateBefore) * 100);
  const avgChange = r.average_seconds != null && r.average_seconds_before ? Math.round(((r.average_seconds - r.average_seconds_before) / r.average_seconds_before) * 100) : null;
  const pct = (n: number) => `${Math.round((n / r.asked) * 100)}%`;
  return (
    <Card title="Reply speed">
      <div className="grid gap-6">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div><dt className="muted text-xs">Reply rate</dt><dd className="mt-0.5 flex items-baseline gap-2"><span className="text-2xl font-medium tabular-nums">{Math.round(rate * 100)}%</span>
            {pts != null && pts !== 0 && <span className={`text-xs font-medium ${pts > 0 ? 'text-brand-600' : 'text-rose-600'}`} title={`Compared with ${Math.round(rateBefore! * 100)}% ${before}`}>{pts > 0 ? '+' : ''}{pts} pts</span>}</dd>
            <dd className="muted text-xs">{fmt(r.answered)} of {fmt(r.asked)} questions answered</dd></div>
          <div><dt className="muted text-xs">Average reply time</dt><dd className="mt-0.5 flex items-baseline gap-2"><span className="text-2xl font-medium tabular-nums">{r.average_seconds == null ? '—' : duration(r.average_seconds)}</span>
            {avgChange != null && avgChange !== 0 && <span className={`text-xs font-medium ${avgChange < 0 ? 'text-brand-600' : 'text-rose-600'}`} title={`Compared with ${duration(r.average_seconds_before)} ${before}`}>{avgChange < 0 ? 'faster' : 'slower'} by {Math.abs(avgChange)}%</span>}</dd></div>
          <div><dt className="muted text-xs">Usual reply time</dt><dd className="mt-0.5 text-2xl font-medium tabular-nums">{r.median_seconds == null ? '—' : duration(r.median_seconds)}</dd>
            <dd className="muted text-xs">Half of answers are faster</dd></div>
        </dl>
        <div className="min-w-0">
          <p className="muted mb-2 text-xs">How long customers waited for an answer</p>
          <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={SPEED.map((x) => `${x.label}: ${counts[x.key]}`).join(', ')}>
            {SPEED.filter((x) => counts[x.key] > 0).map((x) => <span key={x.key} className={`${x.cls} first:rounded-l-full last:rounded-r-full`} style={{ flexGrow: counts[x.key] }} title={`${x.label}: ${fmt(counts[x.key])} (${pct(counts[x.key])})`} />)}
          </div>
          <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2.5 text-sm sm:grid-cols-3 xl:grid-cols-5">
            {SPEED.map((x) => (
              <li key={x.key} className="min-w-0">
                <span className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400"><span className={`h-2 w-2 shrink-0 rounded-full ${x.cls}`} />{x.label}</span>
                <span className="mt-0.5 block tabular-nums"><span className="font-medium">{pct(counts[x.key])}</span> <span className="muted text-xs">{fmt(counts[x.key])}</span></span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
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
        <ChevronDown className={`h-4 w-4 shrink-0 text-stone-400 transition-transform ${open ? 'rotate-180' : ''}`} />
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

