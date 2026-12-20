import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Bell, BookmarkPlus, Building2, CalendarDays, Check, CheckCheck, Clock, FileText, Hash, Mail, MessagesSquare, PanelRight, Phone, Search, Send, StickyNote, Tags, Trash2, UserCheck, Zap } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi, useRealtime } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Button, Empty, ErrorNote, Modal, Spinner, Tabs, usePageTitle } from '../../components/ui';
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
  usePageTitle('Chats');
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
      
      <aside className={`${current ? 'hidden md:flex' : 'flex'} w-full shrink-0 flex-col border-r md:max-w-xs border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900`}>
        <div className="space-y-2 border-b border-stone-200 p-3 dark:border-stone-800">
          <div className="flex items-center justify-between gap-2">
            <h1 className="flex items-center gap-2 text-base font-semibold"><MessagesSquare className="h-[18px] w-[18px] text-brand-600" />Chats</h1>
            <span className="flex-1" />
            <Tabs value={view} onChange={setView} items={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread' }]} />
            {notifPerm === 'default' && <button title="Enable desktop alerts" onClick={() => Notification.requestPermission().then(setNotifPerm)} className="rounded p-1.5 text-brand-600 hover:bg-stone-100 dark:hover:bg-stone-800"><Bell className="h-4 w-4" /></button>}
          </div>
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input className="input !pl-9" placeholder="Search" aria-label="Search name or PSID" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <select className="input" aria-label="Page" value={pageId} onChange={(e) => setPageId(e.target.value)}>
            <option value="">All Pages</option>{pageOptions.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="flex-1 overflow-y-auto">
          {list.loading && !list.data ? <Spinner /> : !list.data?.items.length ? <Empty icon={<MessagesSquare className="h-5 w-5" />} title="No chats yet" body="New Messenger chats show up here." /> :
            list.data.items.map((l: any) => (
              <button key={l.id} onClick={() => select(l.id)}
                className={`flex w-full gap-3 border-b border-stone-100 px-3 py-3 text-left transition-colors dark:border-stone-800 ${l.id === active ? 'bg-stone-100 dark:bg-stone-800' : 'hover:bg-stone-50 dark:hover:bg-stone-800/50'}`}>
                <Avatar name={l.name || '?'} src={l.profile_pic_url} blur={l.photo_mode === 'blur'} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2"><p className={`truncate text-sm ${l.unread_count ? 'font-semibold' : 'font-medium'}`}>{l.name || 'Messenger user'}</p><span className="muted shrink-0 font-mono text-[11px] tabular-nums">{ago(l.last_message_at)}</span></div>
                  <p className="muted truncate text-xs">{l.last_message_preview}</p>
                  <p className="muted mt-0.5 flex items-center gap-1 truncate text-[11px]"><Building2 className="h-3 w-3 shrink-0" />{l.page_name}</p>
                </div>
                {l.unread_count > 0 && <span className="mt-1 grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-brand-600 px-1.5 font-mono text-[11px] text-white dark:text-stone-950">{l.unread_count}</span>}
              </button>
            ))}
        </div>
      </aside>
      {current ? <Thread key={current.id} lead={current} onChanged={list.reload} onBack={() => { sp.delete('lead'); setSp(sp); }} /> : (
        <div className="hidden flex-1 items-center justify-center md:flex"><Empty icon={<MessagesSquare className="h-5 w-5" />} title="Pick a chat" /></div>
      )}
    </div>
  );
}

