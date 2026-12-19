import { useEffect, useState } from 'react';
import { ShieldCheck, UserPlus, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { Avatar, Badge, Button, Card, CopyButton, Empty, ErrorNote, Field, Modal, PageHeader, Loading, Spinner, StatusBadge, Toggle } from '../../components/ui';
import { ago, fmt } from '../../lib/format';

export function Employees() {
  const { data, error, reload } = useApi<any>('/api/team/employees');
  const cat = useApi<any>('/api/team/permissions');
  const pages = useApi<any[]>('/api/pages');
  const [invite, setInvite] = useState(false);
  const [edit, setEdit] = useState<any>(null);
  const [remove, setRemove] = useState<any>(null);
  const [link, setLink] = useState<{ email: string; url: string; emailSent: boolean; existing?: boolean } | null>(null);
  if (!data || !cat.data) return <Loading error={error || cat.error} retry={() => { reload(); cat.reload(); }} />;
  const full = data.seats_used >= data.seat_limit;
  const pageName = (id: string) => pages.data?.find((p) => p.id === id)?.name ?? 'Page';
  const act = async (url: string, body?: any) => { try { await api.post(url, body); reload(); } catch (e: any) { alert(e.message); } };
  const getLink = async (email: string, url: string, body?: any) => {
    try { const r: any = await api.post(url, body); setLink({ email, url: r.invite_url, emailSent: r.email_sent }); reload(); } catch (e: any) { alert(e.message); }
  };
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Employees" subtitle={<>Employees share your workspace’s message quota. Seats used: <b>{data.seats_used} / {data.seat_limit}</b></>}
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
                  <td className="td text-xs">{e.permissions.length} permissions<br /><span className="muted">{e.assigned_leads} assigned leads</span></td>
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
      <InviteModal open={invite} onClose={(r) => { setInvite(false); reload(); if (r) setLink(r); }} pages={pages.data ?? []} />
      <Modal open={!!link} onClose={() => setLink(null)} title="Invite link">
        {link && <div className="space-y-3 text-sm">
          <p>{link.emailSent ? <>We emailed this link to <b>{link.email}</b>. If it doesn't arrive, send them the link yourself.</> : <>Email isn't set up on this site yet, so no email was sent. Send this link to <b>{link.email}</b> yourself, on WhatsApp for example.</>}</p>
          {link.existing && <p className="muted">They already have a Page Hero account. They sign in with their own password to join your team.</p>}
          <div className="flex gap-2"><input className="input flex-1 font-mono text-xs" readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} /><CopyButton text={link.url} /></div>
          <p className="muted text-xs">The link works once and expires in 3 days. Getting a new link turns off the old one.</p>
        </div>}
      </Modal>
      {edit && <EditModal emp={edit} cat={cat.data} pages={pages.data ?? []} onClose={() => { setEdit(null); reload(); }} />}
      {remove && <RemoveModal emp={remove} others={data.employees.filter((x: any) => x.id !== remove.id && x.status === 'active')} onClose={() => { setRemove(null); reload(); }} />}
    </div>
  );
}

function PageChecks({ pages, sel, set }: { pages: any[]; sel: string[]; set: (v: string[]) => void }) {
  return <div className="grid gap-2 sm:grid-cols-2">{pages.map((p) => <label key={p.id} className="flex items-center gap-2 rounded-lg border border-stone-200 p-2.5 text-sm dark:border-stone-700"><input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => set(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} />{p.name}</label>)}</div>;
}

function InviteModal({ open, onClose, pages }: { open: boolean; onClose: (link?: { email: string; url: string; emailSent: boolean; existing?: boolean }) => void; pages: any[] }) {
  const [f, setF] = useState({ email: '', name: '', preset: 'agent' });
  const [sel, setSel] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const send = async () => {
    if (sending) return;
    setErr(null); setSending(true);
    try {
      const r: any = await api.post('/api/team/employees', { ...f, page_ids: sel });
      const email = f.email; setF({ email: '', name: '', preset: 'agent' }); setSel([]);
      onClose({ email, url: r.invite_url, emailSent: r.email_sent, existing: r.existing_account });
    } catch (e: any) { setErr(e.message); } finally { setSending(false); }
  };
  return (
    <Modal open={open} onClose={() => onClose()} title="Invite an employee">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        </div>
        <Field label="Starting permissions" hint="You can fine-tune every permission after inviting.">
          <select className="input" value={f.preset} onChange={(e) => setF({ ...f, preset: e.target.value })}>
            <option value="agent">Inbox agent: read and reply to conversations</option>
            <option value="campaigner">Campaigner: inbox plus campaigns and labels</option>
            <option value="none">No access, I'll choose everything</option>
          </select>
        </Field>
        <div><p className="label">Pages they can access</p><PageChecks pages={pages} sel={sel} set={setSel} /></div>
        <ErrorNote error={err} />
        <div className="flex justify-end"><Button onClick={send} disabled={!f.email} loading={sending}>Send invite</Button></div>
      </div>
    </Modal>
  );
}

