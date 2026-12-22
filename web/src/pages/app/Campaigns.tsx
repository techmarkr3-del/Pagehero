import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Check, Download, Megaphone, Plus } from 'lucide-react';
import { api, download } from '../../lib/api';
import { useApi, useRealtime } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { DateTimePick } from '../../components/DateRange';
import { Avatar, Badge, Button, Card, Empty, ErrorNote, Fill, PageHeader, Loading, Spinner, Stat, StatusBadge, Swap } from '../../components/ui';
import { ago, dt, fillsItself, fmt, renderTemplate, showTags, startingValues, templateTitle } from '../../lib/format';

export function CampaignList() {
  const { data, error, loading, reload } = useApi<any[]>('/api/campaigns');
  const { can, isAdmin } = useAuth();
  useRealtime('campaign', () => reload());
  const act = async (id: string, a: string) => { try { await api.post(`/api/campaigns/${id}/${a}`); reload(); } catch (e: any) { alert(e.message); } };
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Campaigns" subtitle="Send a template to many leads."
        actions={can('create_campaigns') && <Link to="/campaigns/new"><Button><Plus className="h-4 w-4" />New campaign</Button></Link>} />
      <Card pad={false}>
        {error && !data ? <Loading error={error} retry={reload} /> : loading && !data ? <Spinner /> : !data?.length ? <Empty icon={<Megaphone className="h-5 w-5" />} title="No campaigns yet" body="Send a template to many leads at once." action={can('create_campaigns') && <Link to="/campaigns/new"><Button>Create campaign</Button></Link>} /> : (
          <div className="overflow-x-auto"><table className="w-full">
            <thead className="border-b border-stone-200 dark:border-stone-800"><tr><th className="th">Campaign</th><th className="th">Status</th><th className="th">Progress</th><th className="th">Pages</th><th className="th">Created</th><th className="th" /></tr></thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {data.map((c) => {
                const done = c.sent_count + c.failed_count;
                const pct = c.total_recipients ? Math.round((done / c.total_recipients) * 100) : 0;
                return (
                  <tr key={c.id}>
                    <td className="td"><Link to={`/campaigns/${c.id}`} className="font-medium hover:text-brand-600">{c.name}</Link><p className="muted text-xs">{c.template_name}</p></td>
                    <td className="td"><StatusBadge status={c.status} />{c.scheduled_at && c.status === 'scheduled' && <p className="muted mt-1 text-xs">{dt(c.scheduled_at)}</p>}</td>
                    <td className="td w-56"><div className="h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700"><Fill pct={pct} /></div><p className="muted mt-1 text-xs">{fmt(c.sent_count)} sent · {fmt(c.failed_count)} failed · {fmt(c.total_recipients)} total</p></td>
                    <td className="td text-xs">{(c.page_names ?? []).join(', ')}</td>
                    <td className="td muted text-xs">{ago(c.created_at)}<br />{c.created_by_name}</td>
                    <td className="td text-right">
                      {c.status === 'draft' && can('create_campaigns') && <Link to={`/campaigns/new?draft=${c.id}`}><Button size="sm">Continue</Button></Link>}
                      {isAdmin && c.status === 'pending_approval' && <Button size="sm" onClick={() => act(c.id, 'approve')}>Approve</Button>}
                      {c.status === 'sending' && can('cancel_campaigns') && <Button size="sm" variant="secondary" onClick={() => act(c.id, 'pause')}>Pause</Button>}
                      {c.status === 'paused' && can('run_campaigns') && <Button size="sm" onClick={() => act(c.id, 'resume')}>Resume</Button>}
                      {['scheduled', 'sending', 'paused', 'pending_approval'].includes(c.status) && can('cancel_campaigns') && <Button size="sm" variant="ghost" onClick={() => confirm('Cancel this campaign? Unsent messages will not go out.') && act(c.id, 'cancel')}>Cancel campaign</Button>}
                      {['draft', 'pending_approval'].includes(c.status) && can('delete_draft_campaigns') && <Button size="sm" variant="ghost" onClick={async () => { if (!confirm(`Delete “${c.name}”? This cannot be undone.`)) return; try { await api.del(`/api/campaigns/${c.id}`); reload(); } catch (e: any) { alert(e.message); } }}>Delete</Button>}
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

/** A sample of the message, with a stand-in where each customer's name goes. */
const sample = (t: any, values: string[]) => renderTemplate(t.body_text, values.map(showTags));
/** The same template on several Pages, with every message it compares, is one choice. */
const groupKey = (t: any): string => t.variant_group ?? `${t.name}|${t.language}`;
/** What a datetime-local box expects: local time, not UTC. */
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** Tomorrow at 9 in the morning. */
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return localInput(d); };

const STEPS = ['Choose Pages', 'Audience', 'Template', 'Review & send'];

export function CampaignWizard() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const { can, me } = useAuth();
  const pages = useApi<any[]>('/api/pages');
  const labels = useApi<any[]>('/api/labels');
  const templates = useApi<any[]>('/api/templates?status=approved');
  const [step, setStep] = useState(0);
  // Steps slide the way the person is going: on from the right, back from the left.
  const [back, setBack] = useState(false);
  const goTo = (n: number) => { setBack(n < step); setStep(n); };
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
    if (!t || tplName) return;
    setTplName(groupKey(t)); setValues(startingValues(t));
    // Approved on one Page only: that is the one. Otherwise the choice is theirs.
    const on = [...new Set((templates.data ?? []).filter((x) => groupKey(x) === groupKey(t)).map((x) => x.page_id as string))];
    if (on.length === 1) setPageIds(on);
  }, [templates.data]);

  // "Continue" on a draft: fill in everything it was saved with.
  const draftId = sp.get('draft');
  const draft = useApi<any>(draftId ? `/api/campaigns/${draftId}/draft` : null);
  const [filled, setFilled] = useState(false);
  useEffect(() => {
    const d = draft.data;
    if (!d || filled || !pages.data || !templates.data) return;
    const t = templates.data.find((x) => x.id === d.template_id);
    setPageIds(d.page_ids.filter((id: string) => pages.data!.some((p) => p.id === id && p.status === 'active')));
    setInclude(d.include_label_ids); setExclude(d.exclude_label_ids); setName(d.name);
    if (t) { setTplName(groupKey(t)); setValues(d.variable_values); }
    if (d.scheduled_at && new Date(d.scheduled_at) > new Date()) { setSchedule(true); setWhen(localInput(new Date(d.scheduled_at))); }
    setFilled(true);
  }, [draft.data, pages.data, templates.data, filled]);

  useEffect(() => {
    if (!pageIds.length) { setCount(0); return; }
    api.post('/api/campaigns/audience-preview', { page_ids: pageIds, include_label_ids: include, exclude_label_ids: exclude }).then((r) => setCount(r.count)).catch(() => setCount(null));
  }, [pageIds, include, exclude]);

  // A template is usable only if one of its messages is approved on every selected Page.
  const groups = new Map<string, any[]>();
  for (const t of templates.data ?? []) if (!t.variant_off) groups.set(groupKey(t), [...(groups.get(groupKey(t)) ?? []), t]);
  const ready = (ts: any[]) => ts.filter((t) => pageIds.includes(t.page_id) && pageIds.every((p) => ts.some((x) => x.page_id === p && x.name === t.name))).sort((a, b) => a.name.localeCompare(b.name))[0];
  const approved = [...groups.entries()].map(([k, ts]) => ({ k, t: ready(ts), messages: new Set(ts.filter((x) => pageIds.includes(x.page_id)).map((x) => x.name)).size })).filter((u) => u.t);
  // One message goes to everyone, so only customer names can differ. A draft saved with its details typed in keeps them.
  const draftTpl = (templates.data ?? []).find((x) => x.id === draft.data?.template_id);
  const saved = (k: string): string[] | null => (draftTpl && groupKey(draftTpl) === k ? draft.data.variable_values : null);
  const valuesFor = (k: string, t: any) => saved(k) ?? startingValues(t);
  const usable = approved.filter((u) => fillsItself(u.t) || saved(u.k));
  const chatOnly = approved.length - usable.length;
  const picked = usable.find((u) => u.k === tplName);
  const chosen = picked?.t;
  const minDate = localInput(new Date());
  const maxDate = localInput(new Date(Date.now() + 3 * 86400000));

  const badTime = schedule && (when < minDate || when > maxDate);

  const submit = async (launch: boolean) => {
    setErr(null); setBusy(true);
    try {
      const c = await (draftId ? api.put : api.post)(`/api/campaigns${draftId ? `/${draftId}` : ''}`, { name: name || `${templateTitle(chosen)} · ${new Date().toLocaleDateString()}`, template_id: chosen.id, page_ids: pageIds, include_label_ids: include, exclude_label_ids: exclude,
        variable_values: values.slice(0, chosen.variables_count), schedule_at: schedule && when ? new Date(when).toISOString() : null, compliance_confirmed: agree, launch });
      nav(`/campaigns/${c.id}`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const needsApproval = me?.user.role === 'employee' && !can('run_campaigns');
  const canNext = [pageIds.length > 0, (count ?? 0) > 0, !!chosen && values.slice(0, chosen.variables_count).every((v) => v?.trim())][step] ?? true;
  const togg = (arr: string[], set: (v: string[]) => void, id: string) => set(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);

  if (draftId && !filled) return <Loading error={draft.error ?? pages.error ?? templates.error} retry={() => { draft.reload(); pages.reload(); templates.reload(); }} />;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={draftId ? 'Continue draft' : 'New campaign'} />
      {draft.data?.labels_missing && <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">A label this draft used was deleted. Check the audience before you send, it may now be larger.</p>}
      <ol className="mb-6 grid grid-cols-4 gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors duration-200 ${i === step ? 'border-brand-600 bg-brand-50 font-semibold text-brand-700 dark:bg-brand-500/10 dark:text-brand-200' : 'border-stone-200 dark:border-stone-800'}`}>
            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] transition-colors duration-200 ${i < step ? 'bg-emerald-500 text-white' : i === step ? 'bg-brand-600 text-white dark:text-stone-950' : 'bg-stone-200 dark:bg-stone-700'}`}><Swap id={i < step}>{i < step ? <Check className="h-3 w-3" /> : i + 1}</Swap></span>{s}
          </li>
        ))}
      </ol>
      <Card>
        <div key={step} className="anim-step" style={{ '--step-from': back ? '-16px' : '16px' } as CSSProperties}>
        {step === 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {(pages.data ?? []).filter((p) => p.status === 'active').map((p) => (
              <label key={p.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition-colors ${pageIds.includes(p.id) ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-stone-200 dark:border-stone-700'}`}>
                <input type="checkbox" checked={pageIds.includes(p.id)} onChange={() => togg(pageIds, setPageIds, p.id)} />
                <Avatar name={p.name} src={p.picture_url} size={32} /><div><p className="font-medium">{p.name}</p><p className="muted text-xs">{fmt(p.lead_count)} leads</p></div>
              </label>
            ))}
            {!pages.data?.length && <p className="muted">Connect a Page first.</p>}
          </div>
        )}
        {step === 1 && (
          <div className="space-y-5">
            <p className="text-sm">By default the audience is <b>everyone</b> on the selected Pages, except customers who opted out. Narrow it with labels:</p>
            <div><p className="label">Include labels</p><LabelPicker labels={labels.data ?? []} sel={include} onToggle={(id) => togg(include, setInclude, id)} /></div>
            <div><p className="label">Exclude labels</p><LabelPicker labels={labels.data ?? []} sel={exclude} onToggle={(id) => togg(exclude, setExclude, id)} /></div>
            <div className="rounded-xl bg-stone-50 p-4 dark:bg-stone-800"><p className="muted text-xs">Audience size</p><p className="text-2xl font-semibold">{count == null ? '…' : fmt(count)}</p><p className="muted text-xs">{fmt(me?.usage.remaining)} messages left this cycle</p></div>
          </div>
        )}
        {step === 2 && (
          <div className="space-y-4">
            {usable.length === 0 && <p className="muted text-sm">{chatOnly ? 'No template is ready for campaigns yet.' : 'No template is approved on every selected Page.'} <Link to="/library" className="text-brand-600">Add one in the Library.</Link></p>}
            <div className="grid gap-3 md:grid-cols-2">
              {usable.map(({ k, t, messages }) => (
                <label key={k} className={`cursor-pointer rounded-xl border p-4 transition-colors ${tplName === k ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-stone-200 dark:border-stone-700'}`}>
                  <input type="radio" className="hidden" checked={tplName === k} onChange={() => { setTplName(k); setValues(valuesFor(k, t)); }} />
                  <p className="text-sm font-semibold">{templateTitle(t)}{messages > 1 && <span className="muted text-xs font-normal"> · {messages} messages to compare</span>}</p><p className="muted mt-1 text-sm">{sample(t, valuesFor(k, t))}</p>
                </label>
              ))}
            </div>
            {chatOnly > 0 && <p className="muted text-xs">{chatOnly === 1 ? '1 template is' : `${chatOnly} templates are`} not shown because {chatOnly === 1 ? 'it needs' : 'they need'} details like an amount or a date. Send {chatOnly === 1 ? 'it' : 'them'} from a chat instead.</p>}
            {chosen && (
              <div key={tplName} className="anim-drop space-y-3 border-t border-stone-200 pt-4 dark:border-stone-800">
                <div className="whitespace-pre-wrap rounded-2xl bg-stone-100 p-4 text-sm dark:bg-stone-800">{sample(chosen, values)}</div>
                {picked!.messages > 1 && <p className="muted text-xs">This is message {chosen.variant}. Your customers are split evenly between {picked!.messages} messages, and the campaign shows which one gets more replies.</p>}
              </div>
            )}
          </div>
        )}
        {step === 3 && chosen && (
          <div className="space-y-5">
            <input className="input" placeholder="Campaign name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Stat label="Recipients" value={fmt(count)} /><Stat label="Pages" value={pageIds.length} /><Stat label="Template" value={<span className="text-base">{templateTitle(chosen)}</span>} />
            </div>
            <div className="rounded-2xl bg-stone-100 p-4 text-sm dark:bg-stone-800">{sample(chosen, values)}</div>
            {can('schedule_campaigns') && (
              <div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={schedule} onChange={(e) => { setSchedule(e.target.checked); if (!when) setWhen(tomorrow()); }} />Schedule for later (up to 3 days ahead)</label>
                {schedule && <div className="anim-drop mt-2"><DateTimePick value={when} onChange={setWhen} min={minDate} max={maxDate} />{badTime && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">Choose a time between now and 3 days from now.</p>}</div>}
              </div>
            )}
            <label className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-500/30 dark:bg-amber-500/10">
              <input type="checkbox" className="mt-0.5" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>I confirm this is a <b>transactional Utility message</b> (not marketing or promotion), that recipients have an existing conversation with these Pages, and that it complies with Meta’s Messenger policies.</span>
            </label>
            {needsApproval && <p className="text-sm text-amber-700 dark:text-amber-300">Your workspace admin will review this campaign before it sends.</p>}
            <ErrorNote error={err} />
          </div>
        )}
        </div>
        <div className="mt-6 flex justify-between border-t border-stone-200 pt-4 dark:border-stone-800">
          <Button variant="ghost" onClick={() => (step ? goTo(step - 1) : nav('/campaigns'))}>{step ? 'Back' : 'Cancel'}</Button>
          {step < 3 ? <Button disabled={!canNext} onClick={() => goTo(step + 1)}>Next</Button> : (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => submit(false)} loading={busy} disabled={!agree}>Save draft</Button>
              <Button onClick={() => submit(true)} loading={busy} disabled={!agree || badTime}>{needsApproval ? 'Submit for approval' : schedule ? 'Schedule' : `Send to ${fmt(count)}`}</Button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

function LabelPicker({ labels, sel, onToggle }: { labels: any[]; sel: string[]; onToggle: (id: string) => void }) {
  if (!labels.length) return <p className="muted text-sm">No labels yet.</p>;
  return <div className="flex flex-wrap gap-2">{labels.map((l) => {
    const on = sel.includes(l.id);
    return <button key={l.id} onClick={() => onToggle(l.id)} className="rounded-full border px-3 py-1 text-xs font-medium" style={on ? { background: l.color, borderColor: l.color, color: '#fff' } : { borderColor: l.color, color: l.color }}>{l.name} · {l.lead_count}</button>;
  })}</div>;
}

/** Two messages differ for sure when chance alone would rarely give this gap (95% on both sides). */
function clearlyAhead(a: any, b: any) {
  if (!a.sent || !b.sent) return false;
  const all = (a.replied + b.replied) / (a.sent + b.sent);
  const spread = Math.sqrt(all * (1 - all) * (1 / a.sent + 1 / b.sent));
  return spread > 0 && (a.replied / a.sent - b.replied / b.sent) / spread > 1.96;
}

/** Which of the compared messages gets more replies, and the choice to go on with one of them. */
function MessageResults({ campaign, onChange }: { campaign: any; onChange: () => void }) {
  const { can } = useAuth();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rate = (m: any) => (m.sent ? m.replied / m.sent : 0);
  const ranked = [...campaign.messages].sort((a: any, b: any) => rate(b) - rate(a));
  const [first, second] = ranked;
  const on = campaign.messages.filter((m: any) => !m.variant_off);
  const only = on.length === 1 ? on[0] : null;
  const leads = !!second && rate(first) > rate(second);
  const sure = leads && clearlyAhead(first, second);
  const use = async (variant: string | null) => {
    setErr(null); setBusy(true);
    try { await api.post(`/api/campaigns/${campaign.id}/use-message`, { variant }); onChange(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Card title="Which message gets more replies" className="mt-6">
      <div className="space-y-5">
        {campaign.messages.map((m: any) => {
          const pct = Math.round(rate(m) * 100);
          const best = leads && m === first;
          return (
            <div key={m.variant}>
              <div className="flex items-center justify-between gap-3"><p className="flex items-center gap-2 text-sm font-medium">Message {m.variant}{best && <Badge tone={sure ? 'green' : 'blue'}>{sure ? 'Best' : 'Ahead'}</Badge>}</p><p className="text-lg font-medium tabular-nums">{pct}%</p></div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700"><Fill pct={pct} className={best ? 'bg-brand-600' : 'bg-stone-400'} /></div>
              <p className="muted mt-2 text-xs tabular-nums">{fmt(m.sent)} sent · {fmt(m.replied)} replied</p>
              <p className="mt-2 whitespace-pre-wrap text-sm text-stone-600 dark:text-stone-300">{sample(m, startingValues(m))}</p>
            </div>
          );
        })}
        <ErrorNote error={err} />
        <div className="flex flex-col gap-3 border-t border-stone-200 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-stone-800">
          <p className="muted text-sm">{only ? `Only message ${only.variant} is used from now on.` : sure ? `Message ${first.variant} gets more replies.` : leads ? `Message ${first.variant} is ahead, but it is too early to be sure.` : 'No message is ahead yet.'} Replies count for 7 days.</p>
          {can('manage_templates') && (only ? <Button variant="secondary" loading={busy} onClick={() => use(null)}>Compare them again</Button> : leads && <Button variant={sure ? 'primary' : 'secondary'} loading={busy} onClick={() => use(first.variant)}>Use only message {first.variant}</Button>)}
        </div>
      </div>
    </Card>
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
        actions={<>{data.status === 'draft' && can('create_campaigns') && <Link to={`/campaigns/new?draft=${id}`}><Button>Continue draft</Button></Link>}{can('export_campaign_results') && <Button variant="secondary" onClick={() => { setExportErr(null); download(`/api/campaigns/${id}/export`, `campaign-${id}.csv`).catch((e) => setExportErr(e.message)); }}><Download className="h-4 w-4" />Export results</Button>}</>} />
      {exportErr && <div className="mb-4"><ErrorNote error={exportErr} /></div>}
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Recipients" value={fmt(data.total_recipients)} /><Stat label="Sent" value={fmt(data.sent_count)} /><Stat label="Failed" value={fmt(data.failed_count)} />
        <Stat label="Progress" value={`${data.total_recipients ? Math.round((done / data.total_recipients) * 100) : 0}%`} hint={data.status === 'sending' ? 'Sending at a steady pace…' : data.completed_at ? `Finished ${ago(data.completed_at)}` : undefined} />
      </div>
      {data.messages && <MessageResults campaign={data} onChange={reload} />}
      {data.failure_reasons.length > 0 && (
        <Card title="Failure reasons (from Meta)" className="mt-6">
          <ul className="space-y-2 text-sm">{data.failure_reasons.map((f: any) => <li key={f.error} className="flex justify-between gap-4"><span className="text-rose-600">{f.error}</span><b>{f.n}</b></li>)}</ul>
        </Card>
      )}
      {can('view_campaign_recipients') && (
        <Card title="Recipients" className="mt-6" pad={false}>
          <div className="max-h-[60vh] overflow-auto"><table className="w-full">
            <thead className="sticky top-0 border-b border-stone-200 bg-surface dark:border-stone-800 dark:bg-stone-900"><tr><th className="th">Lead</th><th className="th">Status</th><th className="th">Message ID</th><th className="th">Error</th><th className="th">Sent</th></tr></thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {data.recipients.map((r: any) => (
                <tr key={r.id}><td className="td"><span className="flex items-center gap-2"><Avatar name={r.name || '?'} src={r.profile_pic_url} size={24} />{r.name}</span></td><td className="td"><StatusBadge status={r.status} /></td>
                  <td className="td font-mono text-xs">{r.message_id ?? '—'}</td><td className="td text-xs text-rose-600">{r.error}</td><td className="td muted text-xs">{dt(r.sent_at)}</td></tr>
              ))}
              {!data.recipients.length && <tr><td colSpan={5} className="td muted text-center">Recipients are added when the campaign starts.</td></tr>}
            </tbody>
          </table></div>
        </Card>
      )}
    </div>
  );
}
