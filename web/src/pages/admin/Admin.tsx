import { useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Activity, Building, CreditCard, LogOut, Menu, Moon, Settings, ShieldAlert, SlidersHorizontal, Sun } from 'lucide-react';
import { useTheme } from '../../lib/theme';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { Button, Card, Empty, rowOpens, sideItem, sideRow, ErrorNote, Field, IconButton, InviteLinkModal, Logo, Modal, ModalFooter, Notice, NumberStrip, NumberTile, NoMatch, PageHeader, PasswordField, Loading, Presence, ScrollX, SearchBox, Select, SideDrawer, SlideTabs, StatusBadge, Swap, usePageTitle, type InviteLink } from '../../components/ui';
import { ask, tell } from '../../components/ask';
import { dt, fmt, money } from '../../lib/format';

function ThemeToggle({ className = '' }: { className?: string }) {
  const { dark, toggle } = useTheme();
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  return <button type="button" onClick={toggle} title={label} aria-label={label} className={`grid h-8 w-8 place-items-center rounded-lg transition-colors ${className}`}><Swap id={dark} className="align-middle">{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</Swap></button>;
}

export function AdminLogin() {
  const [step, setStep] = useState<'pw' | 'setup' | 'code'>('pw');
  const [f, setF] = useState({ email: '', password: '', code: '' });
  const [setup, setSetup] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const nav = useNavigate();
  usePageTitle('Staff sign in');
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    try {
      if (step === 'pw') {
        const r = await api.post('/api/admin/login', { email: f.email, password: f.password });
        if (!r.mfa_enrolled) { setSetup(await api.post('/api/admin/2fa/setup')); setStep('setup'); } else setStep('code');
      } else { await api.post('/api/admin/2fa/verify', { code: f.code }); nav('/admin'); }
    } catch (x: any) { setErr(x.message); }
  };
  return (
    <main className="relative flex min-h-full items-center justify-center bg-stone-900 p-4 dark:bg-stone-950">
      <ThemeToggle className="absolute right-4 top-4 text-stone-400 hover:bg-white/10 hover:text-white" />
      <form onSubmit={submit} className="card anim-page w-full max-w-sm space-y-4 p-8">
        <div className="text-center"><Logo /><h1 className="muted mt-1 text-xs">Staff console</h1></div>
        {step === 'pw' && <>
          <Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
          <PasswordField label="Password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
        </>}
        {step === 'setup' && setup && <div className="anim-step text-center text-sm"><p>Two-factor authentication is required. Scan this with an authenticator app:</p><img src={setup.qr} alt="QR code for your authenticator app" className="mx-auto my-3 h-44 w-44 rounded bg-white p-2" /><p className="muted break-all font-mono text-xs">{setup.secret}</p></div>}
        {step !== 'pw' && <div className="anim-step"><Field label="6-digit code"><input className="input text-center font-mono tracking-[0.4em]" inputMode="numeric" maxLength={6} autoFocus value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, '') })} /></Field></div>}
        <ErrorNote error={err} />
        <Button className="w-full">{step === 'pw' ? 'Continue' : 'Verify'}</Button>
      </form>
    </main>
  );
}

