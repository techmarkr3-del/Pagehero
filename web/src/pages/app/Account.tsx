import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, Landmark, Upload, Wallet } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Badge, Bar, Button, Card, Count, CopyButton, ErrorNote, Field, Modal, PageHeader, Loading, Stat, StatusBadge, Tabs, toast } from '../../components/ui';
import { ago, day, dt, fmt, money } from '../../lib/format';

export function Referrals() {
  const { data, error, reload } = useApi<any>('/api/referrals');
  if (!data) return <Loading error={error} retry={reload} />;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Referrals" subtitle="Share Page Hero with other businesses and earn bonus messages when they pick a plan." />
      <Card className="mb-6">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex-1"><p className="muted text-xs">Your referral code</p><p className="mt-1 font-mono text-xl font-medium tracking-wide">{data.code}</p></div>
          <div className="flex w-full items-center gap-2 sm:w-auto"><input readOnly aria-label="Referral link" className="input font-mono text-xs sm:w-80" value={data.link} onFocus={(e) => e.currentTarget.select()} /><CopyButton text={data.link} /></div>
        </div>
      </Card>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Bonus balance" value={data.bonus_balance} hint="Messages added to your quota" /><Stat label="Businesses referred" value={data.referred} /><Stat label="Chose a plan" value={data.converted} />
      </div>
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Card title="Bonus for each plan they choose" pad={false}>
          <table className="w-full"><tbody className="divide-y divide-stone-100 dark:divide-stone-800">
            {data.bonus_table.map((b: any) => <tr key={b.plan_key}><td className="td">{b.name ?? b.plan_key}</td><td className="td text-right font-mono tabular-nums">+{fmt(b.bonus_messages)}</td></tr>)}
          </tbody></table>
        </Card>
        <Card title="History" pad={false}>
          {!data.history.length ? <p className="muted p-5 text-sm">No referrals yet</p> : (
            <ul className="divide-y divide-stone-100 text-sm dark:divide-stone-800">
              {data.history.map((h: any, i: number) => <li key={i} className="flex items-center justify-between gap-3 px-5 py-3"><span>{h.name} <span className="muted">· joined {ago(h.created_at)}</span></span>{h.converted_at ? <Badge tone="green">{h.converted_plan} · +{fmt(h.bonus_awarded)}</Badge> : <Badge>trial</Badge>}</li>)}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

export function Profile() {
  const { me, refresh, can } = useAuth();
  const pages = useApi<any[]>(can('view_pages') ? '/api/pages' : null);
  const [name, setName] = useState(me?.user.name ?? '');
  const [pw, setPw] = useState({ current_password: '', new_password: '' });
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [err, setErr] = useState<Record<string, string>>({});
  const run = (k: string, fn: () => Promise<any>, ok: string) => async (e?: FormEvent) => {
    e?.preventDefault(); setErr({ ...err, [k]: '' }); setMsg({ ...msg, [k]: '' });
    try { await fn(); setMsg({ ...msg, [k]: ok }); toast(ok); refresh(); } catch (x: any) { setErr({ ...err, [k]: x.message }); }
  };
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Profile" />
      <Card title="Your details">
        <form onSubmit={run('name', () => api.put('/api/profile', { name }), 'Name saved')} className="flex gap-3">
          <input className="input" aria-label="Your name" value={name} onChange={(e) => setName(e.target.value)} /><Button>Save</Button>
        </form>
        <div className="mt-2"><ErrorNote error={err.name} /></div>
      </Card>
      <Card title="Email address">
        <p className="muted mb-3 text-sm">Currently <b>{me?.user.email}</b>. We send a confirmation link to the new address. Nothing changes until you open it.</p>
        <form onSubmit={run('email', () => api.post('/api/profile/email', { email }), 'Confirmation link sent. Check the new inbox')} className="flex gap-3">
          <input className="input" type="email" placeholder="new@email.com" value={email} onChange={(e) => setEmail(e.target.value)} required /><Button>Send confirmation</Button>
        </form>
        {msg.email && <p className="mt-2 text-sm text-brand-700 dark:text-brand-200">{msg.email}</p>}<div className="mt-2"><ErrorNote error={err.email} /></div>
      </Card>
      <Card title="Password">
        <form onSubmit={run('pw', () => api.post('/api/profile/password', pw), 'Password updated. Your other sessions were signed out')} className="grid gap-3 sm:grid-cols-2">
          <Field label="Current password"><input className="input" type="password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} required /></Field>
          <Field label="New password"><input className="input" type="password" minLength={8} value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} required /></Field>
          <div className="flex items-center gap-3 sm:col-span-2"><Button>Update password</Button>
            <button type="button" className="text-sm text-brand-600 hover:underline" onClick={() => run('pw', () => api.post('/api/profile/password-reset-email'), 'Reset link sent to your email')()}>Email me a reset link instead</button></div>
        </form>
        <div className="mt-2"><ErrorNote error={err.pw} /></div>
      </Card>
      {can('view_pages') && <Card title="Facebook connection">
        {(() => { const n = (pages.data ?? []).filter((p) => p.status === 'active').length; return <p className="text-sm">{n} {n === 1 ? 'Page' : 'Pages'} connected</p>; })()}
        <Link to="/pages" className="mt-2 inline-block text-sm font-medium text-brand-600 hover:underline">{can('connect_pages') ? 'Manage Pages' : 'View Pages'}</Link>
      </Card>}
    </div>
  );
}

export function Billing() {
  const { data, error, reload } = useApi<any>('/api/billing');
  const [plan, setPlan] = useState<any>(null);
  if (!data) return <Loading error={error} retry={reload} />;
  const pct = data.usage.limit ? Math.min(100, (data.usage.used / data.usage.limit) * 100) : 0;
  const pending = data.payments.find((p: any) => p.status === 'pending');
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Billing" subtitle="Plans are paid by bank transfer or USDT (TRC20). A team member checks every receipt and activates your plan." />
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <Card title="Current plan">
          <p className="text-[28px] font-medium leading-none">{data.subscription?.name}</p>
          <p className="mt-3 flex items-center gap-2 text-sm"><StatusBadge status={data.subscription?.status ?? 'expired'} />{data.subscription?.renews_at && <span className="muted">{data.subscription.status === 'trial' ? 'Trial ends' : 'Renews'} {day(data.subscription.renews_at)}</span>}</p>
        </Card>
        <Card title="Messages this cycle" className="md:col-span-2">
          <p className="text-[28px] font-medium leading-none tabular-nums"><Count n={data.usage.used} /> <span className="muted text-base font-normal">of {fmt(data.usage.limit)}</span></p>
          <Bar pct={pct} tone={pct > 90 ? 'warn' : 'brand'} className="mt-4 h-2" />
          <p className="muted mt-3 text-xs">Shared by everyone in your workspace. Includes bonus messages from referrals. Resets when a payment is approved.</p>
        </Card>
      </div>
      {pending && <p className="mb-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Your {pending.plan_name} payment is being reviewed. {data.payment_details.support?.sla}</p>}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        {data.plans.map((p: any) => (
          <div key={p.key} className={`card relative flex flex-col p-5 ${p.is_current ? 'border-brand-600 shadow-[inset_0_0_0_1px_var(--color-brand-600)] dark:border-brand-600' : ''}`}>
            <p className="flex items-center justify-between font-medium">{p.name}{p.is_current && <span className="text-xs font-normal text-brand-700 dark:text-brand-200">Your plan</span>}</p>
            <p className="mt-2 text-[28px] font-medium leading-none tabular-nums">{p.key === 'custom' ? <span className="text-xl leading-[28px]">Priced for you</span> : <>{money(p.price_usd)}<span className="muted text-sm font-normal">/mo</span></>}</p>
            <ul className="mt-4 flex-1 space-y-1.5 text-xs">{(p.features ?? []).map((f: string) => <li key={f} className="flex gap-1.5"><Check className="h-3.5 w-3.5 shrink-0 text-brand-600" />{f}</li>)}</ul>
            {p.key === 'custom' ? <a href={`mailto:${data.payment_details.support?.email || 'support@pagehero.example'}?subject=Custom plan`} className="mt-4"><Button variant="secondary" className="w-full">Contact us</Button></a>
              : <Button className="mt-4 w-full" variant={p.is_current ? 'primary' : 'secondary'} disabled={!!pending} title={pending ? 'A payment is already being reviewed' : undefined} onClick={() => setPlan(p)}>{p.is_current ? `Renew ${p.name}` : `Choose ${p.name}`}</Button>}
          </div>
        ))}
      </div>
      <Card title="Payment history" className="mt-6" pad={false}>
        {!data.payments.length ? <p className="muted p-5 text-sm">No payments yet</p> : (
          <table className="w-full"><thead className="border-b border-stone-200 dark:border-stone-800"><tr><th className="th">Date</th><th className="th">Plan</th><th className="th">Amount</th><th className="th">Method</th><th className="th">Status</th><th className="th">Note</th><th className="th" /></tr></thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">{data.payments.map((p: any) => (
              <tr key={p.id}><td className="td text-xs">{dt(p.created_at)}</td><td className="td">{p.plan_name}</td><td className="td tabular-nums">{money(p.amount_usd)}</td><td className="td text-xs">{p.method === 'crypto' ? 'USDT TRC20' : 'Bank transfer'}</td><td className="td"><StatusBadge status={p.status} /></td><td className="td muted text-xs">{p.review_note}</td>
                <td className="td"><button className="text-xs font-medium text-brand-600 hover:underline" onClick={async () => { try { const r = await api.get(`/api/billing/payments/${p.id}/receipt`); window.open(r.url, '_blank'); } catch (e: any) { toast(e.message, 'error'); } }}>Receipt</button></td></tr>
            ))}</tbody></table>
        )}
      </Card>
      <PaymentModal plan={plan} details={data.payment_details} qr={data.crypto_qr} onClose={() => { setPlan(null); reload(); }} />
    </div>
  );
}

