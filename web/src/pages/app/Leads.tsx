import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Contact, Download } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Button, Card, Empty, PageHeader, Spinner } from '../../components/ui';
import { ago, fmt } from '../../lib/format';

export function Leads() {
  const [sp, setSp] = useSearchParams();
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const qs = new URLSearchParams({ ...(sp.get('page_id') ? { page_id: sp.get('page_id')! } : {}), ...(sp.get('label_id') ? { label_id: sp.get('label_id')! } : {}), ...(search ? { search } : {}), limit: '50', offset: String(offset) });
  const { data, loading } = useApi<any>(`/api/leads?${qs}`);
  const pages = useApi<any[]>('/api/pages');
  const labels = useApi<any[]>('/api/labels');
  const { can } = useAuth();
  const setFilter = (k: string, v: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n); setOffset(0); };
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Leads" subtitle="Everyone who has messaged your connected Pages."
        actions={can('export_leads') && <a href={`/api/leads/export?${qs}`}><Button variant="secondary"><Download className="h-4 w-4" />Export CSV</Button></a>} />
      <div className="mb-4 flex flex-wrap gap-3">
        <input className="input max-w-xs" placeholder="Search name or PSID…" value={search} onChange={(e) => { setSearch(e.target.value); setOffset(0); }} />
        <select className="input max-w-[220px]" value={sp.get('page_id') ?? ''} onChange={(e) => setFilter('page_id', e.target.value)}>
          <option value="">All Pages</option>{(pages.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select className="input max-w-[200px]" value={sp.get('label_id') ?? ''} onChange={(e) => setFilter('label_id', e.target.value)}>
          <option value="">All labels</option>{(labels.data ?? []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </div>
      <Card pad={false}>
        {loading && !data ? <Spinner /> : !data?.items.length ? <Empty icon={<Contact className="h-5 w-5" />} title="No leads found" body="Leads appear automatically when people message your Pages." /> : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-stone-200 dark:border-stone-800"><tr><th className="th">Lead</th><th className="th">PSID</th><th className="th">Page</th><th className="th">Labels</th><th className="th">Last message</th></tr></thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {data.items.map((l: any) => (
                  <tr key={l.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/50">
                    <td className="td"><Link to={`/inbox?lead=${l.id}`} className="flex items-center gap-3 font-medium"><Avatar name={l.name} src={l.profile_pic_url} blur={l.photo_mode === 'blur'} size={32} />{l.name || 'Messenger user'}</Link></td>
                    <td className="td font-mono text-xs">{l.psid}</td>
                    <td className="td">{l.page_name}</td>
                    <td className="td"><div className="flex flex-wrap gap-1">{l.labels.map((lb: any) => <span key={lb.id} className="rounded-full px-2 py-0.5 text-xs font-medium text-white" style={{ background: lb.color }}>{lb.name}</span>)}</div></td>
                    <td className="td muted">{ago(l.last_message_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > 50 && (
          <div className="flex items-center justify-between border-t border-stone-200 px-5 py-3 text-sm dark:border-stone-800">
            <span className="muted">{offset + 1}–{Math.min(offset + 50, data.total)} of {fmt(data.total)}</span>
            <div className="flex gap-2"><Button variant="secondary" size="sm" disabled={!offset} onClick={() => setOffset(offset - 50)}>Previous</Button><Button variant="secondary" size="sm" disabled={offset + 50 >= data.total} onClick={() => setOffset(offset + 50)}>Next</Button></div>
          </div>
        )}
      </Card>
    </div>
  );
}