export function AdminLayout() {
  const me = useApi<any>('/api/admin/me');
  const nav = useNavigate();
  const loc = useLocation();
  const [menu, setMenu] = useState(false);
  // Only a refusal means signed out; after any other error, offer a retry.
  const refused = me.status === 401 || me.status === 403;
  useEffect(() => { if (refused) nav('/admin/login'); }, [refused]);
  if (!me.data) return <Loading error={refused || me.loading ? null : me.error} retry={me.reload} />;
  const items = [['/admin', 'Overview', Activity], ['/admin/payments', 'Payments', CreditCard], ['/admin/accounts', 'Accounts', Building], ['/admin/plans', 'Plans & pricing', SlidersHorizontal], ['/admin/settings', 'Settings', Settings], ['/admin/audit', 'Audit log', ShieldAlert]] as const;
  const sidebar = (
    <aside className="flex h-full w-64 flex-col border-r border-stone-200 bg-surface dark:border-stone-800 dark:bg-stone-900">
      <div className="flex h-14 items-center px-5"><Logo /><span className="muted ml-2 text-xs">Admin</span></div>
      <nav className="flex-1 overflow-y-auto px-3 py-2">
        {items.map(([to, label, Icon]) => <NavLink key={to} to={to} end={to === '/admin'} onClick={() => setMenu(false)} className={({ isActive }) => `${sideRow} ${sideItem(isActive)}`}><Icon />{label}</NavLink>)}
      </nav>
      <div className="border-t border-stone-200 p-4 text-xs dark:border-stone-800"><p className="truncate">{me.data.email}</p>
        <div className="mt-2 flex items-center justify-between">
          <button className="flex min-h-6 items-center gap-1 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-white" onClick={async () => { await api.post('/api/admin/logout'); nav('/admin/login'); }}><LogOut className="h-3.5 w-3.5" />Sign out</button>
          <ThemeToggle className="text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-white" />
        </div></div>
    </aside>
  );
  return (
    <div className="flex h-full">
      <div className="hidden shrink-0 lg:block">{sidebar}</div>
      <SideDrawer open={menu} onClose={() => setMenu(false)} label="Menu" className="lg:hidden">{sidebar}</SideDrawer>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-stone-200 bg-surface px-4 lg:hidden dark:border-stone-800 dark:bg-stone-900">
          <IconButton label="Open menu" aria-expanded={menu} onClick={() => setMenu(true)}><Menu /></IconButton><Logo /><span className="muted text-xs">Admin</span>
        </header>
        <main tabIndex={0} aria-label="Page" className="flex-1 overflow-y-auto p-4 outline-none lg:p-8"><div key={loc.pathname} className="anim-page"><Outlet /></div></main>
      </div>
    </div>
  );
}

export function AdminOverview() {
  const { data, error, reload } = useApi<any>('/api/admin/overview');
  if (!data) return <Loading error={error} retry={reload} />;
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Platform overview" subtitle="How the whole platform is doing." />
      <NumberStrip>
        <NumberTile label="Customers" value={fmt(data.tenants.total)} note={`${data.tenants.active} active · ${data.tenants.suspended} suspended`} />
        <NumberTile label="Employees" value={fmt(data.users.employees)} />
        <NumberTile label="Connected Pages" value={fmt(data.pages.n)} />
        <NumberTile label="Messages this month" value={fmt(data.msgs.month)} note={`${fmt(data.msgs.total)} all time`} />
        <NumberTile label="Campaigns" value={fmt(data.campaigns.total)} note={`${data.campaigns.sending} sending · ${data.campaigns.failed} failed`} />
        <NumberTile label="Failed sends (24h)" value={fmt(data.msgs.failed_24h)} />
        <NumberTile label="Pending payments" value={<Link to="/admin/payments" className="text-brand-600">{data.payments.pending}</Link>} note={`${money(data.payments.revenue_month)} approved this month`} />
        <NumberTile label="Webhooks (24h)" value={fmt(data.webhooks.total)} note={`${data.webhooks.errors} errors · ${data.webhooks.total ? ((data.webhooks.errors / data.webhooks.total) * 100).toFixed(1) : 0}% error rate`} />
      </NumberStrip>
      <h2 className="mb-2 mt-6 text-sm font-medium">Queue health</h2>
      <NumberStrip>
          <NumberTile label="Pending jobs" value={fmt(data.queue.pending)} />
          <NumberTile label="Oldest due job" value={data.queue.oldest_due ? `${Math.round((Date.now() - new Date(data.queue.oldest_due).getTime()) / 1000)}s overdue` : 'None'} />
          <NumberTile label="Dead jobs" value={fmt(data.queue.dead)} />
        </NumberStrip>
    </div>
  );
}

