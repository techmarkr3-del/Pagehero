import { Fragment, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Copy, Download, Eye, LibraryBig, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi, useRealtime } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Badge, Button, Empty, ErrorNote, Loading, Modal, PageHeader, Pop, Presence, SlideTabs, Spinner, statusTone, useDismiss } from '../../components/ui';
import { CHIP } from '../../components/MessageEditor';
import { fillsItself, fmt, PERSON_TAGS, renderTemplate, templateTitle, toDraft } from '../../lib/format';
import { NewTemplate, type Draft } from './NewTemplate';

/** One card: the same template on every Page it was sent for, with each message it compares. */
interface Family { key: string; title: string; topic: string; rows: any[]; messages: any[]; pages: string[]; status: string; missing: string[]; reason?: string; approved?: any; draft: boolean }

const TOPICS: [string, RegExp][] = [
  ['Appointments', /appointment|booking|reserv|visit/], ['Shipping', /shipp|deliver|dispatch/], ['Payments', /payment|invoice|refund|receipt|paid/],
  ['Orders', /order|pickup|pick up|collect/], ['Events', /event|class|webinar|ticket stays/], ['Support', /support|ticket|request/], ['Account', /account|member|password|profile/],
];
const topicOf = (t: any) => [t.library_template_name ?? templateTitle(t), t.body_text].map((s) => TOPICS.find(([, r]) => r.test(s.toLowerCase()))?.[0]).find(Boolean) ?? 'Other';

function families(list: any[]): Family[] {
  const by = new Map<string, any[]>();
  for (const t of list) {
    const key = t.variant_group ?? (t.source === 'draft' ? t.id : `${t.name}|${t.language}`);
    by.set(key, [...(by.get(key) ?? []), t]);
  }
  return [...by].map(([key, rows]) => {
    const has = (s: string) => rows.some((r) => r.meta_status === s);
    const status = has('pending') ? 'pending' : has('approved') ? 'approved' : has('rejected') ? 'rejected' : 'draft';
    const messages = [...new Map(rows.map((r) => [r.variant ?? '', r])).values()].sort((a, b) => (a.variant ?? '').localeCompare(b.variant ?? ''));
    const no = rows.filter((r) => r.meta_status === 'rejected');
    return {
      key, rows, messages, status, title: templateTitle(rows[0]), topic: topicOf(messages[0]), pages: [...new Set(rows.map((r) => r.page_name).filter(Boolean))] as string[],
      missing: status === 'rejected' ? [] : no.map((r) => `${r.variant ? `message ${r.variant} on ` : ''}${r.page_name}`), reason: no.find((r) => r.rejection_reason)?.rejection_reason,
      approved: rows.filter((r) => r.meta_status === 'approved').sort((a, b) => (a.variant ?? '').localeCompare(b.variant ?? ''))[0], draft: rows[0].source === 'draft',
    };
  });
}

const STATUS: Record<string, string> = { approved: 'Approved', pending: 'Waiting for Meta', rejected: 'Rejected', draft: 'Draft' };

/** The text with a small label where each customer's own detail goes. */
function Body({ t }: { t: any }) {
  return <>{t.body_text.split(/(\{\{\d+\}\})/).map((part: string, i: number) => {
    const n = part.match(/^\{\{(\d+)\}\}$/)?.[1];
    if (!n) return <Fragment key={i}>{part}</Fragment>;
    const tag = PERSON_TAGS.find((p) => p.tag === t.variable_tags?.[Number(n) - 1]);
    return <span key={i} className={`${CHIP} text-xs ${tag ? '' : 'font-mono'}`}>{tag?.label ?? part}</span>;
  })}</>;
}

const pill = (on: boolean) => `inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-600 ${on ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-200' : 'border-stone-300 hover:border-stone-400 dark:border-stone-700 dark:hover:border-stone-600'}`;

function Topics({ items, value, onChange }: { items: { name: string; n?: number }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="-my-1 flex min-w-0 gap-2 overflow-x-auto py-1 [scrollbar-width:none]">
      {items.map((i) => <button key={i.name} type="button" aria-pressed={value === i.name} onClick={() => onChange(i.name)} className={pill(value === i.name)}>{i.name}{i.n != null && ` ${i.n}`}</button>)}
    </div>
  );
}

