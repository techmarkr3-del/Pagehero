import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Contact, Download } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { download } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Avatar, Button, Card, Empty, ErrorNote, LabelChip, Loading, NoMatch, PageHeader, rowOpens, ScrollX, SearchBox, Select, Spinner } from '../../components/ui';
import { PagePicker } from '../../components/PagePicker';
import { ago, fmt } from '../../lib/format';

export function Leads() {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const qs = new URLSearchParams({ ...(sp.get('page_id') ? { page_id: sp.get('page_id')! } : {}), ...(sp.get('label_id') ? { label_id: sp.get('label_id')! } : {}), ...(search ? { search } : {}), limit: '50', offset: String(offset) });
  const { data, error, loading, reload } = useApi<any>(`/api/leads?${qs}`);
  const { can } = useAuth();
  const pages = useApi<any[]>(can('view_pages') ? '/api/pages' : null);
  const labels = useApi<any[]>('/api/labels');
  const [exportErr, setExportErr] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const exportCsv = async () => {
    setExportErr(null); setExporting(true);
    try { await download(`/api/leads/export?${qs}`, 'leads.csv'); } catch (e: any) { setExportErr(e.message); } finally { setExporting(false); }
  };
  const pageOptions = pages.data ?? [...new Map((data?.items ?? []).map((l: any) => [l.page_id, { id: l.page_id, name: l.page_name }])).values()];
  const setFilter = (k: string, v: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n); setOffset(0); };
  const filtered = !!(sp.get('page_id') || sp.get('label_id'));
  // A search inside a filter clears first; the filters stay until they are cleared too.
  const clear = () => { if (search) setSearch(''); else setSp({}); setOffset(0); };
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Leads" subtitle="Everyone who messaged your Pages."
        actions={can('export_leads') && <Button variant="secondary" onClick={exportCsv} loading={exporting}><Download className="h-4 w-4" />Export CSV</Button>} />
      {exportErr && <div className="mb-4"><ErrorNote error={exportErr} /></div>}
      <div className="mb-4 flex flex-wrap gap-3">
        <SearchBox className="w-full sm:w-64" label="Search name or PSID" value={search} onChange={(v) => { setSearch(v); setOffset(0); }} />
        <PagePicker className="w-full sm:w-60" pages={pageOptions} value={sp.get('page_id') ?? ''} onChange={(id) => setFilter('page_id', id)} />
        <Select className="w-full sm:w-48" aria-label="Label" value={sp.get('label_id') ?? ''} onChange={(e) => setFilter('label_id', e.target.value)}>
          <option value="">All labels</option>{(labels.data ?? []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </Select>
      </div>
      <Card pad={false}>
        {error ? <Loading error={error} retry={reload} /> : loading && !data ? <Spinner /> : !data?.items.length && (search || filtered) ? <NoMatch what="leads" term={search} onClear={clear} /> : !data?.items.length ? <Empty icon={<Contact className="h-5 w-5" />} title="No leads yet" body="They show up when people message your Pages." /> : (
          <ScrollX label="Leads">
            <table className="stack-table w-full">
              <thead className="border-b border-stone-200 dark:border-stone-800"><tr><th className="th">Lead</th><th className="th">PSID</th><th className="th">Page</th><th className="th">Labels</th><th className="th">Last message</th></tr></thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {data.items.map((l: any) => (
                  <tr key={l.id} {...(can('view_inbox') ? rowOpens(() => nav(`/inbox?lead=${l.id}`)) : {})}>
                    <td className="td">{can('view_inbox')
                      ? <Link to={`/inbox?lead=${l.id}`} className="flex items-center gap-3 font-medium"><Avatar name={l.name} src={l.profile_pic_url} blur={l.photo_mode === 'blur'} size={32} />{l.name || 'Messenger user'}</Link>
                      : <span className="flex items-center gap-3 font-medium"><Avatar name={l.name} src={l.profile_pic_url} blur={l.photo_mode === 'blur'} size={32} />{l.name || 'Messenger user'}</span>}</td>
                    <td data-label="PSID" className="td font-mono text-xs">{l.psid}</td>
                    <td data-label="Page" className="td">{l.page_name}</td>
                    <td data-label="Labels" className={`td ${l.labels.length ? '' : 'max-sm:!hidden'}`}><div className="flex flex-wrap gap-1">{l.labels.map((lb: any) => <LabelChip key={lb.id} color={lb.color}>{lb.name}</LabelChip>)}</div></td>
                    <td data-label="Last message" className="td muted">{ago(l.last_message_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollX>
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