export function AdminPayments() {
  const [status, setStatus] = useState('pending');
  const { data, error, loading, reload } = useApi<any[]>(`/api/admin/payments?status=${status}`);
  const [review, setReview] = useState<any>(null);
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Payments" subtitle="Check each receipt against the bank or blockchain record before approving." />
      <div className="mb-4"><SlideTabs label="Status" value={status} onChange={setStatus} items={[{ value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }]} /></div>
      <Card pad={false}>
        {!data || error ? <Loading error={loading ? null : error} retry={reload} /> : !data.length ? <Empty icon={<CreditCard className="h-5 w-5" />} title={`No ${status} payments`} /> : (
          <ScrollX label="Payments"><table className="stack-table w-full"><thead className="border-b border-stone-200 dark:border-stone-800"><tr><th className="th">Submitted</th><th className="th">Customer</th><th className="th">Plan</th><th className="th">Amount</th><th className="th">Method</th><th className="th">Status</th><th className="th" /></tr></thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">{data.map((p) => (
              <tr key={p.id}><td className="td text-xs">{dt(p.created_at)}</td><td data-label="Customer" className="td"><span><Link to={`/admin/accounts/${p.tenant_id}`} className="inline-block py-0.5 font-medium hover:text-brand-600">{p.tenant_name}</Link><p className="muted text-xs">{p.user_email}</p></span></td>
                <td data-label="Plan" className="td">{p.plan_name}</td><td data-label="Amount" className="td">{money(p.amount_usd)}</td><td data-label="Method" className="td text-xs">{p.method === 'crypto' ? <span>USDT TRC20<br /><span className="font-mono">{p.crypto_tx_id}</span></span> : 'Bank transfer'}</td>
                <td data-label="Status" className="td"><span><StatusBadge status={p.status} />{p.reviewed_by && <p className="muted text-xs">{p.reviewed_by}</p>}</span></td>
                <td className="td text-right"><Button size="sm" variant={p.status === 'pending' ? 'primary' : 'secondary'} onClick={() => setReview(p)}>{p.status === 'pending' ? 'Review' : 'View'}</Button></td></tr>
            ))}</tbody></table></ScrollX>
        )}
      </Card>
      <Presence>{review && <ReviewModal p={review} onClose={() => { setReview(null); reload(); }} />}</Presence>
    </div>
  );
}

function ReviewModal({ p, onClose }: { p: any; onClose: () => void }) {
  const receipt = useApi<{ url: string }>(`/api/admin/payments/${p.id}/receipt`);
  const url = receipt.data?.url;
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const decide = async (decision: string) => { try { await api.post(`/api/admin/payments/${p.id}/review`, { decision, note }); onClose(); } catch (e: any) { setErr(e.message); } };
  return (
    <Modal open onClose={onClose} title={`${p.tenant_name} · ${p.plan_name} · ${money(p.amount_usd)}`} wide>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-lg bg-stone-100 p-2 dark:bg-stone-800">{!url ? <Loading error={receipt.loading ? null : receipt.error} retry={receipt.reload} /> : p.receipt_mime === 'application/pdf' ? <a href={url} target="_blank" rel="noreferrer" className="link">Open PDF receipt</a> : <img src={url} alt="Receipt" className="anim-fade max-h-[60vh] w-full object-contain" />}</div>
        <div className="space-y-3 text-sm">
          <p><span className="muted">Method:</span> {p.method === 'crypto' ? 'USDT (TRC20)' : 'Bank transfer'}</p>
          {p.crypto_tx_id && <p className="break-all"><span className="muted">TXID:</span> <span className="font-mono">{p.crypto_tx_id}</span></p>}
          <p><span className="muted">Submitted by:</span> {p.user_email}</p>
          {p.status === 'pending' ? <>
            <Field label="Internal note (shown to customer on rejection)"><textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <ErrorNote error={err} />
            <p className="muted text-xs">Approving activates the plan, resets the message quota and credits any referral bonus.</p>
          </> : <p><StatusBadge status={p.status} /> {p.review_note}</p>}
        </div>
      </div>
      {p.status === 'pending' && (
        <ModalFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="danger" onClick={() => decide('rejected')}>Reject</Button>
          <Button onClick={() => decide('approved')}>Approve & activate</Button>
        </ModalFooter>
      )}
    </Modal>
  );
}

