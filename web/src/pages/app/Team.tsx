import { useEffect, useState } from 'react';
import { ShieldCheck, UserPlus, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { Avatar, Button, Card, InviteLinkModal, type InviteLink, Empty, ErrorNote, Field, Modal, PageHeader, Loading, Spinner, StatusBadge, Tabs, Toggle } from '../../components/ui';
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
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Employees" subtitle={<>Set each person’s Pages, what they can do and what they can see in one place. Seats used: <b>{data.seats_used} / {data.seat_limit}</b></>}
        actions={<Button onClick={() => setInvite(true)} disabled={full} title={full ? 'Upgrade your plan to add seats' : ''}><UserPlus className="h-4 w-4" />Add employee</Button>} />
      {full && <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">All seats are in use. Upgrade your plan in Billing to invite more people.</p>}
      <Card pad={false}>
        {!data.employees.length ? <Empty icon={<Users className="h-5 w-5" />} title="No employees yet" body="Invite teammates and decide exactly which Pages, leads and actions they can access." /> : (
          <div className="overflow-x-auto"><table className="w-full">
            <thead className="border-b border-stone-200 dark:border-stone-800"><tr><th className="th">Employee</th><th className="th">Status</th><th className="th">Pages</th><th className="th">Access</th><th className="th">Activity (30d)</th><th className="th">Last login</th><th className="th" /></tr></thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {data.employees.map((e: any) => (
                <tr key={e.id}>
                  <td className="td"><div className="flex items-center gap-3"><Avatar name={e.name || e.email} size={32} /><div><p className="font-medium">{e.name || '—'}</p><p className="muted text-xs">{e.email}</p></div></div></td>
                  <td className="td"><StatusBadge status={e.status === 'suspended' ? 'deactivated' : e.status} /></td>
                  <td className="td text-xs">{e.page_ids.length ? e.page_ids.map(pageName).join(', ') : <span className="muted">None</span>}</td>
                  <td className="td text-xs">{(e.access && matchTemplate({ permissions: e.permissions, access: e.access, limits: e.limits ?? {}, page_ids: [] }, templates.all)?.name) || `Custom · ${e.permissions.length} permissions`}<br /><span className="muted">{e.assigned_leads} assigned leads</span></td>
                  <td className="td text-xs">{fmt(e.messages_sent_30d)} messages · {e.campaigns} campaigns</td>
                  <td className="td muted text-xs">{ago(e.last_login_at)}<br />{e.active_sessions} active session(s)</td>
                  <td className="td whitespace-nowrap text-right">
                    <Button size="sm" variant="secondary" onClick={() => setEdit(e)}>Edit access</Button>
                    {e.status === 'invited' && <Button size="sm" variant="ghost" onClick={() => getLink(e.email, `/api/team/employees/${e.id}/resend`)}>Invite link</Button>}
                    {e.status === 'active' && <Button size="sm" variant="ghost" onClick={() => act(`/api/team/employees/${e.id}/revoke-sessions`)}>Sign out</Button>}
                    {e.status !== 'invited' && <Button size="sm" variant="ghost" onClick={() => act(`/api/team/employees/${e.id}/status`, { active: e.status !== 'active' })}>{e.status === 'active' ? 'Deactivate' : 'Reactivate'}</Button>}
                    <Button size="sm" variant="ghost" onClick={() => setRemove(e)}>Remove</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Card>
      {data.pending_joins?.length > 0 && (
        <Card className="mt-4">
          <h2 className="font-semibold">Waiting to join</h2>
          <p className="muted mb-3 text-sm">These people already have their own Page Hero account. They join your team when they open the invite link and sign in with their password.</p>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {data.pending_joins.map((j: any) => (
              <li key={j.email} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span><b>{j.name || j.email}</b> <span className="muted">{j.email} · invited {ago(j.created_at)}</span></span>
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => getLink(j.email, '/api/team/joins/resend', { email: j.email })}>Invite link</Button>
                  <Button size="sm" variant="ghost" onClick={() => act('/api/team/joins/cancel', { email: j.email })}>Cancel</Button>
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
  return <div className="grid gap-2 sm:grid-cols-2">{pages.map((p) => <label key={p.id} className="flex items-center gap-2 rounded-lg border border-stone-200 p-2.5 text-sm dark:border-stone-700"><input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => set(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} />{p.name}</label>)}</div>;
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

const CAN_DO: [string, string[]][] = [
  ['Workspace', ['view_dashboard', 'view_pages', 'connect_pages', 'view_logs', 'view_employee_activity']],
  ['Leads & inbox', ['view_leads', 'view_inbox', 'reply_conversations', 'send_individual', 'assign_leads', 'add_notes', 'manage_labels', 'export_leads']],
  ['Campaigns & templates', ['create_campaigns', 'delete_draft_campaigns', 'run_campaigns', 'schedule_campaigns', 'cancel_campaigns', 'view_campaign_results', 'view_campaign_recipients', 'export_campaign_results', 'manage_templates']],
];

function Choice<T extends string>({ label, hint, value, onChange, options }: { label: string; hint?: string; value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <span><span className="text-sm font-medium">{label}</span>{hint && <span className="muted block text-xs">{hint}</span>}</span>
      <select className="input max-w-[170px]" value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </div>
  );
}

type Tab = 'pages' | 'do' | 'see' | 'limits';

function AccessEditor({ value, onChange, pages, cat, templates }: { value: Setup; onChange: (s: Setup) => void; pages: any[]; cat: any; templates: ReturnType<typeof useTemplates> }) {
  const [tab, setTab] = useState<Tab>('pages');
  const [naming, setNaming] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const current = matchTemplate(value, templates.all);
  // Remember which template the owner started from, so "Save" can offer to update it.
  const [startedFrom, setStartedFrom] = useState<Template | undefined>(current);
  useEffect(() => { if (current) setStartedFrom(current); }, [current?.id]);
  useEffect(() => {
    if (tab !== 'see') return;
    api.post('/api/team/employees/preview', { permissions: value.permissions, access: value.access }).then((r: any) => setPreview(r.preview)).catch(() => {});
  }, [tab, value.permissions, value.access]);

  const perm = (k: string) => value.permissions.includes(k);
  const setPerm = (k: string, on: boolean) => onChange({ ...value, permissions: on ? [...value.permissions, k] : value.permissions.filter((x) => x !== k) });
  const setA = <K extends keyof Access>(k: K) => (v: Access[K]) => onChange({ ...value, access: { ...value.access, [k]: v } });
  const apply = (id: string) => {
    const t = templates.all.find((x) => x.id === id); if (!t) return;
    onChange({ ...value, permissions: [...t.permissions], access: { ...t.access }, limits: { ...(t.limits ?? {}) } });
    setStartedFrom(t); setNote(null);
  };
  const save = async () => {
    if (!naming?.trim()) return;
    setErr(null);
    try {
      const r: any = await api.post('/api/team/templates', { name: naming.trim(), permissions: value.permissions, access: value.access, limits: cleanLimits(value.limits) });
      setNote(r.updated ? `Updated “${r.name}”.` : `Saved “${r.name}”. Pick it next time you invite someone.`);
      setNaming(null); templates.reload();
    } catch (e: any) { setErr(e.message); }
  };
  const edited = !current && startedFrom;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-stone-900/50">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-[220px] flex-1">
            <span className="label">Access template</span>
            <select className="input" value={current?.id ?? ''} onChange={(e) => apply(e.target.value)}>
              {!current && <option value="">{edited ? `Custom (changed from ${startedFrom!.name})` : 'Custom'}</option>}
              <optgroup label="Built-in">{(templates.data?.builtin ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}: {t.description}</option>)}</optgroup>
              {!!templates.data?.saved.length && <optgroup label="Your templates">{templates.data.saved.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
            </select>
          </label>
          {naming === null
            ? <Button variant="secondary" onClick={() => { setNaming(edited && !startedFrom!.builtin ? startedFrom!.name : ''); setNote(null); }}>Save as template</Button>
            : (
              <div className="flex flex-1 items-end gap-2">
                <label className="flex-1"><span className="label">Template name</span>
                  <input className="input" autoFocus placeholder="e.g. Support agent" value={naming} maxLength={60}
                    onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setNaming(null); }} /></label>
                <Button onClick={save} disabled={!naming.trim()}>Save</Button>
                <Button variant="ghost" onClick={() => setNaming(null)}>Cancel</Button>
              </div>
            )}
        </div>
        <p className="muted mt-2 text-xs">{naming !== null
          ? 'Saves what they can do, what they can see and their limits. Pages are picked per person. Using an existing name updates that template.'
          : 'A template fills in everything below. You can still change any setting for this person.'}</p>
        {note && <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">{note}</p>}
        {err && <div className="mt-2"><ErrorNote error={err} /></div>}
      </div>

      <div className="-mx-1 overflow-x-auto px-1"><Tabs<Tab> value={tab} onChange={setTab} items={[
        { value: 'pages', label: `Pages & leads${value.page_ids.length ? ` (${value.page_ids.length})` : ''}` },
        { value: 'do', label: 'What they can do' },
        { value: 'see', label: 'What they can see' },
        { value: 'limits', label: 'Limits' },
      ]} /></div>

      {tab === 'pages' && (
        <div className="space-y-5">
          <div><p className="label">Pages they work on</p>
            {pages.length ? <PageChecks pages={pages} sel={value.page_ids} set={(page_ids) => onChange({ ...value, page_ids })} /> : <p className="muted text-sm">Connect a Facebook Page first.</p>}</div>
          <div><p className="label">Which conversations they get</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {([['assigned_pages', 'All on their Pages', 'Every conversation on the Pages above.'],
                ['assigned_leads', 'Only assigned to them', 'Conversations you or a teammate assign to them.'],
                ['all', 'Every Page', 'All conversations in the workspace, on any Page.']] as const).map(([v, t, d]) => (
                <label key={v} className={`cursor-pointer rounded-lg border p-3 text-sm ${value.access.lead_scope === v ? 'border-brand-600 ring-1 ring-brand-600' : 'border-stone-200 dark:border-stone-700'}`}>
                  <input type="radio" className="sr-only" checked={value.access.lead_scope === v} onChange={() => setA('lead_scope')(v)} />
                  <span className="font-medium">{t}</span><span className="muted mt-0.5 block text-xs">{d}</span>
                </label>
              ))}
            </div></div>
        </div>
      )}

      {tab === 'do' && (
        <div className="grid gap-x-8 md:grid-cols-2">
          {CAN_DO.map(([g, keys]) => (
            <div key={g} className="mb-4"><p className="mb-1 text-sm font-semibold">{g}</p>
              {keys.map((k) => <Toggle key={k} label={cat.permissions[k]} checked={perm(k)} onChange={(v) => setPerm(k, v)} />)}
              {g === 'Campaigns & templates' && <Toggle label="Campaigns need my approval" hint="Their campaigns wait for you before anything is sent." checked={value.access.campaign_approval} onChange={setA('campaign_approval')} />}
            </div>
          ))}
          <p className="muted flex items-center gap-2 text-xs md:col-span-2"><ShieldCheck className="h-4 w-4" />Employees can never manage other employees, billing or workspace settings.</p>
        </div>
      )}

      {tab === 'see' && (
        <div className="grid gap-6 md:grid-cols-5">
          <div className="md:col-span-3">
            <p className="mb-1 text-sm font-semibold">Customers</p>
            <Choice label="Name" value={value.access.customer_name} onChange={setA('customer_name')} options={[['show', 'Full name'], ['mask', 'Partly hidden']]}
              hint={value.access.customer_name === 'mask' ? 'Shows about a quarter, e.g. “Muhamm** ***** ****”.' : undefined} />
            <Choice label="Profile photo" value={value.access.customer_photo} onChange={setA('customer_photo')} options={[['show', 'Show'], ['blur', 'Placeholder'], ['hide', 'Hide']]} />
            <Toggle label="Phone number" checked={value.access.show_phone} onChange={setA('show_phone')} />
            <Toggle label="Email address" checked={value.access.show_email} onChange={setA('show_email')} />
            <Toggle label="Full PSID" hint="Off shows only the last 4 digits." checked={value.access.show_psid} onChange={setA('show_psid')} />
            <Toggle label="Conversation history" checked={perm('view_conversation_history')} onChange={(v) => setPerm('view_conversation_history', v)} />
            <Toggle label="Notes" checked={perm('view_notes')} onChange={(v) => setPerm('view_notes', v)} />
            <Toggle label="Labels" checked={perm('view_labels')} onChange={(v) => setPerm('view_labels', v)} />
            <p className="mb-1 mt-4 text-sm font-semibold">Facebook Pages</p>
            <Choice label="Page name" value={value.access.page_name}
              // A visible photo or link would give the Page away, so hiding the name switches them off too.
              onChange={(v) => onChange({ ...value, access: { ...value.access, page_name: v, ...(v === 'hide' ? { show_page_photo: false, show_page_link: false } : {}) } })} options={[['show', 'Show'], ['mask', 'Partly hidden'], ['hide', 'Hidden']]}
              hint={value.access.page_name === 'hide' ? 'They see a short code, e.g. “Page 3F2A”. The photo and link are switched off too.' : value.access.page_name === 'mask' ? 'Shows about a quarter, e.g. “Ahmed ******* *****”.' : undefined} />
            <Toggle label="Page photo" checked={value.access.show_page_photo} onChange={setA('show_page_photo')} />
            <Toggle label="Page link and ID" checked={value.access.show_page_link} onChange={setA('show_page_link')} />
          </div>
          <div className="md:col-span-2">
            <div className="sticky top-0 rounded-xl border border-stone-200 p-4 dark:border-stone-700">
              <p className="mb-3 text-xs font-medium text-stone-500">What they’ll see</p>
              {preview ? (<>
                <div className="flex items-center gap-3"><Avatar name={preview.name || '?'} src={preview.profile_pic_url} blur={preview.photo_mode === 'blur'} size={44} /><div className="min-w-0"><p className="truncate font-semibold">{preview.name}</p><p className="muted truncate text-xs">{preview.page_name}</p></div></div>
                <dl className="mt-3 space-y-1 text-xs">
                  <div className="flex justify-between gap-2"><dt className="muted">Photo</dt><dd>{preview.photo_mode === 'show' ? 'visible' : preview.photo_mode === 'blur' ? 'placeholder' : 'hidden'}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="muted">PSID</dt><dd className="font-mono">{preview.psid}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="muted">Phone</dt><dd>{preview.phone ?? '—'}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="muted">Email</dt><dd className="truncate">{preview.email ?? '—'}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="muted">Page link</dt><dd>{preview.page_link ? 'visible' : 'hidden'}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="muted">Notes</dt><dd>{'notes' in preview ? 'visible' : 'hidden'}</dd></div>
                </dl>
              </>) : <Spinner />}
              <p className="muted mt-3 text-xs">Uses your newest conversation. Hidden details never reach their browser.</p>
            </div>
          </div>
        </div>
      )}

      {tab === 'limits' && (
        <div><p className="mb-2 text-sm"><span className="font-semibold">Sending limits</span> <span className="muted">(optional; the stricter of these and your plan applies)</span></p>
          <div className="grid gap-3 sm:grid-cols-4">
            {([['max_campaigns_per_day', 'Campaigns / day'], ['max_messages_per_campaign', 'Messages / campaign'], ['max_messages_per_day', 'Messages / day'], ['max_scheduled_campaigns', 'Scheduled at once']] as const).map(([k, l]) => (
              <Field key={k} label={l}><input className="input" type="number" min={0} placeholder="No limit" value={value.limits[k] ?? ''}
                onChange={(e) => onChange({ ...value, limits: { ...value.limits, [k]: e.target.value === '' ? null : Number(e.target.value) } })} /></Field>
            ))}
          </div>
        </div>
      )}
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
    if (!confirm(`Delete the template “${t.name}”? Employees who were set up with it keep their access.`)) return;
    setBusy(t.id);
    try { await api.del(`/api/team/templates/${t.id}`); templates.reload(); } catch (e: any) { alert(e.message); } finally { setBusy(null); }
  };
  return (
    <Card className="mt-4" title="Your access templates">
      <p className="muted mb-2 text-sm">Pick one when you invite or edit an employee. To change a template, set up access the way you want and save it under the same name.</p>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {saved.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span><b>{t.name}</b> <span className="muted">· {t.permissions.length} permissions · names {t.access.customer_name === 'show' ? 'shown' : 'partly hidden'} · Page names {t.access.page_name === 'show' ? 'shown' : t.access.page_name === 'mask' ? 'partly hidden' : 'hidden'}</span></span>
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
      {emp.assigned_leads > 0 && <Field label={`Reassign their ${emp.assigned_leads} lead(s) to`}><select className="input" value={to} onChange={(e) => setTo(e.target.value)}><option value="">Leave unassigned</option>{others.map((o) => <option key={o.id} value={o.id}>{o.name || o.email}</option>)}</select></Field>}
      <div className="mt-3"><ErrorNote error={err} /></div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={async () => { try { await api.del(`/api/team/employees/${emp.id}`, { reassign_to: to || null }); onClose(); } catch (e: any) { setErr(e.message); } }}>Remove employee</Button></div>
    </Modal>
  );
}
