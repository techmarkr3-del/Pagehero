import { useEffect, useState, type ReactNode } from 'react';
import { Activity, Armchair, BadgeCheck, Ban, Bookmark, Building2, Check, ChevronDown, Clock, Contact, Download, Eye, EyeOff, FileText, Gauge, Hash, Hourglass,
  Image as ImageIcon, LayoutDashboard, Link2, LogOut, Mail, Megaphone, MessagesSquare, Pause, Phone, Play, Plug, Plus, Send, ShieldCheck, SlidersHorizontal,
  StickyNote, Tags, Trash2, UserPlus, UserRound, Users, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { Avatar, Button, Card, InviteLinkModal, type InviteLink, Empty, ErrorNote, Field, Modal, PageHeader, Loading, Spinner, StatusBadge } from '../../components/ui';
import { ago, fmt } from '../../lib/format';

export function Employees() {
  const { data, error, reload } = useApi<any>('/api/team/employees');
  const cat = useApi<any>('/api/team/permissions');
  const pages = useApi<any[]>('/api/pages');
  const templates = useTemplates();
  const [invite, setInvite] = useState(false);
  const [edit, setEdit] = useState<any>(null);
  const [remove, setRemove] = useState<any>(null);
  const [link, setLink] = useState<InviteLink | null>(null);
  if (!data || !cat.data) return <Loading error={error || cat.error} retry={() => { reload(); cat.reload(); }} />;
  const full = data.seats_used >= data.seat_limit;
  const pageName = (id: string) => pages.data?.find((p) => p.id === id)?.name ?? 'Page';
  const act = async (url: string, body?: any) => { try { await api.post(url, body); reload(); } catch (e: any) { alert(e.message); } };
  const getLink = async (email: string, url: string, body?: any) => {
    try { const r: any = await api.post(url, body); setLink({ email, url: r.invite_url, emailSent: r.email_sent }); reload(); } catch (e: any) { alert(e.message); }
  };
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Employees" subtitle={<span className="inline-flex items-center gap-1.5"><Armchair className="h-4 w-4" />{data.seats_used} / {data.seat_limit} seats</span>}
        actions={<Button onClick={() => setInvite(true)} disabled={full} title={full ? 'Upgrade your plan to add seats' : ''}><UserPlus className="h-4 w-4" />Add employee</Button>} />
      {full && <p className="mb-4 flex items-center gap-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"><Armchair className="h-4 w-4" />All seats used. Upgrade in Billing to add more.</p>}
      <Card pad={false}>
        {!data.employees.length ? <Empty icon={<Users className="h-5 w-5" />} title="No employees yet" action={<Button onClick={() => setInvite(true)} disabled={full}><UserPlus className="h-4 w-4" />Add employee</Button>} /> : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {data.employees.map((e: any) => {
              const role = (e.access && matchTemplate({ permissions: e.permissions, access: e.access, limits: e.limits ?? {}, page_ids: [] }, templates)?.name) || 'Custom';
              return (
                <li key={e.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar name={e.name || e.email} size={36} />
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-medium"><span className="truncate">{e.name || e.email}</span>{e.status !== 'active' && <StatusBadge status={e.status === 'suspended' ? 'deactivated' : e.status} />}</p>
                      <p className="muted truncate text-xs">{e.email}</p>
                    </div>
                  </div>
                  <div className="muted flex flex-wrap items-center gap-x-5 gap-y-1 text-xs [&_svg]:h-3.5 [&_svg]:w-3.5">
                    <span className="flex items-center gap-1.5 font-medium text-stone-700 dark:text-stone-200"><BadgeCheck className="text-brand-600" />{role}</span>
                    <span className="flex items-center gap-1.5" title={e.page_ids.map(pageName).join(', ')}><Building2 />{e.page_ids.length ? (e.page_ids.length === 1 ? pageName(e.page_ids[0]) : `${e.page_ids.length} Pages`) : 'No Pages'}</span>
                    <span className="flex items-center gap-1.5" title="Messages sent in 30 days"><Send />{fmt(e.messages_sent_30d)}</span>
                    <span className="flex items-center gap-1.5" title="Last login"><Clock />{e.last_login_at ? ago(e.last_login_at) : 'Never'}</span>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <Button size="sm" variant="secondary" onClick={() => setEdit(e)}><SlidersHorizontal className="h-3.5 w-3.5" />Access</Button>
                    {e.status === 'invited' && <IconBtn title="Invite link" onClick={() => getLink(e.email, `/api/team/employees/${e.id}/resend`)}><Link2 /></IconBtn>}
                    {e.status === 'active' && <IconBtn title="Sign out everywhere" onClick={() => act(`/api/team/employees/${e.id}/revoke-sessions`)}><LogOut /></IconBtn>}
                    {e.status !== 'invited' && <IconBtn title={e.status === 'active' ? 'Deactivate' : 'Reactivate'} onClick={() => act(`/api/team/employees/${e.id}/status`, { active: e.status !== 'active' })}>{e.status === 'active' ? <Pause /> : <Play />}</IconBtn>}
                    <IconBtn title="Remove" danger onClick={() => setRemove(e)}><Trash2 /></IconBtn>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {data.pending_joins?.length > 0 && (
        <Card className="mt-4" title={<span className="flex items-center gap-2"><Hourglass className="h-4 w-4 text-stone-400" />Waiting to join</span>} pad={false}>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {data.pending_joins.map((j: any) => (
              <li key={j.email} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                <span><b>{j.name || j.email}</b> <span className="muted">{j.email} · {ago(j.created_at)}</span></span>
                <span className="flex gap-0.5">
                  <IconBtn title="Invite link" onClick={() => getLink(j.email, '/api/team/joins/resend', { email: j.email })}><Link2 /></IconBtn>
                  <IconBtn title="Cancel invite" danger onClick={() => act('/api/team/joins/cancel', { email: j.email })}><X /></IconBtn>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <SavedTemplates templates={templates} />
      <InviteModal open={invite} onClose={(r) => { setInvite(false); reload(); if (r) setLink(r); }} pages={pages.data ?? []} cat={cat.data} templates={templates} />
      <InviteLinkModal link={link} onClose={() => setLink(null)} />
      {edit && <EditModal emp={edit} cat={cat.data} pages={pages.data ?? []} templates={templates} onClose={() => { setEdit(null); reload(); }} />}
      {remove && <RemoveModal emp={remove} others={data.employees.filter((x: any) => x.id !== remove.id && x.status === 'active')} onClose={() => { setRemove(null); reload(); }} />}
    </div>
  );
}

function IconBtn({ title, onClick, danger, children }: { title: string; onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick}
      className={`grid h-8 w-8 place-items-center rounded-lg text-stone-500 transition-colors [&_svg]:h-4 [&_svg]:w-4 ${danger ? 'hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10' : 'hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 dark:hover:text-white'}`}>{children}</button>
  );
}

// ───── One editor for inviting and editing, so access is always set in the same place ─────

type Access = {
  customer_name: 'show' | 'mask'; customer_photo: 'show' | 'blur' | 'hide'; show_phone: boolean; show_email: boolean; show_psid: boolean;
  page_name: 'show' | 'mask' | 'hide'; show_page_photo: boolean; show_page_link: boolean;
  lead_scope: 'all' | 'assigned_pages' | 'assigned_leads'; campaign_approval: boolean;
};
type Limits = Partial<Record<'max_campaigns_per_day' | 'max_messages_per_campaign' | 'max_messages_per_day' | 'max_scheduled_campaigns', number | null>>;
type Setup = { permissions: string[]; access: Access; limits: Limits; page_ids: string[] };
type Template = { id: string; name: string; description?: string; builtin: boolean; permissions: string[]; access: Access; limits: Limits };

const LIMIT_KEYS = ['max_campaigns_per_day', 'max_messages_per_campaign', 'max_messages_per_day', 'max_scheduled_campaigns'] as const;
const cleanLimits = (l: Limits): Limits => Object.fromEntries(LIMIT_KEYS.map((k) => [k, l[k] === '' as any || l[k] == null ? null : Number(l[k])]));
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const sameAccess = (a: Access, b: Access) => (Object.keys(b) as (keyof Access)[]).every((k) => a[k] === b[k]);
const sameLimits = (a: Limits, b: Limits) => { const x = cleanLimits(a), y = cleanLimits(b); return LIMIT_KEYS.every((k) => x[k] === y[k]); };

/** The template whose settings match exactly, if any. Pages are never part of a template. */
/** The role picked last if the settings still match it, otherwise your own roles before the built-in ones,
 *  so a saved role with the same settings as a built-in one still shows as chosen. */
function matchTemplate(s: Setup, t: { data?: { builtin: Template[]; saved: Template[] } | null }, picked?: string | null) {
  const same = (x: Template) => sameSet(s.permissions, x.permissions) && sameAccess(s.access, x.access) && sameLimits(s.limits, x.limits ?? {});
  const all = [...(t.data?.saved ?? []), ...(t.data?.builtin ?? [])];
  const p = picked ? all.find((x) => x.id === picked) : undefined;
  return p && same(p) ? p : all.find(same);
}

function useTemplates() {
  const t = useApi<{ builtin: Template[]; saved: Template[] }>('/api/team/templates');
  const all = [...(t.data?.builtin ?? []), ...(t.data?.saved ?? [])];
  return { ...t, all };
}

// What an employee can do is shown as a few short levels, not a list of 25 switches.
// Each level is an exact set of permissions; a mix that matches no level shows as "Custom".
type Level = { id: string; label: string; perms: string[] };
type Area = { id: string; title: string; icon: ReactNode; keys: string[]; levels: Level[] };
const INBOX = ['view_inbox', 'view_conversation_history'];
const RESULTS = ['view_campaign_results', 'view_campaign_recipients'];
const CREATE = [...RESULTS, 'create_campaigns', 'delete_draft_campaigns'];
const SEND = [...CREATE, 'run_campaigns', 'schedule_campaigns', 'cancel_campaigns', 'send_individual', 'view_logs'];
const AREAS: Area[] = [
  { id: 'inbox', title: 'Chats', icon: <MessagesSquare />, keys: [...INBOX, 'reply_conversations', 'add_notes'],
    levels: [{ id: 'off', label: 'Off', perms: [] }, { id: 'read', label: 'Read', perms: INBOX }, { id: 'reply', label: 'Reply', perms: [...INBOX, 'reply_conversations', 'add_notes'] }] },
  { id: 'leads', title: 'Leads', icon: <Contact />, keys: ['view_leads', 'export_leads'],
    levels: [{ id: 'off', label: 'Off', perms: [] }, { id: 'view', label: 'View', perms: ['view_leads'] }, { id: 'export', label: 'Export', perms: ['view_leads', 'export_leads'] }] },
  { id: 'campaigns', title: 'Campaigns', icon: <Megaphone />, keys: SEND,
    levels: [{ id: 'off', label: 'Off', perms: [] }, { id: 'results', label: 'Results', perms: RESULTS },
      { id: 'create', label: 'Draft', perms: CREATE }, { id: 'send', label: 'Send', perms: SEND }] },
];
const EXTRAS: [string, string, ReactNode][] = [
  ['view_dashboard', 'Dashboard', <LayoutDashboard />], ['view_pages', 'Pages list', <Building2 />], ['assign_leads', 'Assign chats', <UserPlus />],
  ['manage_labels', 'Labels', <Tags />], ['manage_templates', 'Templates', <FileText />], ['export_campaign_results', 'Export results', <Download />],
  ['connect_pages', 'Connect Pages', <Plug />], ['view_employee_activity', 'Team activity', <Activity />],
];

function areaLevel(a: Area, s: Setup): string {
  const have = s.permissions.filter((p) => a.keys.includes(p));
  // Campaign rights to send, with approval turned on, behave like "Draft" (you approve).
  if (a.id === 'campaigns' && s.access.campaign_approval && sameSet(have, SEND)) return 'create';
  return a.levels.find((l) => sameSet(have, l.perms))?.id ?? 'custom';
}

// Privacy presets. They change only what is shown, never Pages or permissions.
const PRIVACY: { id: string; label: string; hint: string; icon: ReactNode; access: Partial<Access> }[] = [
  { id: 'all', label: 'Everything', hint: 'Names, photos, phone, email', icon: <Eye />, access: { customer_name: 'show', customer_photo: 'show', show_phone: true, show_email: true, show_psid: true, page_name: 'show', show_page_photo: true, show_page_link: true } },
  { id: 'standard', label: 'No contacts', hint: 'Names and photos only', icon: <UserRound />, access: { customer_name: 'show', customer_photo: 'show', show_phone: false, show_email: false, show_psid: false, page_name: 'show', show_page_photo: true, show_page_link: true } },
  { id: 'private', label: 'Private', hint: 'Names and Pages hidden', icon: <EyeOff />, access: { customer_name: 'mask', customer_photo: 'hide', show_phone: false, show_email: false, show_psid: false, page_name: 'hide', show_page_photo: false, show_page_link: false } },
];
const privacyOf = (x: Access) => PRIVACY.find((p) => (Object.keys(p.access) as (keyof Access)[]).every((k) => p.access[k] === x[k]))?.id ?? 'custom';

const ROLE_HINT: Record<string, string> = { agent: 'Reads and replies', campaigner: 'Chats and campaigns', none: 'Start empty' };
const roleIcon = (t: Template) => t.id === 'agent' ? <MessagesSquare /> : t.id === 'campaigner' ? <Megaphone /> : t.id === 'none' ? <Ban /> : <Bookmark />;

function Segmented<T extends string>({ value, onChange, options, label }: { value: T | 'custom'; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-stone-200 bg-stone-100 p-0.5 dark:border-stone-800 dark:bg-stone-900">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`h-8 whitespace-nowrap rounded-md px-3 text-sm transition-colors ${value === v ? 'bg-white font-medium text-stone-900 shadow-[0_0_0_1px_rgb(28_25_23/0.08)] dark:bg-stone-800 dark:text-white' : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-white'}`}>{l}</button>
      ))}
    </div>
  );
}

/** A choice card: icon, label, one short line. */
function Choice({ on, onClick, icon, label, hint }: { on: boolean; onClick: () => void; icon: ReactNode; label: string; hint?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${on ? 'border-brand-600 bg-brand-50/60 ring-1 ring-brand-600 dark:bg-brand-500/10' : 'border-stone-200 hover:border-stone-300 dark:border-stone-700 dark:hover:border-stone-600'}`}>
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg [&_svg]:h-[18px] [&_svg]:w-[18px] ${on ? 'bg-brand-600 text-white dark:text-stone-950' : 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400'}`}>{icon}</span>
      <span className="min-w-0"><span className="block text-sm font-medium">{label}</span>{hint && <span className="muted block truncate text-xs">{hint}</span>}</span>
    </button>
  );
}

/** A small on/off pill with an icon. */
function Pill({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon?: ReactNode; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors [&_svg]:h-3.5 [&_svg]:w-3.5 ${on ? 'border-brand-600 bg-brand-600 text-white dark:text-stone-950' : 'border-stone-200 text-stone-600 hover:border-stone-300 dark:border-stone-700 dark:text-stone-300'}`}>
      {on ? <Check /> : icon}{children}
    </button>
  );
}

function More({ label, open, onToggle, children }: { label: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div>
      <button type="button" onClick={onToggle} aria-expanded={open} className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline dark:text-brand-200">
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />{label}
      </button>
      {open && <div className="anim-drop mt-3 rounded-xl bg-stone-50 p-4 dark:bg-stone-900/60">{children}</div>}
    </div>
  );
}

function Line({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span className="flex items-center gap-2.5 text-sm font-medium [&_svg]:h-4 [&_svg]:w-4 [&_svg]:text-stone-400">{icon}{title}</span>
      {children}
    </div>
  );
}

/** A role chip. Built-in roles are fixed; your own roles carry a delete button that asks once, inline. */
function RoleChip({ t, on, onPick, onDelete }: { t: Template; on: boolean; onPick: () => void; onDelete?: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (asking) return (
    <span className="anim-drop inline-flex h-9 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 pl-3 pr-1 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
      Delete “{t.name}”?
      <button type="button" disabled={busy} onClick={async () => { setBusy(true); try { await onDelete!(); } finally { setBusy(false); setAsking(false); } }}
        className="ml-1 h-7 rounded-full bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-60">{busy ? 'Deleting…' : 'Delete'}</button>
      <button type="button" onClick={() => setAsking(false)} className="h-7 rounded-full px-2.5 text-xs font-medium hover:bg-rose-100 dark:hover:bg-rose-500/20">Keep</button>
    </span>
  );
  return (
    <span className={`group inline-flex h-9 items-center rounded-full border text-sm transition-colors ${on ? 'border-brand-600 bg-brand-600 text-white dark:text-stone-950' : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:border-stone-600'}`}>
      <button type="button" aria-pressed={on} onClick={onPick} title={t.builtin ? ROLE_HINT[t.id] : 'Your saved role'}
        className={`inline-flex h-full items-center gap-1.5 rounded-full pl-3 [&_svg]:h-4 [&_svg]:w-4 ${onDelete ? 'pr-1.5' : 'pr-3.5'}`}>
        {on ? <Check /> : roleIcon(t)}<span className="font-medium">{t.name}</span>
      </button>
      {onDelete && (
        <button type="button" aria-label={`Delete role ${t.name}`} title="Delete role" onClick={() => setAsking(true)}
          className={`mr-1 grid h-6 w-6 place-items-center rounded-full [&_svg]:h-3.5 [&_svg]:w-3.5 ${on ? 'hover:bg-white/20' : 'text-stone-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10'}`}><X /></button>
      )}
    </span>
  );
}

/** A numbered card for one step of the editor, so the order of decisions is obvious. */
function Step({ n, title, hint, aside, children }: { n: number; title: string; hint: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-stone-200 dark:border-stone-800">
      <header className="flex items-start gap-3 border-b border-stone-100 px-4 py-3 dark:border-stone-800">
        <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-stone-900 text-xs font-semibold text-white dark:bg-white dark:text-stone-900">{n}</span>
        <div className="min-w-0 flex-1"><h3 className="text-sm font-semibold">{title}</h3><p className="muted text-xs">{hint}</p></div>
        {aside}
      </header>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

/** A settings row: what it is and what it means on the left, the control on the right. */
function Row({ icon, title, hint, children }: { icon: ReactNode; title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
      <span className="flex min-w-0 items-center gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400 [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
        <span className="min-w-0"><span className="block text-sm font-medium">{title}</span>{hint && <span className="muted block text-xs">{hint}</span>}</span>
      </span>
      {children}
    </div>
  );
}

const AREA_HINT: Record<string, Record<string, string>> = {
  inbox: { off: 'No access to chats', read: 'Read chats, can’t reply', reply: 'Read and reply to customers', custom: 'Custom mix' },
  leads: { off: 'No access to the leads list', view: 'See the leads list', export: 'See and download leads', custom: 'Custom mix' },
  campaigns: { off: 'No access to campaigns', results: 'See campaign results only', create: 'Make campaigns, you approve them', send: 'Make and send campaigns', custom: 'Custom mix' },
};
const LEVEL_WORD: Record<string, string> = { off: 'Off', read: 'Read', reply: 'Reply', view: 'View', export: 'Export', results: 'Results', create: 'Draft', send: 'Send', custom: 'Custom' };

function AccessEditor({ value, onChange, pages, templates, who }: { value: Setup; onChange: (s: Setup) => void; pages: any[]; cat?: any; templates: ReturnType<typeof useTemplates>; who?: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [moreDo, setMoreDo] = useState(LIMIT_KEYS.some((k) => value.limits[k] != null) || EXTRAS.some(([k]) => value.permissions.includes(k)));
  const [moreSee, setMoreSee] = useState(privacyOf(value.access) === 'custom');
  const current = matchTemplate(value, templates, picked);
  useEffect(() => {
    api.post('/api/team/employees/preview', { permissions: value.permissions, access: value.access }).then((r: any) => setPreview(r.preview)).catch(() => {});
  }, [value.permissions, value.access]);

  const perm = (k: string) => value.permissions.includes(k);
  const setPerm = (k: string, on: boolean) => onChange({ ...value, permissions: on ? [...value.permissions, k] : value.permissions.filter((x) => x !== k) });
  const setA = <K extends keyof Access>(k: K) => (v: Access[K]) => onChange({ ...value, access: { ...value.access, [k]: v } });
  const setLevel = (a: Area, id: string) => {
    const l = a.levels.find((x) => x.id === id)!;
    onChange({ ...value, permissions: [...value.permissions.filter((p) => !a.keys.includes(p)), ...l.perms],
      access: a.id === 'campaigns' ? { ...value.access, campaign_approval: false } : value.access });
  };
  const apply = (t: Template) => {
    setPicked(t.id);
    onChange({ ...value, permissions: [...t.permissions], access: { ...t.access }, limits: { ...(t.limits ?? {}) } });
    setNote(null);
  };
  const remove = async (t: Template) => {
    setErr(null);
    try { await api.del(`/api/team/templates/${t.id}`); if (picked === t.id) setPicked(null); setNote(`Deleted “${t.name}”`); templates.reload(); }
    catch (e: any) { setErr(e.message); }
  };
  const save = async () => {
    if (!naming?.trim()) return;
    setErr(null);
    try {
      const r: any = await api.post('/api/team/templates', { name: naming.trim(), permissions: value.permissions, access: value.access, limits: cleanLimits(value.limits) });
      setPicked(r.id);
      setNote(r.updated ? `Updated “${r.name}”` : `Saved “${r.name}”`);
      setNaming(null); templates.reload();
    } catch (e: any) { setErr(e.message); }
  };
  const campaignsOn = areaLevel(AREAS[2], value) !== 'off';
  const allPages = pages.length > 0 && value.page_ids.length === pages.length;
  const togglePage = (id: string) => onChange({ ...value, page_ids: value.page_ids.includes(id) ? value.page_ids.filter((x) => x !== id) : [...value.page_ids, id] });
  const pageNames = pages.filter((p) => value.page_ids.includes(p.id)).map((p) => p.name);
  const privacy = PRIVACY.find((p) => p.id === privacyOf(value.access));
  const extrasOn = EXTRAS.filter(([k]) => perm(k)).length;
  const saved = templates.data?.saved ?? [];

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="min-w-0 space-y-4">
        {/* Roles come first: one click fills in everything below. */}
        <div>
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <p className="text-sm font-semibold">Start from a role</p>
            <p className="muted text-xs">{current ? <>Using <b className="font-medium text-stone-700 dark:text-stone-200">{current.name}</b></> : 'Custom settings'}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(templates.data?.builtin ?? []).map((t) => <RoleChip key={t.id} t={t} on={current?.id === t.id} onPick={() => apply(t)} />)}
            {saved.length > 0 && <span className="mx-1 h-5 w-px bg-stone-200 dark:bg-stone-700" aria-hidden />}
            {saved.map((t) => <RoleChip key={t.id} t={t} on={current?.id === t.id} onPick={() => apply(t)} onDelete={() => remove(t)} />)}
            {naming === null ? (
              <button type="button" onClick={() => { setNaming(current && !current.builtin ? current.name : ''); setNote(null); }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-stone-300 px-3.5 text-sm font-medium text-stone-600 hover:border-brand-600 hover:text-brand-700 dark:border-stone-600 dark:text-stone-300 dark:hover:text-brand-200">
                <Plus className="h-4 w-4" />Save as role
              </button>
            ) : (
              <span className="anim-drop inline-flex items-center gap-1.5">
                <input className="input h-9 w-48 rounded-full" autoFocus aria-label="Role name" placeholder="Role name, e.g. Support" value={naming} maxLength={60}
                  onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } if (e.key === 'Escape') { e.stopPropagation(); setNaming(null); } }} />
                <Button size="sm" onClick={save} disabled={!naming.trim()}>Save</Button>
                <Button size="sm" variant="ghost" onClick={() => setNaming(null)}>Cancel</Button>
              </span>
            )}
          </div>
          {note && <p className="mt-2 flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"><Check className="h-3.5 w-3.5" />{note}</p>}
          {err && <div className="mt-2"><ErrorNote error={err} /></div>}
        </div>

        <Step n={1} title="Pages" hint="Which Pages they work on" aside={pages.length > 1 && (
          <button type="button" className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-200" onClick={() => onChange({ ...value, page_ids: allPages ? [] : pages.map((p) => p.id) })}>{allPages ? 'Clear all' : 'Select all'}</button>)}>
          {pages.length ? (
            <div className="flex flex-wrap gap-2 pb-1">{pages.map((p) => <Pill key={p.id} on={value.page_ids.includes(p.id)} onClick={() => togglePage(p.id)} icon={<Plus />}>{p.name}</Pill>)}</div>
          ) : <p className="muted text-sm">Connect a Page first.</p>}
          <div className="mt-2 border-t border-stone-100 dark:border-stone-800">
            <Row icon={<MessagesSquare />} title="Which chats" hint={value.access.lead_scope === 'assigned_leads' ? 'Only chats you assign to them' : value.access.lead_scope === 'all' ? 'Every chat on every Page' : 'Every chat on their Pages'}>
              <Segmented label="Which chats" value={value.access.lead_scope} onChange={setA('lead_scope')}
                options={[['assigned_pages', 'Their Pages'], ['assigned_leads', 'Assigned'], ['all', 'All']]} />
            </Row>
          </div>
        </Step>

        <Step n={2} title="What they can do" hint="Pick a level for each area">
          <div className="divide-y divide-stone-100 dark:divide-stone-800">
            {AREAS.map((a) => {
              const lvl = areaLevel(a, value);
              return (
                <Row key={a.id} icon={a.icon} title={a.title} hint={AREA_HINT[a.id][lvl]}>
                  <Segmented label={a.title} value={lvl} onChange={(v) => setLevel(a, v)} options={a.levels.map((l) => [l.id, l.label] as [string, string])} />
                </Row>
              );
            })}
          </div>
          <div className="mt-2 border-t border-stone-100 pt-3 dark:border-stone-800">
            <More label={extrasOn ? `More permissions · ${extrasOn} on` : 'More permissions'} open={moreDo} onToggle={() => setMoreDo(!moreDo)}>
              <div className="flex flex-wrap gap-2">
                {EXTRAS.map(([k, l, icon]) => <Pill key={k} on={perm(k)} onClick={() => setPerm(k, !perm(k))} icon={icon}>{l}</Pill>)}
              </div>
              {campaignsOn && (<>
                <p className="mb-2 mt-5 flex items-center gap-2 text-sm font-medium"><Gauge className="h-4 w-4 text-stone-400" />Sending limits <span className="muted font-normal">· leave empty for no limit</span></p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {([['max_campaigns_per_day', 'Campaigns / day'], ['max_messages_per_campaign', 'Per campaign'], ['max_messages_per_day', 'Messages / day'], ['max_scheduled_campaigns', 'Scheduled']] as const).map(([k, l]) => (
                    <Field key={k} label={l}><input className="input" type="number" min={0} placeholder="∞" value={value.limits[k] ?? ''}
                      onChange={(e) => onChange({ ...value, limits: { ...value.limits, [k]: e.target.value === '' ? null : Number(e.target.value) } })} /></Field>
                  ))}
                </div>
              </>)}
            </More>
          </div>
        </Step>

        <Step n={3} title="What they can see" hint="Hide customer details or your Page">
          <div className="grid gap-2 sm:grid-cols-3">
            {PRIVACY.map((p) => <Choice key={p.id} on={privacyOf(value.access) === p.id} onClick={() => onChange({ ...value, access: { ...value.access, ...p.access } })} icon={p.icon} label={p.label} hint={p.hint} />)}
          </div>
          <div className="mt-3">
            <More label={privacy ? 'Fine-tune' : 'Fine-tune · custom'} open={moreSee} onToggle={() => setMoreSee(!moreSee)}>
              <div className="divide-y divide-stone-200/70 dark:divide-stone-800">
                <Line icon={<UserRound />} title="Customer name"><Segmented label="Customer name" value={value.access.customer_name} onChange={setA('customer_name')} options={[['show', 'Full'], ['mask', 'Partial']]} /></Line>
                <Line icon={<ImageIcon />} title="Customer photo"><Segmented label="Profile photo" value={value.access.customer_photo} onChange={setA('customer_photo')} options={[['show', 'Show'], ['blur', 'Blur'], ['hide', 'Hide']]} /></Line>
                <Line icon={<Building2 />} title="Page name"><Segmented label="Page name" value={value.access.page_name} options={[['show', 'Show'], ['mask', 'Partial'], ['hide', 'Hide']]}
                  // A visible photo or link would give the Page away, so hiding the name switches them off too.
                  onChange={(v) => onChange({ ...value, access: { ...value.access, page_name: v, ...(v === 'hide' ? { show_page_photo: false, show_page_link: false } : {}) } })} /></Line>
                <div className="flex flex-wrap gap-2 pt-3">
                  <Pill on={value.access.show_phone} onClick={() => setA('show_phone')(!value.access.show_phone)} icon={<Phone />}>Phone</Pill>
                  <Pill on={value.access.show_email} onClick={() => setA('show_email')(!value.access.show_email)} icon={<Mail />}>Email</Pill>
                  <Pill on={value.access.show_psid} onClick={() => setA('show_psid')(!value.access.show_psid)} icon={<Hash />}>Full PSID</Pill>
                  <Pill on={perm('view_notes')} onClick={() => setPerm('view_notes', !perm('view_notes'))} icon={<StickyNote />}>Notes</Pill>
                  <Pill on={perm('view_labels')} onClick={() => setPerm('view_labels', !perm('view_labels'))} icon={<Tags />}>Labels</Pill>
                  <Pill on={value.access.show_page_photo} onClick={() => setA('show_page_photo')(!value.access.show_page_photo)} icon={<ImageIcon />}>Page photo</Pill>
                  <Pill on={value.access.show_page_link} onClick={() => setA('show_page_link')(!value.access.show_page_link)} icon={<Link2 />}>Page link</Pill>
                </div>
              </div>
            </More>
          </div>
        </Step>
      </div>

      {/* The summary stays in view, so the owner always knows the result without re-reading every control. */}
      <aside className="lg:sticky lg:top-4 lg:self-start">
        <div className="rounded-2xl bg-stone-50 p-4 dark:bg-stone-900/60">
          <p className="text-sm font-semibold">{who ? `${who} can` : 'They can'}</p>
          <ul className="mt-3 space-y-2.5 text-sm">
            <Sum icon={<Building2 />} label="Pages" value={pageNames.length ? (pageNames.length > 2 ? `${pageNames.length} Pages` : pageNames.join(', ')) : 'None yet'} warn={!pageNames.length} />
            {AREAS.map((a) => <Sum key={a.id} icon={a.icon} label={a.title} value={LEVEL_WORD[areaLevel(a, value)]} off={areaLevel(a, value) === 'off'} />)}
            <Sum icon={<Eye />} label="Sees" value={privacy?.label ?? 'Custom'} />
          </ul>
          <p className="muted mt-4 mb-2 text-xs">A customer looks like this to them</p>
          <div className="rounded-xl border border-stone-200 bg-white p-3 dark:border-stone-700 dark:bg-stone-900">
            {preview ? (<>
              <div className="flex items-center gap-3"><Avatar name={preview.photo_mode === 'hide' ? '?' : preview.name || '?'} src={preview.profile_pic_url} blur={preview.photo_mode === 'blur'} size={36} />
                <div className="min-w-0"><p className="truncate text-sm font-semibold">{preview.name}</p><p className="muted truncate text-xs">{preview.page_name}</p></div></div>
              <dl className="mt-3 space-y-1.5 border-t border-stone-100 pt-3 text-xs dark:border-stone-800">
                {([[<Phone />, preview.phone ?? 'Hidden'], [<Mail />, preview.email ?? 'Hidden'], [<Hash />, preview.psid]] as [ReactNode, string][]).map(([k, v], i) => (
                  <div key={i} className="flex items-center gap-2 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:text-stone-400">{k}<dd className={`truncate ${v === 'Hidden' ? 'muted' : 'font-mono'}`}>{v}</dd></div>
                ))}
              </dl>
            </>) : <Spinner />}
          </div>
          <p className="muted mt-4 flex items-center gap-1.5 text-xs"><ShieldCheck className="h-3.5 w-3.5" />Never billing or team settings</p>
        </div>
      </aside>
    </div>
  );
}

function Sum({ icon, label, value, off, warn }: { icon: ReactNode; label: string; value: string; off?: boolean; warn?: boolean }) {
  return (
    <li className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-2 text-stone-600 dark:text-stone-300 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:text-stone-400">{icon}{label}</span>
      <span className={`truncate text-right font-medium ${warn ? 'text-amber-700 dark:text-amber-400' : off ? 'text-stone-400' : ''}`}>{value}</span>
    </li>
  );
}

function setupFrom(t: Template | undefined): Setup {
  return { permissions: [...(t?.permissions ?? [])], access: { ...(t?.access as Access) }, limits: { ...(t?.limits ?? {}) }, page_ids: [] };
}

function InviteModal({ open, onClose, pages, cat, templates }: { open: boolean; onClose: (link?: InviteLink) => void; pages: any[]; cat: any; templates: ReturnType<typeof useTemplates> }) {
  const [f, setF] = useState({ email: '', name: '' });
  const [setup, setSetup] = useState<Setup | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // Start every invite from "Inbox agent"; one Page is preselected when there is only one.
  useEffect(() => {
    if (open && !setup && templates.data) setSetup({ ...setupFrom(templates.data.builtin[0]), page_ids: pages.length === 1 ? [pages[0].id] : [] });
  }, [open, templates.data, setup, pages]);
  const close = (link?: InviteLink) => { setF({ email: '', name: '' }); setSetup(null); setErr(null); onClose(link); };
  const send = async () => {
    if (sending || !setup) return;
    setErr(null); setSending(true);
    try {
      const r: any = await api.post('/api/team/employees', { ...f, permissions: setup.permissions, access: setup.access, limits: cleanLimits(setup.limits), page_ids: setup.page_ids });
      close({ email: f.email, url: r.invite_url, emailSent: r.email_sent, existing: r.existing_account });
    } catch (e: any) { setErr(e.message); } finally { setSending(false); }
  };
  return (
    <Modal open={open} onClose={() => close()} title="Add employee" wide="xl">
      {!setup ? <Spinner /> : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Email"><input className="input" type="email" autoFocus value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          </div>
          <AccessEditor value={setup} onChange={setSetup} pages={pages} cat={cat} templates={templates} who={f.name.trim() || undefined} />
          <ErrorNote error={err} />
          <div className="flex items-center justify-end gap-3">
            {!setup.page_ids.length && <span className="muted text-xs">No Pages yet</span>}
            <Button onClick={send} disabled={!f.email} loading={sending}><Send className="h-4 w-4" />Send invite</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function EditModal({ emp, cat, pages, templates, onClose }: { emp: any; cat: any; pages: any[]; templates: ReturnType<typeof useTemplates>; onClose: () => void }) {
  const [setup, setSetup] = useState<Setup>({ permissions: emp.permissions, access: emp.access ?? templates.data?.builtin.find((t) => t.id === 'none')?.access, limits: emp.limits ?? {}, page_ids: emp.page_ids });
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setErr(null); setSaving(true);
    try {
      await api.put(`/api/team/employees/${emp.id}`, { permissions: setup.permissions, access: setup.access, page_ids: setup.page_ids, limits: cleanLimits(setup.limits) });
      onClose();
    } catch (e: any) { setErr(e.message); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Access for ${emp.name || emp.email}`} wide="xl">
      <div className="space-y-4">
        <AccessEditor value={setup} onChange={setSetup} pages={pages} cat={cat} templates={templates} who={(emp.name || '').split(' ')[0] || undefined} />
        <ErrorNote error={err} />
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>Save</Button></div>
      </div>
    </Modal>
  );
}

function SavedTemplates({ templates }: { templates: ReturnType<typeof useTemplates> }) {
  const saved = templates.data?.saved ?? [];
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!saved.length) return null;
  const remove = async (t: Template) => {
    setBusy(true); setErr(null);
    try { await api.del(`/api/team/templates/${t.id}`); setAsking(null); templates.reload(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Card className="mt-4" title={<span className="flex items-center gap-2"><Bookmark className="h-4 w-4 text-stone-400" />Your roles</span>} pad={false}>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {saved.map((t) => (
          <li key={t.id} className="flex min-h-[52px] items-center justify-between gap-3 px-5 py-2 text-sm">
            <span className="font-medium">{t.name}</span>
            {asking === t.id ? (
              <span className="anim-drop flex items-center gap-2">
                <span className="muted text-xs">Delete this role? People keep their access.</span>
                <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>Keep</Button>
                <button type="button" disabled={busy} onClick={() => remove(t)} className="h-8 rounded-lg bg-rose-600 px-3 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60">{busy ? 'Deleting…' : 'Delete'}</button>
              </span>
            ) : <IconBtn title={`Delete role ${t.name}`} danger onClick={() => setAsking(t.id)}><Trash2 /></IconBtn>}
          </li>
        ))}
      </ul>
      {err && <div className="px-5 pb-3"><ErrorNote error={err} /></div>}
    </Card>
  );
}

function RemoveModal({ emp, others, onClose }: { emp: any; others: any[]; onClose: () => void }) {
  const [to, setTo] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal open onClose={onClose} title={`Remove ${emp.name || emp.email}?`}>
      <p className="text-sm">They lose access now. Chats and history stay. Their scheduled campaigns are cancelled.</p>
      {emp.assigned_leads > 0 && <Field label={`Give their ${emp.assigned_leads} chat(s) to`}><select className="input" value={to} onChange={(e) => setTo(e.target.value)}><option value="">Leave unassigned</option>{others.map((o) => <option key={o.id} value={o.id}>{o.name || o.email}</option>)}</select></Field>}
      <div className="mt-3"><ErrorNote error={err} /></div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={async () => { try { await api.del(`/api/team/employees/${emp.id}`, { reassign_to: to || null }); onClose(); } catch (e: any) { setErr(e.message); } }}><Trash2 className="h-4 w-4" />Remove</Button></div>
    </Modal>
  );
}