export function AdminAccounts() {
  const nav = useNavigate();
  const [search, setSearch] = useState('');
  const { data, error, loading, reload } = useApi<any[]>(`/api/admin/accounts?search=${encodeURIComponent(search)}`);
  const [create, setCreate] = useState(false);
  const [link, setLink] = useState<InviteLink | null>(null);
  const [f, setF] = useState({ business_name: '', email: '', plan_key: 'starter' });
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Customer accounts" subtitle="Every business using Page Hero." actions={<><SearchBox className="w-full sm:w-64" label="Search name or email" value={search} onChange={setSearch} /><Button onClick={() => setCreate(true)}>Create account</Button></>} />
      <Card pad={false}>{!data || error ? <Loading error={loading ? null : error} retry={reload} /> : !data.length && search ? <NoMatch what="accounts" term={search} onClear={() => setSearch('')} /> : !data.length ? <Empty icon={<Building className="h-5 w-5" />} title="No customer accounts yet" /> : (
        <ScrollX label="Customer accounts"><table className="stack-table w-full"><thead className="border-b border-stone-200 dark:border-stone-800"><tr><th className="th">Customer</th><th className="th">Plan</th><th className="th">Usage</th><th className="th">Seats</th><th className="th">Pages</th><th className="th">Campaigns</th><th className="th">Billing</th><th className="th">Status</th></tr></thead>
          <tbody className="divide-y divide-stone-100 dark:divide-stone-800">{data.map((t) => (
            <tr key={t.id} {...rowOpens(() => nav(`/admin/accounts/${t.id}`))}><td className="td"><Link to={`/admin/accounts/${t.id}`} className="inline-block py-0.5 font-medium hover:text-brand-600">{t.name}</Link><p className="muted text-xs">{t.admin_email}</p></td>
              <td data-label="Plan" className="td"><span>{t.plan_name}<p className="muted text-xs">{money(t.price_usd)}</p></span></td><td data-label="Usage" className="td text-xs tabular-nums">{fmt(t.messages_used)} / {fmt(t.message_quota + t.bonus_message_quota)}</td>
              <td data-label="Seats" className="td text-xs">{t.employees} / {t.employee_limit}</td><td data-label="Pages" className="td">{t.pages}</td><td data-label="Campaigns" className="td">{t.campaigns}</td><td data-label="Billing" className="td"><span><StatusBadge status={t.billing_status ?? 'expired'} /></span></td><td data-label="Status" className="td"><span><StatusBadge status={t.status} /></span></td></tr>
          ))}</tbody></table></ScrollX>
      )}</Card>
      <Modal open={create} onClose={() => setCreate(false)} title="Create customer account">
        <div className="space-y-3">
          <Field label="Business name"><input className="input" value={f.business_name} onChange={(e) => setF({ ...f, business_name: e.target.value })} /></Field>
          <Field label="Admin email" hint="They get an invite to set a password."><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Plan"><Select value={f.plan_key} onChange={(e) => setF({ ...f, plan_key: e.target.value })}>{['starter', 'basic', 'premium', 'business', 'custom'].map((k) => <option key={k}>{k}</option>)}</Select></Field>
          <ErrorNote error={err} />
        </div>
        <ModalFooter><Button variant="ghost" onClick={() => setCreate(false)}>Cancel</Button><Button onClick={async () => { try { const r: any = await api.post('/api/admin/accounts', f); setCreate(false); reload(); setLink({ email: f.email, url: r.invite_url, emailSent: r.email_sent }); } catch (e: any) { setErr(e.message); } }}>Create</Button></ModalFooter>
      </Modal>
      <InviteLinkModal link={link} onClose={() => setLink(null)} />
    </div>
  );
}

