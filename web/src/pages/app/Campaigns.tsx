import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Check, Download, Megaphone, Plus } from 'lucide-react';
import { api, download } from '../../lib/api';
import { useApi, useRealtime } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Bar, Button, Card, Count, Empty, ErrorNote, Field, LabelChip, Menu, PageHeader, Loading, Spinner, Stat, StatusBadge, confirmDialog, toast } from '../../components/ui';
import { ago, dt, fmt, renderTemplate } from '../../lib/format';

export function CampaignList() {
  const { data, loading, reload } = useApi<any[]>('/api/campaigns');
  const { can, isAdmin } = useAuth();
  useRealtime('campaign', () => reload());
  const done: Record<string, string> = { approve: 'Campaign approved', pause: 'Campaign paused', resume: 'Campaign resumed', cancel: 'Campaign cancelled' };
  const act = async (id: string, a: string) => { try { await api.post(`/api/campaigns/${id}/${a}`); toast(done[a] ?? 'Done'); reload(); } catch (e: any) { toast(e.message, 'error'); } };
  const cancel = async (c: any) => { if (await confirmDialog({ title: `Cancel “${c.name}”?`, body: 'Messages that have not gone out yet will not be sent. Messages already sent stay sent.', confirm: 'Cancel campaign', danger: true })) act(c.id, 'cancel'); };
  const remove = async (c: any) => {
    if (!(await confirmDialog({ title: `Delete “${c.name}”?`, body: 'This cannot be undone.', confirm: 'Delete draft', danger: true }))) return;
    try { await api.del(`/api/campaigns/${c.id}`); toast('Draft deleted'); reload(); } catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Campaigns" subtitle="Bulk Utility messages, sent at a steady pace to stay within Meta’s limits."
        actions={can('create_campaigns') && <Link to="/campaigns/new"><Button><Plus className="h-4 w-4" />New campaign</Button></Link>} />
      <Card pad={false}>
        {loading && !data ? <Spinner /> : !data?.length ? <Empty icon={<Megaphone className="h-5 w-5" />} title="No campaigns yet" body="Send an approved Utility template to a group of leads." action={can('create_campaigns') && <Link to="/campaigns/new"><Button>Create campaign</Button></Link>} /> : (
          <div className="overflow-x-auto"><table className="w-full">
            <thead className="border-b border-stone-200 dark:border-stone-800"><tr><th className="th">Campaign</th><th className="th">Status</th><th className="th">Progress</th><th className="th">Pages</th><th className="th">Created</th><th className="th" /></tr></thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {data.map((c) => {
                const done = c.sent_count + c.failed_count;
                const pct = c.total_recipients ? Math.round((done / c.total_recipients) * 100) : 0;
                return (
                  <tr key={c.id} className="transition-colors hover:bg-stone-50 dark:hover:bg-stone-800/50">
                    <td className="td"><Link to={`/campaigns/${c.id}`} className="font-medium transition-colors hover:text-brand-600">{c.name}</Link><p className="muted font-mono text-xs">{c.template_name}</p></td>
                    <td className="td"><StatusBadge status={c.status} />{c.scheduled_at && c.status === 'scheduled' && <p className="muted mt-1 text-xs">{dt(c.scheduled_at)}</p>}</td>
                    <td className="td w-56"><Bar pct={pct} /><p className="muted mt-1.5 font-mono text-xs tabular-nums">{fmt(c.sent_count)} sent · {fmt(c.failed_count)} failed · {fmt(c.total_recipients)} total</p></td>
                    <td className="td text-xs">{(c.page_names ?? []).join(', ')}</td>
                    <td className="td muted text-xs">{ago(c.created_at)}<br />{c.created_by_name}</td>
                    <td className="td whitespace-nowrap text-right">
                      <span className="inline-flex items-center gap-1">
                      {isAdmin && c.status === 'pending_approval' && <Button size="sm" onClick={() => act(c.id, 'approve')}>Approve</Button>}
                      {c.status === 'sending' && can('cancel_campaigns') && <Button size="sm" variant="secondary" onClick={() => act(c.id, 'pause')}>Pause</Button>}
                      {c.status === 'paused' && can('run_campaigns') && <Button size="sm" onClick={() => act(c.id, 'resume')}>Resume</Button>}
                      <Menu items={[
                        ['scheduled', 'sending', 'paused', 'pending_approval'].includes(c.status) && can('cancel_campaigns') && { label: 'Cancel campaign', onClick: () => cancel(c), danger: true },
                        ['draft', 'pending_approval'].includes(c.status) && can('delete_draft_campaigns') && { label: 'Delete', onClick: () => remove(c), danger: true },
                      ]} />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
      </Card>
    </div>
  );
}

const STEPS = ['Pages', 'Audience', 'Template', 'Review and send'];

export function CampaignWizard() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const { can, me } = useAuth();
  const pages = useApi<any[]>('/api/pages');
  const labels = useApi<any[]>('/api/labels');
  const templates = useApi<any[]>('/api/templates?status=approved');
  const [step, setStep] = useState(0);
  const [pageIds, setPageIds] = useState<string[]>([]);
  const [include, setInclude] = useState<string[]>([]);
  const [exclude, setExclude] = useState<string[]>([]);
  const [tplName, setTplName] = useState<string>('');
  const [values, setValues] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [schedule, setSchedule] = useState(false);
  const [when, setWhen] = useState('');
  const [agree, setAgree] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Preselect from "Send bulk" in the Library.
  useEffect(() => {
    const t = (templates.data ?? []).find((x) => x.id === sp.get('template'));
    if (t && !tplName) { setTplName(`${t.name}|${t.language}`); setValues([...t.example_values]); if (t.page_id) setPageIds([t.page_id]); }
  }, [templates.data]);

  useEffect(() => {
    if (!pageIds.length) { setCount(0); return; }
    api.post('/api/campaigns/audience-preview', { page_ids: pageIds, include_label_ids: include, exclude_label_ids: exclude }).then((r) => setCount(r.count)).catch(() => setCount(null));
  }, [pageIds, include, exclude]);

  // A template "name|language" is usable only if it is approved on every selected Page.
  const groups = new Map<string, any[]>();
  for (const t of templates.data ?? []) { const k = `${t.name}|${t.language}`; groups.set(k, [...(groups.get(k) ?? []), t]); }
  const usable = [...groups.entries()].filter(([, ts]) => pageIds.every((p) => ts.some((t) => t.page_id === p)));
  const chosen = groups.get(tplName)?.find((t) => pageIds.includes(t.page_id)) ?? groups.get(tplName)?.[0];
  const maxDate = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 16);

  const submit = async (launch: boolean) => {
    setErr(null); setBusy(true);
    try {
      const c = await api.post('/api/campaigns', { name: name || `${chosen.name} · ${new Date().toLocaleDateString()}`, template_id: chosen.id, page_ids: pageIds, include_label_ids: include, exclude_label_ids: exclude,
        variable_values: values.slice(0, chosen.variables_count), schedule_at: schedule && when ? new Date(when).toISOString() : null, compliance_confirmed: agree, launch });
      toast(!launch ? 'Draft saved' : needsApproval ? 'Sent to your admin for approval' : schedule ? 'Campaign scheduled' : 'Campaign started');
      nav(`/campaigns/${c.id}`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const needsApproval = me?.user.role === 'employee' && !can('run_campaigns');
  const canNext = [pageIds.length > 0, (count ?? 0) > 0, !!chosen && values.slice(0, chosen.variables_count).every((v) => v?.trim())][step] ?? true;
  const activePages = (pages.data ?? []).filter((p) => p.status === 'active');
  const togg = (arr: string[], set: (v: string[]) => void, id: string) => set(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="New campaign" />
      <ol className="mb-6 flex items-center gap-2 overflow-x-auto" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} className="flex shrink-0 items-center gap-2">
            {i > 0 && <span className={`h-px w-6 transition-colors duration-300 sm:w-10 ${i <= step ? 'bg-brand-600' : 'bg-stone-300 dark:bg-stone-700'}`} />}
            <button type="button" disabled={i >= step} onClick={() => setStep(i)} aria-current={i === step ? 'step' : undefined}
              className={`flex h-8 items-center gap-2 rounded-lg px-2 text-sm transition-colors ${i === step ? 'font-medium text-stone-900 dark:text-white' : i < step ? 'text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-stone-800' : 'text-stone-400 dark:text-stone-500'}`}>
              <span className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[11px] transition-colors duration-300 ${i < step ? 'bg-brand-600 text-white dark:text-stone-950' : i === step ? 'border border-brand-600 text-brand-600' : 'border border-stone-300 dark:border-stone-700'}`}>{i < step ? <Check className="h-3 w-3" strokeWidth={2.5} /> : i + 1}</span>{s}
            </button>
          </li>
        ))}
      </ol>
      <Card>
        <div key={step} className="fade-in">
        {step === 0 && (
          <div className="space-y-3">
          <div className="flex items-center justify-between text-sm">
            <p className="muted">Send from these Pages</p>
            {activePages.length > 1 && <button type="button" className="font-medium text-brand-600 hover:underline" onClick={() => setPageIds(pageIds.length === activePages.length ? [] : activePages.map((p) => p.id))}>{pageIds.length === activePages.length ? 'Clear all' : 'Select all'}</button>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {activePages.map((p) => (
              <label key={p.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition-colors ${pageIds.includes(p.id) ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-stone-200 hover:border-stone-300 dark:border-stone-700 dark:hover:border-stone-600'}`}>
                <input type="checkbox" checked={pageIds.includes(p.id)} onChange={() => togg(pageIds, setPageIds, p.id)} />
                <Avatar name={p.name} src={p.picture_url} size={32} /><div><p className="font-medium">{p.name}</p><p className="muted text-xs">{fmt(p.lead_count)} leads</p></div>
              </label>
            ))}
            {!pages.data?.length && <p className="muted text-sm">No Pages connected yet. <Link to="/pages" className="font-medium text-brand-600 hover:underline">Connect a Page</Link></p>}
          </div>
          </div>
        )}
        {step === 1 && (
          <div className="space-y-5">
            <p className="text-sm">Everyone on the selected Pages gets the message. Use labels to narrow it down.</p>
            <div><p className="label">Only include leads with any of these labels</p><LabelPicker labels={labels.data ?? []} sel={include} onToggle={(id) => togg(include, setInclude, id)} /></div>
            <div><p className="label">Exclude leads with any of these labels</p><LabelPicker labels={labels.data ?? []} sel={exclude} onToggle={(id) => togg(exclude, setExclude, id)} /></div>
            <div className="rounded-xl border border-stone-200 p-4 dark:border-stone-800"><p className="muted text-xs">Audience</p><p className="mt-1 text-[28px] font-medium leading-none tabular-nums">{count == null ? '…' : <Count n={count} />}<span className="muted ml-2 text-sm font-normal">{count === 1 ? 'lead' : 'leads'}</span></p><p className="muted mt-2 text-xs">{fmt(me?.usage.remaining)} messages left this cycle{count != null && me && count > me.usage.remaining ? ' · not enough for this audience' : ''}</p></div>
          </div>
        )}
        {step === 2 && (
          <div className="space-y-4">
            {usable.length === 0 && <p className="muted text-sm">No template is approved on every selected Page. <Link to="/library" className="font-medium text-brand-600 hover:underline">Add one in the Library</Link></p>}
            <div className="grid gap-3 md:grid-cols-2">
              {usable.map(([k, ts]) => (
                <label key={k} className={`cursor-pointer rounded-xl border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600 ${tplName === k ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-stone-200 hover:border-stone-300 dark:border-stone-700 dark:hover:border-stone-600'}`}>
                  <input type="radio" name="tpl" className="sr-only" checked={tplName === k} onChange={() => { setTplName(k); setValues(ts[0].example_values.map((v: string) => (v === 'Alex' ? '{name}' : v))); }} />
                  <p className="font-mono text-sm font-medium">{ts[0].name} <span className="muted font-sans text-xs">{ts[0].language}</span></p><p className="muted mt-1 text-sm">{ts[0].body_text}</p>
                </label>
              ))}
            </div>
            {chosen && (
              <div className="space-y-3 border-t border-stone-200 pt-4 dark:border-stone-800">
                <p className="label">Values <span className="font-normal">· type <code className="font-mono">{'{name}'}</code> to use each lead’s name</span></p>
                {Array.from({ length: chosen.variables_count }).map((_, i) => <input key={i} className="input" placeholder={`{{${i + 1}}}`} value={values[i] ?? ''} onChange={(e) => { const v = [...values]; v[i] = e.target.value; setValues(v); }} />)}
                <Bubble text={renderTemplate(chosen.body_text, values.map((v) => v.replace(/\{name\}/g, 'Alex')))} />
              </div>
            )}
          </div>
        )}
        {step === 3 && chosen && (
          <div className="space-y-5">
            <Field label="Campaign name" hint="Optional. Only your team sees it"><input className="input" placeholder={`${chosen.name} · ${new Date().toLocaleDateString()}`} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Stat label="Recipients" value={count ?? 0} /><Stat label="Pages" value={pageIds.length} /><Stat label="Template" value={<span className="font-mono text-base">{chosen.name}</span>} />
            </div>
            <Bubble text={renderTemplate(chosen.body_text, values.map((v) => v.replace(/\{name\}/g, 'Alex')))} />
            {can('schedule_campaigns') && (
              <div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={schedule} onChange={(e) => setSchedule(e.target.checked)} />Schedule for later (up to 3 days ahead)</label>
                {schedule && <input type="datetime-local" className="input mt-2 max-w-xs" min={new Date().toISOString().slice(0, 16)} max={maxDate} value={when} onChange={(e) => setWhen(e.target.value)} />}
              </div>
            )}
            <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-sm transition-colors ${agree ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-stone-300 dark:border-stone-700'}`}>
              <input type="checkbox" className="mt-0.5" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>I confirm this is a <span className="font-medium">transactional Utility message</span>, not marketing or a promotion. Every recipient has an existing conversation with these Pages, and the message follows Meta’s Messenger policies.</span>
            </label>
            {needsApproval && <p className="text-sm text-amber-700 dark:text-amber-300">Your workspace admin will review this campaign before it sends.</p>}
            <ErrorNote error={err} />
          </div>
        )}
        </div>
        <div className="mt-6 flex justify-between border-t border-stone-200 pt-4 dark:border-stone-800">
          <Button variant="ghost" onClick={() => (step ? setStep(step - 1) : nav('/campaigns'))}>{step ? 'Back' : 'Cancel'}</Button>
          {step < 3 ? <Button disabled={!canNext} onClick={() => setStep(step + 1)}>Next</Button> : (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => submit(false)} loading={busy} disabled={!agree}>Save draft</Button>
              <Button onClick={() => submit(true)} loading={busy} disabled={!agree || (schedule && !when)}>{needsApproval ? 'Submit for approval' : schedule ? 'Schedule' : `Send to ${fmt(count)}`}</Button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

function LabelPicker({ labels, sel, onToggle }: { labels: any[]; sel: string[]; onToggle: (id: string) => void }) {
  if (!labels.length) return <p className="muted text-sm">No labels yet. <Link to="/labels" className="font-medium text-brand-600 hover:underline">Create labels</Link></p>;
  return <div className="flex flex-wrap gap-2">{labels.map((l) => <LabelChip key={l.id} name={l.name} color={l.color} count={l.lead_count} on={sel.includes(l.id)} onClick={() => onToggle(l.id)} />)}</div>;
}

/** The message as the customer will see it in Messenger. */
function Bubble({ text }: { text: string }) {
  return (
    <div className="rounded-xl bg-stone-100 p-4 dark:bg-stone-800/60">
      <p className="muted mb-2 text-xs">Preview with example values</p>
      <div className="max-w-sm rounded-2xl rounded-bl-md bg-white px-4 py-2.5 text-sm shadow-sm dark:bg-stone-900">{text}</div>
    </div>
  );
}

export function CampaignDetail() {
  const { id } = useParams();
  const { data, error, reload } = useApi<any>(`/api/campaigns/${id}`);
  const { can } = useAuth();
  const [exportErr, setExportErr] = useState<string | null>(null);
  useRealtime('campaign', (d) => d.id === id && reload());
  if (!data) return <Loading error={error} retry={reload} />;
  const done = data.sent_count + data.failed_count;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={data.name} subtitle={<span className="flex items-center gap-2"><StatusBadge status={data.status} /> created {dt(data.created_at)}</span>}
        actions={can('export_campaign_results') && <Button variant="secondary" onClick={() => { setExportErr(null); download(`/api/campaigns/${id}/export`, `campaign-${id}.csv`).catch((e) => setExportErr(e.message)); }}><Download className="h-4 w-4" />Export results</Button>} />
      {exportErr && <div className="mb-4"><ErrorNote error={exportErr} /></div>}
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Recipients" value={data.total_recipients} /><Stat label="Sent" value={data.sent_count} /><Stat label="Failed" value={data.failed_count} />
        <Stat label="Progress" value={<Count n={data.total_recipients ? Math.round((done / data.total_recipients) * 100) : 0} format={(v) => `${v}%`} />} hint={data.status === 'sending' ? 'Sending at a steady pace' : data.completed_at ? `Finished ${ago(data.completed_at)}` : undefined} />
      </div>
      {data.total_recipients > 0 && <div className="mt-4"><Bar pct={(done / data.total_recipients) * 100} className="h-1" /></div>}
      {data.failure_reasons.length > 0 && (
        <Card title="Why messages failed, from Meta" className="mt-6">
          <ul className="space-y-2 text-sm">{data.failure_reasons.map((f: any) => <li key={f.error} className="flex justify-between gap-4"><span className="text-rose-700 dark:text-rose-400">{f.error}</span><span className="font-mono tabular-nums">{fmt(f.n)}</span></li>)}</ul>
        </Card>
      )}
      {can('view_campaign_recipients') && (
        <Card title="Recipients" className="mt-6" pad={false}>
          <div className="max-h-[60vh] overflow-auto"><table className="w-full">
            <thead className="sticky top-0 z-10 border-b border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900"><tr><th className="th">Lead</th><th className="th">Status</th><th className="th">Message ID</th><th className="th">Error</th><th className="th">Sent</th></tr></thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {data.recipients.map((r: any) => (
                <tr key={r.id}><td className="td"><span className="flex items-center gap-2"><Avatar name={r.name || '?'} src={r.profile_pic_url} size={24} />{r.name}</span></td><td className="td"><StatusBadge status={r.status} /></td>
                  <td className="td font-mono text-xs">{r.message_id ?? '—'}</td><td className="td text-xs text-rose-700 dark:text-rose-400">{r.error}</td><td className="td muted text-xs">{dt(r.sent_at)}</td></tr>
              ))}
              {!data.recipients.length && <tr><td colSpan={5} className="td muted text-center">Recipients are added when the campaign starts.</td></tr>}
            </tbody>
          </table></div>
        </Card>
      )}
    </div>
  );
}