const dayOf = (d: string) => new Date(d).toDateString();
const dayLabel = (d: string) => {
  const t = new Date(d), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
  if (t.toDateString() === now.toDateString()) return 'Today';
  if (t.toDateString() === y.toDateString()) return 'Yesterday';
  return t.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: t.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
};
const timeOf = (d: string) => new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function StatusIcon({ status }: { status: string }) {
  const c = 'h-3.5 w-3.5';
  if (status === 'failed') return <span title="Failed"><AlertCircle className={`${c} text-rose-300`} /></span>;
  if (status === 'read') return <span title="Read"><CheckCheck className={c} /></span>;
  if (status === 'delivered') return <span title="Delivered"><CheckCheck className={`${c} opacity-70`} /></span>;
  if (status === 'sent') return <span title="Sent"><Check className={`${c} opacity-70`} /></span>;
  return <span title={status}><Clock className={`${c} opacity-70`} /></span>;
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
  const [details, setDetails] = useState(localStorage.chatDetails !== '0');
  const bottom = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  // Messages already there when the chat opens appear at once; ones that arrive later rise in and scroll smoothly.
  const loadedCount = useRef<number | null>(null);
  if (msgs.data && loadedCount.current === null) loadedCount.current = msgs.data.messages.length;
  useEffect(() => {
    const later = loadedCount.current !== null && (msgs.data?.messages.length ?? 0) > loadedCount.current;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    bottom.current?.scrollIntoView({ behavior: later && !calm ? 'smooth' : 'auto', block: 'end' });
  }, [msgs.data?.messages.length]);
  useRealtime('message', ({ lead: l, message }) => {
    if (l.id !== lead.id || !message) return;
    msgs.setData((d: any) => d && !d.messages.some((m: any) => m.id === message.id) ? { ...d, messages: [...d.messages, message], window_open: message.direction === 'in' ? true : d.window_open } : d);
  });
  const toggleDetails = () => { localStorage.chatDetails = details ? '0' : '1'; setDetails(!details); };

  const send = async (humanAgent = false) => {
    if (!text.trim() || sending) return;
    if (text.trim().length > 2000) { setErr('Max 2,000 characters.'); return; }
    setErr(null); setSending(true);
    try {
      await api.post(`/api/leads/${lead.id}/reply`, { text, human_agent: humanAgent });
      setText(''); setNeedsAgent(false);
    } catch (e: any) {
      if (e.details?.needs_human_agent) setNeedsAgent(true); else setErr(e.message);
    } finally { setSending(false); }
  };
  const messages: any[] = msgs.data?.messages ?? [];

  return (
    <>
      <section className="anim-fade flex min-w-0 flex-1 flex-col bg-stone-50 dark:bg-stone-950">
        <header className="flex items-center gap-3 border-b border-stone-200 bg-white px-3 py-3 sm:px-5 dark:border-stone-800 dark:bg-stone-900">
          <button onClick={onBack} aria-label="Back to chats" title="Back to chats" className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 md:hidden dark:hover:bg-stone-800"><ArrowLeft className="h-4 w-4" /></button>
          <Avatar name={lead.name || '?'} src={lead.profile_pic_url} blur={lead.photo_mode === 'blur'} size={40} />
          <div className="min-w-0"><p className="truncate font-semibold">{lead.name || 'Messenger user'}</p><p className="muted flex items-center gap-1 truncate text-xs"><Building2 className="h-3 w-3 shrink-0" />{lead.page_name}</p></div>
          <span className="flex-1" />
          {msgs.data && (msgs.data.window_open
            ? <span title="You can reply freely for 24 hours after their last message" className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 sm:inline-flex dark:bg-emerald-500/10 dark:text-emerald-400"><Clock className="h-3.5 w-3.5" />Open</span>
            : <span title="Over 24 hours since their last message" className="hidden items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 sm:inline-flex dark:bg-amber-500/10 dark:text-amber-400"><Clock className="h-3.5 w-3.5" />Closed</span>)}
          <button onClick={toggleDetails} title={details ? 'Hide details' : 'Show details'} aria-label={details ? 'Hide details' : 'Show details'} aria-pressed={details}
            className={`hidden rounded-lg p-2 transition-colors xl:block ${details ? 'bg-stone-100 text-stone-900 dark:bg-stone-800 dark:text-white' : 'text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800'}`}><PanelRight className="h-4 w-4" /></button>
        </header>
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-8">
          <div className="mx-auto max-w-3xl space-y-2">
            {msgs.loading && !msgs.data ? <Spinner /> : messages.map((m: any, i: number) => {
              const out = m.direction === 'out';
              const newDay = i === 0 || dayOf(messages[i - 1].created_at) !== dayOf(m.created_at);
              return (
                <div key={m.id}>
                  {newDay && <div className="my-4 flex justify-center"><span className="rounded-full bg-stone-200/70 px-3 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-400">{dayLabel(m.created_at)}</span></div>}
                  <div className={`flex ${out ? 'justify-end' : ''} ${loadedCount.current !== null && i >= loadedCount.current ? `anim-msg ${out ? 'origin-bottom-right' : 'origin-bottom-left'}` : ''}`}>
                    <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed ${out ? (m.kind === 'template' ? 'rounded-br-md border border-emerald-300 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10' : 'rounded-br-md bg-brand-600 text-white dark:text-stone-950') : 'rounded-bl-md bg-white shadow-sm dark:bg-stone-800'}`}>
                      {m.kind === 'template' && <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"><Zap className="h-3 w-3" />Template</p>}
                      {m.attachments?.length > 0 ? <Attachments items={m.attachments} /> : <p className="whitespace-pre-wrap">{m.body}</p>}
                      <p className={`mt-1 flex items-center justify-end gap-1 text-[11px] ${out && m.kind !== 'template' ? 'text-white/75 dark:text-stone-950/70' : 'muted'}`} title={new Date(m.created_at).toLocaleString()}>
                        {m.sent_by && <span className="truncate">{m.sent_by} ·</span>}{m.tag && <span>{m.tag.replace(/_/g, ' ').toLowerCase()} ·</span>}{timeOf(m.created_at)}{out && <StatusIcon status={m.status} />}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={bottom} />
          </div>
        </div>
        {can('reply_conversations') && (
          <div className="border-t border-stone-200 bg-white px-3 pb-3 pt-2 sm:px-8 dark:border-stone-800 dark:bg-stone-900">
            <div className="mx-auto max-w-3xl">
              {needsAgent && (
                <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                  <Clock className="h-4 w-4 shrink-0" /><span className="flex-1">Over 24h. Send as a human agent? Only for replies you typed.</span>
                  <Button size="sm" onClick={() => send(true)} loading={sending}>Send</Button><Button size="sm" variant="ghost" onClick={() => setNeedsAgent(false)}>Cancel</Button>
                </div>
              )}
              <ErrorNote error={err} />
              {(canned.data ?? []).length > 0 && (
                <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5">
                  {(canned.data ?? []).map((c) => <button key={c.id} onClick={() => { setText(c.body); box.current?.focus(); }} title={c.body} className="shrink-0 rounded-full border border-stone-200 px-3 py-1 text-xs hover:border-brand-600 hover:text-brand-700 dark:border-stone-700 dark:hover:text-brand-200">{c.title}</button>)}
                </div>
              )}
              <div className="flex items-end gap-1 rounded-2xl border border-stone-300 bg-white p-1.5 transition-[border-color,box-shadow] focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20 dark:border-stone-700 dark:bg-stone-900">
                <CannedManager replies={canned.data ?? []} onSaved={canned.reload} />
                {can('send_individual') && <button onClick={() => setTplOpen(true)} title="Send template" aria-label="Send template" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-brand-600 dark:hover:bg-stone-800"><FileText className="h-[18px] w-[18px]" /></button>}
                <textarea ref={box} className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] outline-none" rows={1} placeholder="Message…" maxLength={2000} value={text}
                  onChange={(e) => { setText(e.target.value); e.currentTarget.style.height = 'auto'; e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`; }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
                <button onClick={() => send()} disabled={!text.trim() || sending} title="Send" aria-label="Send"
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-600 text-white transition-colors hover:bg-brand-700 disabled:opacity-40 dark:text-stone-950"><Send className="h-[18px] w-[18px]" /></button>
              </div>
            </div>
          </div>
        )}
      </section>
      {details && <LeadPanel lead={lead} isAdmin={isAdmin} onChanged={onChanged} />}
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
    if (!confirm(`Delete “${c.title}”?`)) return;
    try { await api.del(`/api/canned-replies/${c.id}`); onSaved(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <>
      <button onClick={() => setOpen(true)} title="Saved replies" aria-label="Saved replies" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-brand-600 dark:hover:bg-stone-800"><BookmarkPlus className="h-[18px] w-[18px]" /></button>
      <Modal open={open} onClose={() => setOpen(false)} title="Saved replies">
        <div className="space-y-3">
          {replies.length > 0 && (
            <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 text-sm dark:divide-stone-800 dark:border-stone-700">
              {replies.map((c) => <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2"><span className="min-w-0 truncate"><b>{c.title}</b> <span className="muted">{c.body}</span></span>
                <button onClick={() => remove(c)} title="Delete" aria-label={`Delete ${c.title}`} className="rounded-lg p-1.5 text-stone-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"><Trash2 className="h-4 w-4" /></button></li>)}
            </ul>
          )}
          <input className="input" placeholder="Title, e.g. Opening hours" value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea className="input" rows={4} placeholder="Reply text" value={body} onChange={(e) => setBody(e.target.value)} />
          <ErrorNote error={err} />
          <div className="flex justify-end"><Button onClick={async () => { setErr(null); try { await api.post('/api/canned-replies', { title, body }); setTitle(''); setBody(''); onSaved(); } catch (e: any) { setErr(e.message); } }} disabled={!title || !body}><BookmarkPlus className="h-4 w-4" />Save</Button></div>
        </div>
      </Modal>
    </>
  );
}

function Detail({ icon, children, title }: { icon: React.ReactNode; children: React.ReactNode; title: string }) {
  return <div className="flex items-center gap-2.5 text-sm" title={title}><span className="text-stone-400 [&_svg]:h-4 [&_svg]:w-4">{icon}</span><span className="min-w-0 truncate">{children}</span></div>;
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
    await api.put(`/api/leads/${lead.id}/labels`, { label_ids: next });
    onChanged();
  };
  const assignees: string[] = useMemo(() => (lead.assignees ?? []).map((a: any) => a.id), [lead]);
  const assign = async (id: string) => {
    setAssignErr(null);
    const next = assignees.includes(id) ? assignees.filter((x) => x !== id) : [...assignees, id];
    try { await api.put(`/api/leads/${lead.id}/assignees`, { user_ids: next }); onChanged(); } catch (x: any) { setAssignErr(x.message); }
  };
  return (
    <aside className="anim-fade hidden w-72 shrink-0 overflow-y-auto border-l border-stone-200 bg-white p-5 xl:block dark:border-stone-800 dark:bg-stone-900">
      <div className="text-center">
        <div className="flex justify-center"><Avatar name={lead.name || '?'} src={lead.profile_pic_url} blur={lead.photo_mode === 'blur'} size={64} /></div>
        <p className="mt-3 font-semibold">{lead.name || 'Messenger user'}</p>
        {lead.name_masked && <p className="muted text-xs">Name hidden</p>}
      </div>
      <div className="mt-5 space-y-2.5">
        <Detail icon={<Building2 />} title="Page">{lead.page_name}</Detail>
        {lead.phone && <Detail icon={<Phone />} title="Phone"><a href={`tel:${lead.phone}`} className="hover:underline">{lead.phone}</a></Detail>}
        {lead.email && <Detail icon={<Mail />} title="Email"><a href={`mailto:${lead.email}`} className="hover:underline">{lead.email}</a></Detail>}
        <Detail icon={<Hash />} title="PSID"><span className="font-mono text-xs">{lead.psid}</span></Detail>
        <Detail icon={<CalendarDays />} title="First seen">{new Date(lead.created_at).toLocaleDateString()}</Detail>
      </div>
      <p className="mb-1.5 mt-6 flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-400"><Tags className="h-3.5 w-3.5" />Labels</p>
      <div className="flex flex-wrap gap-1.5">
        {(labels.data ?? []).map((l) => {
          const on = sel.includes(l.id);
          return <button key={l.id} disabled={!can('manage_labels')} onClick={() => toggle(l.id)} className="rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-default"
            style={on ? { background: l.color, borderColor: l.color, color: '#fff' } : { borderColor: l.color, color: l.color }}>{l.name}</button>;
        })}
        {!labels.data?.length && <p className="muted text-xs">None yet</p>}
      </div>
      {'notes' in lead && (
        <>
          <p className="mb-1.5 mt-6 flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-400"><StickyNote className="h-3.5 w-3.5" />Notes</p>
          <textarea className="input" rows={4} value={notes} disabled={!can('add_notes')} onChange={(e) => { setNotes(e.target.value); setSaved(false); }} placeholder="Only your team sees this" />
          {can('add_notes') && <Button size="sm" variant="secondary" className="mt-2" onClick={async () => { await api.put(`/api/leads/${lead.id}/notes`, { notes }); setSaved(true); }}>{saved ? <><Check className="h-3.5 w-3.5" />Saved</> : 'Save'}</Button>}
        </>
      )}
      {(isAdmin ? !!team.data : can('assign_leads') && !!assignable.data) && (
        <>
          <p className="mb-1.5 mt-6 flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-400"><UserCheck className="h-3.5 w-3.5" />Assigned to</p>
          <div className="space-y-1">
            {candidates.map((e: any) => {
              const on = assignees.includes(e.id);
              return (
                <button key={e.id} onClick={() => assign(e.id)} aria-pressed={on}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors ${on ? 'bg-brand-50 text-brand-800 dark:bg-brand-500/10 dark:text-brand-200' : 'hover:bg-stone-100 dark:hover:bg-stone-800'}`}>
                  <Avatar name={e.name || e.email} size={24} /><span className="min-w-0 flex-1 truncate">{e.name || e.email}</span>{on ? <Check className="h-4 w-4" /> : null}
                </button>
              );
            })}
            {!candidates.length && <p className="muted text-xs">No teammates yet</p>}
          </div>
          <ErrorNote error={assignErr} />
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
    try { await api.post(`/api/leads/${lead.id}/send-template`, { template_id: tid, values: vals }); onClose(); } catch (e: any) { setErr(e.message); } finally { setSending(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Send template">
      <div className="space-y-3">
        <select className="input" value={tid} onChange={(e) => { setTid(e.target.value); const x = options.find((o) => o.id === e.target.value); setVals(x ? [...x.example_values] : []); }}>
          <option value="">Choose a template…</option>{options.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.language})</option>)}
        </select>
        {!options.length && <p className="muted text-sm">No approved templates for this Page yet.</p>}
        {t && <>
          {Array.from({ length: t.variables_count }).map((_, i) => <input key={i} className="input" placeholder={`Value for {{${i + 1}}}`} value={vals[i] ?? ''} onChange={(e) => { const v = [...vals]; v[i] = e.target.value; setVals(v); }} />)}
          <div className="rounded-xl bg-stone-100 p-3 text-sm dark:bg-stone-800">{renderTemplate(t.body_text, vals)}</div>
        </>}
        <ErrorNote error={err} />
        <div className="flex justify-end"><Button onClick={send} disabled={!t} loading={sending}><Send className="h-4 w-4" />Send</Button></div>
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