export function AdminAccount() {
  const { id } = useParams();
  const { data, error, reload } = useApi<any>(`/api/admin/accounts/${id}`);
  const [f, setF] = useState<any>(null);
  const [bonus, setBonus] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const nav = useNavigate();
  useEffect(() => { if (data) setF({ message_quota: data.message_quota, employee_limit: data.employee_limit, plan_key: data.plan?.key }); }, [data]);
  if (!data || !f) return <Loading error={error} retry={reload} />;
  const run = async (fn: () => Promise<any>, ok: string) => { try { await fn(); setMsg({ ok: true, text: ok }); reload(); } catch (e: any) { setMsg({ ok: false, text: e.message }); } };
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={data.name} subtitle={<span className="flex items-center gap-2"><StatusBadge status={data.status} />created {dt(data.created_at)}</span>}
        actions={<>
          {data.status === 'active' ? <Button variant="danger" onClick={async () => { if (await ask({ title: `Suspend ${data.name}?`, body: 'All sessions are revoked and sending stops.', action: 'Suspend', danger: true })) run(() => api.post(`/api/admin/accounts/${id}/status`, { status: 'suspended' }), 'Suspended.'); }}>Suspend</Button>
            : <Button onClick={() => run(() => api.post(`/api/admin/accounts/${id}/status`, { status: 'active' }), 'Reactivated. Campaigns paused by the suspension stay paused until the customer resumes them.')}>Reactivate</Button>}
          <Button variant="secondary" onClick={async () => { if (await ask({ title: `Delete ${data.name}?`, body: 'Data is retained per retention policy but the workspace is closed.', action: 'Delete', danger: true })) { try { await api.del(`/api/admin/accounts/${id}`); nav('/admin/accounts'); } catch (e: any) { setMsg({ ok: false, text: e.message }); } } }}>Delete</Button>
        </>} />
      {msg && <Notice tone={msg.ok ? 'green' : 'red'} className="mb-4">{msg.text}</Notice>}
      <NumberStrip>
        <NumberTile label="Plan" value={data.plan?.name} /><NumberTile label="Messages used" value={fmt(data.messages_used)} note={`of ${fmt(data.message_quota + data.bonus_message_quota)} (${fmt(data.bonus_message_quota)} bonus)`} />
        <NumberTile label="Users" value={data.users.length} note={`seat limit ${data.employee_limit}`} /><NumberTile label="Pages" value={data.pages.length} />
      </NumberStrip>
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Plan, quota & limits">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Plan" hint="Changing plan activates it now and resets usage."><Select value={f.plan_key} onChange={(e) => setF({ ...f, plan_key: e.target.value })}>{['starter', 'basic', 'premium', 'business', 'custom'].map((k) => <option key={k}>{k}</option>)}</Select></Field>
            <Field label="Monthly message quota"><input className="input" type="number" value={f.message_quota} onChange={(e) => setF({ ...f, message_quota: Number(e.target.value) })} /></Field>
            <Field label="Employee seat limit"><input className="input" type="number" value={f.employee_limit} onChange={(e) => setF({ ...f, employee_limit: Number(e.target.value) })} /></Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => run(() => api.put(`/api/admin/accounts/${id}`, { message_quota: f.message_quota, employee_limit: f.employee_limit }), 'Limits saved.')}>Save limits</Button>
            {f.plan_key !== data.plan?.key && <Button variant="secondary" onClick={() => run(() => api.put(`/api/admin/accounts/${id}`, { plan_key: f.plan_key }), 'Plan changed.')}>Apply plan</Button>}
            <Button variant="ghost" onClick={() => run(() => api.post(`/api/admin/accounts/${id}/reset-usage`), 'Usage reset.')}>Reset usage</Button>
          </div>
          <div className="mt-4 flex gap-2 border-t border-stone-200 pt-4 dark:border-stone-800"><input className="input" type="number" aria-label="Bonus messages" placeholder="Bonus messages (negative to remove)" value={bonus} onChange={(e) => setBonus(e.target.value)} />
            <Button variant="secondary" disabled={!bonus.trim() || !Number.isInteger(Number(bonus)) || Number(bonus) === 0}
              onClick={() => run(() => api.put(`/api/admin/accounts/${id}`, { add_bonus_messages: Number(bonus) }), `${Number(bonus) > 0 ? 'Added' : 'Removed'} ${fmt(Math.abs(Number(bonus)))} bonus messages.`).then(() => setBonus(''))}>Add bonus</Button></div>
        </Card>
        <Card title="Users" pad={false}>
          <ul className="divide-y divide-stone-100 text-sm dark:divide-stone-800">{data.users.map((u: any) => (
            <li key={u.id} className="flex items-center justify-between gap-3 px-5 py-2.5"><span className="min-w-0 wrap-anywhere">{u.email}<span className="muted ml-2 text-xs">{u.role.replace('_', ' ')}</span></span>
              <span className="flex shrink-0 items-center gap-2"><StatusBadge status={u.status} />{u.status !== 'invited' && <button className="link" onClick={() => run(() => api.post(`/api/admin/accounts/${id}/users/${u.id}/status`, { active: u.status !== 'active' }), 'User updated.')}>{u.status === 'active' ? 'Disable' : 'Enable'}</button>}</span></li>
          ))}</ul>
          <AddUser id={id!} onDone={reload} />
        </Card>
        <Card title="Recent campaigns" pad={false}>
          <ul className="divide-y divide-stone-100 text-sm dark:divide-stone-800">{data.campaigns.map((c: any) => <li key={c.id} className="flex justify-between gap-3 px-5 py-2.5"><span className="min-w-0 wrap-anywhere">{c.name}</span><span className="muted shrink-0 text-xs">{c.sent_count}/{c.total_recipients} · <StatusBadge status={c.status} /></span></li>)}
            {!data.campaigns.length && <li className="muted px-5 py-3">None</li>}</ul>
        </Card>
        <Card title="Security log" pad={false}>
          <ScrollX label="Security log" className="max-h-80 overflow-y-auto"><ul className="divide-y divide-stone-100 text-xs dark:divide-stone-800">{data.security.map((s: any, i: number) => <li key={i} className="flex justify-between gap-3 px-5 py-2"><span className="min-w-0 font-mono wrap-anywhere">{s.action}</span><span className="muted">{s.actor_role} · {dt(s.created_at)}</span></li>)}</ul></ScrollX>
        </Card>
      </div>
    </div>
  );
}