function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return <div className="relative"><Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" /><input type="search" className="input !pl-9" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} /></div>;
}

export function Library() {
  const { data, error, loading, reload } = useApi<any[]>('/api/templates');
  const { can } = useAuth();
  const manage = can('manage_templates');
  const [topic, setTopic] = useState('All');
  const [find, setFind] = useState('');
  const [browse, setBrowse] = useState(false);
  const [create, setCreate] = useState(false);
  const [copy, setCopy] = useState<Draft | null>(null);
  const [preview, setPreview] = useState<Family | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const nav = useNavigate();
  useRealtime('template', () => reload());

  const all = families(data ?? []);
  const topics = [...new Set(all.map((f) => f.topic))].map((name) => ({ name, n: all.filter((f) => f.topic === name).length })).sort((a, b) => b.n - a.n);
  const on = topics.some((t) => t.name === topic) ? topic : 'All';
  const words = find.trim().toLowerCase();
  const list = all.filter((f) => (on === 'All' || f.topic === on) && (!words || [f.title, ...f.pages, ...f.messages.map((m) => m.body_text)].some((s) => s.toLowerCase().includes(words))));

  const act = async (f: Family, go: () => Promise<unknown>) => {
    setErr(null); setBusy(f.key);
    try { await go(); } catch (e: any) { setErr(e.message); } finally { setBusy(null); reload(); }
  };
  const remove = (f: Family) => confirm(`Remove “${f.title}”${f.pages.length > 1 ? ` from ${f.pages.length} Pages` : ''}?`) && act(f, () => api.del(`/api/templates/${f.rows[0].id}?all=1`));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Template library" subtitle="Meta-approved templates for your Pages."
        actions={manage && <>
          <Button variant="secondary" onClick={() => setImportOpen(true)}><Download className="h-4 w-4" />Import from Page</Button>
          <Button variant="secondary" onClick={() => setBrowse(true)}><LibraryBig className="h-4 w-4" />Ready-made templates</Button>
          <Button onClick={() => { setCopy(null); setCreate(true); }}><Plus className="h-4 w-4" />New template</Button>
        </>} />
      {all.length > 0 && (
        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Topics value={on} onChange={setTopic} items={[{ name: 'All', n: all.length }, ...topics]} />
          <div className="shrink-0 lg:w-72"><SearchBox value={find} onChange={setFind} label="Search templates" /></div>
        </div>
      )}
      {err && <div className="mb-4"><ErrorNote error={err} /></div>}
      {error && !data ? <div className="card"><Loading error={error} retry={reload} /></div> : loading && !data ? <Spinner /> : !all.length ? (
        <div className="card"><Empty icon={<LibraryBig className="h-5 w-5" />} title="No templates yet" body="Write your own, or start from a ready-made one." action={manage && <Button onClick={() => setBrowse(true)}>See ready-made templates</Button>} /></div>
      ) : !list.length ? <p className="muted py-10 text-center text-sm">No template matches your search.</p> : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {list.map((f) => (
            <div key={f.key} className="card flex flex-col p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{f.title}</p>
                  <p className="muted truncate text-xs" title={f.pages.join(', ')}>{f.draft ? 'Not sent to Meta yet' : f.pages.length > 1 ? `${f.pages.length} Pages` : f.pages[0]}{f.messages.length > 1 && `, ${f.messages.length} messages`}</p>
                </div>
                <Badge tone={statusTone(f.status)}><span className="whitespace-nowrap">{STATUS[f.status]}</span></Badge>
              </div>
              <p className="mt-3 flex-1 whitespace-pre-wrap break-words rounded-lg bg-stone-50 p-3 text-sm leading-relaxed dark:bg-stone-800/60"><Body t={f.messages[0]} /></p>
              {f.missing.length > 0 && <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">Not approved: {f.missing.join(', ')}.{f.reason && ` ${f.reason}`}</p>}
              {f.status === 'rejected' && f.reason && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{f.reason}</p>}
              <div className="mt-4 flex items-center gap-2">
                {f.approved && fillsItself(f.approved) && can('create_campaigns') && <Button size="sm" onClick={() => nav(`/campaigns/new?template=${f.approved.id}`)}>Start campaign</Button>}
                {f.draft && manage && <Button size="sm" loading={busy === f.key} onClick={() => act(f, () => api.post(`/api/templates/${f.rows[0].id}/submit`, {}))}>Submit to Meta</Button>}
                <Button size="sm" variant="secondary" onClick={() => setPreview(f)}>Preview</Button>
                {manage && <CardMenu title={f.title}
                  onDuplicate={() => act(f, () => api.post(`/api/templates/${f.rows[0].id}/duplicate`))}
                  onEdit={() => { setCopy({ title: `${f.title.slice(0, 95)} copy`, texts: f.messages.map(toDraft) }); setCreate(true); }}
                  onRemove={() => remove(f)} />}
              </div>
            </div>
          ))}
        </div>
      )}
      <ReadyMade open={browse} onClose={() => setBrowse(false)} onAdded={reload} />
      <NewTemplate open={create} copy={copy} onClose={() => setCreate(false)} onSent={() => { setCreate(false); setTopic('All'); setFind(''); reload(); }} />
      <PagePicker open={importOpen} onClose={() => setImportOpen(false)} onPick={async (id) => { const r = await api.post('/api/templates/import', { page_id: id }); alert(r.imported === 1 ? 'Imported 1 template.' : `Imported ${r.imported} templates.`); setImportOpen(false); reload(); }} />
      <Presence>{preview && <Preview f={preview} onClose={() => setPreview(null)} />}</Presence>
    </div>
  );
}

