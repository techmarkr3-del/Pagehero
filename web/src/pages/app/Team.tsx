import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Activity, Armchair, BadgeCheck, Ban, Bookmark, Building2, Check, Contact, Download, Eye, EyeOff, FileText, Hash, Hourglass, MoreHorizontal, Reply, BarChart3, UserCheck, Gauge, StickyNote, ChevronRight, Image as ImageIcon,
  LayoutDashboard, Link2, LogOut, Mail, Megaphone, MessagesSquare, Pause, Phone, Play, Plug, Plus, Send, SlidersHorizontal,
  Tags, Trash2, UserPlus, UserRound, Users, X, Headset, Star, Shield, User, Zap, Heart, Moon, Sun, Briefcase, Crown, Rocket, Pencil, Camera, Upload, Crop } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { Avatar, Button, Card, InviteLinkModal, type InviteLink, Empty, ErrorNote, Field, Modal, PageHeader, Loading, Spinner, Tabs } from '../../components/ui';
import { ago, fmt } from '../../lib/format';
import sampleCustomer from '../../assets/sample-customer.webp';
import tiger from '../../assets/avatars/tiger.webp';
import cat from '../../assets/avatars/cat.webp';
import monkey from '../../assets/avatars/monkey.webp';
import fox from '../../assets/avatars/fox.webp';
import rabbit from '../../assets/avatars/rabbit.webp';
import elephant from '../../assets/avatars/elephant.webp';
import panda from '../../assets/avatars/panda.webp';
import dog from '../../assets/avatars/dog.webp';
import koala from '../../assets/avatars/koala.webp';
import penguin from '../../assets/avatars/penguin.webp';