function AddUser({ id, onDone }: { id: string; onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [link, setLink] = useState<InviteLink | null>(null);
  return <><InviteLinkModal link={link} onClose={() => setLink(null)} /><div className="flex gap-2 border-t border-stone-200 p-4 dark:border-stone-800"><input className="input" type="email" aria-label="Email of the new customer admin" placeholder="Add customer admin by email" value={email} onChange={(e) => setEmail(e.target.value)} /><Button variant="secondary" onClick={async () => { try { const r: any = await api.post(`/api/admin/accounts/${id}/users`, { email }); setLink({ email, url: r.invite_url, emailSent: r.email_sent }); setEmail(''); onDone(); } catch (e: any) { tell(e.message); } }}>Invite</Button></div></>;
}

export function AdminPlans() {
  const { data, error, reload } = useApi<any>('/api/admin/plans');
  const [edits, setEdits] = useState<Record<string, any>>({});
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  if (!data) return <Loading error={error} retry={reload} />;
  const val = (p: any, k: string) => edits[p.key]?.[k] ?? p[k] ?? '';
  const set = (p: any, k: string, v: any) => setEdits({ ...edits, [p.key]: { ...edits[p.key], [k]: v } });
  const save = async (p: any) => {
    const e = edits[p.key] ?? {};
    const num = (v: any) => (v === '' ? null : Number(v));
    if ('price_usd' in e && num(e.price_usd) === 0 && Number(p.price_usd) !== 0 && !(await ask({ title: `Set the price of ${p.name} to $0?`, body: 'Customers could take it without paying.', action: 'Set to $0', danger: true }))) return;
    setNote(null);
    try {
    await api.put(`/api/admin/plans/${p.key}`, { ...('name' in e ? { name: e.name } : {}), ...('price_usd' in e ? { price_usd: num(e.price_usd) } : {}), ...('monthly_message_quota' in e ? { monthly_message_quota: num(e.monthly_message_quota) } : {}), ...('employee_seat_limit' in e ? { employee_seat_limit: num(e.employee_seat_limit) } : {}), ...('is_public' in e ? { is_public: e.is_public } : {}) });
    setEdits({ ...edits, [p.key]: undefined }); reload(); setNote({ ok: true, text: `${p.name} saved.` });
    } catch (e: any) { setNote({ ok: false, text: e.message }); }
  };
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Plans & pricing" subtitle="Changes apply to new purchases and renewals. Existing customers keep their current quota until their next approval." />
      {note && <Notice tone={note.ok ? 'green' : 'red'} className="mb-4">{note.text}</Notice>}
      <Card pad={false}><ScrollX label="Plans"><table className="stack-table w-full"><thead className="border-b border-stone-200 dark:border-stone-800"><tr><th className="th">Plan</th><th className="th">Price (USD)</th><th className="th">Messages / month</th><th className="th">Seats</th><th className="th">Public</th><th className="th" /></tr></thead>
        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">{data.plans.map((p: any) => (
          <tr key={p.key}><td className="td"><input className="input" aria-label={`Name of ${p.key}`} value={val(p, 'name')} onChange={(e) => set(p, 'name', e.target.value)} /><p className="muted mt-1 font-mono text-xs">{p.key}</p></td>
            <td data-label="Price (USD)" className="td"><input className="input" aria-label={`${p.name}: price in USD`} type="number" value={val(p, 'price_usd')} onChange={(e) => set(p, 'price_usd', e.target.value)} /></td>
            <td data-label="Messages / month" className="td"><input className="input" aria-label={`${p.name}: messages a month`} type="number" value={val(p, 'monthly_message_quota')} onChange={(e) => set(p, 'monthly_message_quota', e.target.value)} /></td>
            <td data-label="Seats" className="td"><input className="input" aria-label={`${p.name}: seats`} type="number" value={val(p, 'employee_seat_limit')} onChange={(e) => set(p, 'employee_seat_limit', e.target.value)} /></td>
            <td data-label="Public" className="td"><input type="checkbox" className="h-6 w-6 justify-self-start" aria-label={`Show ${p.name} to customers`} checked={!!val(p, 'is_public')} onChange={(e) => set(p, 'is_public', e.target.checked)} /></td>
            <td className="td"><Button size="sm" disabled={!edits[p.key]} onClick={() => save(p)}>Save</Button></td></tr>
        ))}</tbody></table></ScrollX></Card>
      <Card title="Referral bonus (messages awarded to the referrer)" className="mt-6" pad={false}>
        <table className="w-full"><tbody className="divide-y divide-stone-100 dark:divide-stone-800">{data.referral_bonus.map((b: any) => <BonusRow key={b.plan_key} b={b} onSaved={reload} />)}</tbody></table>
      </Card>
    </div>
  );
}