function CardMenu({ title, onDuplicate, onEdit, onRemove }: { title: string; onDuplicate: () => void; onEdit: () => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const item = 'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-brand-600 dark:hover:bg-stone-800';
  const pick = (go: () => void) => () => { setOpen(false); go(); };
  return (
    <div ref={ref} className="relative ml-auto">
      <button type="button" aria-label={`More for ${title}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} className={`rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-brand-600 dark:hover:bg-stone-800 ${open ? 'bg-stone-100 dark:bg-stone-800' : ''}`}><MoreHorizontal className="h-4 w-4" /></button>
      <Pop open={open} role="menu" className="card absolute right-0 top-full z-20 mt-1.5 w-52 origin-top-right p-1.5 shadow-lg">
        <button type="button" role="menuitem" onClick={pick(onDuplicate)} className={item}><Copy className="h-4 w-4 text-stone-400" />Duplicate</button>
        <button type="button" role="menuitem" onClick={pick(onEdit)} className={item}><Pencil className="h-4 w-4 text-stone-400" />Edit as a copy</button>
        <div className="my-1 border-t border-stone-200 dark:border-stone-800" />
        <button type="button" role="menuitem" onClick={pick(onRemove)} className={`${item} text-rose-600 dark:text-rose-400`}><Trash2 className="h-4 w-4" />Remove</button>
      </Pop>
    </div>
  );
}

function Preview({ f, onClose }: { f: Family; onClose: () => void }) {
  const [at, setAt] = useState('0');
  const t = f.messages[Number(at)];
  return (
    <Modal open onClose={onClose} title={f.title}>
      {f.messages.length > 1 && <div className="mb-4 flex justify-center"><SlideTabs label="Message" value={at} onChange={setAt} items={f.messages.map((m, i) => ({ value: String(i), label: `Message ${m.variant}` }))} /></div>}
      <div className="mx-auto max-w-xs rounded-3xl bg-stone-100 p-4 dark:bg-stone-800">
        <div className="whitespace-pre-wrap break-words rounded-2xl bg-surface p-3 text-sm shadow dark:bg-stone-900">
          {t.header_text && <p className="mb-1 font-semibold">{t.header_text}</p>}
          {renderTemplate(t.body_text, t.example_values ?? [])}
          {(t.buttons ?? []).map((b: any) => <div key={b.text} className="mt-2 rounded-lg border border-stone-200 py-1.5 text-center text-xs font-semibold text-brand-600 dark:border-stone-700">{b.text}</div>)}
        </div>
      </div>
      <p className="muted mt-3 text-center text-xs">Shown with example details.</p>
    </Modal>
  );
}

function PagePicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (id: string) => Promise<void> }) {
  const pages = useApi<any[]>(open ? '/api/pages' : null);
  const [sel, setSel] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Import templates from a Page">
      <div className="space-y-2">
        {(pages.data ?? []).filter((p) => p.status === 'active').map((p) => (
          <label key={p.id} className="flex items-center gap-3 rounded-lg border border-stone-200 p-3 dark:border-stone-700"><input type="radio" name="pp" checked={sel === p.id} onChange={() => setSel(p.id)} />{p.name}</label>
        ))}
        <ErrorNote error={err} />
        <div className="flex justify-end pt-2"><Button loading={busy} disabled={!sel} onClick={async () => { setBusy(true); setErr(null); try { await onPick(sel!); setSel(null); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } }}>Import templates</Button></div>
      </div>
    </Modal>
  );
}

/** Meta's topics can come as ORDER_MANAGEMENT. */
const nice = (s: string) => { const x = s.replace(/_/g, ' ').toLowerCase(); return x[0].toUpperCase() + x.slice(1); };

function ReadyMade({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: () => void }) {
  const [q, setQ] = useState('');
  const [topic, setTopic] = useState('All');
  const lib = useApi<any[]>(open ? `/api/templates/library?q=${encodeURIComponent(q)}` : null);
  const [shown, setShown] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<{ id: string; text: string } | null>(null);
  const items = (lib.data ?? []).map((t) => ({ ...t, id: `${t.name}|${t.language}`, topic: nice(t.topic || 'Other') }));
  const topics = [...new Set(items.map((t) => t.topic))];
  const on = topics.includes(topic) ? topic : 'All';
  const use = async (t: any) => {
    setErr(null); setBusy(t.id);
    try { await api.post('/api/templates/clone', { library_name: t.name, language: t.language }); setAdded((x) => [...x, t.id]); onAdded(); } catch (e: any) { setErr({ id: t.id, text: e.message }); } finally { setBusy(null); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Ready-made templates" wide>
      <div className="space-y-3">
        <SearchBox value={q} onChange={setQ} label="Search: order, appointment, payment…" />
        {topics.length > 1 && <Topics value={on} onChange={setTopic} items={[{ name: 'All' }, ...topics.map((name) => ({ name }))]} />}
      </div>
      {!lib.data ? <Loading error={lib.error} retry={lib.reload} /> : !items.length ? <p className="muted py-10 text-center text-sm">Nothing found. Try another word.</p> : (
        <div className="mt-4 grid max-h-[55vh] gap-3 overflow-y-auto md:grid-cols-2">
          {items.filter((t) => on === 'All' || t.topic === on).map((t) => (
            <div key={t.id} className="flex flex-col rounded-xl border border-stone-200 p-4 dark:border-stone-700">
              <p className="muted text-xs">{t.topic}{!t.language.startsWith('en') && `, ${t.language}`}</p>
              <p className="mt-0.5 text-sm font-medium">{templateTitle(t)}</p>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-stone-600 dark:text-stone-300">{shown === t.id ? renderTemplate(t.body, t.example ?? []) : <Body t={{ body_text: t.body }} />}</p>
              {err?.id === t.id && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{err!.text}</p>}
              <div className="mt-3 flex gap-2">
                {added.includes(t.id) ? <span className="inline-flex h-8 items-center gap-1.5 px-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"><Check className="h-3.5 w-3.5" />Added</span> : <Button size="sm" loading={busy === t.id} onClick={() => use(t)}>Use this</Button>}
                <Button size="sm" variant="ghost" aria-pressed={shown === t.id} onClick={() => setShown(shown === t.id ? null : t.id)}><Eye className="h-3.5 w-3.5" />{shown === t.id ? 'Hide preview' : 'Preview'}</Button>
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="muted mt-4 text-xs">From Meta’s own library, so they are usually approved within moments. {fmt(items.length)} found.</p>
    </Modal>
  );
}