export function Employees() {
  const { data, error, reload } = useApi<any>('/api/team/employees');
  const cat = useApi<any>('/api/team/permissions');
  const pages = useApi<any[]>('/api/pages');
  const templates = useTemplates();
  const [invite, setInvite] = useState(false);
  const [edit, setEdit] = useState<any>(null);
  const [pick, setPick] = useState<any>(null);
  const [roleEdit, setRoleEdit] = useState<{ role?: Template; back?: any } | null>(null);
  const [remove, setRemove] = useState<any>(null);
  const [link, setLink] = useState<InviteLink | null>(null);
  const [view, setView] = useState<'people' | 'roles'>('people');
  if (!data || !cat.data) return <Loading error={error || cat.error} retry={() => { reload(); cat.reload(); }} />;
  const full = data.seats_used >= data.seat_limit;
  const pageName = (id: string) => pages.data?.find((p) => p.id === id)?.name ?? 'Page';
  const act = async (url: string, body?: any) => { try { await api.post(url, body); reload(); } catch (e: any) { alert(e.message); } };
  const getLink = async (email: string, url: string, body?: any) => {
    try { const r: any = await api.post(url, body); setLink({ email, url: r.invite_url, emailSent: r.email_sent }); reload(); } catch (e: any) { alert(e.message); }
  };
  const roleCount = (templates.data?.builtin.length ?? 0) + (templates.data?.saved.length ?? 0);
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Employees" subtitle={<SeatMeter used={data.seats_used} limit={data.seat_limit} />}
        actions={<Button onClick={() => setInvite(true)} disabled={full} title={full ? 'Upgrade your plan to add seats' : ''}><UserPlus className="h-4 w-4" />Add employee</Button>} />
      {full && <p className="mb-4 flex items-center gap-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"><Armchair className="h-4 w-4 shrink-0" />All seats are used. Upgrade in Billing to add more people.</p>}
      <div className="mb-4">
        <Tabs value={view} onChange={setView} items={[
          { value: 'people', label: <span className="flex items-center gap-1.5"><Users className="h-4 w-4" />People<Count n={data.employees.length + (data.pending_joins?.length ?? 0)} /></span> },
          { value: 'roles', label: <span className="flex items-center gap-1.5"><BadgeCheck className="h-4 w-4" />Roles<Count n={roleCount} /></span> },
        ]} />
      </div>
      {view === 'people' && (<>
        <Card pad={false}>
          {!data.employees.length ? <Empty icon={<Users className="h-5 w-5" />} title="No employees yet" body="Add someone to help with chats and campaigns. You choose exactly what they can see and do."
            action={<Button onClick={() => setInvite(true)} disabled={full}><UserPlus className="h-4 w-4" />Add employee</Button>} /> : (
            <ul className="divide-y divide-stone-100 dark:divide-stone-800">
              {data.employees.map((e: any) => {
                const role = e.access ? matchTemplate({ permissions: e.permissions, access: e.access, limits: e.limits ?? {}, page_ids: [] }, templates) : undefined;
                const paused = e.status === 'suspended';
                const pagesLabel = e.page_ids.length ? (e.page_ids.length === 1 ? pageName(e.page_ids[0]) : `${e.page_ids.length} Pages`) : 'No Pages yet';
                return (
                  <li key={e.id} className={`flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5 ${paused ? 'bg-stone-50/70 dark:bg-stone-900/40' : ''}`}>
                    <button type="button" onClick={() => setEdit(e)} className="group flex min-w-0 flex-1 basis-56 items-center gap-3 text-left" aria-label={`Edit access for ${e.name || e.email}`}>
                      <span className={paused ? 'opacity-50 grayscale' : ''}><Avatar name={e.name || e.email} size={40} /></span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-2 font-medium"><span className="truncate group-hover:underline">{e.name || e.email}</span>
                          {e.status === 'invited' && <Pill tone="amber"><Mail />Invited</Pill>}
                          {paused && <Pill tone="gray"><Pause />Paused</Pill>}</span>
                        <span className="muted block truncate text-xs">{e.email}</span>
                      </span>
                    </button>
                    <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
                      <button type="button" onClick={() => setPick(e)} title="Change role"
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-stone-200 pl-1 pr-3 font-medium hover:border-stone-300 hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800">
                        {role ? <RoleAvatar icon={role.icon} color={role.color} image={role.image} size={24} /> : <span className="grid h-6 w-6 place-items-center rounded-full bg-stone-100 dark:bg-stone-800"><SlidersHorizontal className="h-3.5 w-3.5" /></span>}
                        {role?.name ?? 'Custom'}
                      </button>
                      <span className={`inline-flex h-8 max-w-[12rem] items-center gap-1.5 rounded-full px-3 ${e.page_ids.length ? 'bg-stone-100 dark:bg-stone-800' : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300'}`} title={e.page_ids.map(pageName).join(', ')}>
                        <Building2 className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{pagesLabel}</span>
                      </span>
                      <span className="muted hidden md:inline" title={e.last_login_at ? new Date(e.last_login_at).toLocaleString() : undefined}>
                        {e.status === 'invited' ? 'Hasn’t joined yet' : e.last_login_at ? `Active ${ago(e.last_login_at)}` : 'Never signed in'}{e.messages_sent_30d ? ` · ${fmt(e.messages_sent_30d)} sent this month` : ''}
                      </span>
                    </div>
                    <div className="ml-auto flex items-center gap-1">
                      <Button size="sm" variant="secondary" onClick={() => setEdit(e)}><SlidersHorizontal className="h-3.5 w-3.5" />Edit access</Button>
                      <MoreMenu label={`More for ${e.name || e.email}`} items={[
                        e.status === 'invited' && { icon: <Link2 />, label: 'Get invite link', onClick: () => getLink(e.email, `/api/team/employees/${e.id}/resend`) },
                        e.status === 'active' && { icon: <LogOut />, label: 'Sign out of all devices', hint: 'They stay on the team and can sign in again.', onClick: () => act(`/api/team/employees/${e.id}/revoke-sessions`) },
                        e.status !== 'invited' && (e.status === 'active'
                          ? { icon: <Pause />, label: 'Pause access', hint: 'They can’t sign in until you turn it back on.', onClick: () => act(`/api/team/employees/${e.id}/status`, { active: false }) }
                          : { icon: <Play />, label: 'Turn access back on', onClick: () => act(`/api/team/employees/${e.id}/status`, { active: true }) }),
                        { icon: <Trash2 />, label: 'Remove from team', danger: true, onClick: () => setRemove(e) },
                      ]} />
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
                  <span className="min-w-0"><b className="font-medium">{j.name || j.email}</b> <span className="muted">{j.email} · asked {ago(j.created_at)}</span></span>
                  <span className="flex gap-1">
                    <Button size="sm" variant="secondary" onClick={() => getLink(j.email, '/api/team/joins/resend', { email: j.email })}><Link2 className="h-3.5 w-3.5" />Invite link</Button>
                    <IconBtn title="Cancel invite" danger onClick={() => act('/api/team/joins/cancel', { email: j.email })}><X /></IconBtn>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </>)}
      {view === 'roles' && <SavedTemplates templates={templates} employees={data.employees} onNew={() => setRoleEdit({})} onEdit={(t) => setRoleEdit({ role: t })} />}
      {pick && !roleEdit && <RolePicker emp={pick} templates={templates} onClose={(changed) => { setPick(null); if (changed) reload(); }}
        onNew={() => setRoleEdit({ back: pick })} onEdit={(t) => setRoleEdit({ role: t, back: pick })} onCustomize={() => { setEdit(pick); setPick(null); }} />}
      {roleEdit && <RoleEditor role={roleEdit.role} templates={templates} onClose={() => { const back = roleEdit.back; setRoleEdit(null); setPick(back ?? null); }} />}
      <InviteModal open={invite} onClose={(r) => { setInvite(false); reload(); if (r) setLink(r); }} pages={pages.data ?? []} cat={cat.data} templates={templates} />
      <InviteLinkModal link={link} onClose={() => setLink(null)} />
      {edit && <EditModal emp={edit} cat={cat.data} pages={pages.data ?? []} templates={templates} onClose={() => { setEdit(null); reload(); }} />}
      {remove && <RemoveModal emp={remove} others={data.employees.filter((x: any) => x.id !== remove.id && x.status === 'active')} onClose={() => { setRemove(null); reload(); }} />}
    </div>
  );
}

function Count({ n }: { n: number }) {
  return <span className="rounded-full bg-stone-200/80 px-1.5 text-[11px] font-semibold tabular-nums text-stone-600 dark:bg-stone-700 dark:text-stone-300">{n}</span>;
}

function Pill({ tone, children }: { tone: 'amber' | 'gray'; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium [&_svg]:h-3 [&_svg]:w-3 ${tone === 'amber' ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300' : 'bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-200'}`}>{children}</span>;
}

/** Seats as a small bar, so it reads at a glance. */
function SeatMeter({ used, limit }: { used: number; limit: number }) {
  const pct = limit ? Math.min(100, (used / limit) * 100) : 100;
  return (
    <span className="mt-1 inline-flex items-center gap-2.5">
      <span className="h-1.5 w-24 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800" role="meter" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used} aria-label="Seats used">
        <span className={`block h-full rounded-full transition-[width] ${used >= limit ? 'bg-amber-500' : 'bg-brand-600'}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="text-sm">{used} of {limit} seats used</span>
    </span>
  );
}

type MenuItem = { icon: ReactNode; label: string; hint?: string; danger?: boolean; onClick: () => void };
/** A "⋯" button with a short list of labelled actions, so rare actions aren't loose unlabelled icons. */
function MoreMenu({ label, items }: { label: string; items: (MenuItem | false)[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  const list = items.filter(Boolean) as MenuItem[];
  return (
    <div ref={ref} className="relative">
      <IconBtn title={label} onClick={() => setOpen(!open)}><MoreHorizontal /></IconBtn>
      {open && (
        <div role="menu" className="anim-drop absolute right-0 top-full z-20 mt-1 w-64 rounded-xl border border-stone-200 bg-white p-1 shadow-lg dark:border-stone-700 dark:bg-stone-900">
          {list.map((i) => (
            <button key={i.label} type="button" role="menuitem" onClick={() => { setOpen(false); i.onClick(); }}
              className={`flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left text-sm [&_svg]:mt-0.5 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0 ${i.danger ? 'text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/10' : 'hover:bg-stone-100 dark:hover:bg-stone-800'}`}>
              {i.icon}<span><span className="block font-medium">{i.label}</span>{i.hint && <span className="muted block text-xs font-normal">{i.hint}</span>}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function IconBtn({ title, onClick, danger, children }: { title: string; onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick}
      className={`grid h-10 w-10 place-items-center rounded-lg sm:h-8 sm:w-8 text-stone-500 transition-colors [&_svg]:h-4 [&_svg]:w-4 ${danger ? 'hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10' : 'hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 dark:hover:text-white'}`}>{children}</button>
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
type Template = { id: string; name: string; description?: string; builtin: boolean; permissions: string[]; access: Access; limits: Limits; icon?: string; color?: string; image?: string | null; image_source?: string | null };

const LIMIT_KEYS = ['max_campaigns_per_day', 'max_messages_per_campaign', 'max_messages_per_day', 'max_scheduled_campaigns'] as const;
/** Slider stops for each sending limit. The last stop is "No limit". */
const LIMIT_STEPS: Record<(typeof LIMIT_KEYS)[number], { label: string; unit: string; steps: number[] }> = {
  max_campaigns_per_day: { label: 'Campaigns a day', unit: 'a day', steps: [1, 2, 3, 5, 10, 20, 50] },
  max_messages_per_campaign: { label: 'Messages in one campaign', unit: 'per campaign', steps: [50, 100, 250, 500, 1000, 2500, 5000, 10000] },
  max_messages_per_day: { label: 'Messages a day', unit: 'a day', steps: [100, 250, 500, 1000, 2500, 5000, 10000, 25000] },
  max_scheduled_campaigns: { label: 'Scheduled campaigns at once', unit: 'at once', steps: [1, 2, 3, 5, 10] },
};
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
  const t = useApi<{ builtin: Template[]; saved: Template[]; hidden?: Template[] }>('/api/team/templates');
  const all = [...(t.data?.builtin ?? []), ...(t.data?.saved ?? [])];
  return { ...t, all };
}

// What an employee can do is shown as a few short levels, not a list of 25 switches.
// Each level is an exact set of permissions; a mix that matches no level shows as "Custom".
type Level = { id: string; label: string; perms: string[]; icon?: ReactNode };
type Area = { id: string; title: string; icon: ReactNode; keys: string[]; levels: Level[] };
const INBOX = ['view_inbox', 'view_conversation_history'];
const RESULTS = ['view_campaign_results', 'view_campaign_recipients'];
const CREATE = [...RESULTS, 'create_campaigns', 'delete_draft_campaigns'];
const SEND = [...CREATE, 'run_campaigns', 'schedule_campaigns', 'cancel_campaigns', 'send_individual', 'view_logs'];
const AREAS: Area[] = [
  { id: 'inbox', title: 'Chats', icon: <MessagesSquare />, keys: [...INBOX, 'reply_conversations', 'add_notes'],
    levels: [{ id: 'off', label: 'Off', perms: [], icon: <Ban /> }, { id: 'read', label: 'Read', perms: INBOX, icon: <Eye /> }, { id: 'reply', label: 'Reply', perms: [...INBOX, 'reply_conversations', 'add_notes'], icon: <Reply /> }] },
  { id: 'leads', title: 'Leads', icon: <Contact />, keys: ['view_leads', 'export_leads'],
    levels: [{ id: 'off', label: 'Off', perms: [], icon: <Ban /> }, { id: 'view', label: 'View', perms: ['view_leads'], icon: <Eye /> }, { id: 'export', label: 'Export', perms: ['view_leads', 'export_leads'], icon: <Download /> }] },
  { id: 'campaigns', title: 'Campaigns', icon: <Megaphone />, keys: SEND,
    levels: [{ id: 'off', label: 'Off', perms: [], icon: <Ban /> }, { id: 'results', label: 'Results', perms: RESULTS, icon: <BarChart3 /> },
      { id: 'create', label: 'Draft', perms: CREATE, icon: <Pencil /> }, { id: 'send', label: 'Send', perms: SEND, icon: <Send /> }] },
];
const EXTRAS: [string, string, ReactNode][] = [
  ['view_dashboard', 'Dashboard', <LayoutDashboard />], ['view_pages', 'Pages list', <Building2 />], ['assign_leads', 'Assign chats', <UserPlus />],
  ['manage_labels', 'Labels', <Tags />], ['manage_templates', 'Templates', <FileText />], ['export_campaign_results', 'Export results', <Download />],
  ['connect_pages', 'Connect Pages', <Plug />], ['view_employee_activity', 'Team activity', <Activity />],
];

/** Extra permissions that only make sense with an area turned on, shown under that area. The rest are "General". */
const AREA_EXTRAS: Record<string, string[]> = { inbox: ['assign_leads'], leads: [], campaigns: ['manage_templates', 'export_campaign_results'] };
const GENERAL_EXTRAS = EXTRAS.filter(([k]) => !Object.values(AREA_EXTRAS).flat().includes(k));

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
// Facebook ID, Page photo and Page link have no switch of their own any more, so they don't decide which preset shows.
const PRIVACY_KEYS: (keyof Access)[] = ['customer_name', 'customer_photo', 'show_phone', 'show_email', 'page_name'];
const privacyOf = (x: Access) => PRIVACY.find((p) => PRIVACY_KEYS.every((k) => p.access[k] === x[k]))?.id ?? 'custom';

const ROLE_HINT: Record<string, string> = { agent: 'Reads and replies', campaigner: 'Chats and campaigns', none: 'Start empty' };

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
      <span className="min-w-0"><span className="block text-sm font-medium">{label}</span>{hint && <span className="muted block text-xs leading-snug">{hint}</span>}</span>
    </button>
  );
}

/** A settings row: an icon and a plain sentence on the left, the control on the right. */
function Row({ title, hint, icon, children }: { title: string; hint?: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3.5">
      <span className="flex min-w-0 max-w-xl flex-1 items-center gap-3">
        {icon && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400 [&_svg]:h-4 [&_svg]:w-4">{icon}</span>}
        <span className="min-w-0"><span className="block text-sm font-medium">{title}</span>{hint && <span className="muted mt-0.5 block text-xs leading-relaxed">{hint}</span>}</span>
      </span>
      {children}
    </div>
  );
}

/**
 * A stepped slider for a level such as Off → Read → Reply. Each stop has an icon and a word, the track fills up to the
 * chosen stop, and arrow keys move it. A mix that matches no stop leaves every stop empty.
 */
function LevelSlider({ value, levels, onChange, label }: { value: string; levels: Level[]; onChange: (id: string) => void; label: string }) {
  const i = levels.findIndex((l) => l.id === value);
  const n = levels.length;
  const key = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = levels[Math.min(n - 1, Math.max(0, (i < 0 ? 0 : i) + d))];
    onChange(next.id);
    (e.currentTarget.querySelector(`[data-level="${next.id}"]`) as HTMLElement | null)?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={key} className="relative w-full select-none sm:max-w-md">
      {/* Track, from the middle of the first stop to the middle of the last. */}
      <div className="absolute top-[15px] h-1.5 rounded-full bg-stone-200 dark:bg-stone-800" style={{ left: `${50 / n}%`, right: `${50 / n}%` }}>
        <div className="h-full rounded-full bg-brand-600 transition-[width] duration-200" style={{ width: i <= 0 ? '0%' : `${(i / (n - 1)) * 100}%` }} />
      </div>
      <div className="relative grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {levels.map((l, k) => {
          const on = k === i, passed = i >= 0 && k <= i && i > 0;
          return (
            <button key={l.id} type="button" role="radio" aria-checked={on} tabIndex={on || (i < 0 && k === 0) ? 0 : -1} data-level={l.id} onClick={() => onChange(l.id)}
              className="group flex flex-col items-center gap-1.5 rounded-lg pb-1 outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40">
              <span className={`grid h-9 w-9 place-items-center rounded-full border-2 transition-all duration-200 [&_svg]:h-4 [&_svg]:w-4 ${on
                ? (l.id === 'off' ? 'scale-110 border-stone-500 bg-stone-500 text-white dark:border-stone-400 dark:bg-stone-400 dark:text-stone-950' : 'scale-110 border-brand-600 bg-brand-600 text-white shadow-[0_2px_8px_rgb(15_107_92/0.35)] dark:text-stone-950')
                : passed ? 'border-brand-600 bg-white text-brand-700 dark:bg-stone-950 dark:text-brand-200' : 'border-stone-300 bg-white text-stone-400 group-hover:border-stone-400 group-hover:text-stone-600 dark:border-stone-700 dark:bg-stone-950'}`}>{l.icon}</span>
              <span className={`text-xs ${on ? 'font-semibold text-stone-900 dark:text-white' : 'text-stone-500 dark:text-stone-400'}`}>{l.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A slider for a number limit. Its stops come from LIMIT_STEPS, and the last stop means no limit. */
function LimitSlider({ k, value, onChange }: { k: (typeof LIMIT_KEYS)[number]; value: number | null | undefined; onChange: (v: number | null) => void }) {
  const cfg = LIMIT_STEPS[k];
  // A value saved earlier that isn't a stop gets its own stop, so it is never changed by just looking.
  const steps = value != null && !cfg.steps.includes(value) ? [...cfg.steps, value].sort((a, b) => a - b) : cfg.steps;
  const idx = value == null ? steps.length : steps.indexOf(value);
  const none = value == null;
  return (
    <div className="py-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">{cfg.label}</span>
        <span className={`text-sm tabular-nums ${none ? 'muted' : 'font-semibold'}`}>{none ? 'No limit' : `${fmt(value!)} ${cfg.unit}`}</span>
      </div>
      <input type="range" min={0} max={steps.length} step={1} value={idx} aria-label={cfg.label} aria-valuetext={none ? 'No limit' : `${value} ${cfg.unit}`}
        onChange={(e) => { const i = Number(e.target.value); onChange(i >= steps.length ? null : steps[i]); }}
        className="mt-2 h-6 w-full cursor-pointer accent-brand-600" />
      <div className="muted flex justify-between text-[11px]"><span>{fmt(steps[0])}</span><span>No limit</span></div>
    </div>
  );
}

/** An on/off switch. */
function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-brand-600' : 'bg-stone-300 dark:bg-stone-700'}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${on ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

/** A group of rows under a heading, divided by thin lines. */
function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="border-b border-stone-200 pb-6 last:border-0 dark:border-stone-800">
      <h3 className="text-base font-semibold">{title}</h3>
      {hint && <p className="muted mt-0.5 text-sm">{hint}</p>}
      <div className="mt-2 divide-y divide-stone-100 dark:divide-stone-800/70">{children}</div>
    </section>
  );
}

const AREA_HINT: Record<string, Record<string, string>> = {
  inbox: { off: 'They can’t open chats.', read: 'They can read chats but can’t reply.', reply: 'They can read chats and reply to customers.', custom: 'A custom mix.' },
  leads: { off: 'They can’t open the leads list.', view: 'They can see the leads list.', export: 'They can see and download the leads list.', custom: 'A custom mix.' },
  campaigns: { off: 'They can’t open campaigns.', results: 'They can see campaign results only.', create: 'They can make campaigns. You approve each one before it sends.', send: 'They can make and send campaigns.', custom: 'A custom mix.' },
};
const LEVEL_WORD: Record<string, string> = { off: 'Off', read: 'Read', reply: 'Reply', view: 'View', export: 'Export', results: 'Results', create: 'Draft', send: 'Send', custom: 'Custom' };
const EXTRA_HINT: Record<string, string> = {
  view_dashboard: 'See the dashboard with totals and charts.', view_pages: 'See the list of your connected Pages.', assign_leads: 'Hand chats to other employees.',
  manage_labels: 'Create, rename and delete labels.', manage_templates: 'Create and edit message templates.', export_campaign_results: 'Download campaign results as a file.',
  connect_pages: 'Connect new Facebook Pages to your account.', view_employee_activity: 'See what other employees did.',
};

type Section = 'details' | 'role' | 'pages' | 'do' | 'see';

/**
 * The full-screen access settings, laid out like a settings app: sections on the left, one section at a time in
 * the middle, and a summary with a live preview on the right. Used for both inviting and editing.
 */
function AccessScreen({ open, title, subtitle, value, onChange, pages, templates, who, details, footer, onClose, mode = 'employee' }: {
  open: boolean; title: string; subtitle?: string; value: Setup; onChange: (s: Setup) => void; pages: any[]; templates: ReturnType<typeof useTemplates>;
  who?: string; details?: ReactNode; footer: ReactNode; onClose: () => void; mode?: 'employee' | 'role';
}) {
  const [tab, setTab] = useState<Section>(mode === 'role' ? 'see' : details ? 'details' : 'role');
  const [picked, setPicked] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [seed] = useState(() => Math.floor(Math.random() * 64));
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = prev; };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    api.post('/api/team/employees/preview', { permissions: value.permissions, access: value.access, seed }).then((r: any) => setPreview(r.preview)).catch(() => {});
  }, [open, value.permissions, value.access]);
  if (!open) return null;

  const current = matchTemplate(value, templates, picked);
  const perm = (k: string) => value.permissions.includes(k);
  const setPerm = (k: string, on: boolean) => onChange({ ...value, permissions: on ? [...value.permissions.filter((x) => x !== k), k] : value.permissions.filter((x) => x !== k) });
  const setA = <K extends keyof Access>(k: K) => (v: Access[K]) => onChange({ ...value, access: { ...value.access, [k]: v } });
  const setLevel = (a: Area, id: string) => {
    const l = a.levels.find((x) => x.id === id)!;
    // Turning an area off also turns off the extras that only work inside it.
    const drop = [...a.keys, ...(l.id === 'off' ? AREA_EXTRAS[a.id] ?? [] : [])];
    onChange({ ...value, permissions: [...value.permissions.filter((p) => !drop.includes(p)), ...l.perms],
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
  const restore = async (t: Template) => {
    setErr(null);
    try { await api.post(`/api/team/templates/${t.id}/restore`, {}); setNote(`Brought back “${t.name}”`); templates.reload(); } catch (e: any) { setErr(e.message); }
  };
  const save = async () => {
    if (!naming?.trim()) return;
    setErr(null);
    try {
      const r: any = await api.post('/api/team/templates', { name: naming.trim(), permissions: value.permissions, access: value.access, limits: cleanLimits(value.limits) });
      setPicked(r.id); setNote(r.updated ? `Updated “${r.name}”` : `Saved “${r.name}”`); setNaming(null); templates.reload();
    } catch (e: any) { setErr(e.message); }
  };
  const allPages = pages.length > 0 && value.page_ids.length === pages.length;
  const togglePage = (id: string) => onChange({ ...value, page_ids: value.page_ids.includes(id) ? value.page_ids.filter((x) => x !== id) : [...value.page_ids, id] });
  const pageNames = pages.filter((p) => value.page_ids.includes(p.id)).map((p) => p.name);
  const privacy = PRIVACY.find((p) => p.id === privacyOf(value.access));
  const saved = templates.data?.saved ?? [];
  const name = who || 'They';

  const extrasOn = EXTRAS.filter(([k]) => perm(k)).length;
  const navSee: [Section, string, ReactNode, string?] = ['see', 'Privacy', <Eye />, privacy?.label ?? 'Custom'];
  const navDo: [Section, string, ReactNode, string?] = ['do', 'Permissions', <SlidersHorizontal />, extrasOn ? `${AREAS.filter((a) => areaLevel(a, value) !== 'off').length + extrasOn} on` : undefined];
  const nav: [Section, string, ReactNode, string?][] = mode === 'role'
    // A new role starts with what it can see, then what it can do, then its name and avatar.
    ? [navSee, navDo, ['details', 'Name and avatar', <Star />]]
    : [
        ...(details ? [['details', 'Details', <Mail />] as [Section, string, ReactNode, string?]] : []),
        ['role', 'Role', <Bookmark />, current?.name ?? 'Custom'],
        ['pages', 'Pages', <Building2 />, pageNames.length ? String(pageNames.length) : '0'],
        navSee, navDo,
      ];

  const at = nav.findIndex(([id]) => id === tab);
  const next = at >= 0 && at < nav.length - 1 ? nav[at + 1] : null;

  return (
    <div className="anim-fade fixed inset-0 z-50 flex flex-col bg-white md:flex-row dark:bg-stone-950" role="dialog" aria-modal="true" aria-label={title}>
      {/* Sections */}
      <nav className="shrink-0 border-b border-stone-200 bg-stone-50 md:w-64 md:border-b-0 md:border-r lg:w-72 dark:border-stone-800 dark:bg-stone-900/60">
        <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4 md:block md:px-5 md:pt-10">
          <div className="min-w-0">
            <p className="muted truncate text-xs font-medium">{subtitle ?? 'Employee access'}</p>
            <p className="truncate text-sm font-semibold">{title}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-stone-300 text-stone-500 hover:bg-stone-100 md:hidden dark:border-stone-700"><X className="h-4 w-4" /></button>
        </div>
        <ul className="grid gap-1 px-2 pb-2 md:mt-3 md:block md:space-y-0.5 md:px-3 md:pb-3" style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}>
          {nav.map(([id, label, icon, badge]) => (
            <li key={id} className="min-w-0">
              <button type="button" onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined}
                className={`flex w-full flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] transition-colors md:flex-row md:gap-2.5 md:whitespace-nowrap md:px-3 md:text-sm [&_svg]:h-5 [&_svg]:w-5 md:[&_svg]:h-4 md:[&_svg]:w-4 ${tab === id ? 'bg-stone-200/80 font-semibold text-stone-900 dark:bg-stone-800 dark:text-white' : 'text-stone-600 hover:bg-stone-200/50 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800/60 dark:hover:text-white'}`}>
                {icon}<span className="w-full truncate text-center md:flex-1 md:text-left">{label}</span>
                {badge && <span className="muted hidden max-w-[7rem] truncate text-xs font-normal md:inline">{badge}</span>}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {/* One section at a time */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto" data-access-scroll>
          <div className="mx-auto flex max-w-5xl gap-8 px-4 py-6 md:px-10 md:py-10">
            <main className="min-w-0 flex-1 space-y-6">
              {tab === 'details' && (<>
                <Head title={mode === 'role' ? 'Name and avatar' : 'Details'} hint={mode === 'role' ? 'A name and an avatar make the role easy to spot in the list.' : 'Who you’re inviting. They get a link by email to join.'} />
                {details}
              </>)}

              {tab === 'role' && (<>
                <Head title="Role" hint="A role fills in privacy and permissions for you. Pages stay as they are. Pick one, then change anything you like." />
                <div className="divide-y divide-stone-100 rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
                  {[...(templates.data?.builtin ?? []), ...saved].map((t) => (
                    <RoleRow key={t.id} t={t} on={current?.id === t.id} onPick={() => apply(t)} onDelete={() => remove(t)} />
                  ))}
                </div>
                {!!templates.data?.hidden?.length && (
                  <p className="muted flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">Removed roles:
                    {templates.data.hidden.map((t) => (
                      <button key={t.id} type="button" onClick={() => restore(t)} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline dark:text-brand-200"><Plus className="h-3.5 w-3.5" />Bring back {t.name}</button>
                    ))}
                  </p>
                )}
                {!current && <p className="muted text-sm">{name}’s settings don’t match a role right now. Save them as one to reuse them.</p>}
                <div className="flex flex-wrap items-center gap-2">
                  {naming === null
                    ? <Button variant="secondary" onClick={() => { setNaming(current && !current.builtin ? current.name : ''); setNote(null); }}><Plus className="h-4 w-4" />Save these settings as a role</Button>
                    : (<>
                        <input className="input w-60" autoFocus aria-label="Role name" placeholder="Role name, e.g. Support" value={naming} maxLength={60}
                          onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } if (e.key === 'Escape') { e.stopPropagation(); setNaming(null); } }} />
                        <Button onClick={save} disabled={!naming.trim()}>Save role</Button>
                        <Button variant="ghost" onClick={() => setNaming(null)}>Cancel</Button>
                      </>)}
                  {note && <span className="flex items-center gap-1 text-sm font-medium text-emerald-700 dark:text-emerald-400"><Check className="h-4 w-4" />{note}</span>}
                </div>
                <ErrorNote error={err} />
              </>)}

              {tab === 'pages' && (<>
                <Head title="Pages" hint={`Pick the Facebook Pages ${who ? `${who} works` : 'they work'} on. They only see chats from these Pages.`} />
                {pages.length ? (
                  <div className="overflow-hidden rounded-xl border border-stone-200 dark:border-stone-800">
                    {pages.length > 1 && (
                      <label className="flex cursor-pointer items-center gap-3 border-b border-stone-200 bg-stone-50 px-4 py-3 dark:border-stone-800 dark:bg-stone-900/60">
                        <span className="grid h-9 w-9 place-items-center rounded-lg bg-white text-stone-500 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700"><Building2 className="h-4 w-4" /></span>
                        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">All Pages</span><span className="muted block text-xs">{value.page_ids.length} of {pages.length} turned on</span></span>
                        <Toggle label="All Pages" on={allPages} onChange={() => onChange({ ...value, page_ids: allPages ? [] : pages.map((p) => p.id) })} />
                      </label>
                    )}
                    <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                      {pages.map((p) => (
                        <li key={p.id}>
                          <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-stone-50 dark:hover:bg-stone-900/50">
                            {p.picture_url ? <img src={p.picture_url} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" /> : <Avatar name={p.name} size={36} />}
                            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{p.name}</span>{p.category && <span className="muted block truncate text-xs">{p.category}</span>}</span>
                            <Toggle label={p.name} on={value.page_ids.includes(p.id)} onChange={() => togglePage(p.id)} />
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : <p className="muted rounded-xl border border-dashed border-stone-300 p-6 text-center text-sm dark:border-stone-700">Connect a Facebook Page first, then come back to give access.</p>}
                <section>
                  <h3 className="text-base font-semibold">Which chats they get</h3>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <Choice on={value.access.lead_scope === 'assigned_pages'} onClick={() => setA('lead_scope')('assigned_pages')} icon={<Building2 />} label="Every chat on their Pages" hint="Good for most people." />
                    <Choice on={value.access.lead_scope === 'assigned_leads'} onClick={() => setA('lead_scope')('assigned_leads')} icon={<UserCheck />} label="Only chats I give them" hint="You assign each chat yourself." />
                  </div>
                  {value.access.lead_scope === 'all' && <p className="muted mt-2 text-sm">Right now {who ?? 'they'} get every chat on every Page. Pick one above to change it.</p>}
                </section>
              </>)}

              {tab === 'do' && (<>
                <Head title="Permissions" hint="Slide to choose how much they can do in each area. Billing and team settings always stay with you." />
                {AREAS.map((a) => {
                  const lvl = areaLevel(a, value);
                  const deps = EXTRAS.filter(([k]) => (AREA_EXTRAS[a.id] ?? []).includes(k));
                  const showDeps = deps.length > 0 && (lvl !== 'off' || deps.some(([k]) => perm(k)));
                  return (
                    <section key={a.id} className="rounded-2xl border border-stone-200 p-4 sm:p-5 dark:border-stone-800">
                      <div className="mb-4 flex items-start gap-3">
                        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl [&_svg]:h-5 [&_svg]:w-5 ${lvl === 'off' ? 'bg-stone-100 text-stone-400 dark:bg-stone-800' : 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-200'}`}>{a.icon}</span>
                        <span className="min-w-0"><span className="block font-semibold">{a.title}</span><span className="muted block text-sm">{AREA_HINT[a.id][lvl]}{lvl === 'custom' && ' Pick a level to reset it.'}</span></span>
                      </div>
                      <LevelSlider label={a.title} value={lvl} levels={a.levels} onChange={(v) => setLevel(a, v)} />
                      {showDeps && (
                        <div className="mt-4 divide-y divide-stone-100 border-t border-stone-100 dark:divide-stone-800 dark:border-stone-800">
                          {deps.map(([k, l, ic]) => <Row key={k} icon={ic} title={l} hint={EXTRA_HINT[k]}><Toggle label={l} on={perm(k)} onChange={(v) => setPerm(k, v)} /></Row>)}
                          {a.id === 'campaigns' && lvl !== 'off' && lvl !== 'results' && (
                            <div className="pt-2">
                              <p className="flex items-center gap-2 pt-2 text-sm font-semibold"><Gauge className="h-4 w-4 text-stone-400" />Sending limits</p>
                              {LIMIT_KEYS.filter((k) => k !== 'max_scheduled_campaigns').map((k) => <LimitSlider key={k} k={k} value={value.limits[k]} onChange={(v) => onChange({ ...value, limits: { ...value.limits, [k]: v } })} />)}
                            </div>
                          )}
                        </div>
                      )}
                    </section>
                  );
                })}
                <Group title="General" hint="Smaller things, each on or off.">
                  {GENERAL_EXTRAS.map(([k, l, ic]) => <Row key={k} icon={ic} title={l} hint={EXTRA_HINT[k]}><Toggle label={l} on={perm(k)} onChange={(v) => setPerm(k, v)} /></Row>)}
                </Group>
              </>)}

              {tab === 'see' && (<>
                <Head title="Privacy" hint="What they can see about your customers and your Pages. Customers always see your real name." />
                <div className="grid gap-2 sm:grid-cols-3">
                  {PRIVACY.map((p) => <Choice key={p.id} on={privacyOf(value.access) === p.id} onClick={() => onChange({ ...value, access: { ...value.access, ...p.access } })} icon={p.icon} label={p.label} hint={p.hint} />)}
                </div>
                {/* On narrow screens the preview isn't beside the settings, so it sits here. */}
                <div className="lg:hidden"><CustomerPreview preview={preview} /></div>
                <Group title="Customers">
                  <Row icon={<UserRound />} title="Name" hint={value.access.customer_name === 'mask' ? 'Only the first 2 letters, like “Je***** ******”, everywhere, even inside messages.' : 'The full name.'}>
                    <Segmented label="Customer name" value={value.access.customer_name} onChange={setA('customer_name')} options={[['show', 'Full'], ['mask', 'Partial']]} /></Row>
                  <Row icon={<ImageIcon />} title="Profile photo"><Segmented label="Profile photo" value={value.access.customer_photo} onChange={setA('customer_photo')} options={[['show', 'Show'], ['blur', 'Blur'], ['hide', 'Hide']]} /></Row>
                  <Row icon={<Phone />} title="Phone number"><Toggle label="Phone number" on={value.access.show_phone} onChange={setA('show_phone')} /></Row>
                  <Row icon={<Mail />} title="Email address"><Toggle label="Email address" on={value.access.show_email} onChange={setA('show_email')} /></Row>
                  <Row icon={<StickyNote />} title="Notes" hint="Notes your team wrote about the customer."><Toggle label="Notes" on={perm('view_notes')} onChange={(v) => setPerm('view_notes', v)} /></Row>
                  <Row icon={<Tags />} title="Labels"><Toggle label="Labels" on={perm('view_labels')} onChange={(v) => setPerm('view_labels', v)} /></Row>
                </Group>
                <Group title="Your Pages">
                  <Row icon={<Building2 />} title="Which Page a chat is for" hint={value.access.page_name === 'hide' ? 'Hidden, so they can’t tell which business the chat is for.' : value.access.page_name === 'mask' ? 'Only part of the Page name. Its photo and link are hidden.' : 'The Page name, photo and link.'}>
                    <Segmented label="Page name" value={value.access.page_name} options={[['show', 'Show'], ['mask', 'Partial'], ['hide', 'Hide']]}
                      // The Page photo and link follow the name: anything but the full name hides both, since either would give the Page away.
                      onChange={(v) => onChange({ ...value, access: { ...value.access, page_name: v, show_page_photo: v === 'show', show_page_link: v === 'show' } })} /></Row>
                </Group>
              </>)}
              {next && (
                <div className="flex justify-end border-t border-stone-200 pt-5 dark:border-stone-800">
                  <Button variant="secondary" onClick={() => { setTab(next[0]); document.querySelector('[data-access-scroll]')?.scrollTo({ top: 0 }); }}>Next: {next[1].toLowerCase()}<ChevronRight className="h-4 w-4" /></Button>
                </div>
              )}
            </main>

            {/* Summary and preview stay in view on wide screens. */}
            <aside className="hidden w-72 shrink-0 lg:block">
              <div className="sticky top-0 space-y-4">
                <div className="rounded-2xl border border-stone-200 p-4 dark:border-stone-800">
                  <p className="text-sm font-semibold">{mode === 'role' ? 'This role can' : who ? `${who} can` : 'They can'}</p>
                  <ul className="mt-3 space-y-2.5 text-sm">
                    {mode !== 'role' && <Sum icon={<Building2 />} label="Pages" value={pageNames.length ? (pageNames.length > 1 ? `${pageNames.length} Pages` : pageNames[0]) : 'None yet'} warn={!pageNames.length} />}
                    {AREAS.map((a) => <Sum key={a.id} icon={a.icon} label={a.title} value={LEVEL_WORD[areaLevel(a, value)]} off={areaLevel(a, value) === 'off'} />)}
                    <Sum icon={<SlidersHorizontal />} label="Extras" value={extrasOn ? `${extrasOn} on` : 'None'} off={!extrasOn} />
                    <Sum icon={<Eye />} label="Privacy" value={privacy?.label ?? 'Custom'} />
                  </ul>
                </div>
                <CustomerPreview preview={preview} />
              </div>
            </aside>

            <div className="hidden shrink-0 flex-col items-center gap-1 md:flex">
              <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full border-2 border-stone-300 text-stone-500 hover:border-stone-500 hover:text-stone-900 dark:border-stone-700 dark:hover:text-white"><X className="h-4 w-4" /></button>
              <span className="muted text-[11px] font-semibold">ESC</span>
            </div>
          </div>
        </div>
        {footer}
      </div>
    </div>
  );
}