function BonusRow({ b, onSaved }: { b: any; onSaved: () => void }) {
  const [v, setV] = useState(String(b.bonus_messages));
  const [state, setState] = useState<string | null>(null);
  const valid = v.trim() !== '' && Number.isInteger(Number(v)) && Number(v) >= 0;
  return <tr><td className="td font-mono">{b.plan_key}</td><td className="td"><input className="input max-w-[200px]" aria-label={`Bonus messages for ${b.plan_key}`} type="number" min={0} value={v} onChange={(e) => { setV(e.target.value); setState(null); }} /></td>
    <td className="td"><Button size="sm" variant="secondary" disabled={!valid || Number(v) === b.bonus_messages} onClick={async () => { try { await api.put(`/api/admin/referral-bonus/${b.plan_key}`, { bonus_messages: Number(v) }); setState('Saved'); onSaved(); } catch (e: any) { setState(e.message); } }}>Save</Button>{state && <span className="anim-badge inline-block muted ml-2 text-xs">{state}</span>}</td></tr>;
}

export function AdminSettings() {
  const { data, error, reload } = useApi<any>('/api/admin/settings');
  if (!data) return <Loading error={error} retry={reload} />;
  const sections: [string, string, string[]][] = [['bank', 'Bank transfer details', ['bank_name', 'account_name', 'account_number', 'iban']], ['crypto', 'Crypto (USDT TRC20)', ['network', 'wallet_address']], ['support', 'Support', ['whatsapp', 'email', 'sla', 'privacy_email']]];
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Platform settings" subtitle="Shown to customers on the Billing screen and in the support widget." />
      {sections.map(([key, title, fields]) => <SettingsCard key={key} k={key} title={title} fields={fields} value={data[key] ?? {}} onSaved={reload} />)}
    </div>
  );
}

