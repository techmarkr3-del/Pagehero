import { useState } from 'react';
import { ScrollText } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { Button, Card, Empty, PageHeader, Spinner, StatusBadge } from '../../components/ui';
import { dt, fmt } from '../../lib/format';

export function Logs() {
  const [status, setStatus] = useState('');
  const [offset, setOffset] = useState(0);
  const { data, loading } = useApi<any>(`/api/logs?limit=50&offset=${offset}${status ? `&status=${status}` : ''}`);
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Message logs" subtitle="Every send attempt and the exact response from Meta — your first stop when a message didn’t arrive."
        actions={<select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0); }}><option value="">All statuses</option><option value="sent">Sent</option><option value="failed">Failed</option></select>} />
      <Card pad={false}>
        {loading && !data ? <Spinner /> : !data?.items.length ? <Empty icon={<ScrollText className="h-5 w-5" />} title="No messages logged yet" /> : (
          <div className="overflow-x-auto"><table className="w-full">
            <thead className="border-b border-slate-200 dark:border-slate-800"><tr><th className="th">Sent</th><th className="th">Page</th><th className="th">Lead</th><th className="th">Template / type</th><th className="th">Status</th><th className="th">Message ID</th><th className="th">Error</th></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.items.map((l: any) => (
                <tr key={l.id}>
                  <td className="td whitespace-nowrap text-xs">{dt(l.sent_at)}</td><td className="td text-xs">{l.page_name}</td>
                  <td className="td text-xs">{l.lead_name}<br /><span className="muted font-mono">{l.psid}</span></td>
                  <td className="td text-xs"><span className="font-mono">{l.template_name ?? l.kind}</span>{l.campaign_name && <p className="muted">{l.campaign_name}</p>}</td>
                  <td className="td"><StatusBadge status={l.status} /></td><td className="td font-mono text-xs">{l.message_id ?? '—'}</td><td className="td max-w-xs text-xs text-rose-600">{l.error}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {data && data.total > 50 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-sm dark:border-slate-800">
            <span className="muted">{offset + 1}–{Math.min(offset + 50, data.total)} of {fmt(data.total)}</span>
            <div className="flex gap-2"><Button variant="secondary" size="sm" disabled={!offset} onClick={() => setOffset(offset - 50)}>Previous</Button><Button variant="secondary" size="sm" disabled={offset + 50 >= data.total} onClick={() => setOffset(offset + 50)}>Next</Button></div>
          </div>
        )}
      </Card>
    </div>
  );
}