/** A made-up customer, shown the way the employee would see them. */
function CustomerPreview({ preview }: { preview: any }) {
  return (
    <div>
      <p className="muted mb-2 flex items-center gap-1.5 text-xs"><Eye className="h-3.5 w-3.5" />A customer looks like this to them</p>
      <div className="rounded-2xl border border-stone-200 p-4 dark:border-stone-800">
        {preview ? (<>
          <div className="flex items-center gap-3">{preview.photo_mode === 'hide' ? <Avatar name="?" size={40} />
            : <span className="h-10 w-10 shrink-0 overflow-hidden rounded-full"><img src={sampleCustomer} alt="" className={`h-full w-full object-cover ${preview.photo_mode === 'blur' ? 'scale-110 blur-[3px]' : ''}`} /></span>}
            <div className="min-w-0"><p className="truncate text-sm font-semibold">{preview.name}</p><p className="muted truncate text-xs">{preview.page_name}</p></div></div>
          <dl className="mt-3 space-y-1.5 border-t border-stone-100 pt-3 text-xs dark:border-stone-800">
            {([[<Phone />, preview.phone ?? 'Hidden'], [<Mail />, preview.email ?? 'Hidden'], [<Hash />, preview.psid]] as [ReactNode, string][]).map(([k, v], i) => (
              <div key={i} className="flex items-center gap-2 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:text-stone-400">{k}<dd className={`truncate ${v === 'Hidden' ? 'muted' : 'font-mono'}`}>{v}</dd></div>
            ))}
          </dl>
        </>) : <Spinner />}
      </div>
    </div>
  );
}