function SettingsCard({ k, title, fields, value, onSaved }: { k: string; title: string; fields: string[]; value: any; onSaved: () => void }) {
  const [v, setV] = useState<any>(value);
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Card title={title}>
      <div className="grid gap-3 sm:grid-cols-2">{fields.map((f) => <Field key={f} label={f.replace(/_/g, ' ')}><input className="input" value={v[f] ?? ''} onChange={(e) => { setV({ ...v, [f]: e.target.value }); setOk(false); }} /></Field>)}</div>
      <Button className="mt-4" onClick={async () => { setErr(null); try { await api.put(`/api/admin/settings/${k}`, v); setOk(true); onSaved(); } catch (e: any) { setErr(e.message); } }}><Swap id={ok}>{ok ? 'Saved' : 'Save'}</Swap></Button>
      <div className="mt-2"><ErrorNote error={err} /></div>
    </Card>
  );
}

export function AdminAudit() {
  const { data, error, reload } = useApi<any[]>('/api/admin/audit?limit=200');
  if (!data) return <Loading error={error} retry={reload} />;
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Audit log" subtitle="Every privileged and security-sensitive action across the platform. Append-only." />
      <Card pad={false}><ScrollX label="Audit log"><table className="stack-table w-full"><thead className="border-b border-stone-200 dark:border-stone-800"><tr><th className="th">When</th><th className="th">Actor</th><th className="th">Action</th><th className="th">Customer</th><th className="th">Details</th><th className="th">IP</th></tr></thead>
        <tbody className="divide-y divide-stone-100 text-xs dark:divide-stone-800">{data.map((a) => (
          <tr key={a.id}><td className="td whitespace-nowrap text-xs">{dt(a.created_at)}</td><td data-label="Actor" className="td text-xs">{a.actor_role}</td><td data-label="Action" className="td font-mono text-xs">{a.action}</td><td data-label="Customer" className="td text-xs">{a.tenant_name ?? '—'}</td>
            <td data-label="Details" className="td muted max-w-sm text-xs sm:truncate" title={JSON.stringify(a.metadata_json)}>{JSON.stringify(a.metadata_json)}</td><td data-label="IP" className="td muted text-xs">{a.ip_address}</td></tr>
        ))}</tbody></table></ScrollX></Card>
    </div>
  );
}
