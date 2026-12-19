import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Tags } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Button, Card, Empty, ErrorNote, LabelChip, PageHeader, Spinner, confirmDialog, toast } from '../../components/ui';

// Muted inks that sit inside the warm palette. Older labels keep whatever color they were saved with.
const COLORS = ['#1f8a74', '#3b6ea5', '#b7791f', '#c0504d', '#8a5a8c', '#6b7d3a', '#b0643c', '#78716c'];
const NAMES = ['Teal', 'Blue', 'Amber', 'Red', 'Plum', 'Olive', 'Clay', 'Stone'];

export function Labels() {
  const { data, loading, reload } = useApi<any[]>('/api/labels');
  const { can } = useAuth();
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[0]);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<any>(null);
  const add = async () => { setErr(null); try { await api.post('/api/labels', { name, color }); toast(`Label ${name.trim()} added`); setName(''); reload(); } catch (e: any) { setErr(e.message); } };
  const save = async () => { try { await api.put(`/api/labels/${edit.id}`, { name: edit.name, color: edit.color }); toast('Label saved'); setEdit(null); reload(); } catch (e: any) { toast(e.message, 'error'); } };
  const remove = async (l: any) => {
    if (!(await confirmDialog({ title: `Delete the label ${l.name}?`, body: `It comes off ${l.lead_count === 1 ? '1 lead' : `all ${l.lead_count} leads`} that have it. The leads stay.`, confirm: 'Delete label', danger: true }))) return;
    try { await api.del(`/api/labels/${l.id}`); toast('Label deleted'); reload(); } catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Labels" subtitle="Tag leads in the inbox, then include or exclude them when you build a campaign audience." />
      {can('manage_labels') && (
        <Card className="mb-6">
          <div className="flex flex-wrap items-end gap-3">
            <input className="input max-w-xs" placeholder="New label name" aria-label="New label name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && add()} />
            <Swatches value={color} onChange={setColor} />
            <Button onClick={add} disabled={!name.trim()}>Add label</Button>
          </div>
          <div className="mt-3"><ErrorNote error={err} /></div>
        </Card>
      )}
      <Card pad={false}>
        {loading ? <Spinner /> : !data?.length ? <Empty icon={<Tags className="h-5 w-5" />} title="No labels yet" body="Create labels such as VIP or Needs follow-up, then tag leads in the Inbox." /> : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {data.map((l) => (
              <li key={l.id} className="flex min-h-14 flex-wrap items-center gap-4 px-5 py-3">
                {edit?.id === l.id ? (
                  <>
                    <input className="input max-w-xs" autoFocus aria-label="Label name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEdit(null); }} />
                    <Swatches value={edit.color} onChange={(c) => setEdit({ ...edit, color: c })} />
                    <Button size="sm" onClick={save}>Save</Button><Button size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
                  </>
                ) : (
                  <>
                    <LabelChip name={l.name} color={l.color} />
                    <Link to={`/leads?label_id=${l.id}`} className="muted group inline-flex items-center gap-1 text-sm transition-colors hover:text-brand-600"><span className="tabular-nums">{l.lead_count}</span> lead{l.lead_count === 1 ? '' : 's'}<ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" /></Link>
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

function Swatches({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex gap-1.5" role="radiogroup" aria-label="Label color">
      {COLORS.map((c, i) => (
        <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={NAMES[i]} title={NAMES[i]} onClick={() => onChange(c)}
          className={`h-7 w-7 rounded-full transition-transform duration-150 active:scale-90 ${value === c ? 'ring-2 ring-stone-900 ring-offset-2 ring-offset-white dark:ring-stone-100 dark:ring-offset-stone-900' : ''}`} style={{ background: c }} />
      ))}
    </div>
  );
}
