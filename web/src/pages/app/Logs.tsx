import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, ScrollText, X } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Button, Card, Collapse, CopyButton, Empty, Loading, PageHeader, SlideTabs } from '../../components/ui';
import { dt, fmt } from '../../lib/format';
import { PagePicker } from './Dashboard';

type Status = '' | 'sent' | 'failed';
const SIZE = 50;

/** "Today", "Yesterday" or the date, for the heading above each day's messages. */
function dayLabel(d: Date) {
  const now = new Date();
  const back = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n).toDateString();
  if (d.toDateString() === back(0)) return 'Today';
  if (d.toDateString() === back(1)) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } as const : {}) });
}

function byDay(items: any[]) {
  const days: { label: string; items: any[] }[] = [];
  for (const l of items) {
    const label = dayLabel(new Date(l.sent_at));
    if (days.at(-1)?.label === label) days.at(-1)!.items.push(l); else days.push({ label, items: [l] });
  }
  return days;
}

export function Logs() {
  const { can } = useAuth();
  const [status, setStatus] = useState<Status>('');
  const [page, setPage] = useState('');
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const qs = new URLSearchParams({ limit: String(SIZE), offset: String(offset), ...(status ? { status } : {}), ...(page ? { page_id: page } : {}) });
  const { data, loading, error, reload } = useApi<any>(`/api/logs?${qs}`);
  const pages = useApi<any[]>(can('view_pages') ? '/api/pages' : null).data ?? [];
  const tab = (label: string, n?: number) => <>{label}{n !== undefined && <span className="ml-1.5 text-xs tabular-nums opacity-60">{fmt(n)}</span>}</>;
  const go = (to: number) => { setOffset(to); setOpen(null); };

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Message logs" subtitle="Every message sent from your Pages, and why any failed." />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SlideTabs<Status> label="Status" value={status} onChange={(s) => { setStatus(s); go(0); }}
          items={[{ value: '', label: tab('All', data?.counts.all) }, { value: 'sent', label: tab('Sent', data?.counts.sent) }, { value: 'failed', label: tab('Failed', data?.counts.failed) }]} />
        {pages.length > 1 && <div className="w-full sm:w-60"><PagePicker pages={pages.map((p) => ({ ...p, unread: 0 }))} value={page} onChange={(id) => { setPage(id); go(0); }} /></div>}
      </div>
      <Card pad={false} className="overflow-hidden">
        {!data || error ? <Loading error={error} retry={reload} /> : !data.items.length ? (
          <Empty icon={<ScrollText className="h-5 w-5" />} title={status === 'failed' ? 'No failed messages' : status || page ? 'No messages here' : 'No messages sent yet'}
            body={status === 'failed' ? 'Everything you sent was accepted.' : status || page ? 'Try another status or Page.' : 'Replies and campaign messages show up here once you send them.'} />
        ) : (
          <div className={`transition-opacity duration-150 ${loading ? 'opacity-60' : ''}`}>
            {byDay(data.items).map((d) => (
              <section key={d.label} className="border-stone-200 not-last:border-b dark:border-stone-800">
                <h2 className="muted border-b border-stone-200 bg-stone-50 px-4 py-2 text-xs font-medium sm:px-5 dark:border-stone-800 dark:bg-stone-950/40">{d.label}</h2>
                <ul className="divide-y divide-stone-200 dark:divide-stone-800">
                  {d.items.map((l) => <Row key={l.id} log={l} open={open === l.id} onToggle={() => setOpen(open === l.id ? null : l.id)} />)}
                </ul>
              </section>
            ))}
          </div>
        )}
        {data && data.total > SIZE && (
          <div className="flex items-center justify-between border-t border-stone-200 px-5 py-3 text-sm dark:border-stone-800">
            <span className="muted tabular-nums">{offset + 1}–{Math.min(offset + SIZE, data.total)} of {fmt(data.total)}</span>
            <div className="flex gap-2"><Button variant="secondary" size="sm" disabled={!offset} onClick={() => go(offset - SIZE)}>Previous</Button><Button variant="secondary" size="sm" disabled={offset + SIZE >= data.total} onClick={() => go(offset + SIZE)}>Next</Button></div>
          </div>
        )}
      </Card>
    </div>
  );
}

