import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Gift, X } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Button, Card, Empty, PageHeader, Loading, Stat, Tabs } from '../../components/ui';
import { ago, fmt } from '../../lib/format';

export function Dashboard() {
  const [range, setRange] = useState<'day' | 'week' | 'month'>('month');
  const { data, loading, error, reload } = useApi<any>(`/api/dashboard?range=${range}`);
  const { isAdmin, me } = useAuth();
  const [hideRef, setHideRef] = useState(localStorage.hideRefBanner === '1');
  if (!data) return <Loading error={loading ? null : error} retry={reload} />;
  const max = Math.max(1, ...data.series.map((s: any) => s.sent + s.failed));
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Dashboard" subtitle={me?.tenant.name}
        actions={<Tabs value={range} onChange={setRange} items={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />} />
      {isAdmin && !hideRef && (
        <div className="card mb-6 flex items-center gap-4 px-5 py-3">
          <Gift className="h-4 w-4 shrink-0 text-stone-400" strokeWidth={1.75} />
          <p className="flex-1 text-sm"><span className="font-medium">Earn bonus messages.</span> <span className="muted">Invite another business. When they choose a plan, you get 10,000 extra messages on Starter, up to 100,000 on Business.</span></p>
          <Link to="/referrals"><Button variant="secondary" size="sm">Get referral link</Button></Link>
          <button onClick={() => { localStorage.hideRefBanner = '1'; setHideRef(true); }} aria-label="Dismiss" className="rounded p-1 text-stone-400 transition-colors hover:text-stone-700 dark:hover:text-stone-200"><X className="h-4 w-4" /></button>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Messages sent" value={fmt(data.stats.sent)} hint={`${fmt(data.usage.remaining)} left this cycle`} />
        <Stat label="Leads synced" value={fmt(data.stats.leads)} />
        <Stat label="Pages connected" value={fmt(data.stats.pages)} />
        <Stat label="Approved templates" value={fmt(data.stats.approvedTemplates)} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Messages over time" className="lg:col-span-2">
          {data.series.length === 0 ? <p className="muted flex h-64 items-center justify-center text-sm">No messages sent in this period yet.</p> : (
            <div className="flex h-64 items-end gap-1.5 border-b border-stone-200 bg-[linear-gradient(to_top,rgb(120_113_108/0.12)_1px,transparent_1px)] bg-[length:100%_25%] dark:border-stone-800">
              {data.series.map((s: any) => (
                <div key={s.bucket} className="group relative flex flex-1 flex-col justify-end" title={`${new Date(s.bucket).toLocaleString()}: ${s.sent} sent, ${s.failed} failed`}>
                  <div className="rounded-t-[2px] bg-rose-300 dark:bg-rose-400/60" style={{ height: `${(s.failed / max) * 100}%` }} />
                  <div className="rounded-t-[2px] bg-brand-600" style={{ height: `${(s.sent / max) * 100}%` }} />
                </div>
              ))}
            </div>
          )}
          <div className="muted mt-4 flex gap-4 text-xs"><span className="flex items-center gap-2"><span className="h-2 w-2 rounded-sm bg-brand-600" />Sent</span><span className="flex items-center gap-2"><span className="h-2 w-2 rounded-sm bg-rose-300 dark:bg-rose-400/60" />Failed <span className="font-mono tabular-nums">{fmt(data.stats.failed)}</span></span></div>
        </Card>
        <Card title="Connected pages" actions={<Link to="/pages" className="text-xs font-medium text-brand-600">Manage Pages</Link>} pad={false}>
          {data.pages.length === 0 ? (
            <Empty icon={<Building2 className="h-5 w-5" />} title="No Pages yet" body="Connect a Facebook Page to start syncing conversations." action={<Link to="/pages"><Button>Connect a Page</Button></Link>} />
          ) : (
            <ul className="divide-y divide-stone-100 dark:divide-stone-800">
              {data.pages.map((p: any) => (
                <li key={p.id} className="flex items-center gap-3 px-5 py-3"><Avatar name={p.name} src={p.picture_url} size={32} />
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{p.name}</p><p className="muted text-xs">{fmt(p.lead_count)} leads</p></div></li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {isAdmin && data.team && (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <Card title="Team">
            <p className="text-[28px] font-medium leading-none tabular-nums">{data.team.active}</p><p className="muted mt-2 text-sm">active employees · {data.team.invited} invited</p>
            <p className="mt-5 flex justify-between border-t border-stone-200 pt-4 text-sm dark:border-stone-800"><span className="muted">Campaigns this period</span><span className="font-medium tabular-nums">{data.stats.campaigns}</span></p>
            <Link to="/employees" className="mt-4 inline-block text-sm font-medium text-brand-600 hover:text-brand-700">Manage team</Link>
          </Card>
          <Card title="Recent employee activity" className="lg:col-span-2" pad={false}>
            {data.activity.length === 0 ? <p className="muted p-5 text-sm">No employee activity yet.</p> : (
              <ul className="divide-y divide-stone-100 text-sm dark:divide-stone-800">
                {data.activity.map((a: any, i: number) => <li key={i} className="flex h-11 items-center justify-between px-5"><span><span className="font-medium">{a.name || a.email}</span> <span className="muted">{a.action.replace(/[._]/g, ' ')}</span></span><span className="muted font-mono text-xs tabular-nums">{ago(a.created_at)}</span></li>)}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
