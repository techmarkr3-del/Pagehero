import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Tags } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { useListMotion } from '../../lib/motion';
import { Button, Card, ColorDot, Empty, ErrorNote, LabelChip, Loading, PageHeader, Spinner } from '../../components/ui';
import { ask } from '../../components/ask';

const COLORS = [['#6366f1', 'Indigo'], ['#10b981', 'Green'], ['#f59e0b', 'Amber'], ['#ef4444', 'Red'], ['#0ea5e9', 'Blue'], ['#a855f7', 'Purple'], ['#ec4899', 'Pink'], ['#64748b', 'Grey']];

export function Labels() {
  const { data, error, loading, reload } = useApi<any[]>('/api/labels');
  const { can } = useAuth();
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[0][0]);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEditTo] = useState<any>(null);
  const [editErr, setEditErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const setEdit = (l: any) => { setEditTo(l); setEditErr(null); };
  const rows = useListMotion<HTMLUListElement>(data?.map((l) => l.id));
  const add = async () => { setErr(null); try { await api.post('/api/labels', { name, color }); setName(''); reload(); } catch (e: any) { setErr(e.message); } };
  const save = async () => {
    setEditErr(null); setSaving(true);
    try { await api.put(`/api/labels/${edit.id}`, { name: edit.name, color: edit.color }); setEdit(null); reload(); }
    catch (e: any) { setEditErr(e.message); } finally { setSaving(false); }
  };
  const remove = async (l: any) => { if (await ask({ title: 'Delete this label?', body: `“${l.name}” is removed from all leads.`, action: 'Delete', danger: true })) { setErr(null); try { await api.del(`/api/labels/${l.id}`); reload(); } catch (e: any) { setErr(e.message); } } };
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Labels" subtitle="Tag leads in chats and use them in campaigns." />
      {can('manage_labels') && (
        <Card className="mb-6">
          <div className="flex flex-wrap items-end gap-3">
            <input className="input max-w-xs" aria-label="New label name" placeholder="New label name" value={name} onChange={(e) => setName(e.target.value)} />
            <div className="flex flex-wrap gap-1.5">{COLORS.map(([c, name]) => <ColorDot key={c} label={name} on={color === c} onPick={() => setColor(c)} style={{ background: c }} />)}</div>
            <Button onClick={add} disabled={!name.trim()}>Add label</Button>
          </div>
          <div className="mt-3"><ErrorNote error={err} /></div>
        </Card>
      )}
      <Card pad={false}>
        {error && !data ? <Loading error={error} retry={reload} /> : loading && !data ? <Spinner /> : !data?.length ? <Empty icon={<Tags className="h-5 w-5" />} title="No labels yet" body="Try “VIP” or “Follow up”." /> : (
          <ul ref={rows} className="divide-y divide-stone-100 dark:divide-stone-800">
            {data.map((l) => (
              <li key={l.id} data-row={l.id} className="flex flex-wrap items-center gap-4 px-5 py-3">
                {edit?.id === l.id ? (
                  <>
                    <input className="anim-fade input max-w-xs" aria-label="Label name" autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
                    <div className="flex flex-wrap gap-1.5">{COLORS.map(([c, name]) => <ColorDot key={c} label={name} on={edit.color === c} onPick={() => setEdit({ ...edit, color: c })} style={{ background: c }} />)}</div>
                    <Button size="sm" onClick={save} loading={saving} disabled={!edit.name.trim()}>Save</Button><Button size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
                    {editErr && <div className="w-full"><ErrorNote error={editErr} /></div>}
                  </>
                ) : (
                  <>
                    <LabelChip color={l.color}>{l.name}</LabelChip>
                    <Link to={`/leads?label_id=${l.id}`} className="muted inline-block py-0.5 text-sm hover:text-brand-600">{l.lead_count} lead{l.lead_count === 1 ? '' : 's'} →</Link>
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
