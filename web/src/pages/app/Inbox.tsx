import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Bell, BookmarkPlus, Building2, CalendarDays, Check, CheckCheck, Clock, Copy, FileText, Hash, Film, Image as ImageIcon, ImagePlus, Mic, Play, Mail, MessageSquareText, Paperclip, Pause, PanelLeftClose, PanelLeftOpen, MessagesSquare, PanelRight, Phone, Unplug, Reply, Send, Smile, StickyNote, Tags, ThumbsUp, Trash2, UserCheck, X, Zap } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi, useDraft, useMedia, useRealtime } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { handlesSound } from '../../lib/sounds';
import { Avatar, Badge, Button, ButtonLink, Empty, ErrorNote, IconButton, LabelToggle, Loading, MessageBubble, NoMatch, titleClass, MenuButton, MenuLine, menuPanel, Modal, ModalFooter, Notice, Pop, SearchBox, Select, SideDrawer, Spinner, Swap, Tabs, usePageTitle } from '../../components/ui';
import { ask } from '../../components/ask';
import { PagePicker } from '../../components/PagePicker';
import { ago, exampleHint, fmt, renderTemplate, showTags, startingValues, templateTitle } from '../../lib/format';
import { calm, useListMotion } from '../../lib/motion';
import { clock, EmojiPicker, isEmojiOnly, LiveWaveform, MAX_VOICE_SECONDS, useVoiceRecorder, VoicePreview, ReactionBadges, ReactionBar, ReplyingTo, useDismiss } from '../../components/chat';

export function Inbox() {
  const [sp, setSp] = useSearchParams();
  const active = sp.get('lead');
  // The Page filter and the All/Unread tab are remembered per browser, so a refresh keeps them.
  const [pageId, setPageIdState] = useState<string>(() => localStorage.chatPage ?? '');
  const setPageId = (v: string) => { if (v) localStorage.chatPage = v; else localStorage.removeItem('chatPage'); setPageIdState(v); };
  const [search, setSearch] = useState('');
  const [view, setViewState] = useState<'all' | 'unread'>(() => (localStorage.chatView === 'unread' ? 'unread' : 'all'));
  const setView = (v: 'all' | 'unread') => { localStorage.chatView = v; setViewState(v); };
  const qs = new URLSearchParams({ limit: '100', ...(pageId ? { page_id: pageId } : {}), ...(search ? { search } : {}), ...(view === 'unread' ? { unread: 'true' } : {}) });
  const list = useApi<any>(`/api/leads?${qs}`);
  const { can } = useAuth();
  usePageTitle('Chats');
  const pages = useApi<any[]>(can('view_pages') ? '/api/pages' : null);
  // Without Pages access, the filter is built from the Pages of the conversations they can see.
  const pageOptions = pages.data ?? [...new Map((list.data?.items ?? []).map((l: any) => [l.page_id, { id: l.page_id, name: l.page_name }])).values()];
  // A remembered Page that was disconnected since falls back to All Pages.
  useEffect(() => { if (pageId && pages.data && !pages.data.some((p: any) => p.id === pageId)) setPageId(''); }, [pages.data, pageId]);
  // The chat list can be hidden while a chat is open, for a wider conversation. Remembered per browser.
  const [listOpen, setListOpen] = useState(localStorage.chatList !== '0');
  const toggleList = () => { localStorage.chatList = listOpen ? '0' : '1'; setListOpen(!listOpen); };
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
      new Notification(`New message · ${lead.page_name}`, { body: `${lead.name}: ${message.body}`.slice(0, 120), tag: lead.id, silent: handlesSound('message') });
    }
  });

  const select = (id: string) => { setSp({ lead: id }); api.post(`/api/leads/${id}/read`).then(() => list.setData((d: any) => d && { ...d, items: d.items.map((l: any) => (l.id === id ? { ...l, unread_count: 0 } : l)) })); };
  // The open chat may not be in the loaded part of the list: an older one opened by link, or one just read in Unread.
  const listed = list.data?.items.find((l: any) => l.id === active);
  const [opened, setOpened] = useState<any>(null);
  const [openErr, setOpenErr] = useState<string | null>(null);
  const current = listed ?? (opened?.id === active ? opened : undefined);
  const latest = useRef(active);
  latest.current = active;
  const refreshLead = async (id: string) => {
    const lead = await api.get(`/api/leads/${id}`);
    if (latest.current === id) setOpened(lead);
    list.setData((d: any) => d && { ...d, items: d.items.map((l: any) => (l.id === id ? { ...l, ...lead } : l)) });
  };
  useEffect(() => { if (listed) setOpened(listed); }, [listed]);
  const openMissing = () => { setOpenErr(null); if (active) refreshLead(active).catch((e) => { if (latest.current === active) setOpenErr(e.message); }); };
  useEffect(() => { setOpenErr(null); if (active && !current && (list.data || list.error)) openMissing(); }, [active, !!current, !!list.data, !!list.error]);

  const closeChat = () => { sp.delete('lead'); setSp(sp); };

  // More chats load as the list is scrolled. Read chats have left the server's Unread list, so they don't count there.
  const [more, setMore] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [ended, setEnded] = useState(false);
  const url = useRef('');
  url.current = `/api/leads?${qs}`;
  useEffect(() => { setMore('idle'); setEnded(false); }, [url.current]);
  const items: any[] = list.data?.items ?? [];
  const hasMore = !!list.data && !ended && items.length < list.data.total;
  const loadMore = async () => {
    if (more === 'loading' || !hasMore) return;
    const from = url.current;
    setMore('loading');
    try {
      const next = await api.get(`${from}&offset=${view === 'unread' ? items.filter((l) => l.unread_count > 0).length : items.length}`);
      if (url.current !== from) return;
      if (next.items.length < 100) setEnded(true);
      list.setData((d: any) => { const have = new Set(d.items.map((l: any) => l.id)); return { total: next.total, items: [...d.items, ...next.items.filter((l: any) => !have.has(l.id))] }; });
      setMore('idle');
    } catch { if (url.current === from) setMore('failed'); }
  };
  // A chat with a new message glides to the top instead of the whole list jumping.
  const rows = useListMotion<HTMLDivElement>(list.data?.items.map((l: any) => l.id));

  return (
    <div className="-m-4 flex h-[calc(100dvh-3.5rem)] lg:-m-8">
      
      {/* Hiding the list slides it shut, so the open chat widens smoothly. */}
      <div inert={!!current && !listOpen} className={`${current || openErr ? 'hidden md:flex' : 'flex'} w-full shrink-0 overflow-hidden transition-[width] duration-200 ease-out ${current && !listOpen ? 'md:w-0' : 'md:w-80'}`}>
      <aside className="flex w-full shrink-0 flex-col border-r border-stone-200 bg-surface md:w-80 dark:border-stone-800 dark:bg-stone-900">
        <div className="space-y-2 border-b border-stone-200 px-3 py-2.5 dark:border-stone-800">
          <div className="flex items-center justify-between gap-2">
            <h1 className={titleClass}>Chats</h1>
            <span className="flex-1" />
            <Tabs value={view} onChange={setView} items={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread' }]} />
            {notifPerm === 'default' && <IconButton label="Enable desktop alerts" onClick={() => Notification.requestPermission().then(setNotifPerm)}><Bell /></IconButton>}
          </div>
          {/* Search and the Page filter share one row. */}
          <div className="flex gap-2">
            <SearchBox className="min-w-0 flex-1" label="Search name or PSID" hint="Search" value={search} onChange={setSearch} />
            <PagePicker className="w-36 shrink-0" align="right" pages={pageOptions} value={pageId} onChange={setPageId} />
          </div>
        </div>
        <div ref={rows} className="relative flex-1 overflow-y-auto" onScroll={(e) => { const el = e.currentTarget; if (more === 'idle' && el.scrollHeight - el.scrollTop - el.clientHeight < 600) loadMore(); }}>
          {list.error && !list.data ? <Loading error={list.error} retry={list.reload} /> : list.loading && !list.data ? <Spinner /> : !list.data?.items.length && search ? <NoMatch what="chats" term={search} onClear={() => setSearch('')} /> : !list.data?.items.length && view === 'unread' ? <Empty icon={<MessagesSquare className="h-5 w-5" />} title="No unread chats" action={<Button variant="secondary" size="sm" onClick={() => setView('all')}>Show all chats</Button>} />
            : !list.data?.items.length && pageId ? <NoMatch what="chats" onClear={() => setPageId('')} /> : !list.data?.items.length ? <Empty icon={<MessagesSquare className="h-5 w-5" />} title="No chats yet" body="New Messenger chats show up here." /> :
            list.data.items.map((l: any) => (
              <button key={l.id} data-row={l.id} onClick={() => select(l.id)}
                className={`flex w-full gap-3 border-b border-stone-100 px-3 py-3 text-left transition-colors dark:border-stone-800 ${l.id === active ? 'bg-stone-100 dark:bg-stone-800' : 'hover:bg-stone-50 dark:hover:bg-stone-800/50'}`}>
                <Avatar name={l.name || '?'} src={l.profile_pic_url} blur={l.photo_mode === 'blur'} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2"><p className={`truncate text-sm ${l.unread_count ? 'font-semibold' : 'font-medium'}`}>{l.name || 'Messenger user'}</p><span className="muted shrink-0 font-mono text-[11px] tabular-nums">{ago(l.last_message_at)}</span></div>
                  <p className="muted truncate text-xs">{l.last_message_preview}</p>
                  <p className="muted mt-0.5 flex items-center gap-1 truncate text-[11px]"><Building2 className="h-3 w-3 shrink-0" />{l.page_name}</p>
                </div>
                {l.unread_count > 0 && <span key={l.unread_count} title={`${l.unread_count} unread`} aria-label={`${l.unread_count} unread`} className="anim-badge mt-1 grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-rose-600 px-1.5 text-[11px] font-semibold tabular-nums text-white">{l.unread_count > 99 ? '99+' : l.unread_count}</span>}
              </button>
            ))}
          {hasMore && (
            <button onClick={loadMore} disabled={more === 'loading'} className="link w-full justify-center px-3 py-4">
              {more === 'loading' ? 'Loading more…' : more === 'failed' ? 'Could not load more. Try again' : `Showing ${fmt(items.length)} of ${fmt(list.data.total)}. Load more`}
            </button>
          )}
        </div>
      </aside>
      </div>
      {current ? <Thread key={current.id} lead={current} onChanged={() => refreshLead(current.id).catch(() => {})} onBack={closeChat} listOpen={listOpen} onToggleList={toggleList} /> : openErr ? <div className="min-w-0 flex-1"><span className="block p-2 md:hidden"><IconButton label="Back to chats" onClick={closeChat}><ArrowLeft /></IconButton></span><Loading error={openErr} retry={openMissing} /></div> : (
        <div className="hidden flex-1 items-center justify-center md:flex"><Empty icon={<MessagesSquare className="h-5 w-5" />} title="Pick a chat" /></div>
      )}
    </div>
  );
}

