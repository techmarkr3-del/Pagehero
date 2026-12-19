import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Check, Download, LibraryBig, Plus, Search } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi, useRealtime } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Button, Empty, ErrorNote, Field, Modal, PageHeader, Spinner, StatusBadge, Tabs, confirmDialog, toast } from '../../components/ui';
import { placeholderCount, renderTemplate } from '../../lib/format';

type Tab = 'all' | 'general' | 'imported' | 'new';
const SOURCE: Record<string, string> = { general_library: 'Meta library', imported: 'Imported', draft: 'Draft', page_owned: 'Custom' };

export function Library() {
  const [tab, setTab] = useState<Tab>('all');
  const { data, loading, reload } = useApi<any[]>(`/api/templates${tab === 'all' ? '' : `?tab=${tab}`}`);
  const { can } = useAuth();
  const [browse, setBrowse] = useState(false);
  const [create, setCreate] = useState(false);
  const [preview, setPreview] = useState<any>(null);
  const [submitDraft, setSubmitDraft] = useState<any>(null);
  const [importOpen, setImportOpen] = useState(false);
  const nav = useNavigate();
  useRealtime('template', () => reload());

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Template library" subtitle="Utility templates for order, booking and payment updates. Each template belongs to one Page, so add it to every Page you send from."
        actions={can('manage_templates') && <>
          <Button variant="secondary" onClick={() => setImportOpen(true)}><Download className="h-4 w-4" />Import from Page</Button>
          <Button variant="secondary" onClick={() => setBrowse(true)}><Search className="h-4 w-4" />Browse Meta library</Button>
          <Button onClick={() => setCreate(true)}><Plus className="h-4 w-4" />New template</Button>
        </>} />
      <div className="mb-5"><Tabs value={tab} onChange={setTab} items={[{ value: 'all', label: 'All' }, { value: 'general', label: 'Meta library' }, { value: 'imported', label: 'Imported' }, { value: 'new', label: 'Custom' }]} /></div>
      {loading && !data ? <Spinner /> : !data?.length ? (
        <div className="card"><Empty icon={<LibraryBig className="h-5 w-5" />} title="No templates here yet" body="Browse Meta's pre-approved Utility templates. Clones are usually approved instantly." action={can('manage_templates') && <Button onClick={() => setBrowse(true)}>Browse Meta library</Button>} /></div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {data.map((t) => (
            <div key={t.id} className="card flex flex-col p-5 transition-colors hover:border-stone-300 dark:hover:border-stone-700">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="truncate font-mono text-sm font-medium">{t.name}</p><p className="muted text-xs">{t.language} · {t.page_name ?? 'Draft (no Page)'} · {SOURCE[t.source] ?? t.source.replace('_', ' ')}</p></div>
                <StatusBadge status={t.meta_status} />
              </div>
              <p className="mt-3 flex-1 rounded-lg bg-stone-50 p-3 text-sm leading-relaxed dark:bg-stone-800/60">{t.body_text.split(/(\{\{\d+\}\})/).map((part: string, i: number) => /\{\{\d+\}\}/.test(part) ? <span key={i} className="rounded border border-stone-200 bg-white px-1 font-mono text-xs text-stone-600 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300">{part}</span> : part)}</p>
              {t.rejection_reason && <p className="mt-2 text-xs text-rose-700 dark:text-rose-400">{t.rejection_reason}</p>}
              <div className="mt-4 flex items-center gap-2">
                <Button size="sm" variant="ghost" onClick={() => setPreview(t)}>Preview</Button>
                {t.meta_status === 'approved' && can('create_campaigns') && <Button size="sm" variant="secondary" onClick={() => nav(`/campaigns/new?template=${t.id}`)}>Start campaign</Button>}
                {t.source === 'draft' && can('manage_templates') && <Button size="sm" onClick={() => setSubmitDraft(t)}>Submit to Meta</Button>}
                {can('manage_templates') && <button className="muted ml-auto rounded px-1 text-xs transition-colors hover:text-rose-600" onClick={async () => { if (await confirmDialog({ title: `Remove ${t.name}?`, body: `It is removed from ${t.page_name ?? 'your drafts'} in Page Hero. Campaigns that already used it keep their results.`, confirm: 'Remove template', danger: true })) { try { await api.del(`/api/templates/${t.id}`); toast('Template removed'); reload(); } catch (e: any) { toast(e.message, 'error'); } } }}>Remove</button>}
              </div>
            </div>
          ))}
        </div>
      )}
      <BrowseModal open={browse} onClose={() => { setBrowse(false); reload(); }} />
      <CreateModal open={create} onClose={() => { setCreate(false); reload(); }} />
      <PagePicker open={!!submitDraft} title="Submit draft to Pages" cta="Submit to Meta" onClose={() => setSubmitDraft(null)} onPick={async (ids) => { await api.post(`/api/templates/${submitDraft.id}/submit`, { page_ids: ids }); setSubmitDraft(null); toast('Sent to Meta for review'); reload(); }} />
      <PagePicker open={importOpen} single title="Import templates from a Page" cta="Import templates" onClose={() => setImportOpen(false)} onPick={async (ids) => { const r = await api.post('/api/templates/import', { page_id: ids[0] }); toast(r.imported === 1 ? 'Imported 1 template' : `Imported ${r.imported} templates`); setImportOpen(false); setTab('imported'); }} />
      {preview && (
        <Modal open onClose={() => setPreview(null)} title={`Preview · ${preview.name}`}>
          <div className="mx-auto max-w-xs rounded-3xl bg-stone-100 p-4 dark:bg-stone-800">
            <div className="rounded-2xl bg-white p-3 text-sm shadow-sm dark:bg-stone-900">
              {preview.header_text && <p className="mb-1 font-medium">{preview.header_text}</p>}
              {renderTemplate(preview.body_text, preview.example_values ?? [])}
              {(preview.buttons ?? []).map((b: any) => <div key={b.text} className="mt-2 rounded-lg border border-stone-200 py-1.5 text-center text-xs font-medium text-brand-600 dark:border-stone-700">{b.text}</div>)}
            </div>
          </div>
          <p className="muted mt-3 text-center text-xs">Shown with example values</p>
        </Modal>
      )}
    </div>
  );
}