function Row({ log: l, open, onToggle }: { log: any; open: boolean; onToggle: () => void }) {
  const { can } = useAuth();
  const failed = l.status === 'failed';
  const name = l.lead_name || (l.lead_id ? 'Messenger user' : 'Deleted lead');
  const type = l.kind === 'reply' ? 'Chat reply' : l.template_name ?? 'Template';
  const time = new Date(l.sent_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return (
    <li>
      <button onClick={onToggle} aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-stone-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600 sm:px-5 dark:hover:bg-stone-800/50">
        <Avatar name={name} src={l.profile_pic_url} blur={l.photo_mode === 'blur'} size={36} />
        <span className="min-w-0 flex-1 sm:grid sm:grid-cols-[minmax(0,5fr)_minmax(0,3fr)_minmax(0,3fr)] sm:items-center sm:gap-4">
          <span className="block min-w-0">
            <span className="block truncate text-sm font-medium">{name}</span>
            {failed && <span className="block truncate text-xs text-rose-600 dark:text-rose-400">{l.reason ?? 'Meta gave no reason'}</span>}
          </span>
          <span className="muted block truncate text-xs sm:text-sm">{type}{l.campaign_name && <span className="sm:block sm:truncate sm:text-xs"><span className="sm:hidden"> · </span>{l.campaign_name}</span>}</span>
          <span className="muted block truncate text-xs sm:text-sm">{l.page_name}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5 sm:w-40 sm:flex-row-reverse sm:items-center sm:justify-between sm:gap-3">
          <span className="muted whitespace-nowrap text-xs tabular-nums">{time}</span>
          <span className={`inline-flex items-center gap-1 text-xs font-medium ${failed ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
            {failed ? <X className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}{failed ? 'Failed' : 'Sent'}
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-stone-400 transition-transform duration-200 ease-out ${open ? 'rotate-180' : ''}`} />
      </button>
      <Collapse open={open} className="px-4 sm:px-5">
        <div className="space-y-4 pb-3 pt-2 sm:pl-12">
          {failed && (
            <div className="rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              <p className="max-w-prose">{l.reason ?? 'Meta gave no reason.'}</p>
              {l.reconnect && can('connect_pages') && <Link to="/pages" className="mt-1.5 inline-block font-medium underline underline-offset-2">Go to Pages</Link>}
            </div>
          )}
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
            <Detail label="Sent">{dt(l.sent_at)}</Detail>
            {l.sent_by && <Detail label="Sent by">{l.sent_by}</Detail>}
            {l.psid && <Detail label="Customer ID" mono>{l.psid}</Detail>}
            {l.message_id && <Detail label="Message ID" mono wide copy={l.message_id}>{l.message_id}</Detail>}
            {l.error && l.error !== l.reason && <Detail label="Original error" mono wide copy={l.error}>{l.error}</Detail>}
          </dl>
          {l.lead_id && can('view_inbox') && <Link to={`/inbox?lead=${l.lead_id}`} className="inline-block text-sm font-medium text-brand-600 hover:underline">Open chat</Link>}
        </div>
      </Collapse>
    </li>
  );
}

function Detail({ label, children, mono, wide, copy }: { label: string; children: ReactNode; mono?: boolean; wide?: boolean; copy?: string }) {
  return (
    <div className={`min-w-0 ${wide ? 'sm:col-span-3' : ''}`}>
      <dt className="muted text-xs">{label}</dt>
      <dd className={`mt-0.5 flex items-center gap-3 ${mono ? 'font-mono text-xs leading-5' : 'text-sm'}`}><span className="min-w-0 wrap-anywhere">{children}</span>{copy && <span className="shrink-0"><CopyButton text={copy} /></span>}</dd>
    </div>
  );
}