function Head({ title, hint }: { title: string; hint: string }) {
  return <header><h2 className="text-xl font-semibold tracking-tight">{title}</h2><p className="muted mt-1 text-sm">{hint}</p></header>;
}

/** A role in the Role section: pick it, or delete one of your own after an inline confirm. */
function RoleRow({ t, on, onPick, onDelete }: { t: Template; on: boolean; onPick: () => void; onDelete?: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <div className={`flex items-center gap-3 px-4 py-3 transition-colors ${on ? 'bg-brand-50/60 dark:bg-brand-500/10' : ''}`}>
      <button type="button" aria-pressed={on} onClick={onPick} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-brand-600 bg-brand-600 text-white dark:text-stone-950' : 'border-stone-300 dark:border-stone-600'}`}>{on && <Check className="h-3 w-3" strokeWidth={3} />}</span>
        <RoleAvatar icon={t.icon} color={t.color} image={t.image} />
        <span className="min-w-0"><span className="block text-sm font-medium">{t.name}</span><span className="muted block truncate text-xs">{roleHint(t)}</span></span>
      </button>
      {onDelete && (asking ? (
        <span className="anim-drop flex items-center gap-1.5">
          <span className="muted hidden text-xs sm:inline">{t.builtin ? "Remove it? You can bring it back." : "Delete this role?"}</span>
          <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>Keep</Button>
          <button type="button" disabled={busy} onClick={async () => { setBusy(true); try { await onDelete(); } finally { setBusy(false); setAsking(false); } }}
            className="h-8 rounded-lg bg-rose-600 px-3 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60">{busy ? 'Deleting…' : 'Delete'}</button>
        </span>
      ) : <IconBtn title={`Delete role ${t.name}`} danger onClick={() => setAsking(true)}><Trash2 /></IconBtn>)}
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

/** The bar at the bottom of the access screen. */
function SaveBar({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return (
    <div className="border-t border-stone-200 bg-white/95 px-4 py-3 backdrop-blur md:px-10 dark:border-stone-800 dark:bg-stone-950/95">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-end gap-3">
        {note && <span className="mr-auto text-sm">{note}</span>}
        {children}
      </div>
    </div>
  );
}

function setupFrom(t: Template | undefined): Setup {
  return { permissions: [...(t?.permissions ?? [])], access: { ...(t?.access as Access) }, limits: { ...(t?.limits ?? {}) }, page_ids: [] };
}
const sameSetup = (a: Setup, b: Setup) => sameSet(a.permissions, b.permissions) && sameAccess(a.access, b.access) && sameLimits(a.limits, b.limits) && sameSet(a.page_ids, b.page_ids);

function InviteModal({ open, onClose, pages, templates }: { open: boolean; onClose: (link?: InviteLink) => void; pages: any[]; cat: any; templates: ReturnType<typeof useTemplates> }) {
  const [f, setF] = useState({ email: '', name: '' });
  const [setup, setSetup] = useState<Setup | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // Start every invite from "Inbox agent"; one Page is preselected when there is only one.
  useEffect(() => {
    if (open && !setup && templates.data) setSetup({ ...setupFrom(templates.data.builtin[0] ?? templates.data.saved[0] ?? templates.data.hidden?.[0]), page_ids: pages.length === 1 ? [pages[0].id] : [] });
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
  if (!open || !setup) return null;
  return (
    <AccessScreen open title={f.name.trim() || 'New employee'} subtitle="Add employee" value={setup} onChange={setSetup} pages={pages} templates={templates}
      who={f.name.trim().split(' ')[0] || undefined} onClose={() => close()}
      details={(
        <div className="grid max-w-xl gap-4">
          <Field label="Email"><input className="input" type="email" autoFocus value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        </div>
      )}
      footer={(
        <SaveBar note={err ? <span className="text-rose-700 dark:text-rose-300">{err}</span> : !f.email ? <span className="muted">Add their email to send the invite.</span> : !setup.page_ids.length ? <span className="muted">No Pages turned on yet.</span> : null}>
          <Button onClick={send} disabled={!f.email} loading={sending}><Send className="h-4 w-4" />Send invite</Button>
        </SaveBar>
      )} />
  );
}

function EditModal({ emp, pages, templates, onClose }: { emp: any; cat: any; pages: any[]; templates: ReturnType<typeof useTemplates>; onClose: () => void }) {
  const [start] = useState<Setup>(() => ({ permissions: emp.permissions, access: emp.access ?? [...(templates.data?.builtin ?? []), ...(templates.data?.hidden ?? [])].find((t) => t.id === 'none')?.access, limits: emp.limits ?? {}, page_ids: emp.page_ids }));
  const [setup, setSetup] = useState<Setup>(start);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty = !sameSetup(setup, start);
  const save = async () => {
    setErr(null); setSaving(true);
    try {
      await api.put(`/api/team/employees/${emp.id}`, { permissions: setup.permissions, access: setup.access, page_ids: setup.page_ids, limits: cleanLimits(setup.limits) });
      onClose();
    } catch (e: any) { setErr(e.message); } finally { setSaving(false); }
  };
  return (
    <AccessScreen open title={emp.name || emp.email} subtitle="Employee access" value={setup} onChange={setSetup} pages={pages} templates={templates}
      who={(emp.name || '').split(' ')[0] || undefined} onClose={onClose}
      footer={(
        <SaveBar note={err ? <span className="text-rose-700 dark:text-rose-300">{err}</span> : dirty ? <span className="font-medium">You have unsaved changes</span> : <span className="muted">No changes yet</span>}>
          {dirty && <Button variant="ghost" onClick={() => setSetup(start)}>Reset</Button>}
          <Button onClick={save} loading={saving} disabled={!dirty}>Save changes</Button>
        </SaveBar>
      )} />
  );
}

// ───── Role avatars ─────
const ROLE_ICON: Record<string, ReactNode> = {
  chat: <MessagesSquare />, megaphone: <Megaphone />, ban: <Ban />, bookmark: <Bookmark />, headset: <Headset />, star: <Star />, shield: <Shield />, user: <User />,
  users: <Users />, zap: <Zap />, heart: <Heart />, moon: <Moon />, sun: <Sun />, briefcase: <Briefcase />, crown: <Crown />, rocket: <Rocket />,
};
// Literal class names, so Tailwind keeps them.
const ROLE_COLOR: Record<string, { soft: string; solid: string }> = {
  gray: { soft: 'bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-200', solid: 'bg-stone-200 dark:bg-stone-600' },
  black: { soft: 'bg-stone-900 text-white', solid: 'bg-stone-950' },
  white: { soft: 'bg-white text-stone-700 ring-1 ring-inset ring-stone-200', solid: 'bg-white ring-1 ring-inset ring-stone-300' },
  stone: { soft: 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300', solid: 'bg-stone-500' },
  blue: { soft: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300', solid: 'bg-blue-500' },
  emerald: { soft: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300', solid: 'bg-emerald-500' },
  amber: { soft: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300', solid: 'bg-amber-500' },
  rose: { soft: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300', solid: 'bg-rose-500' },
  violet: { soft: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300', solid: 'bg-violet-500' },
  cyan: { soft: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300', solid: 'bg-cyan-500' },
  orange: { soft: 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300', solid: 'bg-orange-500' },
  pink: { soft: 'bg-pink-100 text-pink-700 dark:bg-pink-500/15 dark:text-pink-300', solid: 'bg-pink-400' },
};
/** The animal avatars a role can use. Older roles may still carry one of the icons above. */
const ANIMALS: Record<string, string> = { tiger, cat, monkey, fox, rabbit, elephant, panda, dog, koala, penguin };
const ANIMAL_KEYS = Object.keys(ANIMALS);
const COLOR_KEYS = Object.keys(ROLE_COLOR);

function RoleAvatar({ icon, color, image, size = 32 }: { icon?: string; color?: string; image?: string | null; size?: number }) {
  const bg = (ROLE_COLOR[color ?? 'stone'] ?? ROLE_COLOR.stone).solid;
  // The chosen color is the background, like a profile picture.
  if (image) return <span className={`inline-block shrink-0 overflow-hidden rounded-full align-middle ${bg}`} style={{ width: size, height: size }}><img src={image} alt="" className="h-full w-full object-cover" /></span>;
  if (ANIMALS[icon ?? '']) return (
    <span className={`relative inline-block shrink-0 overflow-hidden rounded-full align-middle ${bg}`} style={{ width: size, height: size }}>
      <img src={ANIMALS[icon!]} alt="" draggable={false} className="absolute inset-x-0 -bottom-[4%] h-[96%] w-full object-contain object-bottom" />
    </span>
  );
  const s = Math.round(size * 0.5);
  return (
    <span className={`grid shrink-0 place-items-center rounded-full ${(ROLE_COLOR[color ?? 'stone'] ?? ROLE_COLOR.stone).soft}`} style={{ width: size, height: size }}>
      <span className="grid place-items-center [&_svg]:h-full [&_svg]:w-full" style={{ width: s, height: s }}>{ROLE_ICON[icon ?? 'bookmark'] ?? ROLE_ICON.bookmark}</span>
    </span>
  );
}

/** Read a picture and shrink it to at most `max` px on its longest side, so the original can be kept for cropping again later. */
function loadPicture(file: File, max = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(toData(c, 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    img.src = url;
  });
}
const toData = (c: HTMLCanvasElement, q: number) => { const w = c.toDataURL('image/webp', q); return w.startsWith('data:image/webp') ? w : c.toDataURL('image/jpeg', q); };

const CROP_BOX = 280;
/** Drag to move and slide to zoom the picture inside the square, then save a 128px crop. */
function Cropper({ src, onDone, onCancel }: { src: string; onDone: (dataUrl: string) => void; onCancel: () => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const cancel = useRef(onCancel); cancel.current = onCancel;
  useEffect(() => { const i = new Image(); i.onload = () => setImg(i); i.src = src; }, [src]);
  // Escape closes only the cropper, not the settings screen behind it.
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); cancel.current(); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, []);
  const scale = img ? Math.max(CROP_BOX / img.width, CROP_BOX / img.height) * zoom : 1;
  const w = img ? img.width * scale : 0, h = img ? img.height * scale : 0;
  // Keep the picture covering the whole square.
  const clamp = (o: { x: number; y: number }) => ({ x: Math.min((w - CROP_BOX) / 2, Math.max(-(w - CROP_BOX) / 2, o.x)), y: Math.min((h - CROP_BOX) / 2, Math.max(-(h - CROP_BOX) / 2, o.y)) });
  const o = clamp(off);
  const left = (CROP_BOX - w) / 2 + o.x, top = (CROP_BOX - h) / 2 + o.y;
  const done = () => {
    if (!img) return;
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    c.getContext('2d')!.drawImage(img, -left / scale, -top / scale, CROP_BOX / scale, CROP_BOX / scale, 0, 0, 128, 128);
    onDone(toData(c, 0.88));
  };
  return (
    <div className="anim-fade fixed inset-0 z-[60] grid place-items-center bg-stone-950/60 p-4 backdrop-blur-sm" onMouseDown={onCancel}>
      <div className="card anim-pop w-full max-w-sm p-5" role="dialog" aria-label="Crop picture" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="font-medium">Crop picture</h2>
        <p className="muted mb-4 text-sm">Drag to move it. Use the slider to zoom.</p>
        <div className="relative mx-auto touch-none select-none overflow-hidden rounded-2xl bg-stone-100 dark:bg-stone-800" style={{ width: CROP_BOX, height: CROP_BOX, cursor: drag.current ? 'grabbing' : 'grab' }}
          data-testid="crop-box"
          onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, ox: o.x, oy: o.y }; }}
          onPointerMove={(e) => { const d = drag.current; if (d) setOff(clamp({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y })); }}
          onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
          onWheel={(e) => setZoom((z) => Math.min(4, Math.max(1, z - e.deltaY / 500)))}>
          {img ? <img src={src} alt="" draggable={false} className="pointer-events-none absolute max-w-none" style={{ left, top, width: w, height: h }} /> : <div className="grid h-full place-items-center"><Spinner /></div>}
          {/* Avatars are round: the dimmed corners are cut off. */}
          <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgb(0_0_0/0.45)] ring-2 ring-inset ring-white/80" />
        </div>
        <label className="mt-4 flex items-center gap-3 text-sm">
          <span className="muted w-10">Zoom</span>
          <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="flex-1 accent-brand-600" aria-label="Zoom" />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          <Button onClick={done} disabled={!img}><Check className="h-4 w-4" />Use picture</Button>
        </div>
      </div>
    </div>
  );
}

/** The quick role picker that opens from "Access": one tap gives the employee a role. */
function RolePicker({ emp, templates, onClose, onNew, onEdit, onCustomize }: {
  emp: any; templates: ReturnType<typeof useTemplates>; onClose: (changed?: boolean) => void;
  onNew: () => void; onEdit: (t: Template) => void; onCustomize: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const current = emp.access ? matchTemplate({ permissions: emp.permissions, access: emp.access, limits: emp.limits ?? {}, page_ids: [] }, templates) : undefined;
  const first = (emp.name || emp.email).split(' ')[0];
  const all = [...(templates.data?.builtin ?? []), ...(templates.data?.saved ?? [])];
  const pick = async (t: Template) => {
    if (busy) return;
    if (current?.id === t.id) return onClose();
    setErr(null); setBusy(t.id);
    try {
      await api.put(`/api/team/employees/${emp.id}`, { permissions: t.permissions, access: t.access, limits: cleanLimits(t.limits ?? {}) });
      onClose(true);
    } catch (e: any) { setErr(e.message); setBusy(null); }
  };
  return (
    <Modal open onClose={() => onClose()} title={`Role for ${emp.name || emp.email}`}>
      <p className="muted -mt-1 mb-3 text-sm">Pick a role and {first} gets its access right away. Their Pages stay the same.</p>
      {!templates.data ? <Spinner /> : (
        <ul className="-mx-2 space-y-0.5">
          {all.map((t) => {
            const on = current?.id === t.id;
            return (
              <li key={t.id} className={`group flex items-center gap-1 rounded-xl pr-1 transition-colors ${on ? 'bg-brand-50/70 dark:bg-brand-500/10' : 'hover:bg-stone-50 dark:hover:bg-stone-900'}`}>
                <button type="button" onClick={() => pick(t)} aria-pressed={on} disabled={!!busy} className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left">
                  <RoleAvatar icon={t.icon} color={t.color} image={t.image} size={36} />
                  <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{t.name}</span><span className="muted block truncate text-xs">{roleHint(t)}</span></span>
                  {busy === t.id ? <Spinner /> : on && <Check className="h-4 w-4 text-brand-600" />}
                </button>
                {!t.builtin && <IconBtn title={`Edit role ${t.name}`} onClick={() => onEdit(t)}><Pencil /></IconBtn>}
              </li>
            );
          })}
        </ul>
      )}
      {!current && emp.access && <p className="mt-3 rounded-lg bg-stone-50 px-3 py-2 text-xs dark:bg-stone-900"><b className="font-medium">{first} has custom access</b> <span className="muted">that doesn’t match a role.</span></p>}
      <ErrorNote error={err} />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-4 dark:border-stone-800">
        <button type="button" onClick={onCustomize} className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-white">
          <SlidersHorizontal className="h-4 w-4" />Customize {first}’s access
        </button>
        <Button variant="secondary" onClick={onNew}><Plus className="h-4 w-4" />New role</Button>
      </div>
    </Modal>
  );
}

/** A short line saying what a role allows, from its settings. */
function roleHint(t: Template) {
  if (t.builtin) return ROLE_HINT[t.id] ?? t.description ?? '';
  const s: Setup = { permissions: t.permissions, access: t.access, limits: t.limits ?? {}, page_ids: [] };
  const on = AREAS.map((a) => [a, areaLevel(a, s)] as const).filter(([, l]) => l !== 'off');
  return on.length ? on.map(([a, l]) => `${a.title}: ${LEVEL_WORD[l]}`).join(' · ') : 'No access';
}

/** Create or edit a role in the full settings screen: name and avatar first, then privacy and permissions. */
function RoleEditor({ role, templates, onClose }: { role?: Template; templates: ReturnType<typeof useTemplates>; onClose: (saved?: Template) => void }) {
  const none = [...(templates.data?.builtin ?? []), ...(templates.data?.hidden ?? [])].find((t) => t.id === 'none') ?? templates.data?.builtin[0];
  const [name, setName] = useState(role?.name ?? '');
  const [icon, setIcon] = useState(role?.icon && ANIMALS[role.icon] ? role.icon : 'cat');
  const [color, setColor] = useState(role?.color ?? 'gray');
  const [image, setImage] = useState<string | null>(role?.image ?? null);
  const [source, setSource] = useState<string | null>(role?.image_source ?? null);
  const [crop, setCrop] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const upload = async (f?: File) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { setErr('Pick a PNG, JPEG or WebP picture.'); return; }
    try { setCrop(await loadPicture(f)); setErr(null); } catch { setErr('That picture couldn’t be read. Try another one.'); }
  };
  const [setup, setSetup] = useState<Setup>(() => ({ ...setupFrom(role ?? none), page_ids: [] }));
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!name.trim()) { setErr('Give the role a name.'); return; }
    setErr(null); setSaving(true);
    try {
      const body = { name: name.trim(), icon, color, image, image_source: image ? source : null, permissions: setup.permissions, access: setup.access, limits: cleanLimits(setup.limits) };
      const r: any = role ? await api.put(`/api/team/templates/${role.id}`, body) : await api.post('/api/team/templates', body);
      await templates.reload();
      onClose(r);
    } catch (e: any) { setErr(e.message); } finally { setSaving(false); }
  };
  return (
    <AccessScreen open mode="role" title={name.trim() || (role ? role.name : 'New role')} subtitle={role ? 'Edit role' : 'New role'} value={setup} onChange={setSetup} pages={[]} templates={templates}
      onClose={() => onClose()}
      details={(
        <div className="max-w-xl space-y-6">
          <div className="flex items-center gap-4">
            <div className="flex flex-col items-center gap-1.5">
              <button type="button" onClick={() => (image && source ? setCrop(source) : fileRef.current?.click())} title={image && source ? 'Crop picture' : 'Upload a picture'} className="group relative rounded-lg">
                <RoleAvatar icon={icon} color={color} image={image} size={64} />
                <span className="absolute inset-0 grid place-items-center rounded-lg bg-stone-950/50 text-white opacity-0 transition-opacity group-hover:opacity-100">{image && source ? <Crop className="h-5 w-5" /> : <Camera className="h-5 w-5" />}</span>
              </button>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" aria-label="Upload a picture" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
            </div>
            <Field label="Role name"><input className="input w-72 max-w-full" autoFocus maxLength={60} placeholder="e.g. Support, Night shift" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" />{image ? 'Change picture' : 'Upload a picture'}</Button>
            {image && source && <Button variant="secondary" size="sm" onClick={() => setCrop(source)}><Crop className="h-4 w-4" />Crop</Button>}
            {image && <Button variant="ghost" size="sm" onClick={() => { setImage(null); setSource(null); }}><X className="h-4 w-4" />Remove picture</Button>}
            {crop && <Cropper src={crop} onCancel={() => setCrop(null)} onDone={(d) => { setImage(d); setSource(crop); setCrop(null); }} />}
            <span className="muted text-xs">{image ? 'The picture is used instead of the animal.' : 'Or pick an animal below.'}</span>
          </div>
          <div className={image ? 'opacity-50' : ''}>
            <p className="label">Avatar</p>
            <div className="grid w-fit grid-cols-5 gap-2.5">
              {ANIMAL_KEYS.map((k) => (
                <button key={k} type="button" aria-label={`Avatar ${k}`} aria-pressed={icon === k && !image} onClick={() => { setIcon(k); setImage(null); setSource(null); }}
                  className={`block rounded-full ring-offset-2 ring-offset-white transition-shadow dark:ring-offset-stone-950 ${icon === k && !image ? 'ring-2 ring-brand-600' : 'hover:ring-2 hover:ring-stone-300 dark:hover:ring-stone-600'}`}>
                  <RoleAvatar icon={k} color={color} size={48} />
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="label">Background color</p>
            <div className="grid w-fit grid-cols-6 gap-2.5">
              {COLOR_KEYS.map((k) => (
                <button key={k} type="button" aria-label={`Color ${k}`} aria-pressed={color === k} onClick={() => setColor(k)}
                  className={`grid h-8 w-8 place-items-center rounded-full ${ROLE_COLOR[k].solid} ring-offset-2 ring-offset-white transition-shadow dark:ring-offset-stone-950 ${color === k ? 'ring-2 ring-stone-900 dark:ring-white' : 'hover:ring-2 hover:ring-stone-300'}`}>
                  {color === k && <Check className={`h-4 w-4 ${k === 'white' || k === 'gray' ? 'text-stone-900' : 'text-white'}`} strokeWidth={3} />}
                </button>
              ))}
            </div>
          </div>
          <p className="muted text-sm">You can still change one person’s privacy or permissions later with Customize.</p>
        </div>
      )}
      footer={(
        <SaveBar note={err ? <span className="text-rose-700 dark:text-rose-300">{err}</span> : role ? <span className="muted">People who already have this role keep their current access until you give it to them again.</span> : null}>
          <Button onClick={save} loading={saving}>{role ? 'Save role' : 'Create role'}</Button>
        </SaveBar>
      )} />
  );
}

/** Every role in one place: create, edit and delete them here. */
function SavedTemplates({ templates, employees, onNew, onEdit }: { templates: ReturnType<typeof useTemplates>; employees: any[]; onNew: () => void; onEdit: (t: Template) => void }) {
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!templates.data) return null;
  const all = [...templates.data.builtin, ...templates.data.saved];
  const hidden = templates.data.hidden ?? [];
  const remove = async (t: Template) => {
    setBusy(true); setErr(null);
    try { await api.del(`/api/team/templates/${t.id}`); setAsking(null); templates.reload(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const restore = async (t: Template) => {
    try { await api.post(`/api/team/templates/${t.id}/restore`, {}); templates.reload(); } catch (e: any) { setErr(e.message); }
  };
  const usedBy = (t: Template) => employees.filter((e) => e.access && matchTemplate({ permissions: e.permissions, access: e.access, limits: e.limits ?? {}, page_ids: [] }, templates)?.id === t.id).length;
  return (
    <Card pad={false} title={<span className="muted font-normal">A role is a ready-made set of access. Give it to someone in one tap.</span>}
      actions={<Button size="sm" variant="secondary" onClick={onNew}><Plus className="h-3.5 w-3.5" />New role</Button>}>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {all.map((t) => (
          <li key={t.id} className="flex min-h-[64px] items-center gap-3 px-4 py-2 text-sm sm:px-5">
            <RoleAvatar icon={t.icon} color={t.color} image={t.image} size={40} />
            <span className="min-w-0 flex-1"><span className="flex items-center gap-2 font-medium">{t.name}{t.builtin && <span className="muted text-[11px] font-normal">Built in</span>}</span><span className="muted block truncate text-xs">{roleHint(t)}</span></span>
            {asking !== t.id && <span className="muted hidden shrink-0 text-xs sm:inline">{usedBy(t) ? `${usedBy(t)} ${usedBy(t) === 1 ? 'person' : 'people'}` : 'Not used'}</span>}
            {asking === t.id ? (
              <span className="anim-drop flex items-center gap-2">
                <span className="muted hidden text-xs sm:inline">{t.builtin ? 'Remove it? You can bring it back.' : 'Delete this role? People keep their access.'}</span>
                <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>Keep</Button>
                <button type="button" disabled={busy} onClick={() => remove(t)} className="h-8 rounded-lg bg-rose-600 px-3 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60">{busy ? 'Deleting…' : 'Delete'}</button>
              </span>
            ) : (
              <span className="flex items-center gap-0.5">
                {!t.builtin && <IconBtn title={`Edit role ${t.name}`} onClick={() => onEdit(t)}><Pencil /></IconBtn>}
                <IconBtn title={`Delete role ${t.name}`} danger onClick={() => setAsking(t.id)}><Trash2 /></IconBtn>
              </span>
            )}
          </li>
        ))}
      </ul>
      {hidden.length > 0 && (
        <p className="muted flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-stone-100 px-5 py-3 text-xs dark:border-stone-800">Removed:
          {hidden.map((t) => <button key={t.id} type="button" onClick={() => restore(t)} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline dark:text-brand-200"><Plus className="h-3.5 w-3.5" />Bring back {t.name}</button>)}
        </p>
      )}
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