function PagePicker({ open, onClose, onPick, title, cta, single }: { open: boolean; onClose: () => void; onPick: (ids: string[]) => Promise<void>; title: string; cta: string; single?: boolean }) {
  const pages = useApi<any[]>(open ? '/api/pages' : null);
  const [sel, setSel] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="space-y-2">
        {(pages.data ?? []).filter((p) => p.status === 'active').map((p) => (
          <label key={p.id} className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm transition-colors ${sel.includes(p.id) ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-stone-200 hover:border-stone-300 dark:border-stone-700'}`}>
            <input type={single ? 'radio' : 'checkbox'} name="pp" checked={sel.includes(p.id)} onChange={(e) => setSel(single ? [p.id] : e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} />{p.name}
          </label>
        ))}
        <ErrorNote error={err} />
        <div className="flex justify-end pt-2"><Button loading={busy} disabled={!sel.length} onClick={async () => { setBusy(true); setErr(null); try { await onPick(sel); setSel([]); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } }}>{cta}</Button></div>
      </div>
    </Modal>
  );
}

function BrowseModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('');
  const lib = useApi<any[]>(open ? `/api/templates/library?q=${encodeURIComponent(q)}` : null);
  const pages = useApi<any[]>(open ? '/api/pages' : null);
  const [pick, setPick] = useState<any>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const clone = async () => {
    setErr(null);
    try { await api.post('/api/templates/clone', { library_name: pick.name, language: pick.language, page_ids: sel }); setDone(pick.name); setPick(null); setSel([]); } catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Meta Utility template library" wide>
      {done && <p className="fade-in mb-3 flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800 dark:bg-brand-500/10 dark:text-brand-200"><Check className="h-4 w-4" />Added {done}. Library copies are usually approved within moments</p>}
      {!pick ? (
        <>
          <input className="input mb-4" placeholder="Search, for example order, appointment or payment" aria-label="Search the Meta library" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="grid max-h-[55vh] gap-3 overflow-y-auto md:grid-cols-2">
            {(lib.data ?? []).map((t) => (
              <button key={t.name + t.language} onClick={() => setPick(t)} className="rounded-xl border border-stone-200 p-4 text-left transition-colors hover:border-stone-400 hover:bg-stone-50 dark:border-stone-700 dark:hover:border-stone-500 dark:hover:bg-stone-800/50">
                <p className="muted text-xs">{t.topic} · {t.language}</p>
                <p className="mt-1 font-mono text-sm font-medium">{t.name}</p>
                <p className="muted mt-2 text-sm">{t.body}</p>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="fade-in space-y-4">
          <div className="rounded-xl bg-stone-50 p-4 text-sm dark:bg-stone-800"><p className="font-mono font-medium">{pick.name}</p><p className="mt-2">{renderTemplate(pick.body, pick.example)}</p></div>
          <p className="label">Add to these Pages</p>
          {(pages.data ?? []).filter((p) => p.status === 'active').map((p) => (
            <label key={p.id} className="flex items-center gap-3 text-sm"><input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} />{p.name}</label>
          ))}
          <ErrorNote error={err} />
          <div className="flex justify-between"><Button variant="ghost" onClick={() => setPick(null)}>Back</Button><Button onClick={clone} disabled={!sel.length}>Add template</Button></div>
        </div>
      )}
    </Modal>
  );
}

function CreateModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [f, setF] = useState({ name: '', language: 'en_US', header: '', body: 'Hi {{1}}, your order {{2}} is confirmed. We will message you here when it ships.' });
  const [examples, setExamples] = useState<string[]>(['Alex', '#10482']);
  const [issues, setIssues] = useState<any[]>([]);
  const [pages, setPages] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const allPages = useApi<any[]>(open ? '/api/pages' : null);
  const vars = placeholderCount(f.body);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => api.post('/api/templates/validate', { name: f.name || 'x', body: f.body, examples, header: f.header }).then((r) => setIssues(r.issues)).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [f, examples, open]);
  const save = async (submit: boolean) => {
    setErr(null);
    try { await api.post('/api/templates', { ...f, header: f.header || null, examples: examples.slice(0, vars), page_ids: pages, submit }); toast(submit ? 'Sent to Meta for review' : 'Draft saved'); onClose(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New Utility template" wide>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-3">
          <Field label="Template name" hint="Lowercase letters, numbers and underscores"><input className="input font-mono" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} placeholder="order_confirmation" /></Field>
          <Field label="Language"><select className="input" value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })}>{['en_US', 'en_GB', 'es_ES', 'fr_FR', 'de_DE', 'pt_BR', 'ar', 'ur', 'hi'].map((l) => <option key={l}>{l}</option>)}</select></Field>
          <Field label="Header (optional)"><input className="input" maxLength={60} value={f.header} onChange={(e) => setF({ ...f, header: e.target.value })} /></Field>
          <Field label="Body" hint="Use {{1}}, {{2}}… for values. Keep it transactional, with no offers or discounts."><textarea className="input" rows={5} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
          {Array.from({ length: vars }).map((_, i) => (
            <Field key={i} label={`Example for {{${i + 1}}}`}><input className="input" value={examples[i] ?? ''} onChange={(e) => { const x = [...examples]; x[i] = e.target.value; setExamples(x); }} /></Field>
          ))}
        </div>
        <div className="space-y-4">
          <div><p className="label">Preview</p><div className="rounded-2xl bg-stone-100 p-4 text-sm dark:bg-stone-800">{f.header && <p className="font-medium">{f.header}</p>}{renderTemplate(f.body, examples)}</div></div>
          <div>
            <p className="label">Checks</p>
            {issues.length === 0 ? <p className="flex items-center gap-2 text-sm text-brand-700 dark:text-brand-200"><Check className="h-4 w-4" />Ready to submit</p> :
              <ul className="space-y-1.5 text-sm text-rose-700 dark:text-rose-400">{issues.map((i) => <li key={i.code + i.message} className="flex gap-2"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{i.message}</li>)}</ul>}
          </div>
          <div>
            <p className="label">Submit to Pages</p>
            {(allPages.data ?? []).filter((p) => p.status === 'active').map((p) => (
              <label key={p.id} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" checked={pages.includes(p.id)} onChange={(e) => setPages(e.target.checked ? [...pages, p.id] : pages.filter((x) => x !== p.id))} />{p.name}</label>
            ))}
          </div>
          <ErrorNote error={err} />
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => save(false)} disabled={issues.length > 0}>Save draft</Button><Button onClick={() => save(true)} disabled={issues.length > 0 || !pages.length}>Submit for approval</Button></div>
        </div>
      </div>
    </Modal>
  );
}