const ACCEPT_PHOTOS = 'image/jpeg,image/png,image/webp,image/gif';
const ACCEPT_DOCS = 'application/pdf';
const ACCEPT_VIDEOS = 'video/mp4,video/quicktime';
const ACCEPT_ALL = `${ACCEPT_PHOTOS},${ACCEPT_VIDEOS},${ACCEPT_DOCS}`;
/** Messenger takes attachments up to 25 MB. Photos and PDFs keep the smaller 5 MB cap. */
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** One row of the composer's attach menu: a small colored icon tile, a label and a hint. */
/** Photos or PDFs that can wait in the composer at once. */
const MAX_FILES = 10;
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

/** Press and hold on a touch screen, as in the Messenger app, to react or reply. */
function longPress(fn: () => void) {
  let t: ReturnType<typeof setTimeout> | undefined;
  const clear = () => { if (t) clearTimeout(t); t = undefined; };
  return {
    onTouchStart: () => { clear(); t = setTimeout(() => { t = undefined; navigator.vibrate?.(10); fn(); }, 450); },
    onTouchEnd: clear, onTouchMove: clear, onTouchCancel: clear,
    onContextMenu: (e: React.MouseEvent) => { if (matchMedia('(hover: none)').matches) e.preventDefault(); },
  };
}

/** One quoted line for a reply: the text, or what kind of attachment it was. */
const quoteText = (m: { body?: string; kind?: string } | null | undefined) => (m?.body || (m?.kind === 'attachment' ? 'Attachment' : '')).slice(0, 140);

