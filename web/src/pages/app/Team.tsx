import { useEffect, useState, type ReactNode } from 'react';
import { ShieldCheck, UserPlus, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { Avatar, Button, Card, InviteLinkModal, type InviteLink, Empty, ErrorNote, Field, Menu, Modal, PageHeader, Loading, Spinner, StatusBadge, Toggle, confirmDialog, toast } from '../../components/ui';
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
  const act = async (url: string, body?: any, ok = 'Done') => { try { await api.post(url, body); toast(ok); reload(); } catch (e: any) { toast(e.message, 'error'); } };
  const getLink = async (email: string, url: string, body?: any) => {
    try { const r: any = await api.post(url, body); setLink({ email, url: r.invite_url, emailSent: r.email_sent }); reload(); } catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Employees" subtitle={<>Set each person’s Pages, what they can do and what they can see. <span className="tabular-nums">{data.seats_used} of {data.seat_limit}</span> seats used</>}
        actions={<Button onClick={() => setInvite(true)} disabled={full} title={full ? 'Upgrade your plan to add seats' : ''}><UserPlus className="h-4 w-4" />Add employee</Button>} />
      {full && <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">All seats are in use. Upgrade your plan in Billing to invite more people.</p>}
      <Card pad={false}>
        {!data.employees.length ? <Empty icon={<Users className="h-5 w-5" />} title="No employees yet" body="Invite teammates and decide exactly which Pages, leads and actions they can access." /> : (
          <div className="overflow-x-auto"><table className="w-full">
            <thead className="border-b border-stone-200 dark:border-stone-800"><tr><th className="th">Employee</th><th className="th">Status</th><th className="th">Pages</th><th className="th">Access</th><th className="th">Activity (30d)</th><th className="th">Last login</th><th className="th" /></tr></thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {data.employees.map((e: any) => (
                <tr key={e.id} className="transition-colors hover:bg-stone-50/60 dark:hover:bg-stone-800/30">
                  <td className="td"><div className="flex items-center gap-3"><Avatar name={e.name || e.email} size={32} /><div><p className="font-medium">{e.name || '—'}</p><p className="muted text-xs">{e.email}</p></div></div></td>
                  <td className="td"><StatusBadge status={e.status === 'suspended' ? 'deactivated' : e.status} /></td>
                  <td className="td text-xs">{e.page_ids.length ? e.page_ids.map(pageName).join(', ') : <span className="muted">None</span>}</td>
                  <td className="td text-xs">{(e.access && matchTemplate({ permissions: e.permissions, access: e.access, limits: e.limits ?? {}, page_ids: [] }, templates.all)?.name) || `Custom · ${e.permissions.length} permissions`}<br /><span className="muted">{e.assigned_leads} assigned {e.assigned_leads === 1 ? 'lead' : 'leads'}</span></td>
                  <td className="td text-xs tabular-nums">{fmt(e.messages_sent_30d)} {e.messages_sent_30d === 1 ? 'message' : 'messages'}<br /><span className="muted">{e.campaigns} {e.campaigns === 1 ? 'campaign' : 'campaigns'}</span></td>
                  <td className="td text-xs">{e.last_login_at ? ago(e.last_login_at) : <span className="muted">Never</span>}<br /><span className="muted">{e.active_sessions ? `Signed in on ${e.active_sessions} ${e.active_sessions === 1 ? 'device' : 'devices'}` : 'Signed out'}</span></td>
                  <td className="td whitespace-nowrap text-right">
                    <span className="inline-flex items-center gap-1">
                    {e.status === 'invited' && <Button size="sm" variant="ghost" onClick={() => getLink(e.email, `/api/team/employees/${e.id}/resend`)}>Invite link</Button>}
                    <Button size="sm" variant="secondary" onClick={() => setEdit(e)}>Edit access</Button>
                    <Menu label={`More actions for ${e.name || e.email}`} items={[
                      e.status === 'active' && e.active_sessions > 0 && { label: 'Sign out everywhere', onClick: () => act(`/api/team/employees/${e.id}/revoke-sessions`, undefined, `${e.name || e.email} signed out`) },
                      e.status !== 'invited' && { label: e.status === 'active' ? 'Deactivate' : 'Reactivate', onClick: async () => {
                        if (e.status === 'active' && !(await confirmDialog({ title: `Deactivate ${e.name || e.email}?`, body: 'They are signed out and can’t sign in until you reactivate them. Their seat stays taken.', confirm: 'Deactivate' }))) return;
                        act(`/api/team/employees/${e.id}/status`, { active: e.status !== 'active' }, e.status === 'active' ? 'Employee deactivated' : 'Employee reactivated');
                      } },
                      { label: 'Remove from team', onClick: () => setRemove(e), danger: true },
                    ]} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Card>
      {data.pending_joins?.length > 0 && (
        <Card className="mt-4">
          <h2 className="font-medium">Waiting to join</h2>
          <p className="muted mb-3 text-sm">These people already have their own Page Hero account. They join your team when they open the invite link and sign in with their password.</p>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {data.pending_joins.map((j: any) => (
              <li key={j.email} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span><b>{j.name || j.email}</b> <span className="muted">{j.email} · invited {ago(j.created_at)}</span></span>
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => getLink(j.email, '/api/team/joins/resend', { email: j.email })}>Invite link</Button>
                  <Button size="sm" variant="ghost" onClick={() => act('/api/team/joins/cancel', { email: j.email }, 'Invite cancelled')}>Cancel invite</Button>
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

function PageChecks({ pages, sel, set }: { pages: any[]; sel: string[]; set: (v: string[]) => void }) {
  return <div className="grid gap-2 sm:grid-cols-2">{pages.map((p) => <label key={p.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm transition-colors ${sel.includes(p.id) ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-stone-200 hover:border-stone-300 dark:border-stone-700'}`}><input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => set(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} />{p.name}</label>)}</div>;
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
function matchTemplate(s: Setup, all: Template[]) {
  return all.find((t) => sameSet(s.permissions, t.permissions) && sameAccess(s.access, t.access) && sameLimits(s.limits, t.limits ?? {}));
}

function useTemplates() {
  const t = useApi<{ builtin: Template[]; saved: Template[] }>('/api/team/templates');
  const all = [...(t.data?.builtin ?? []), ...(t.data?.saved ?? [])];
  return { ...t, all };
}

// What an employee can do is shown as a few plain levels, not a list of 25 switches.
// Each level is an exact set of permissions; a mix that matches no level shows as "Custom".
type Level = { id: string; label: string; perms: string[] };
type Area = { id: string; title: string; hint: string; keys: string[]; levels: Level[] };
const INBOX = ['view_inbox', 'view_conversation_history'];
const RESULTS = ['view_campaign_results', 'view_campaign_recipients'];
const CREATE = [...RESULTS, 'create_campaigns', 'delete_draft_campaigns'];
const SEND = [...CREATE, 'run_campaigns', 'schedule_campaigns', 'cancel_campaigns', 'send_individual', 'view_logs'];
const AREAS: Area[] = [
  { id: 'inbox', title: 'Inbox', hint: 'Messenger conversations on their Pages', keys: [...INBOX, 'reply_conversations', 'add_notes'],
    levels: [{ id: 'off', label: 'No access', perms: [] }, { id: 'read', label: 'Read only', perms: INBOX }, { id: 'reply', label: 'Read and reply', perms: [...INBOX, 'reply_conversations', 'add_notes'] }] },
  { id: 'leads', title: 'Leads list', hint: 'The list of people who messaged your Pages', keys: ['view_leads', 'export_leads'],
    levels: [{ id: 'off', label: 'No access', perms: [] }, { id: 'view', label: 'View', perms: ['view_leads'] }, { id: 'export', label: 'View and export', perms: ['view_leads', 'export_leads'] }] },
  { id: 'campaigns', title: 'Campaigns', hint: 'Template messages sent to many leads at once', keys: SEND,
    levels: [{ id: 'off', label: 'No access', perms: [] }, { id: 'results', label: 'See results', perms: RESULTS },
      { id: 'create', label: 'Create, you approve', perms: CREATE }, { id: 'send', label: 'Create and send', perms: SEND }] },
];
const EXTRAS: [string, string][] = [
  ['view_dashboard', 'See the dashboard'], ['view_pages', 'See the Pages list'], ['assign_leads', 'Assign conversations to teammates'],
  ['manage_labels', 'Create and edit labels'], ['manage_templates', 'Create and edit message templates'], ['export_campaign_results', 'Export campaign results'],
  ['connect_pages', 'Connect new Facebook Pages'], ['view_employee_activity', 'See other employees’ activity'],
];

function areaLevel(a: Area, s: Setup): string {
  const have = s.permissions.filter((p) => a.keys.includes(p));
  // Campaign rights to send, with approval turned on, behave like "Create, you approve".
  if (a.id === 'campaigns' && s.access.campaign_approval && sameSet(have, SEND)) return 'create';
  return a.levels.find((l) => sameSet(have, l.perms))?.id ?? 'custom';
}

// Quick privacy setups for "What they can see". They change only what is shown, never Pages or permissions.
const PRIVACY: { id: string; label: string; hint: string; access: Partial<Access> }[] = [
  { id: 'all', label: 'Everything', hint: 'Full names, photos, phone and email', access: { customer_name: 'show', customer_photo: 'show', show_phone: true, show_email: true, show_psid: true, page_name: 'show', show_page_photo: true, show_page_link: true } },
  { id: 'standard', label: 'Standard', hint: 'Names and photos, no contact details', access: { customer_name: 'show', customer_photo: 'show', show_phone: false, show_email: false, show_psid: false, page_name: 'show', show_page_photo: true, show_page_link: true } },
  { id: 'private', label: 'Private', hint: 'Names partly hidden, Pages hidden', access: { customer_name: 'mask', customer_photo: 'hide', show_phone: false, show_email: false, show_psid: false, page_name: 'hide', show_page_photo: false, show_page_link: false } },
];
const privacyOf = (x: Access) => PRIVACY.find((p) => (Object.keys(p.access) as (keyof Access)[]).every((k) => p.access[k] === x[k]))?.id ?? 'custom';

/** Plain-language summaries, used in the section list and the Employees table. */
export function summarize(s: Setup, pageCount?: number) {
  const lvl = (id: string) => { const a = AREAS.find((x) => x.id === id)!; const l = areaLevel(a, s); return l === 'custom' ? 'custom' : a.levels.find((x) => x.id === l)!.label.toLowerCase(); };
  const scope = s.access.lead_scope === 'all' ? 'every conversation' : s.access.lead_scope === 'assigned_leads' ? 'only assigned conversations' : 'all conversations on them';
  const pagesText = s.access.lead_scope === 'all' ? 'All Pages' : `${s.page_ids.length}${pageCount ? ` of ${pageCount}` : ''} Page${(pageCount ?? s.page_ids.length) === 1 ? '' : 's'}, ${scope}`;
  const x = s.access;
  const contact = [x.show_phone && 'phone', x.show_email && 'email'].filter(Boolean);
  const see = [x.customer_name === 'show' ? 'Full names' : 'Names partly hidden', contact.length ? `${contact.join(' and ')} shown` : 'no phone or email',
    x.page_name === 'show' ? null : x.page_name === 'mask' ? 'Page names partly hidden' : 'Page names hidden'].filter(Boolean).join(', ');
  const doText = AREAS.map((a) => `${a.title}: ${lvl(a.id)}`).join(' · ');
  return { pages: pagesText, do: doText, see };
}

function Segmented<T extends string>({ value, onChange, options, label }: { value: T | 'custom'; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex w-full flex-col rounded-lg sm:inline-flex sm:w-auto sm:flex-row border border-stone-200 bg-stone-100 p-0.5 dark:border-stone-800 dark:bg-stone-900">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`h-9 whitespace-nowrap rounded-md px-3 text-left text-sm transition-colors sm:h-8 sm:text-center ${value === v ? 'bg-white font-medium text-stone-900 shadow-[0_0_0_1px_rgb(28_25_23/0.08)] dark:bg-stone-800 dark:text-white' : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-white'}`}>{l}</button>
      ))}
    </div>
  );
}

function Row({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <span className="min-w-0"><span className="block text-sm font-medium">{title}</span>{hint && <span className="muted block text-xs">{hint}</span>}</span>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

type Section = 'pages' | 'do' | 'see';

function AccessEditor({ value, onChange, pages, templates }: { value: Setup; onChange: (s: Setup) => void; pages: any[]; cat?: any; templates: ReturnType<typeof useTemplates> }) {
  const [section, setSection] = useState<Section>('pages');
  const [naming, setNaming] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [showLimits, setShowLimits] = useState(LIMIT_KEYS.some((k) => value.limits[k] != null));
  const current = matchTemplate(value, templates.all);
  const [startedFrom, setStartedFrom] = useState<Template | undefined>(current);
  useEffect(() => { if (current) setStartedFrom(current); }, [current?.id]);
  useEffect(() => {
    if (section !== 'see') return;
    api.post('/api/team/employees/preview', { permissions: value.permissions, access: value.access }).then((r: any) => setPreview(r.preview)).catch(() => {});
  }, [section, value.permissions, value.access]);

  const perm = (k: string) => value.permissions.includes(k);
  const setPerm = (k: string, on: boolean) => onChange({ ...value, permissions: on ? [...value.permissions, k] : value.permissions.filter((x) => x !== k) });
  const setA = <K extends keyof Access>(k: K) => (v: Access[K]) => onChange({ ...value, access: { ...value.access, [k]: v } });
  const setLevel = (a: Area, id: string) => {
    const l = a.levels.find((x) => x.id === id)!;
    onChange({ ...value, permissions: [...value.permissions.filter((p) => !a.keys.includes(p)), ...l.perms],
      access: a.id === 'campaigns' ? { ...value.access, campaign_approval: false } : value.access });
  };
  const apply = (id: string) => {
    const t = templates.all.find((x) => x.id === id); if (!t) return;
    onChange({ ...value, permissions: [...t.permissions], access: { ...t.access, lead_scope: t.access.lead_scope }, limits: { ...(t.limits ?? {}) } });
    setStartedFrom(t); setNote(null);
  };
  const save = async () => {
    if (!naming?.trim()) return;
    setErr(null);
    try {
      const r: any = await api.post('/api/team/templates', { name: naming.trim(), permissions: value.permissions, access: value.access, limits: cleanLimits(value.limits) });
      setNote(r.updated ? `Updated “${r.name}”.` : `Saved “${r.name}”. You can pick it the next time you invite someone.`);
      setNaming(null); templates.reload();
    } catch (e: any) { setErr(e.message); }
  };
  const sum = summarize(value, pages.length);
  const campaignsOn = areaLevel(AREAS[2], value) !== 'off';
  const sections: { id: Section; title: string; summary: string }[] = [
    { id: 'pages', title: 'Pages', summary: sum.pages },
    { id: 'do', title: 'What they can do', summary: sum.do },
    { id: 'see', title: 'What they can see', summary: sum.see },
  ];
  const allPages = pages.length > 0 && value.page_ids.length === pages.length;

  return (
    <div className="space-y-4">
      {/* Template: one compact line. The status says whether this person still matches it. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-sm font-medium">Start from</span>
        <div className="w-full sm:w-64"><select aria-label="Access template" className="input h-9" value={current?.id ?? ''} onChange={(e) => apply(e.target.value)}>
          {!current && <option value="">{startedFrom ? `${startedFrom.name} (changed)` : 'Custom setup'}</option>}
          <optgroup label="Built-in">{(templates.data?.builtin ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>
          {!!templates.data?.saved.length && <optgroup label="Your templates">{templates.data.saved.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
        </select></div>
        <span className="muted text-xs">{current ? (current.description ?? 'Your template') : 'You changed some settings'}</span>
        <span className="flex-1" />
        {naming === null
          ? <Button size="sm" variant="ghost" onClick={() => { setNaming(!current && startedFrom && !startedFrom.builtin ? startedFrom.name : ''); setNote(null); }}>Save as template</Button>
          : (
            <span className="flex items-center gap-2">
              <input className="input h-8 w-48" autoFocus aria-label="Template name" placeholder="Name, e.g. Support agent" value={naming} maxLength={60}
                onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setNaming(null); }} />
              <Button size="sm" onClick={save} disabled={!naming.trim()}>Save</Button>
              <Button size="sm" variant="ghost" onClick={() => setNaming(null)}>Cancel</Button>
            </span>
          )}
      </div>
      {naming !== null && <p className="muted -mt-2 text-xs">Saves what they can do and see, and their limits. Pages are chosen per person. An existing name is updated.</p>}
      {note && <p className="-mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">{note}</p>}
      {err && <ErrorNote error={err} />}

      <div className="grid overflow-hidden rounded-xl border border-stone-200 md:grid-cols-[240px_1fr] dark:border-stone-800">
        {/* Section list with a plain summary of each, so the whole setup reads at a glance. */}
        <nav aria-label="Access sections" className="flex gap-1 overflow-x-auto border-b border-stone-200 bg-stone-50 p-2 md:flex-col md:border-b-0 md:border-r dark:border-stone-800 dark:bg-stone-900/50">
          {sections.map((s, i) => (
            <button key={s.id} type="button" onClick={() => setSection(s.id)} aria-current={section === s.id}
              className={`shrink-0 rounded-lg px-3 py-2 text-left transition-colors md:py-2.5 ${section === s.id ? 'bg-white shadow-[0_0_0_1px_rgb(28_25_23/0.08)] dark:bg-stone-800' : 'hover:bg-white/60 dark:hover:bg-stone-800/50'}`}>
              <span className="flex items-center gap-2 text-sm font-medium"><span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${section === s.id ? 'bg-brand-600 text-white' : 'bg-stone-200 text-stone-600 dark:bg-stone-700 dark:text-stone-300'}`}>{i + 1}</span>{s.title}</span>
              <span className="muted mt-1 hidden text-xs leading-snug md:block">{s.summary}</span>
            </button>
          ))}
        </nav>

        <div className="max-h-[58vh] min-h-[420px] overflow-y-auto p-5">
          {section === 'pages' && (
            <div className="space-y-6">
              <div>
                <div className="mb-2 flex items-center justify-between"><p className="text-sm font-semibold">Which Pages they work on</p>
                  {pages.length > 1 && <button type="button" className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-200" onClick={() => onChange({ ...value, page_ids: allPages ? [] : pages.map((p) => p.id) })}>{allPages ? 'Clear all' : 'Select all'}</button>}</div>
                {pages.length ? <PageChecks pages={pages} sel={value.page_ids} set={(page_ids) => onChange({ ...value, page_ids })} /> : <p className="muted text-sm">Connect a Facebook Page first.</p>}
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold">Which conversations they get</p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {([['assigned_pages', 'Everything on their Pages', 'Every conversation on the Pages above.'],
                    ['assigned_leads', 'Only what you assign', 'Conversations you or a teammate assign to them.'],
                    ['all', 'Every Page', 'All conversations in the workspace, on any Page.']] as const).map(([v, t, d]) => (
                    <label key={v} className={`cursor-pointer rounded-lg border p-3 text-sm transition-colors ${value.access.lead_scope === v ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-600 dark:bg-brand-500/10' : 'border-stone-200 hover:border-stone-300 dark:border-stone-700'}`}>
                      <input type="radio" name="lead_scope" className="sr-only" checked={value.access.lead_scope === v} onChange={() => setA('lead_scope')(v)} />
                      <span className="font-medium">{t}</span><span className="muted mt-0.5 block text-xs">{d}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'do' && (
            <div>
              <div className="divide-y divide-stone-100 dark:divide-stone-800">
                {AREAS.map((a) => {
                  const lvl = areaLevel(a, value);
                  return (
                    <Row key={a.id} title={a.title} hint={lvl === 'custom' ? 'Custom mix from a template. Pick a level to replace it.' : a.id === 'campaigns' && lvl === 'create' ? 'Their campaigns wait for your approval before sending.' : a.hint}>
                      <Segmented label={a.title} value={lvl} onChange={(v) => setLevel(a, v)} options={a.levels.map((l) => [l.id, l.label] as [string, string])} />
                    </Row>
                  );
                })}
              </div>
              {campaignsOn && (
                <div className="mt-1 rounded-lg bg-stone-50 p-3 dark:bg-stone-900/50">
                  {!showLimits ? (
                    <button type="button" className="text-sm font-medium text-brand-700 hover:underline dark:text-brand-200" onClick={() => setShowLimits(true)}>+ Add sending limits</button>
                  ) : (<>
                    <p className="mb-2 text-sm font-medium">Sending limits <span className="muted font-normal">· empty means no limit; your plan’s limit always applies</span></p>
                    <div className="grid gap-3 sm:grid-cols-4">
                      {([['max_campaigns_per_day', 'Campaigns a day'], ['max_messages_per_campaign', 'Messages a campaign'], ['max_messages_per_day', 'Messages a day'], ['max_scheduled_campaigns', 'Scheduled at once']] as const).map(([k, l]) => (
                        <Field key={k} label={l}><input className="input" type="number" min={0} placeholder="No limit" value={value.limits[k] ?? ''}
                          onChange={(e) => onChange({ ...value, limits: { ...value.limits, [k]: e.target.value === '' ? null : Number(e.target.value) } })} /></Field>
                      ))}
                    </div>
                  </>)}
                </div>
              )}
              <p className="mb-2 mt-6 text-sm font-semibold">Also allow</p>
              <div className="grid gap-x-6 sm:grid-cols-2">
                {EXTRAS.map(([k, l]) => (
                  <label key={k} className="flex cursor-pointer items-center gap-2.5 py-1.5 text-sm"><input type="checkbox" checked={perm(k)} onChange={(e) => setPerm(k, e.target.checked)} />{l}</label>
                ))}
              </div>
              <p className="muted mt-5 flex items-center gap-2 text-xs"><ShieldCheck className="h-4 w-4" />Employees can never manage other employees, billing or workspace settings.</p>
            </div>
          )}

          {section === 'see' && (
            <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
              <div>
                <p className="mb-2 text-sm font-semibold">Quick setup</p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {PRIVACY.map((p) => {
                    const on = privacyOf(value.access) === p.id;
                    return (
                      <button key={p.id} type="button" onClick={() => onChange({ ...value, access: { ...value.access, ...p.access } })}
                        className={`rounded-lg border p-3 text-left text-sm transition-colors ${on ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-600 dark:bg-brand-500/10' : 'border-stone-200 hover:border-stone-300 dark:border-stone-700'}`}>
                        <span className="font-medium">{p.label}</span><span className="muted mt-0.5 block text-xs">{p.hint}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mb-1 mt-6 text-sm font-semibold">Customers</p>
                <div className="divide-y divide-stone-100 dark:divide-stone-800">
                  <Row title="Name" hint={value.access.customer_name === 'mask' ? 'Shows about a quarter of each name.' : undefined}>
                    <Segmented label="Customer name" value={value.access.customer_name} onChange={setA('customer_name')} options={[['show', 'Full'], ['mask', 'Partly hidden']]} /></Row>
                  <Row title="Profile photo"><Segmented label="Profile photo" value={value.access.customer_photo} onChange={setA('customer_photo')} options={[['show', 'Show'], ['blur', 'Placeholder'], ['hide', 'Hide']]} /></Row>
                  <Toggle label="Phone number" checked={value.access.show_phone} onChange={setA('show_phone')} />
                  <Toggle label="Email address" checked={value.access.show_email} onChange={setA('show_email')} />
                  <Toggle label="Full PSID" hint="When off, only the last 4 digits show." checked={value.access.show_psid} onChange={setA('show_psid')} />
                  <Toggle label="Notes" checked={perm('view_notes')} onChange={(v) => setPerm('view_notes', v)} />
                  <Toggle label="Labels" checked={perm('view_labels')} onChange={(v) => setPerm('view_labels', v)} />
                </div>
                <p className="mb-1 mt-6 text-sm font-semibold">Your Facebook Pages</p>
                <div className="divide-y divide-stone-100 dark:divide-stone-800">
                  <Row title="Page name" hint={value.access.page_name === 'hide' ? 'They see a code like “Page 3F2A”. Photo and link switch off too.' : value.access.page_name === 'mask' ? 'Shows about a quarter of the name.' : undefined}>
                    <Segmented label="Page name" value={value.access.page_name} options={[['show', 'Show'], ['mask', 'Partly hidden'], ['hide', 'Hidden']]}
                      // A visible photo or link would give the Page away, so hiding the name switches them off too.
                      onChange={(v) => onChange({ ...value, access: { ...value.access, page_name: v, ...(v === 'hide' ? { show_page_photo: false, show_page_link: false } : {}) } })} /></Row>
                  <Toggle label="Page photo" checked={value.access.show_page_photo} onChange={setA('show_page_photo')} />
                  <Toggle label="Page link and ID" checked={value.access.show_page_link} onChange={setA('show_page_link')} />
                </div>
              </div>
              {/* Preview styled like their Inbox, so the owner sees the result, not a table of settings. */}
              <div>
                <div className="sticky top-0">
                  <p className="mb-2 text-sm font-semibold">Their Inbox will look like this</p>
                  <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm dark:border-stone-700 dark:bg-stone-900">
                    {preview ? (<>
                      <div className="flex items-center gap-3"><Avatar name={preview.photo_mode === 'hide' ? '?' : preview.name || '?'} src={preview.profile_pic_url} blur={preview.photo_mode === 'blur'} size={44} />
                        <div className="min-w-0"><p className="truncate font-semibold">{preview.name}</p><p className="muted truncate text-xs">{preview.page_name}</p></div></div>
                      <dl className="mt-4 space-y-1.5 border-t border-stone-100 pt-3 text-xs dark:border-stone-800">
                        {[['Phone', preview.phone ?? 'Not added'], ['Email', preview.email ?? 'Not added'], ['PSID', preview.psid], ['Notes', 'notes' in preview ? (preview.notes || 'None yet') : 'Hidden']].map(([k, v]) => (
                          <div key={k} className="flex justify-between gap-3"><dt className="muted">{k}</dt><dd className="truncate font-mono">{v}</dd></div>
                        ))}
                      </dl>
                    </>) : <Spinner />}
                  </div>
                  <p className="muted mt-2 text-xs">Based on your newest conversation. Hidden details never reach their browser.</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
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
    <Modal open={open} onClose={() => close()} title="Invite an employee" wide="xl">
      {!setup ? <Spinner /> : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Email"><input className="input" type="email" autoFocus value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          </div>
          <AccessEditor value={setup} onChange={setSetup} pages={pages} cat={cat} templates={templates} />
          <ErrorNote error={err} />
          <div className="flex items-center justify-end gap-3">
            {!setup.page_ids.length && <span className="muted text-xs">No Pages picked yet. You can add them later.</span>}
            <Button onClick={send} disabled={!f.email} loading={sending}>Send invite</Button>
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
      toast(`Access saved for ${emp.name || emp.email}`);
      onClose();
    } catch (e: any) { setErr(e.message); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Access for ${emp.name || emp.email}`} wide="xl">
      <div className="space-y-4">
        <AccessEditor value={setup} onChange={setSetup} pages={pages} cat={cat} templates={templates} />
        <ErrorNote error={err} />
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>Save access</Button></div>
      </div>
    </Modal>
  );
}

function SavedTemplates({ templates }: { templates: ReturnType<typeof useTemplates> }) {
  const saved = templates.data?.saved ?? [];
  const [busy, setBusy] = useState<string | null>(null);
  if (!saved.length) return null;
  const remove = async (t: Template) => {
    if (!(await confirmDialog({ title: `Delete the template ${t.name}?`, body: 'Employees who were set up with it keep their access.', confirm: 'Delete template', danger: true }))) return;
    setBusy(t.id);
    try { await api.del(`/api/team/templates/${t.id}`); toast('Access template deleted'); templates.reload(); } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(null); }
  };
  return (
    <Card className="mt-4" title="Your access templates">
      <p className="muted mb-2 text-sm">Pick one when you invite or edit an employee. To change a template, set up access the way you want and save it under the same name.</p>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {saved.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span><span className="font-medium">{t.name}</span> <span className="muted">· {t.permissions.length} permissions · names {t.access.customer_name === 'show' ? 'shown' : 'partly hidden'} · Page names {t.access.page_name === 'show' ? 'shown' : t.access.page_name === 'mask' ? 'partly hidden' : 'hidden'}</span></span>
            <Button size="sm" variant="ghost" loading={busy === t.id} onClick={() => remove(t)}>Delete</Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function RemoveModal({ emp, others, onClose }: { emp: any; others: any[]; onClose: () => void }) {
  const [to, setTo] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal open onClose={onClose} title={`Remove ${emp.name || emp.email}?`}>
      <p className="text-sm">Their login stops working immediately. Customer data, conversations and their past campaign history stay in your workspace. Scheduled campaigns they created are cancelled.</p>
      {emp.assigned_leads > 0 && <Field label={`Give their ${emp.assigned_leads === 1 ? 'lead' : `${emp.assigned_leads} leads`} to`}><select className="input" value={to} onChange={(e) => setTo(e.target.value)}><option value="">Leave unassigned</option>{others.map((o) => <option key={o.id} value={o.id}>{o.name || o.email}</option>)}</select></Field>}
      <div className="mt-3"><ErrorNote error={err} /></div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={async () => { try { await api.del(`/api/team/employees/${emp.id}`, { reassign_to: to || null }); toast(`${emp.name || emp.email} removed`); onClose(); } catch (e: any) { setErr(e.message); } }}>Remove employee</Button></div>
    </Modal>
  );
}