const GROUPS: [string, string[]][] = [
  ['Workspace', ['view_dashboard', 'view_pages', 'view_page_identity', 'connect_pages', 'view_logs', 'view_employee_activity']],
  ['Leads & inbox', ['view_leads', 'view_inbox', 'view_conversation_history', 'reply_conversations', 'send_individual', 'assign_leads', 'add_notes', 'view_notes', 'manage_labels', 'view_labels', 'export_leads']],
  ['Customer profile visibility', ['view_full_name', 'view_profile_picture', 'view_phone', 'view_email', 'view_psid']],
  ['Campaigns & templates', ['create_campaigns', 'delete_draft_campaigns', 'run_campaigns', 'schedule_campaigns', 'cancel_campaigns', 'view_campaign_results', 'view_campaign_recipients', 'export_campaign_results', 'manage_templates']],
];

function EditModal({ emp, cat, pages, onClose }: { emp: any; cat: any; pages: any[]; onClose: () => void }) {
  const [perms, setPerms] = useState<string[]>(emp.permissions);
  const [sel, setSel] = useState<string[]>(emp.page_ids);
  const [lim, setLim] = useState<any>(emp.limits ?? {});
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setErr(null);
    const num = (v: any) => (v === '' || v == null ? null : Number(v));
    try {
      await api.put(`/api/team/employees/${emp.id}`, { permissions: perms, page_ids: sel, limits: { max_campaigns_per_day: num(lim.max_campaigns_per_day), max_messages_per_campaign: num(lim.max_messages_per_campaign), max_messages_per_day: num(lim.max_messages_per_day), max_scheduled_campaigns: num(lim.max_scheduled_campaigns) } });
      onClose();
    } catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal open onClose={onClose} title={`Access for ${emp.name || emp.email}`} wide>
      <div className="space-y-6">
        <div><p className="label">Pages</p><PageChecks pages={pages} sel={sel} set={setSel} /></div>
        <div className="grid gap-x-8 md:grid-cols-2">
          {GROUPS.map(([g, keys]) => (
            <div key={g} className="mb-4"><p className="mb-1 text-sm font-semibold">{g}</p>
              {keys.map((k) => <Toggle key={k} label={cat.permissions[k]} checked={perms.includes(k)} onChange={(v) => setPerms(v ? [...perms, k] : perms.filter((x) => x !== k))} />)}
            </div>
          ))}
        </div>
        <p className="muted flex items-center gap-2 text-xs"><ShieldCheck className="h-4 w-4" />Employees can never manage other employees, billing or security settings.</p>
        <div><p className="mb-2 text-sm font-semibold">Optional sending limits <span className="muted font-normal">(the stricter of these and your workspace quota applies)</span></p>
          <div className="grid gap-3 sm:grid-cols-4">
            {[['max_campaigns_per_day', 'Campaigns / day'], ['max_messages_per_campaign', 'Messages / campaign'], ['max_messages_per_day', 'Messages / day'], ['max_scheduled_campaigns', 'Scheduled at once']].map(([k, l]) => (
              <Field key={k} label={l}><input className="input" type="number" min={0} placeholder="No limit" value={lim[k] ?? ''} onChange={(e) => setLim({ ...lim, [k]: e.target.value })} /></Field>
            ))}
          </div>
        </div>
        <ErrorNote error={err} />
        <div className="flex justify-end"><Button onClick={save}>Save access</Button></div>
      </div>
    </Modal>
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

export function Security() {
  const { data, setData, error, reload } = useApi<any>('/api/team/security');
  const emps = useApi<any>('/api/team/employees');
  const [draft, setDraft] = useState<any>(null);
  const [preview, setPreview] = useState<any>(null);
  const [empId, setEmpId] = useState('');
  const [saved, setSaved] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  useEffect(() => { if (data && !draft) setDraft(data); }, [data]);
  useEffect(() => {
    if (!draft) return;
    const { tenant_id, updated_at, ...settings } = draft; void tenant_id; void updated_at;
    api.post('/api/team/security/preview', { settings, employee_id: empId || null }).then(setPreview).catch(() => {});
  }, [draft, empId]);
  if (!draft) return <Loading error={error} retry={reload} />;
  const set = (k: string) => (v: any) => { setDraft({ ...draft, [k]: v }); setSaved(false); };
  const save = async () => {
    const { tenant_id, updated_at, ...settings } = draft; void tenant_id; void updated_at;
    setSaveErr(null);
    try { setData(await api.put('/api/team/security', settings)); setSaved(true); } catch (e: any) { setSaveErr(e.message); }
  };
  const p = preview?.preview;
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Security & privacy" subtitle="Control what employees can see. These rules are enforced on the server, so hidden data never reaches their browser." actions={<Button onClick={save}>{saved ? 'Saved' : 'Save changes'}</Button>} />
      {saveErr && <div className="mb-4"><ErrorNote error={saveErr} /></div>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Customer profiles">
            <Toggle label="Hide customer profiles" hint="Employees see a masked name and no photo, phone or email." checked={draft.hide_customer_profiles} onChange={set('hide_customer_profiles')} />
            <Toggle label="Mask customer names" hint="Shows about a quarter of the name, e.g. “Muhamm** ***** ****”." checked={draft.mask_customer_names} onChange={set('mask_customer_names')} />
            <div className="flex items-center justify-between py-2"><span className="text-sm font-medium">Customer photos</span>
              <select className="input max-w-[160px]" value={draft.customer_photo_mode} onChange={(e) => set('customer_photo_mode')(e.target.value)}><option value="show">Show</option><option value="blur">Placeholder</option><option value="hide">Hide</option></select></div>
            <Toggle label="Hide phone numbers" checked={draft.hide_phone} onChange={set('hide_phone')} />
            <Toggle label="Hide email addresses" checked={draft.hide_email} onChange={set('hide_email')} />
            <Toggle label="Mask PSIDs" checked={draft.hide_psid} onChange={set('hide_psid')} />
          </Card>
          <Card title="Facebook Pages">
            <Toggle label="Mask Page names" checked={draft.mask_page_names} onChange={set('mask_page_names')} />
            <Toggle label="Hide Page photos" checked={draft.hide_page_photos} onChange={set('hide_page_photos')} />
            <Toggle label="Hide Page links and IDs" checked={draft.hide_page_links} onChange={set('hide_page_links')} />
            <p className="muted mt-2 text-xs">Employees only ever see the Pages assigned to them on the Employees screen.</p>
          </Card>
          <Card title="Access & campaigns">
            <div className="flex items-center justify-between gap-4 py-2"><span><span className="text-sm font-medium">Which leads employees see</span><span className="muted block text-xs">Always limited to their assigned Pages unless “All leads”.</span></span>
              <select className="input max-w-[220px]" value={draft.employee_lead_scope} onChange={(e) => set('employee_lead_scope')(e.target.value)}>
                <option value="assigned_pages">Leads on assigned Pages</option><option value="assigned_leads">Only leads assigned to them</option><option value="all">All leads</option></select></div>
            <Toggle label="Require admin approval for employee campaigns" checked={draft.require_campaign_approval} onChange={set('require_campaign_approval')} />
            <Toggle label="Block lead exports by employees" hint="Overrides the per-employee export permission." checked={draft.restrict_lead_export} onChange={set('restrict_lead_export')} />
          </Card>
        </div>
        <div>
          <Card title="What an employee will see" className="sticky top-4">
            <select className="input mb-4" value={empId} onChange={(e) => setEmpId(e.target.value)}>
              <option value="">Typical inbox agent</option>{(emps.data?.employees ?? []).map((e: any) => <option key={e.id} value={e.id}>{e.name || e.email}</option>)}
            </select>
            {p ? (
              <div className="rounded-xl border border-stone-200 p-4 dark:border-stone-700">
                <div className="flex items-center gap-3"><Avatar name={p.name || '?'} src={p.profile_pic_url} blur={p.photo_mode === 'blur'} size={44} /><div><p className="font-semibold">{p.name}</p><p className="muted text-xs">{p.page_name}</p></div></div>
                <dl className="mt-3 space-y-1 text-xs">
                  <div className="flex justify-between"><dt className="muted">PSID</dt><dd className="font-mono">{p.psid}</dd></div>
                  <div className="flex justify-between"><dt className="muted">Phone</dt><dd>{p.phone ?? '—'}</dd></div>
                  <div className="flex justify-between"><dt className="muted">Email</dt><dd>{p.email ?? '—'}</dd></div>
                  <div className="flex justify-between"><dt className="muted">Page link</dt><dd>{p.page_link ? 'visible' : 'hidden'}</dd></div>
                  <div className="flex justify-between"><dt className="muted">Notes</dt><dd>{'notes' in p ? 'visible' : 'hidden'}</dd></div>
                </dl>
              </div>
            ) : <Spinner />}
            <p className="muted mt-3 text-xs">Preview uses your unsaved changes{empId ? ' and that employee’s permissions' : ''}. <Badge tone="blue">Server-side</Badge></p>
          </Card>
        </div>
      </div>
    </div>
  );
}