function Thread({ lead, onChanged, onBack, listOpen, onToggleList }: { lead: any; onChanged: () => void; onBack: () => void; listOpen: boolean; onToggleList: () => void }) {
  const { can, isAdmin } = useAuth();
  const msgs = useApi<any>(`/api/leads/${lead.id}/messages`);
  const canned = useApi<any[]>('/api/canned-replies');
  const [text, setText] = useDraft(`reply:${lead.id}`);
  const [err, setErr] = useState<string | null>(null);
  const [needsAgent, setNeedsAgent] = useState(false);
  const [sending, setSending] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const [details, setDetails] = useState(localStorage.chatDetails !== '0');
  // Next to the chat there is only room for the details on a wide screen. Below that they slide in over it.
  const wide = useMedia('(width >= 80rem)');
  const [sheet, setSheet] = useState(false);
  const [replyTo, setReplyTo] = useState<any | null>(null);
  const [files, setFiles] = useState<{ id: number; file: File; url: string | null }[]>([]);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [reactFor, setReactFor] = useState<string | null>(null);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);
  // A reply that was left unfinished may be several lines long.
  useEffect(() => { const el = box.current; if (el && text) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } }, [!!msgs.data]);
  const canReply = can('reply_conversations');
  const customer = lead.name || 'Messenger user';
  const emojiRef = useDismiss(emojiOpen, () => setEmojiOpen(false));
  const savedRef = useDismiss(savedOpen, () => { if (savedRef.current?.contains(document.activeElement)) box.current?.focus(); setSavedOpen(false); });
  const attachRef = useDismiss(attachOpen, () => setAttachOpen(false));
  const choose = (accept: string) => {
    setAttachOpen(false);
    const el = fileInput.current;
    if (el) { el.accept = accept; el.click(); }
  };
  // Typing "/" at the start of an empty box lists saved replies, filtered by what follows.
  const slash = /^\/\S*$/.test(text) ? text.slice(1).toLowerCase() : null;
  // Opened by typing, the list keeps up with the keys, so it doesn't animate.
  const typed = useRef(false);
  if (slash !== null) typed.current = true; else if (savedOpen) typed.current = false;
  const savedMatches = (canned.data ?? []).filter((c: any) => !slash || c.title.toLowerCase().includes(slash) || c.body.toLowerCase().includes(slash)).slice(0, 20);
  // The highlighted saved reply: the first match until the arrow keys move it.
  const [slashAt, setSlashAt] = useState(0);
  useEffect(() => setSlashAt(0), [slash]);
  const slashPick = slash === null ? undefined : savedMatches[Math.min(slashAt, savedMatches.length - 1)];
  useEffect(() => { if (slashPick) document.getElementById(`saved-${slashPick.id}`)?.scrollIntoView({ block: 'nearest' }); }, [slashPick?.id]);
  // Opened from the Attach menu, the list itself takes the focus.
  useEffect(() => { if (savedOpen) savedRef.current?.querySelector<HTMLElement>('button')?.focus(); }, [savedOpen]);
  const pickSaved = (c: any) => {
    setText(c.body); setSavedOpen(false);
    requestAnimationFrame(() => { const el = box.current; if (el) { el.focus(); el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; el.setSelectionRange(c.body.length, c.body.length); } });
  };
  const reactRef = useDismiss(!!reactFor, () => setReactFor(null));

  // Messages already there when the chat opens appear at once; ones that arrive later rise in and scroll smoothly.
  const loadedCount = useRef<number | null>(null);
  if (msgs.data && loadedCount.current === null) loadedCount.current = msgs.data.messages.length;
  useEffect(() => {
    const later = loadedCount.current !== null && (msgs.data?.messages.length ?? 0) > loadedCount.current;
    bottom.current?.scrollIntoView({ behavior: later && !calm() ? 'smooth' : 'auto', block: 'end' });
  }, [msgs.data?.messages.length]);
  // Photos load after the list renders; keep the view at the newest message if it was there.
  const stickToBottom = () => {
    const el = bottom.current?.closest('.overflow-y-auto') as HTMLElement | null;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 400) bottom.current?.scrollIntoView();
  };
  const addMessage = (message: any) => msgs.setData((d: any) => d && !d.messages.some((m: any) => m.id === message.id) ? { ...d, messages: [...d.messages, message], window_open: message.direction === 'in' ? true : d.window_open } : d);
  useRealtime('message', ({ lead: l, message }) => { if (l.id === lead.id && message) addMessage(message); });
  useRealtime('reaction', ({ lead: l, reaction }) => {
    if (l.id !== lead.id || !reaction) return;
    msgs.setData((d: any) => d && { ...d, messages: d.messages.map((m: any) => (m.id === reaction.id ? { ...m, ...reaction } : m)) });
  });
  const fileUrls = useRef<string[]>([]);
  useEffect(() => () => fileUrls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const panelOpened = useRef(details);
  if (details) panelOpened.current = true;
  const toggleDetails = () => { localStorage.chatDetails = details ? '0' : '1'; setDetails(!details); };

  /** Add photos, videos, voice messages or PDFs to send. Each one goes out as its own Messenger message, as in the Messenger app. */
  const pickFiles = (list: FileList | File[] | null | undefined) => {
    const picked = [...(list ?? [])];
    if (!picked.length) return;
    const ok: File[] = [];
    for (const f of picked) {
      const big = /^(video|audio)\//.test(f.type);
      if (!/^image\/(png|jpeg|webp|gif)$|^video\/(mp4|quicktime)$|^audio\/wav$|^application\/pdf$/.test(f.type)) { setErr('Send photos (JPEG, PNG, WebP, GIF), videos (MP4, MOV) or PDFs.'); continue; }
      if (f.size > (big ? MAX_VIDEO_BYTES : MAX_FILE_BYTES)) { setErr(big ? 'Videos can be up to 25 MB.' : 'Photos and PDFs can be up to 5 MB.'); continue; }
      ok.push(f);
    }
    if (ok.length === picked.length) setErr(null);
    const room = Math.max(0, MAX_FILES - files.length);
    if (ok.length > room) setErr(`Up to ${MAX_FILES} files at a time.`);
    const added = ok.slice(0, room).map((f, i) => {
      const url = /^(image|video)\//.test(f.type) ? URL.createObjectURL(f) : null;
      if (url) fileUrls.current.push(url);
      return { id: Date.now() + i + Math.random(), file: f, url };
    });
    setFiles((cur) => [...cur, ...added].slice(0, MAX_FILES));
    box.current?.focus();
  };
  const removeFile = (id: number) => setFiles((cur) => cur.filter((f) => f.id !== id));

  // A finished voice message goes out at once. If the chat is past 24 hours it waits in the tray, so the
  // "send as a human agent" step can include it.
  const voice = useVoiceRecorder(async (file) => {
    setErr(null); setSending(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (replyTo) fd.append('reply_to', replyTo.id);
      addMessage(await api.post(`/api/leads/${lead.id}/attachment`, fd));
      setReplyTo(null);
    } catch (e: any) {
      setFiles((cur) => [...cur, { id: Date.now() + Math.random(), file, url: null }]);
      if (e.details?.needs_human_agent) setNeedsAgent(true); else setErr(e.message);
    } finally { setSending(false); }
  }, setErr);

  // Shows "typing…" to the customer, at most once every 5 seconds.
  const typing = () => {
    if (Date.now() - lastTyping.current < 5000) return;
    lastTyping.current = Date.now();
    api.post(`/api/leads/${lead.id}/typing`).catch(() => {});
  };

  const send = async (humanAgent = false, override?: string) => {
    const body = (override ?? text).trim();
    if ((!body && !files.length) || sending) return;
    if (body.length > 2000) { setErr('Max 2,000 characters.'); return; }
    setErr(null); setSending(true);
    try {
      // One message per file, in order. A file that went out leaves the tray, so a retry never sends it twice.
      for (const [n, f] of files.entries()) {
        const fd = new FormData();
        fd.append('file', f.file);
        if (replyTo && n === 0) fd.append('reply_to', replyTo.id);
        if (humanAgent) fd.append('human_agent', 'true');
        addMessage(await api.post(`/api/leads/${lead.id}/attachment`, fd));
        setFiles((cur) => cur.filter((x) => x.id !== f.id));
      }
      if (body) {
        addMessage(await api.post(`/api/leads/${lead.id}/reply`, { text: body, human_agent: humanAgent, ...(replyTo && !files.length ? { reply_to: replyTo.id } : {}) }));
        if (override === undefined) setText('');
      }
      setNeedsAgent(false); setReplyTo(null);
      if (box.current) box.current.style.height = 'auto';
    } catch (e: any) {
      if (e.details?.needs_human_agent) setNeedsAgent(true); else setErr(e.message);
    } finally { setSending(false); }
  };

  const react = async (m: any, emoji: string | null) => {
    setReactFor(null); setPickerFor(null);
    const before = m.page_reaction ?? null;
    msgs.setData((d: any) => d && { ...d, messages: d.messages.map((x: any) => (x.id === m.id ? { ...x, page_reaction: emoji } : x)) });
    try { await api.put(`/api/leads/${lead.id}/messages/${m.id}/reaction`, { emoji }); }
    catch (e: any) {
      setErr(e.message);
      msgs.setData((d: any) => d && { ...d, messages: d.messages.map((x: any) => (x.id === m.id ? { ...x, page_reaction: before } : x)) });
    }
  };

  const insertEmoji = (emoji: string) => {
    const el = box.current;
    const start = el?.selectionStart ?? text.length, end = el?.selectionEnd ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(end);
    setText(next);
    requestAnimationFrame(() => { if (el) { el.focus(); el.setSelectionRange(start + emoji.length, start + emoji.length); } });
  };

  const jumpTo = (id: string) => {
    document.getElementById(`msg-${id}`)?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'center' });
    setFlash(id); setTimeout(() => setFlash(null), 1500);
  };

  const messages: any[] = msgs.data?.messages ?? [];
  // The last message the customer has seen gets their small photo under it, like Messenger's "Seen".
  const lastSeen = [...messages].reverse().find((m) => m.direction === 'out' && m.status === 'read')?.id;
  const pickerMsg = messages.find((m) => m.id === pickerFor);

  return (
    <>
      <section className="anim-fade relative flex min-w-0 flex-1 flex-col bg-stone-50 dark:bg-stone-950"
        onDragOver={(e) => { if (canReply && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
        onDrop={(e) => { if (!canReply) return; e.preventDefault(); setDragging(false); pickFiles(e.dataTransfer.files); }}>
        {dragging && <div className="anim-fade pointer-events-none absolute inset-2 z-40 grid place-items-center rounded-2xl border-2 border-dashed border-brand-500 bg-surface/80 text-sm font-medium text-brand-700 dark:bg-stone-900/80 dark:text-brand-200">Drop photos, videos or PDFs to send</div>}
        <h1 className="sr-only md:hidden">{`Chat with ${customer}`}</h1>
        <header className="flex items-center gap-2.5 border-b border-stone-200 bg-surface px-3 py-2 sm:px-4 dark:border-stone-800 dark:bg-stone-900">
          <span className="md:hidden"><IconButton label="Back to chats" onClick={onBack}><ArrowLeft /></IconButton></span>
          <span className="hidden md:block"><IconButton label={listOpen ? 'Hide chat list' : 'Show chat list'} on={!listOpen} aria-pressed={!listOpen} onClick={onToggleList}><Swap id={listOpen}>{listOpen ? <PanelLeftClose /> : <PanelLeftOpen />}</Swap></IconButton></span>
          <span className="shrink-0 max-[359px]:hidden"><Avatar name={lead.name || '?'} src={lead.profile_pic_url} blur={lead.photo_mode === 'blur'} size={34} /></span>
          <div className="min-w-0 leading-tight"><p className="truncate text-sm font-semibold">{customer}</p><p className="muted flex items-center gap-1 truncate text-xs"><Building2 className="h-3 w-3 shrink-0" />{lead.page_name}</p></div>
          <span className="flex-1" />
          {msgs.data && (
            <span className="flex shrink-0 items-center gap-1 sm:gap-2">
              {msgs.data.window_open
                ? <span title="You can reply freely for 24 hours after their last message"><Badge tone="green"><Clock />Open</Badge></span>
                : <span title="Over 24 hours since their last message"><Badge tone="yellow"><Clock />Closed</Badge></span>}
              {!msgs.data.window_open && can('send_individual') && <Button size="sm" variant="secondary" title="Send an approved template" className="!gap-1.5 !px-2.5" onClick={() => setTplOpen(true)}><Zap className="h-3.5 w-3.5" /><span className="max-sm:sr-only">Template</span></Button>}
            </span>)}
          {wide ? <IconButton label={details ? 'Hide details' : 'Show details'} on={details} aria-pressed={details} onClick={toggleDetails}><PanelRight /></IconButton>
            : <IconButton label="Show details" aria-haspopup="dialog" aria-expanded={sheet} onClick={() => setSheet(true)}><PanelRight /></IconButton>}
        </header>
        <div className="flex-1 overflow-y-auto px-3 py-5 sm:px-8">
          <div className="mx-auto max-w-3xl">
            {!msgs.data ? <Loading error={msgs.loading ? null : msgs.error} retry={msgs.reload} /> : messages.map((m: any, i: number) => {
              const out = m.direction === 'out';
              const prev = messages[i - 1], next = messages[i + 1];
              const newDay = i === 0 || dayOf(prev.created_at) !== dayOf(m.created_at);
              // Messenger groups a run of messages from one side sent close together.
              const near = (a: any, b: any) => a && b && a.direction === b.direction && Math.abs(new Date(a.created_at).getTime() - new Date(b.created_at).getTime()) < 5 * 60 * 1000 && dayOf(a.created_at) === dayOf(b.created_at);
              const joinPrev = !newDay && near(prev, m) && !m.reply_to && !prev.customer_reaction && !prev.page_reaction;
              const joinNext = near(m, next) && !next.reply_to && !m.customer_reaction && !m.page_reaction;
              const emojiOnly = m.kind === 'text' && !m.attachments?.length && isEmojiOnly(m.body);
              const corner = out ? `${joinPrev ? 'rounded-tr-md' : ''} ${joinNext ? 'rounded-br-md' : ''}` : `${joinPrev ? 'rounded-tl-md' : ''} ${joinNext ? 'rounded-bl-md' : ''}`;
              const canAct = canReply && m.has_mid !== false;
              return (
                <div key={m.id} id={`msg-${m.id}`} className={joinPrev ? 'mt-0.5' : 'mt-3'}>
                  {newDay && <div className="my-4 flex justify-center"><span className="rounded-full bg-stone-200/70 px-3 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-400">{dayLabel(m.created_at)}</span></div>}
                  {m.reply_to && (
                    <div className={`flex ${out ? 'justify-end' : 'pl-9'}`}>
                      <button onClick={() => jumpTo(m.reply_to.id)} className="max-w-[70%] text-left">
                        <p className={`muted mb-0.5 flex items-center gap-1 text-[11px] ${out ? 'justify-end' : ''}`}><Reply className="h-3 w-3" />{out ? (m.reply_to.direction === 'out' ? 'Replied to yourself' : `Replied to ${customer}`) : (m.reply_to.direction === 'in' ? 'Replied to themselves' : 'Replied to you')}</p>
                        <p className="-mb-2 truncate rounded-2xl bg-stone-200/80 px-3 pb-3 pt-1.5 text-[13px] text-stone-600 dark:bg-stone-800/80 dark:text-stone-400">{quoteText(m.reply_to)}</p>
                      </button>
                    </div>
                  )}
                  <div className={`group relative flex items-end gap-2 ${out ? 'flex-row-reverse' : ''} ${loadedCount.current !== null && i >= loadedCount.current ? `anim-msg ${out ? 'origin-bottom-right' : 'origin-bottom-left'}` : ''}`}>
                    {!out && <div className="w-7 shrink-0">{!joinNext && <Avatar name={lead.name || '?'} src={lead.profile_pic_url} blur={lead.photo_mode === 'blur'} size={28} />}</div>}
                    <div className={`flex max-w-[75%] flex-col ${out ? 'items-end' : 'items-start'}`}>
                      <div {...(canAct ? longPress(() => setReactFor(m.id)) : {})} className={`transition-shadow duration-300 ${flash === m.id ? 'rounded-2xl ring-4 ring-brand-500/40' : ''}`} title={`${m.sent_by ? `${m.sent_by} · ` : ''}${new Date(m.created_at).toLocaleString()}`}>
                        {emojiOnly ? <p className="px-1 text-5xl leading-tight">{m.body}</p> : m.attachments?.length > 0 && m.attachments.every((x: any) => x.type === 'image' || x.type === 'sticker' || x.type === 'video') ? (
                          <div className={`overflow-hidden rounded-[20px] ${corner}`}><Attachments items={m.attachments} onLoad={stickToBottom} /></div>
                        ) : (
                          <div className={`rounded-[20px] px-3.5 py-2 text-[15px] leading-relaxed ${corner} ${out ? (m.kind === 'template' ? 'border border-emerald-300 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10' : 'bg-brand-600 text-white dark:text-stone-950') : 'bg-surface shadow-sm dark:bg-stone-800'}`}>
                            {m.kind === 'template' && <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"><Zap className="h-3 w-3" />Template</p>}
                            {m.attachments?.length > 0 ? <Attachments items={m.attachments} onLoad={stickToBottom} /> : <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                          </div>
                        )}
                      </div>
                      <ReactionBadges customer={m.customer_reaction} page={m.page_reaction} customerName={customer} align={out ? 'right' : 'left'} onRemoveMine={canReply ? () => react(m, null) : undefined} />
                      {(!joinNext || m.status === 'failed') && (
                        <p className={`muted mt-1 flex items-center gap-1 px-1 text-[11px] ${out ? 'justify-end' : ''}`}>
                          {m.sent_by && <span className="truncate">{m.sent_by} ·</span>}{m.tag && <span>{m.tag.replace(/_/g, ' ').toLowerCase()} ·</span>}{timeOf(m.created_at)}{out && m.id !== lastSeen && <StatusIcon status={m.status} />}
                        </p>
                      )}
                      {m.id === lastSeen && <span className="mt-0.5 flex items-center gap-1 px-1" title={`Seen by ${customer}`}><Avatar name={lead.name || '?'} src={lead.profile_pic_url} blur={lead.photo_mode === 'blur'} size={14} /><span className="sr-only">Seen</span></span>}
                    </div>
                    {canAct && (
                      <div className={`relative flex shrink-0 items-center gap-0.5 self-center transition-opacity ${reactFor === m.id ? 'opacity-100' : 'opacity-0 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden'}`}>
                        <button onPointerDown={(e) => reactFor === m.id && e.stopPropagation()} onClick={() => setReactFor(reactFor === m.id ? null : m.id)} title="React" aria-label="React" aria-expanded={reactFor === m.id} className="grid h-8 w-8 place-items-center rounded-full text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-800"><Smile className="h-4 w-4" /></button>
                        <button onClick={() => { setReplyTo(m); box.current?.focus(); }} title="Reply" aria-label="Reply" className="grid h-8 w-8 place-items-center rounded-full text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-800"><Reply className="h-4 w-4" /></button>
                        {m.body && !m.attachments?.length && <button onClick={() => navigator.clipboard?.writeText(m.body)} title="Copy text" aria-label="Copy text" className="hidden h-8 w-8 place-items-center rounded-full text-stone-500 hover:bg-stone-200 sm:grid dark:hover:bg-stone-800"><Copy className="h-4 w-4" /></button>}
                      </div>
                    )}
                    <Pop open={reactFor === m.id} ref={reactFor === m.id ? reactRef : undefined} className={`absolute top-0 ${out ? 'right-0 origin-bottom-right' : 'left-9 origin-bottom-left'}`}><ReactionBar current={m.page_reaction} align={out ? 'right' : 'left'} onPick={(e) => react(m, e)} onMore={() => { setReactFor(null); setPickerFor(m.id); }} /></Pop>
                  </div>
                </div>
              );
            })}
            <div ref={bottom} />
          </div>
        </div>
        {canReply && msgs.data?.page_active === false && (
          <div className="px-3 pb-3 pt-1 sm:px-8">
            <Notice tone="yellow" className="mx-auto max-w-3xl" icon={<Unplug />} actions={can('connect_pages') && <ButtonLink size="sm" to="/pages">Go to Pages</ButtonLink>}>
              {can('connect_pages') ? 'This Page is disconnected. Reconnect it to reply.' : 'This Page is disconnected. Ask your admin to reconnect it.'}
            </Notice>
          </div>
        )}
        {/* No reply box until the chat is on screen: nobody should answer messages they can't see. */}
        {canReply && msgs.data && msgs.data.page_active !== false && (
          <div className="px-3 pb-3 pt-1 sm:px-8">
            <div className="relative mx-auto max-w-3xl">
              {needsAgent && (
                <Notice tone="yellow" className="mb-2" icon={<Clock />} actions={<><Button size="sm" onClick={() => send(true)} loading={sending}>Send</Button>{can('send_individual') && <Button size="sm" variant="secondary" onClick={() => { setNeedsAgent(false); setTplOpen(true); }}><Zap className="h-3.5 w-3.5" />Template</Button>}<Button size="sm" variant="ghost" onClick={() => setNeedsAgent(false)}>Cancel</Button></>}>Over 24h. Send as a human agent? Only for replies you typed.</Notice>
              )}
              <ErrorNote error={err} />
              {replyTo && <ReplyingTo who={replyTo.direction === 'out' ? 'yourself' : customer} body={quoteText(replyTo)} onCancel={() => setReplyTo(null)} />}
              {files.length > 0 && (
                <div className="mb-2 flex gap-2 overflow-x-auto pb-1 pr-1 pt-2" aria-label="Files to send">
                  {files.map((f) => (
                    <div key={f.id} className="anim-badge relative shrink-0" title={f.file.name}>
                      {f.url && f.file.type.startsWith('video/') ? <span className="relative block h-14 w-14 overflow-hidden rounded-xl bg-stone-900"><video src={f.url} muted preload="metadata" className="h-full w-full object-cover" /><Play className="absolute inset-0 m-auto h-5 w-5 fill-white text-white drop-shadow" /></span>
                        : f.file.type.startsWith('audio/') ? <span className="flex h-14 w-14 flex-col items-center justify-center rounded-xl bg-brand-50 text-[10px] font-semibold text-brand-700 dark:bg-brand-500/10 dark:text-brand-200"><Mic className="mb-0.5 h-5 w-5" />Voice</span>
                        : f.url ? <img src={f.url} alt="Photo to send" className="h-14 w-14 rounded-xl object-cover" />
                        : <span className="flex h-14 w-14 flex-col items-center justify-center rounded-xl bg-stone-100 text-[10px] font-semibold text-stone-500 dark:bg-stone-800"><FileText className="mb-0.5 h-5 w-5" />PDF</span>}
                      <button onClick={() => removeFile(f.id)} title="Remove" aria-label="Remove file" className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-stone-900 text-white shadow ring-2 ring-white hover:bg-stone-700 dark:bg-stone-200 dark:text-stone-900 dark:ring-stone-900"><X className="h-3 w-3" /></button>
                    </div>
                  ))}
                  {files.length < MAX_FILES && <button onClick={() => fileInput.current?.click()} title="Add more" aria-label="Add more files" className="grid h-14 w-14 shrink-0 place-items-center rounded-xl border-2 border-dashed border-stone-300 text-stone-400 hover:border-brand-500 hover:text-brand-600 dark:border-stone-700"><ImagePlus className="h-5 w-5" /></button>}
                </div>
              )}
              <Pop open={attachOpen} ref={attachRef} role="menu" aria-label="Attach" className={`${menuPanel} absolute bottom-full left-0 z-30 mb-2 w-56 origin-bottom-left p-1.5`}>
                  <MenuButton icon={<ImageIcon />} label="Photos" hint="JPEG, PNG, WebP, GIF" onClick={() => choose(ACCEPT_PHOTOS)} />
                  <MenuButton icon={<Film />} label="Video" hint="MP4 or MOV, up to 25 MB" onClick={() => choose(ACCEPT_VIDEOS)} />
                  <MenuButton icon={<FileText />} label="Document" hint="PDF" onClick={() => choose(ACCEPT_DOCS)} />
                  <MenuLine />
                  <MenuButton icon={<MessageSquareText />} label="Saved replies" hint="or type / in the box" onClick={() => { setAttachOpen(false); setSavedOpen(true); }} />
              </Pop>
              <Pop open={savedOpen || slash !== null} still={typed.current} ref={savedRef} className={`${menuPanel} absolute bottom-full left-0 z-30 mb-2 w-full max-w-sm origin-bottom-left overflow-hidden`}>
                  <div className="flex items-center justify-between px-3 pb-1 pt-2.5"><p className="text-xs font-medium text-stone-500">Saved replies{slash ? ` matching “${slash}”` : ''}</p><span className="muted text-[11px]">Type / in the box</span></div>
                  <div id="saved-replies" role="listbox" aria-label="Saved replies" className="max-h-64 overflow-y-auto px-1.5 pb-1.5">
                    {savedMatches.map((c) => (
                      <button key={c.id} id={`saved-${c.id}`} role="option" aria-selected={c === slashPick} onClick={() => pickSaved(c)}
                        className={`block w-full rounded-lg px-2.5 py-2 text-left hover:bg-stone-100 dark:hover:bg-stone-800 ${c === slashPick ? 'bg-stone-100 dark:bg-stone-800' : ''}`}>
                        <span className="block truncate text-sm font-medium">{c.title}</span><span className="muted block truncate text-xs">{c.body}</span>
                      </button>
                    ))}
                    {!savedMatches.length && <p className="muted px-2.5 py-3 text-sm">{(canned.data ?? []).length ? 'No saved reply matches.' : 'No saved replies yet.'}</p>}
                  </div>
                  <button onClick={() => { setSavedOpen(false); setManageOpen(true); }} className="flex w-full items-center gap-2 border-t border-stone-200 px-4 py-2.5 text-sm font-medium text-brand-700 hover:bg-stone-50 dark:border-stone-800 dark:text-brand-200 dark:hover:bg-stone-800"><BookmarkPlus className="h-4 w-4" />Add or edit saved replies</button>
              </Pop>
              <Pop open={emojiOpen} ref={emojiRef} className="absolute bottom-full left-0 z-30 origin-bottom-left mb-2 max-w-full overflow-hidden rounded-xl shadow-lg"><EmojiPicker onPick={insertEmoji} width={Math.min(340, window.innerWidth - 24)} /></Pop>
              <div className="flex items-end gap-0.5 rounded-[22px] border border-stone-200/70 bg-surface p-1 shadow-sm transition-[border-color,box-shadow] focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20 dark:border-stone-800 dark:bg-stone-900">
                {voice.recording ? (<>
                  <button onClick={voice.cancel} title="Delete recording" aria-label="Delete recording" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"><Trash2 className="h-[18px] w-[18px]" /></button>
                  <div key={voice.state} className="anim-fade flex min-h-9 min-w-0 flex-1 items-center gap-2.5 px-1" role="status" aria-live="polite" aria-label={voice.state === 'paused' ? 'Recording paused' : 'Recording a voice message'}>
                    {voice.state === 'recording' ? (<>
                      <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-rose-500 motion-reduce:animate-none" />
                      <span className="w-9 shrink-0 text-sm font-medium tabular-nums">{clock(voice.seconds)}</span>
                      <LiveWaveform levels={voice.levels} />
                    </>) : <VoicePreview url={voice.preview} levels={voice.levels} seconds={voice.seconds} />}
                  </div>
                  {voice.state === 'recording'
                    ? <button onClick={voice.pause} title={`Pause to listen back (up to ${MAX_VOICE_SECONDS / 60} min)`} aria-label="Pause recording" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"><Pause className="h-[18px] w-[18px] fill-current" /></button>
                    : <button onClick={voice.resume} title="Keep recording" aria-label="Resume recording" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"><Mic className="h-[18px] w-[18px]" /></button>}
                  <button onClick={voice.stopAndSend} title="Send voice message" aria-label="Send voice message" className="anim-badge grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 text-white transition-colors hover:bg-brand-700 dark:text-stone-950"><Send className="h-[18px] w-[18px]" /></button>
                </>) : (<>
                <button onPointerDown={(e) => attachOpen && e.stopPropagation()} onClick={() => setAttachOpen((o) => !o)} title="Attach" aria-label="Attach" aria-haspopup="menu" aria-expanded={attachOpen}
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors hover:bg-stone-200/70 dark:hover:bg-stone-800 ${attachOpen ? 'bg-stone-200/70 text-brand-600 dark:bg-stone-800' : 'text-stone-500 hover:text-brand-600'}`}><Paperclip className="h-[18px] w-[18px]" /></button>
                <input ref={fileInput} type="file" accept={ACCEPT_ALL} className="hidden" multiple onChange={(e) => { pickFiles(e.target.files); e.target.value = ''; e.target.accept = ACCEPT_ALL; }} />
                <button onPointerDown={(e) => emojiOpen && e.stopPropagation()} onClick={() => setEmojiOpen((o) => !o)} title="Emoji" aria-label="Emoji" aria-expanded={emojiOpen} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-stone-200/70 hover:text-brand-600 dark:hover:bg-stone-800"><Smile className="h-[18px] w-[18px]" /></button>
                <textarea ref={box} className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-[15px] leading-6 outline-none" rows={1} placeholder="Aa" aria-label="Message" aria-controls={slash !== null ? 'saved-replies' : undefined} aria-activedescendant={slashPick ? `saved-${slashPick.id}` : undefined} maxLength={2000} value={text}
                  onChange={(e) => { setText(e.target.value); if (e.target.value && !e.target.value.startsWith('/')) typing(); e.currentTarget.style.height = 'auto'; e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`; }}
                  onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); pickFiles(e.clipboardData.files); } }}
                  onKeyDown={(e) => {
                    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
                    if (step && slashPick) { e.preventDefault(); setSlashAt((savedMatches.indexOf(slashPick) + step + savedMatches.length) % savedMatches.length); }
                    // A slash that matches nothing is a mistyped search, not a message for the customer.
                    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (slashPick) pickSaved(slashPick); else if (slash === null) send(); } if (e.key === 'Escape' && slash !== null) setText(''); if (e.key === 'Escape' && replyTo) setReplyTo(null); }} />
                {!text.trim() && !files.length && <button onClick={voice.start} disabled={sending} title="Record a voice message" aria-label="Record a voice message" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-stone-200/70 hover:text-brand-600 disabled:opacity-40 dark:hover:bg-stone-800"><Mic className="h-[18px] w-[18px]" /></button>}
                {text.trim() || files.length
                  ? <button key="send" onClick={() => send()} disabled={sending} title="Send" aria-label="Send" className="anim-badge grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 text-white transition-colors hover:bg-brand-700 disabled:opacity-40 dark:text-stone-950"><Send className="h-[18px] w-[18px]" /></button>
                  : <button key="like" onClick={() => send(false, '👍')} disabled={sending} title="Send a like" aria-label="Send a like" className="anim-badge grid h-9 w-9 shrink-0 place-items-center rounded-full text-brand-600 transition-colors hover:bg-stone-100 disabled:opacity-40 dark:hover:bg-stone-800"><ThumbsUp className="h-5 w-5 fill-current" /></button>}
                </>)}
              </div>
            </div>
          </div>
        )}
      </section>
      {/* The details panel slides open and shut; once opened it stays mounted so closing can animate. */}
      {wide && (details || panelOpened.current) && (
        <div inert={!details} className={`shrink-0 overflow-hidden transition-[width] duration-200 ease-out ${details ? 'w-72' : 'w-0'}`}>
          <LeadPanel lead={lead} isAdmin={isAdmin} onChanged={onChanged} />
        </div>
      )}
      <SideDrawer open={sheet && !wide} onClose={() => setSheet(false)} label={`Details for ${customer}`} side="right">
        <LeadPanel lead={lead} isAdmin={isAdmin} onChanged={onChanged} onClose={() => setSheet(false)} />
      </SideDrawer>
      <CannedManager replies={canned.data ?? []} onSaved={canned.reload} open={manageOpen} onClose={() => setManageOpen(false)} />
      <SendTemplateModal open={tplOpen} onClose={() => setTplOpen(false)} lead={lead} />
      <Modal open={!!pickerMsg} onClose={() => setPickerFor(null)} title="Pick a reaction">
        {pickerMsg && <div className="flex justify-center"><EmojiPicker onPick={(e) => react(pickerMsg, e)} width="100%" height={420} /></div>}
      </Modal>
    </>
  );
}

