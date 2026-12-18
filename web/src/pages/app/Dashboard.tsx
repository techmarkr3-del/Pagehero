import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Contact, Gift, LibraryBig, Send, X } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Button, Card, Empty, PageHeader, Spinner, Stat, Tabs } from '../../components/ui';
import { ago, fmt } from '../../lib/format';

export function Dashboard() {
  const [range, setRange] = useState<'day' | 'week' | 'month'>('month');
  const { data, loading } = useApi<any>(`/api/dashboard?range=${range}`);
  const { isAdmin, me } = useAuth();
  const [hideRef, setHideRef] = useState(localStorage.hideRefBanner === '1');
  if (loading && !data) return <Spinner />;
  if (!data) return null;
  const max = Math.max(1, ...data.series.map((s: any) => s.sent + s.failed));
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={`Welcome back${me?.user.name ? `, ${me.user.name.split(' ')[0]}` : ''}`} subtitle={me?.tenant.name}
        actions={<Tabs value={range} onChange={setRange} items={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />} />
      {isAdmin && !hideRef && (
        <div className="mb-6 flex items-center gap-4 rounded-xl bg-gradient-to-r from-brand-600 to-brand-700 px-5 py-4 text-white">
          <Gift className="h-6 w-6 shrink-0" />
          <p className="flex-1 text-sm"><b>Earn bonus messages.</b> Invite another business — when they choose a plan, you get up to 100,000 extra messages.</p>
          <Link to="/referrals" className="rounded-lg bg-white/15 px-3 py-1.5 text-sm font-semibold hover:bg-white/25">Get my link</Link>
          <button onClick={() => { localStorage.hideRefBanner = '1'; setHideRef(true); }} aria-label="Dismiss"><X className="h-4 w-4" /></button>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Messages sent" value={fmt(data.stats.sent)} hint={`${fmt(data.usage.remaining)} left this cycle`} icon={<Send className="h-4 w-4" />} />
        <Stat label="Leads synced" value={fmt(data.stats.leads)} icon={<Contact className="h-4 w-4" />} />
        <Stat label="Pages connected" value={fmt(data.stats.pages)} icon={<Building2 className="h-4 w-4" />} />
        <Stat label="Approved templates" value={fmt(data.stats.approvedTemplates)} icon={<LibraryBig className="h-4 w-4" />} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Messages over time" className="lg:col-span-2">
          {data.series.length === 0 ? <p className="muted py-10 text-center text-sm">No messages sent in this period yet.</p> : (
            <div className="flex h-48 items-end gap-1.5">
              {data.series.map((s: any) => (
                <div key={s.bucket} className="group relative flex flex-1 flex-col justify-end" title={`${new Date(s.bucket).toLocaleString()}: ${s.sent} sent, ${s.failed} failed`}>
                  <div className="rounded-t bg-rose-400" style={{ height: `${(s.failed / max) * 100}%` }} />
                  <div className="rounded-t bg-brand-600" style={{ height: `${(s.sent / max) * 100}%` }} />
                </div>
              ))}
            </div>
          )}
          <div className="muted mt-3 flex gap-4 text-xs"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-brand-600" />Sent</span><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-rose-400" />Failed ({fmt(data.stats.failed)})</span></div>
        </Card>
        <Card title="Connected pages" actions={<Link to="/pages" className="text-xs font-medium text-brand-600">Manage</Link>} pad={false}>
          {data.pages.length === 0 ? (
            <Empty icon={<Building2 className="h-5 w-5" />} title="No Pages yet" body="Connect a Facebook Page to start syncing conversations." action={<Link to="/pages"><Button>Connect a Page</Button></Link>} />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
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
            <p className="text-3xl font-bold">{data.team.active}</p><p className="muted text-sm">active employees · {data.team.invited} invited</p>
            <p className="mt-4 text-sm">Campaigns this period: <b>{data.stats.campaigns}</b></p>
            <Link to="/employees" className="mt-4 inline-block text-sm font-medium text-brand-600">Manage team →</Link>
          </Card>
          <Card title="Recent employee activity" className="lg:col-span-2" pad={false}>
            {data.activity.length === 0 ? <p className="muted p-5 text-sm">No employee activity yet.</p> : (
              <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
                {data.activity.map((a: any, i: number) => <li key={i} className="flex justify-between px-5 py-2.5"><span><b>{a.name || a.email}</b> · {a.action.replace(/[._]/g, ' ')}</span><span className="muted">{ago(a.created_at)}</span></li>)}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
