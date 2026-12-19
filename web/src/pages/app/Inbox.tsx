import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Bell, FileText, Inbox as InboxIcon, Send } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi, useRealtime } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Badge, Button, Empty, ErrorNote, LabelChip, Modal, Spinner, Tabs, confirmDialog, toast, usePageTitle } from '../../components/ui';
import { ago, renderTemplate } from '../../lib/format';

export function Inbox() {
  const [sp, setSp] = useSearchParams();
  const active = sp.get('lead');
  const [pageId, setPageId] = useState('');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'all' | 'unread'>('all');
  const qs = new URLSearchParams({ limit: '100', ...(pageId ? { page_id: pageId } : {}), ...(search ? { search } : {}), ...(view === 'unread' ? { unread: 'true' } : {}) });
  const list = useApi<any>(`/api/leads?${qs}`);
  const { can } = useAuth();
  usePageTitle('Inbox');
  const pages = useApi<any[]>(can('view_pages') ? '/api/pages' : null);
  // Without Pages access, the filter is built from the Pages of the conversations they can see.
  const pageOptions = pages.data ?? [...new Map((list.data?.items ?? []).map((l: any) => [l.page_id, { id: l.page_id, name: l.page_name }])).values()];
  const [notifPerm, setNotifPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied');

  useRealtime('message', ({ lead, message }) => {
    list.setData((d: any) => {
      if (!d) return d;
      const prev = d.items.find((l: any) => l.id === lead.id);
      const merged = { ...prev, ...lead, labels: lead.labels ?? prev?.labels ?? [], assignees: prev?.assignees ?? null, unread_count: lead.id === active ? 0 : lead.unread_count };
      const items = [merged, ...d.items.filter((l: any) => l.id !== lead.id)];
      return { ...d, items };
    });
    if (message?.direction === 'in' && (document.hidden || lead.id !== active) && notifPerm === 'granted') {
      new Notification(`New message · ${lead.page_name}`, { body: `${lead.name}: ${message.body}`.slice(0, 120), tag: lead.id });
    }
  });

  const select = (id: string) => { setSp({ lead: id }); api.post(`/api/leads/${id}/read`).then(() => list.setData((d: any) => d && { ...d, items: d.items.map((l: any) => (l.id === id ? { ...l, unread_count: 0 } : l)) })); };
  const current = list.data?.items.find((l: any) => l.id === active);

  return (
    <div className="-m-4 flex h-[calc(100vh-4rem)] lg:-m-8">
      <h1 className="sr-only">Inbox</h1>
      <aside className={`${current ? 'hidden md:flex' : 'flex'} w-full shrink-0 flex-col border-r md:max-w-xs border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900`}>
        <div className="space-y-2 border-b border-stone-200 p-3 dark:border-stone-800">
          <div className="flex items-center justify-between">
            <Tabs value={view} onChange={setView} items={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread' }]} />
            {notifPerm === 'default' && <button title="Turn on desktop alerts" aria-label="Turn on desktop alerts" onClick={() => Notification.requestPermission().then(setNotifPerm)} className="rounded-md p-1.5 text-brand-600 transition-colors hover:bg-stone-100 dark:hover:bg-stone-800"><Bell className="h-4 w-4" /></button>}
          </div>
          <input className="input" placeholder="Search name or PSID" aria-label="Search conversations" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="input" aria-label="Filter by Page" value={pageId} onChange={(e) => setPageId(e.target.value)}>
            <option value="">All Pages</option>{pageOptions.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="flex-1 overflow-y-auto">
          {list.loading && !list.data ? <Spinner /> : !list.data?.items.length ? <Empty icon={<InboxIcon className="h-5 w-5" />} title={search || pageId || view === 'unread' ? 'Nothing matches' : 'No conversations yet'} body={search || pageId || view === 'unread' ? 'Try another name, Page or the All tab.' : 'New Messenger chats appear here as they arrive.'} /> :
            list.data.items.map((l: any) => (
              <button key={l.id} onClick={() => select(l.id)}
                className={`flex w-full gap-3 border-b border-stone-100 px-3 py-3 text-left transition-colors dark:border-stone-800 ${l.id === active ? 'bg-stone-100 dark:bg-stone-800' : 'hover:bg-stone-50 dark:hover:bg-stone-800/50'}`}>
                <Avatar name={l.name || '?'} src={l.profile_pic_url} blur={l.photo_mode === 'blur'} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2"><p className={`truncate text-sm ${l.unread_count ? 'font-semibold' : 'font-normal'}`}>{l.name || 'Messenger user'}</p><span className="muted shrink-0 font-mono text-[11px] tabular-nums">{ago(l.last_message_at)}</span></div>
                  <p className={`truncate text-xs ${l.unread_count ? 'text-stone-700 dark:text-stone-300' : 'muted'}`}>{l.last_message_preview}</p>
                  <p className="muted mt-0.5 truncate text-[11px]">{l.page_name}</p>
                </div>
                {l.unread_count > 0 && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-600" />}
              </button>
            ))}
        </div>
      </aside>
      {current ? <Thread key={current.id} lead={current} onChanged={list.reload} onBack={() => { sp.delete('lead'); setSp(sp); }} /> : (
        <div className="hidden flex-1 items-center justify-center md:flex"><Empty icon={<InboxIcon className="h-5 w-5" />} title="Select a conversation" body="Pick someone on the left to read and reply." /></div>
      )}
    </div>
  );
}

function Thread({ lead, onChanged, onBack }: { lead: any; onChanged: () => void; onBack: () => void }) {
  const { can, isAdmin } = useAuth();
  const msgs = useApi<any>(`/api/leads/${lead.id}/messages`);
  const canned = useApi<any[]>('/api/canned-replies');
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [needsAgent, setNeedsAgent] = useState(false);
  const [sending, setSending] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  // Messages that were there on open don't animate; new ones rise in.
  const seen = useRef<Set<string> | null>(null);
  if (msgs.data && !seen.current) seen.current = new Set(msgs.data.messages.map((m: any) => m.id));
  const firstScroll = useRef(true);
  useEffect(() => {
    if (!msgs.data) return;
    bottom.current?.scrollIntoView({ behavior: firstScroll.current ? 'auto' : 'smooth', block: 'end' });
    firstScroll.current = false;
  }, [msgs.data?.messages.length]);
  useRealtime('message', ({ lead: l, message }) => {
    if (l.id !== lead.id || !message) return;
    msgs.setData((d: any) => d && !d.messages.some((m: any) => m.id === message.id) ? { ...d, messages: [...d.messages, message], window_open: message.direction === 'in' ? true : d.window_open } : d);
  });

  const send = async (humanAgent = false) => {
    if (!text.trim() || sending) return;
    if (text.trim().length > 2000) { setErr('Replies can be at most 2,000 characters. Shorten the message or split it in two.'); return; }
    setErr(null); setSending(true);
    try {
      await api.post(`/api/leads/${lead.id}/reply`, { text, human_agent: humanAgent });
      setText(''); setNeedsAgent(false);
    } catch (e: any) {
      if (e.details?.needs_human_agent) setNeedsAgent(true); else setErr(e.message);
    } finally { setSending(false); }
  };

  return (
    <>
      <section className="flex min-w-0 flex-1 flex-col bg-stone-50 dark:bg-stone-950">
        <header className="flex items-center gap-3 border-b border-stone-200 bg-white px-3 py-3 sm:px-5 dark:border-stone-800 dark:bg-stone-900">
          <button onClick={onBack} aria-label="Back to conversations" title="Back to conversations" className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 md:hidden dark:hover:bg-stone-800"><ArrowLeft className="h-4 w-4" /></button>
          <Avatar name={lead.name || '?'} src={lead.profile_pic_url} blur={lead.photo_mode === 'blur'} />
          <div className="min-w-0"><p className="truncate font-medium">{lead.name || 'Messenger user'}</p><p className="muted truncate text-xs">{lead.page_name} · PSID {lead.psid}</p></div>
          {msgs.data && <span className="ml-auto hidden sm:inline">{msgs.data.window_open ? <Badge tone="green">24-hour reply window open</Badge> : <Badge tone="yellow">Reply window closed</Badge>}</span>}
        </header>
        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {msgs.loading && !msgs.data ? <Spinner /> : msgs.data?.messages.map((m: any) => (
            <div key={m.id} className={`flex ${m.direction === 'out' ? 'justify-end' : ''} ${seen.current && !seen.current.has(m.id) ? 'msg-in' : ''}`}>
              <div className={`max-w-[70%] rounded-2xl px-4 py-2.5 text-sm ${m.direction === 'out' ? (m.kind === 'template' ? 'rounded-br-sm border border-brand-200 bg-brand-50 dark:border-brand-500/30 dark:bg-brand-500/10' : 'rounded-br-sm bg-brand-600 text-white dark:text-stone-950') : 'rounded-bl-sm bg-white shadow-sm dark:bg-stone-800'}`}>
                {m.kind === 'template' && <p className="mb-1 flex items-center gap-1 text-[11px] font-medium text-brand-700 dark:text-brand-200"><FileText className="h-3 w-3" />Utility template</p>}
                {m.attachments?.length > 0 ? <Attachments items={m.attachments} /> : <p className="whitespace-pre-wrap">{m.body}</p>}
                <p className={`mt-1 text-[11px] tabular-nums ${m.direction === 'out' && m.kind !== 'template' ? 'text-white/70' : 'muted'}`}>{new Date(m.created_at).toLocaleString()}{m.sent_by && ` · ${m.sent_by}`}{m.tag && ` · ${m.tag}`}{m.direction === 'out' && ` · ${m.status}`}</p>
              </div>
            </div>
          ))}
          <div ref={bottom} />
        </div>
        {can('reply_conversations') && (
          <div className="border-t border-stone-200 bg-white p-3 dark:border-stone-800 dark:bg-stone-900">
            {needsAgent && (
              <div className="mb-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                This customer last wrote more than 24 hours ago. You can still send this reply with the human agent tag, as long as you typed it yourself. Never use it for automated messages.
                <div className="mt-2 flex gap-2"><Button size="sm" onClick={() => send(true)} loading={sending}>Send as human agent</Button><Button size="sm" variant="ghost" onClick={() => setNeedsAgent(false)}>Cancel</Button></div>
              </div>
            )}
            <ErrorNote error={err} />
            <div className="flex items-end gap-2">
              <textarea className="input min-h-[44px] flex-1 resize-none" rows={2} placeholder="Write a reply" aria-label="Reply" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
              <div className="flex flex-col gap-1">
                <Button onClick={() => send()} loading={sending} disabled={!text.trim()} aria-label="Send reply" title="Send (Enter)">{!sending && <Send className="h-4 w-4" />}</Button>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {(canned.data ?? []).map((c) => <button key={c.id} onClick={() => setText(c.body)} className="h-7 rounded-md border border-stone-200 px-2.5 text-xs transition-colors hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800">{c.title}</button>)}
              <CannedManager replies={canned.data ?? []} onSaved={canned.reload} />
              {can('send_individual') && <button onClick={() => setTplOpen(true)} className="ml-auto flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"><FileText className="h-3.5 w-3.5" />Send template</button>}
            </div>
          </div>
        )}
      </section>
      <LeadPanel lead={lead} isAdmin={isAdmin} onChanged={onChanged} />
      <SendTemplateModal open={tplOpen} onClose={() => setTplOpen(false)} lead={lead} />
    </>
  );
}

function CannedManager({ replies, onSaved }: { replies: any[]; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const remove = async (c: any) => {
    if (!(await confirmDialog({ title: `Delete the saved reply ${c.title}?`, confirm: 'Delete', danger: true }))) return;
    try { await api.del(`/api/canned-replies/${c.id}`); toast('Saved reply deleted'); onSaved(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <>
      <button onClick={() => setOpen(true)} className="text-xs text-stone-500 transition-colors hover:text-brand-600">{replies.length ? 'Manage saved replies' : 'New saved reply'}</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Saved replies">
        <div className="space-y-3">
          {replies.length > 0 && (
            <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 text-sm dark:divide-stone-800 dark:border-stone-700">
              {replies.map((c) => <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2"><span className="min-w-0 truncate"><b>{c.title}</b> <span className="muted">{c.body}</span></span><Button size="sm" variant="ghost" onClick={() => remove(c)}>Delete</Button></li>)}
            </ul>
          )}
          <p className="label">New saved reply</p>
          <input className="input" placeholder="Title, for example Opening hours" value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea className="input" rows={4} placeholder="Reply text" value={body} onChange={(e) => setBody(e.target.value)} />
          <ErrorNote error={err} />
          <div className="flex justify-end"><Button onClick={async () => { setErr(null); try { await api.post('/api/canned-replies', { title, body }); toast('Saved reply added'); setOpen(false); setTitle(''); setBody(''); onSaved(); } catch (e: any) { setErr(e.message); } }} disabled={!title || !body}>Save</Button></div>
        </div>
      </Modal>
    </>
  );
}

function LeadPanel({ lead, isAdmin, onChanged }: { lead: any; isAdmin: boolean; onChanged: () => void }) {
  const { can } = useAuth();
  const labels = useApi<any[]>('/api/labels');
  const team = useApi<any>(isAdmin ? '/api/team/employees' : null);
  const assignable = useApi<any[]>(!isAdmin && can('assign_leads') ? '/api/leads/assignable-employees' : null);
  // Admins can assign anyone (which also grants the Page); employees only people who already have this Page.
  const candidates: any[] = isAdmin ? (team.data?.employees ?? []).filter((e: any) => e.status === 'active') : (assignable.data ?? []).filter((e: any) => e.page_ids.includes(lead.page_id));
  const [assignErr, setAssignErr] = useState<string | null>(null);
  const [sel, setSel] = useState<string[]>(lead.labels.map((l: any) => l.id));
  const [notes, setNotes] = useState(lead.notes ?? '');
  const [saved, setSaved] = useState(false);
  const toggle = async (id: string) => {
    const next = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
    setSel(next);
    try { await api.put(`/api/leads/${lead.id}/labels`, { label_ids: next }); onChanged(); } catch (e: any) { setSel(sel); toast(e.message, 'error'); }
  };
  const assignees = useMemo(() => (lead.assignees ?? []).map((a: any) => a.id), [lead]);
  return (
    <aside className="hidden w-72 shrink-0 overflow-y-auto border-l border-stone-200 bg-white p-5 xl:block dark:border-stone-800 dark:bg-stone-900">
      <div className="text-center">
        <div className="flex justify-center"><Avatar name={lead.name || '?'} src={lead.profile_pic_url} blur={lead.photo_mode === 'blur'} size={64} /></div>
        <p className="mt-3 font-medium">{lead.name || 'Messenger user'}</p>
        {lead.name_masked && <p className="muted text-xs">Name hidden by workspace privacy settings</p>}
        <p className="muted text-xs">{lead.page_name}</p>
      </div>
      <dl className="mt-5 space-y-2 text-sm">
        <div className="flex justify-between"><dt className="muted">PSID</dt><dd className="font-mono text-xs">{lead.psid}</dd></div>
        {lead.phone && <div className="flex justify-between"><dt className="muted">Phone</dt><dd>{lead.phone}</dd></div>}
        {lead.email && <div className="flex justify-between"><dt className="muted">Email</dt><dd>{lead.email}</dd></div>}
        <div className="flex justify-between"><dt className="muted">First seen</dt><dd>{new Date(lead.created_at).toLocaleDateString()}</dd></div>
      </dl>
      <p className="label mt-6">Labels</p>
      <div className="flex flex-wrap gap-1.5">
        {(labels.data ?? []).map((l) => {
          const on = sel.includes(l.id);
          return <LabelChip key={l.id} name={l.name} color={l.color} on={on} disabled={!can('manage_labels')} onClick={() => toggle(l.id)} />;
        })}
        {!labels.data?.length && <p className="muted text-xs">No labels yet</p>}
      </div>
      {'notes' in lead && (
        <>
          <p className="label mt-6">Notes</p>
          <textarea className="input" rows={5} value={notes} disabled={!can('add_notes')} onChange={(e) => { setNotes(e.target.value); setSaved(false); }} placeholder="Private notes for your team" />
          {can('add_notes') && <Button size="sm" variant="secondary" className="mt-2" onClick={async () => { try { await api.put(`/api/leads/${lead.id}/notes`, { notes }); setSaved(true); toast('Notes saved'); } catch (e: any) { toast(e.message, 'error'); } }}>{saved ? 'Saved' : 'Save notes'}</Button>}
        </>
      )}
      {(isAdmin ? !!team.data : can('assign_leads') && !!assignable.data) && (
        <>
          <p className="label mt-6">Assigned to</p>
          <select className="input" multiple value={assignees} onChange={async (e) => { setAssignErr(null); try { await api.put(`/api/leads/${lead.id}/assignees`, { user_ids: [...e.target.selectedOptions].map((o) => o.value) }); onChanged(); } catch (x: any) { setAssignErr(x.message); } }}>
            {candidates.map((e: any) => <option key={e.id} value={e.id}>{e.name || e.email}</option>)}
          </select>
          <ErrorNote error={assignErr} />
          <p className="muted mt-1 text-xs">Hold Ctrl/⌘ to choose several. {isAdmin ? 'Assigning also grants access to this lead’s Page.' : 'Only teammates who already have this Page are listed.'}</p>
        </>
      )}
    </aside>
  );
}

function SendTemplateModal({ open, onClose, lead }: { open: boolean; onClose: () => void; lead: any }) {
  const tpls = useApi<any[]>(open ? '/api/templates?status=approved' : null);
  const [tid, setTid] = useState('');
  const [vals, setVals] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const options = (tpls.data ?? []).filter((t) => t.page_id === lead.page_id);
  const t = options.find((x) => x.id === tid);
  const [sending, setSending] = useState(false);
  const send = async () => {
    if (sending) return;
    setErr(null); setSending(true);
    try { await api.post(`/api/leads/${lead.id}/send-template`, { template_id: tid, values: vals }); toast(`Template sent to ${lead.name || 'this customer'}`); onClose(); } catch (e: any) { setErr(e.message); } finally { setSending(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Send a Utility template">
      <div className="space-y-3">
        <select className="input" value={tid} onChange={(e) => { setTid(e.target.value); const x = options.find((o) => o.id === e.target.value); setVals(x ? [...x.example_values] : []); }}>
          <option value="">Choose an approved template</option>{options.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.language})</option>)}
        </select>
        {!options.length && <p className="muted text-sm">This Page has no approved templates yet. Add one in the Library.</p>}
        {t && <>
          {Array.from({ length: t.variables_count }).map((_, i) => <input key={i} className="input" placeholder={`Value for {{${i + 1}}}`} value={vals[i] ?? ''} onChange={(e) => { const v = [...vals]; v[i] = e.target.value; setVals(v); }} />)}
          <div className="rounded-xl bg-stone-100 p-3 text-sm dark:bg-stone-800">{renderTemplate(t.body_text, vals)}</div>
        </>}
        <ErrorNote error={err} />
        <div className="flex justify-end"><Button onClick={send} disabled={!t} loading={sending}>Send</Button></div>
      </div>
    </Modal>
  );
}

/** Photos and stickers inline; videos, voice messages and files as links. Meta's links expire, so a broken image becomes a short note. */
function Attachments({ items }: { items: { type: string; url: string }[] }) {
  const [broken, setBroken] = useState<Record<number, boolean>>({});
  const names: Record<string, string> = { video: 'Video', audio: 'Voice message', file: 'File' };
  return (
    <div className="space-y-2">
      {items.map((a, i) => (a.type === 'image' || a.type === 'sticker') && !broken[i]
        ? <a key={i} href={a.url} target="_blank" rel="noreferrer"><img src={a.url} alt={a.type === 'sticker' ? 'Sticker' : 'Photo from customer'} loading="lazy" referrerPolicy="no-referrer"
            onError={() => setBroken((b) => ({ ...b, [i]: true }))} className={`${a.type === 'sticker' ? 'max-h-24' : 'max-h-64'} max-w-full rounded-lg`} /></a>
        : <a key={i} href={a.url} target="_blank" rel="noreferrer" className="block font-medium text-brand-600 underline">{broken[i] ? `${a.type === 'sticker' ? 'Sticker' : 'Photo'} no longer available on Facebook` : `Open ${names[a.type] ?? 'attachment'}`}</a>)}
    </div>
  );
}