function CannedManager({ replies, onSaved, open, onClose }: { replies: any[]; onSaved: () => void; open: boolean; onClose: () => void }) {
  const setOpen = (v: boolean) => { if (!v) onClose(); };
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const rows = useListMotion<HTMLUListElement>(replies.map((c) => c.id));
  const remove = async (c: any) => {
    if (!(await ask({ title: 'Delete this saved reply?', body: `“${c.title}” will be deleted.`, action: 'Delete', danger: true }))) return;
    try { await api.del(`/api/canned-replies/${c.id}`); onSaved(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <>
      <Modal open={open} onClose={() => setOpen(false)} title="Saved replies">
        <div className="space-y-3">
          {replies.length > 0 && (
            <ul ref={rows} className="divide-y divide-stone-100 rounded-lg border border-stone-200 text-sm dark:divide-stone-800 dark:border-stone-700">
              {replies.map((c) => <li key={c.id} data-row={c.id} className="flex items-center justify-between gap-3 px-3 py-2"><span className="min-w-0 truncate"><b>{c.title}</b> <span className="muted">{c.body}</span></span>
                <IconButton label={`Delete ${c.title}`} danger onClick={() => remove(c)}><Trash2 /></IconButton></li>)}
            </ul>
          )}
          <input className="input" aria-label="Title" placeholder="Title, e.g. Opening hours" value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea className="input" rows={4} aria-label="Reply text" placeholder="Reply text" value={body} onChange={(e) => setBody(e.target.value)} />
          <ErrorNote error={err} />
        </div>
        <ModalFooter><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={async () => { setErr(null); try { await api.post('/api/canned-replies', { title, body }); setTitle(''); setBody(''); onSaved(); } catch (e: any) { setErr(e.message); } }} disabled={!title || !body}><BookmarkPlus className="h-4 w-4" />Save</Button></ModalFooter>
      </Modal>
    </>
  );
}

function Detail({ icon, children, title }: { icon: React.ReactNode; children: React.ReactNode; title: string }) {
  return <div className="flex items-center gap-2.5 text-sm" title={title}><span className="text-stone-400 [&_svg]:h-4 [&_svg]:w-4">{icon}</span><span className="min-w-0 truncate">{children}</span></div>;
}

function LeadPanel({ lead, isAdmin, onChanged, onClose }: { lead: any; isAdmin: boolean; onChanged: () => void; onClose?: () => void }) {
  const { can } = useAuth();
  const labels = useApi<any[]>('/api/labels');
  const team = useApi<any>(isAdmin ? '/api/team/employees' : null);
  const assignable = useApi<any[]>(!isAdmin && can('assign_leads') ? '/api/leads/assignable-employees' : null);
  // Admins can assign anyone (which also grants the Page); employees only people who already have this Page.
  const candidates: any[] = isAdmin ? (team.data?.employees ?? []).filter((e: any) => e.status === 'active') : (assignable.data ?? []).filter((e: any) => e.page_ids.includes(lead.page_id));
  const [assignErr, setAssignErr] = useState<string | null>(null);
  const [sel, setSel] = useState<string[]>(lead.labels.map((l: any) => l.id));
  const [notes, setNotes] = useDraft(`note:${lead.id}`, lead.notes ?? '');
  const [noteErr, setNoteErr] = useState<string | null>(null);
  const unsaved = notes !== (lead.notes ?? '');
  const [saved, setSaved] = useState(false);
  const [labelErr, setLabelErr] = useState<string | null>(null);
  // Labels can change outside this panel, such as when the customer writes STOP.
  const labelKey = lead.labels.map((l: any) => l.id).join();
  useEffect(() => {
    const ids = labelKey ? labelKey.split(',') : [];
    setSel(ids);
    if (labels.data && ids.some((id: string) => !labels.data!.some((l) => l.id === id))) labels.reload();
  }, [labelKey]);
  const optedOut = !!lead.opted_out_at || lead.labels.some((l: any) => l.name.toLowerCase() === 'opted out');
  const toggle = async (id: string) => {
    const next = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
    setSel(next); setLabelErr(null);
    try { await api.put(`/api/leads/${lead.id}/labels`, { label_ids: next }); onChanged(); }
    catch (e: any) { setSel(sel); setLabelErr(e.message); }
  };
  const assignees: string[] = useMemo(() => (lead.assignees ?? []).map((a: any) => a.id), [lead]);
  const assign = async (id: string) => {
    setAssignErr(null);
    const next = assignees.includes(id) ? assignees.filter((x) => x !== id) : [...assignees, id];
    try { await api.put(`/api/leads/${lead.id}/assignees`, { user_ids: next }); onChanged(); } catch (x: any) { setAssignErr(x.message); }
  };
  return (
    <aside className="relative h-full w-72 shrink-0 overflow-y-auto border-l border-stone-200 bg-surface p-5 max-xl:w-80 max-xl:max-w-full dark:border-stone-800 dark:bg-stone-900">
      {onClose && <span className="absolute right-3 top-3"><IconButton label="Close details" onClick={onClose}><X /></IconButton></span>}
      <div className="text-center">
        <div className="flex justify-center"><Avatar name={lead.name || '?'} src={lead.profile_pic_url} blur={lead.photo_mode === 'blur'} size={64} /></div>
        <p className="mt-3 font-semibold">{lead.name || 'Messenger user'}</p>
        {lead.name_masked && <p className="muted text-xs">Name hidden</p>}
      </div>
      {optedOut && <Notice tone="yellow" className="mt-4">Opted out. Campaigns skip this customer{lead.opted_out_at ? ' until they write START' : ''}.</Notice>}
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
          return <LabelToggle key={l.id} color={l.color} on={on} disabled={!can('manage_labels')} onClick={() => toggle(l.id)}>{l.name}</LabelToggle>;
        })}
        {!labels.data?.length && <p className="muted text-xs">{labels.error ? 'Could not load labels.' : labels.data ? 'None yet' : 'Loading…'}</p>}
      </div>
      {labelErr && <div className="mt-2"><ErrorNote error={labelErr} /></div>}
      {'notes' in lead && (
        <>
          <p className="mb-1.5 mt-6 flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-400"><StickyNote className="h-3.5 w-3.5" />Notes</p>
          <textarea className="input" rows={4} aria-label="Notes" value={notes} disabled={!can('add_notes')} onChange={(e) => { setNotes(e.target.value); setSaved(false); }} placeholder="Only your team sees this" />
          {can('add_notes') && <Button size="sm" variant="secondary" className="mt-2" onClick={async () => { setNoteErr(null); try { await api.put(`/api/leads/${lead.id}/notes`, { notes }); sessionStorage.removeItem(`draft:note:${lead.id}`); setSaved(true); onChanged(); } catch (e: any) { setNoteErr(e.message); } }}><Swap id={saved}>{saved ? <><Check className="h-3.5 w-3.5" />Saved</> : 'Save'}</Swap></Button>}
          {unsaved && !saved && <span className="muted ml-2 text-xs">Not saved yet</span>}
          <ErrorNote error={noteErr} />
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
                  <Avatar name={e.name || e.email} src={e.avatar} size={24} /><span className="min-w-0 flex-1 truncate">{e.name || e.email}</span>{on ? <Check className="anim-badge h-4 w-4" /> : null}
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
        <Select aria-label="Template" value={tid} onChange={(e) => { setTid(e.target.value); const x = options.find((o) => o.id === e.target.value); setVals(x ? startingValues(x, lead.name && !lead.name_masked ? lead.name : '{name}') : []); }}>
          <option value="">Choose a template…</option>{options.map((o) => <option key={o.id} value={o.id}>{templateTitle(o)}{o.variant ? `, message ${o.variant}` : ''}{o.language.startsWith('en') ? '' : ` (${o.language})`}</option>)}
        </Select>
        {!options.length && <p className="muted text-sm">No approved templates for this Page yet.</p>}
        {t && <>
          {Array.from({ length: t.variables_count }, (_, i) => i).filter((i) => !t.variable_tags?.[i]).map((i) => <input key={i} className="input" placeholder={exampleHint(t, i)} aria-label={`Value for {{${i + 1}}}`} value={vals[i] ?? ''} onChange={(e) => { const v = [...vals]; v[i] = e.target.value; setVals(v); }} />)}
          <MessageBubble page={lead.page_name} picture={lead.page_picture_url}>{renderTemplate(t.body_text, vals.map(showTags))}</MessageBubble>
        </>}
        <ErrorNote error={err} />
      </div>
      <ModalFooter><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={send} disabled={!t || vals.some((v) => !v.trim())} loading={sending}><Send className="h-4 w-4" />Send</Button></ModalFooter>
    </Modal>
  );
}

/** Photos and stickers inline; videos, voice messages and files as links. Meta's links expire, so a broken image becomes a short note. */
function Attachments({ items, onLoad }: { items: { type: string; url: string; name?: string }[]; onLoad?: () => void }) {
  const [broken, setBroken] = useState<Record<number, boolean>>({});
  const names: Record<string, string> = { video: 'Video', audio: 'Voice message', file: 'File' };
  return (
    <div className="space-y-2">
      {items.map((a, i) => (a.type === 'image' || a.type === 'sticker') && !broken[i]
        ? <a key={i} href={a.url} target="_blank" rel="noreferrer"><img src={a.url} alt={a.type === 'sticker' ? 'Sticker' : 'Photo from customer'} loading="lazy" referrerPolicy="no-referrer"
            onLoad={onLoad} onError={() => setBroken((b) => ({ ...b, [i]: true }))} className={`${a.type === 'sticker' ? 'max-h-24' : 'max-h-64'} max-w-full rounded-lg`} /></a>
        : a.type === 'video' && !broken[i]
          ? <video key={i} src={a.url} controls preload="metadata" playsInline onLoadedMetadata={onLoad} onError={() => setBroken((b) => ({ ...b, [i]: true }))} className="max-h-72 max-w-full rounded-lg bg-stone-900" />
        : a.type === 'audio' && !broken[i]
          ? <audio key={i} src={a.url} controls preload="metadata" onError={() => setBroken((b) => ({ ...b, [i]: true }))} className="h-10 w-64 max-w-full" />
        : <a key={i} href={a.url} target="_blank" rel="noreferrer" className="block font-medium text-brand-600 underline">{broken[i] ? `${a.type === 'sticker' ? 'Sticker' : a.type === 'video' ? 'Video' : a.type === 'audio' ? 'Voice message' : 'Photo'} no longer available` : a.name ? a.name : `Open ${names[a.type] ?? 'attachment'}`}</a>)}
    </div>
  );
}
