import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Tags } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { useListMotion } from '../../lib/motion';
import { Button, Card, Empty, ErrorNote, LabelChip, Loading, PageHeader, Spinner } from '../../components/ui';
import { ask } from '../../components/ask';

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#0ea5e9', '#a855f7', '#ec4899', '#64748b'];

export function Labels() {
  const { data, error, loading, reload } = useApi<any[]>('/api/labels');
  const { can } = useAuth();
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[0]);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<any>(null);
  const rows = useListMotion<HTMLUListElement>(data?.map((l) => l.id));
  const add = async () => { setErr(null); try { await api.post('/api/labels', { name, color }); setName(''); reload(); } catch (e: any) { setErr(e.message); } };
  const save = async () => { await api.put(`/api/labels/${edit.id}`, { name: edit.name, color: edit.color }); setEdit(null); reload(); };
  const remove = async (l: any) => { if (await ask({ title: 'Delete this label?', body: `“${l.name}” is removed from all leads.`, action: 'Delete', danger: true })) { setErr(null); try { await api.del(`/api/labels/${l.id}`); reload(); } catch (e: any) { setErr(e.message); } } };
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Labels" subtitle="Tag leads in chats and use them in campaigns." />
      {can('manage_labels') && (
        <Card className="mb-6">
          <div className="flex flex-wrap items-end gap-3">
            <input className="input max-w-xs" placeholder="New label name" value={name} onChange={(e) => setName(e.target.value)} />
            <div className="flex gap-1.5">{COLORS.map((c) => <button key={c} onClick={() => setColor(c)} className={`h-7 w-7 rounded-full transition-[box-shadow,scale] duration-150 ease-out ${color === c ? 'ring-2 ring-offset-2 ring-stone-400 dark:ring-offset-stone-900' : ''}`} style={{ background: c }} aria-label={c} />)}</div>
            <Button onClick={add} disabled={!name.trim()}>Add label</Button>
          </div>
          <div className="mt-3"><ErrorNote error={err} /></div>
        </Card>
      )}
      <Card pad={false}>
        {error && !data ? <Loading error={error} retry={reload} /> : loading && !data ? <Spinner /> : !data?.length ? <Empty icon={<Tags className="h-5 w-5" />} title="No labels yet" body="Try “VIP” or “Follow up”." /> : (
          <ul ref={rows} className="divide-y divide-stone-100 dark:divide-stone-800">
            {data.map((l) => (
              <li key={l.id} data-row={l.id} className="flex items-center gap-4 px-5 py-3">
                {edit?.id === l.id ? (
                  <>
                    <input className="anim-fade input max-w-xs" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
                    <div className="flex gap-1">{COLORS.map((c) => <button key={c} onClick={() => setEdit({ ...edit, color: c })} className={`h-6 w-6 rounded-full transition-[box-shadow,scale] duration-150 ease-out ${edit.color === c ? 'ring-2 ring-stone-400' : ''}`} style={{ background: c }} />)}</div>
                    <Button size="sm" onClick={save}>Save</Button><Button size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
                  </>
                ) : (
                  <>
                    <LabelChip color={l.color}>{l.name}</LabelChip>
                    <Link to={`/leads?label_id=${l.id}`} className="muted text-sm hover:text-brand-600">{l.lead_count} lead{l.lead_count === 1 ? '' : 's'} →</Link>
                    {can('manage_labels') && <div className="ml-auto flex gap-1"><Button size="sm" variant="ghost" onClick={() => setEdit(l)}>Edit</Button><Button size="sm" variant="ghost" onClick={() => remove(l)}>Delete</Button></div>}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