function PaymentModal({ plan, details, qr, onClose }: { plan: any; details: any; qr: string; onClose: () => void }) {
  const [method, setMethod] = useState<'bank_transfer' | 'crypto'>('bank_transfer');
  const [file, setFile] = useState<File | null>(null);
  const [txid, setTxid] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!plan) return null;
  const bank = details.bank ?? {}, crypto = details.crypto ?? {};
  const submit = async () => {
    if (!file) return setErr('Add your payment receipt to continue');
    if (file.size > 5 * 1024 * 1024) return setErr('This file is over 5 MB. Upload a smaller photo or PDF of the receipt');
    const fd = new FormData();
    fd.append('plan_key', plan.key); fd.append('method', method); if (txid) fd.append('crypto_tx_id', txid); fd.append('receipt', file);
    setBusy(true); setErr(null);
    try { await api.post('/api/billing/payments', fd); setDone(true); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const Row = ({ k, v }: { k: string; v: string }) => <div className="flex items-center justify-between gap-3 border-b border-stone-100 py-2 text-sm dark:border-stone-800"><span className="muted">{k}</span><span className="flex items-center gap-2 font-mono">{v}<CopyButton text={v} /></span></div>;
  return (
    <Modal open onClose={() => { setDone(false); onClose(); }} title={`Pay for ${plan.name} · ${money(plan.price_usd)}/month`}>
      {done ? (
        <div className="pop-in py-4 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-600 dark:bg-brand-500/10"><Check className="h-6 w-6" /></span><p className="mt-3 font-medium">Receipt received</p><p className="muted mt-1 text-sm">{details.support?.sla} We notify you when your plan is active.</p>
          {details.support?.whatsapp && <a className="mt-3 inline-block text-sm font-medium text-brand-600 hover:underline" href={`https://wa.me/${details.support.whatsapp.replace(/\D/g, '')}`}>Payment stuck? Message support</a>}</div>
      ) : (
        <div className="space-y-4">
          <Tabs value={method} onChange={setMethod} items={[{ value: 'bank_transfer', label: <span className="flex items-center gap-1.5"><Landmark className="h-4 w-4" />Bank transfer</span> }, { value: 'crypto', label: <span className="flex items-center gap-1.5"><Wallet className="h-4 w-4" />USDT (TRC20)</span> }]} />
          {method === 'bank_transfer' ? (
            <div><Row k="Bank" v={bank.bank_name} /><Row k="Account name" v={bank.account_name} /><Row k="Account number" v={bank.account_number} /><Row k="IBAN" v={bank.iban} /><Row k="Amount" v={`${plan.price_usd} USD`} /></div>
          ) : (
            <div className="space-y-3">
              <div className="flex gap-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"><AlertTriangle className="h-5 w-5 shrink-0" /><span><b>Send USDT on the TRON (TRC20) network only.</b> Sending on any other network, or any other coin, means the funds are lost and cannot be recovered.</span></div>
              <div className="flex justify-center"><img alt="Wallet QR code" className="h-40 w-40 rounded-lg bg-white p-2" src={qr} /></div>
              <Row k="Wallet" v={crypto.wallet_address} /><Row k="Amount" v={`${plan.price_usd} USDT`} />
              <Field label="Transaction ID (TXID)"><input className="input font-mono" value={txid} onChange={(e) => setTxid(e.target.value)} /></Field>
            </div>
          )}
          <label className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed p-5 text-sm transition-colors hover:border-stone-400 hover:bg-stone-50 dark:hover:bg-stone-800/50 ${file ? 'border-brand-600 bg-brand-50/50 dark:bg-brand-500/5' : 'border-stone-300 dark:border-stone-700'}`}>
            <Upload className="h-5 w-5 text-stone-400" />{file ? <span className="font-medium">{file.name}</span> : <span>Upload payment receipt <span className="muted">(PNG, JPG, WEBP or PDF · max 5 MB)</span></span>}
            <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <ErrorNote error={err} />
          <Button className="w-full" onClick={submit} loading={busy}>Submit for review</Button>
        </div>
      )}
    </Modal>
  );
}

export function Activity() {
  const { data, error, reload } = useApi<any[]>('/api/team/audit?limit=200');
  if (!data) return <Loading error={error} retry={reload} />;
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Activity log" subtitle="Sign-ins, access changes and other security actions in your workspace. Nobody can edit this log." />
      <Card pad={false}><div className="overflow-x-auto"><table className="w-full">
        <thead className="border-b border-stone-200 dark:border-stone-800"><tr><th className="th">When</th><th className="th">Who</th><th className="th">Action</th><th className="th">Details</th><th className="th">IP</th></tr></thead>
        <tbody className="divide-y divide-stone-100 text-sm dark:divide-stone-800">{data.map((a) => (
          <tr key={a.id}><td className="td whitespace-nowrap text-xs">{dt(a.created_at)}</td><td className="td text-xs">{a.actor_name || a.actor_email || a.actor_role}<br /><span className="muted">{a.actor_role.replace('_', ' ')}</span></td>
            <td className="td font-mono text-xs">{a.action}</td><td className="td max-w-md truncate text-xs muted" title={JSON.stringify(a.metadata_json)}>{Object.keys(a.metadata_json ?? {}).length ? JSON.stringify(a.metadata_json) : ''}</td><td className="td muted text-xs">{a.ip_address}</td></tr>
        ))}</tbody>
      </table></div></Card>
    </div>
  );
}
