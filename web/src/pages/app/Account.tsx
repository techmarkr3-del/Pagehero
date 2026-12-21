import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Camera, Check, Crop, Gift, Landmark, Pencil, Upload, Wallet, X } from 'lucide-react';
import { Cropper, loadPicture } from '../../components/picture';
import { AnimalAvatar, ANIMAL_KEYS, COLOR_KEYS, parseAnimal, ROLE_COLOR } from '../../components/animals';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Badge, Button, Card, CopyButton, ErrorNote, Field, Modal, PageHeader, Loading, Stat, StatusBadge, Tabs } from '../../components/ui';
import { ago, dt, fmt, money } from '../../lib/format';

export function Referrals() {
  const { data, error, reload } = useApi<any>('/api/referrals');
  if (!data) return <Loading error={error} retry={reload} />;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Referrals" subtitle="Invite a business, get bonus messages." />
      <Card className="mb-6">
        <div className="flex flex-wrap items-center gap-4">
          <Gift className="h-8 w-8 text-brand-600" />
          <div className="flex-1"><p className="muted text-xs">Your referral code</p><p className="font-mono text-xl font-semibold">{data.code}</p></div>
          <div className="flex w-full items-center gap-2 sm:w-auto"><input readOnly className="input font-mono text-xs sm:w-80" value={data.link} /><CopyButton text={data.link} /></div>
        </div>
      </Card>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Bonus balance" value={fmt(data.bonus_balance)} hint="messages added to your quota" /><Stat label="Friends referred" value={data.referred} /><Stat label="Converted" value={data.converted} />
      </div>
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Card title="Bonus per plan your friend chooses" pad={false}>
          <table className="w-full"><tbody className="divide-y divide-stone-100 dark:divide-stone-800">
            {data.bonus_table.map((b: any) => <tr key={b.plan_key}><td className="td">{b.name ?? b.plan_key}</td><td className="td text-right font-semibold">+{fmt(b.bonus_messages)}</td></tr>)}
          </tbody></table>
        </Card>
        <Card title="History" pad={false}>
          {!data.history.length ? <p className="muted p-5 text-sm">No referrals yet.</p> : (
            <ul className="divide-y divide-stone-100 text-sm dark:divide-stone-800">
              {data.history.map((h: any, i: number) => <li key={i} className="flex justify-between px-5 py-3"><span>{h.name} · joined {ago(h.created_at)}</span>{h.converted_at ? <Badge tone="green">{h.converted_plan} · +{fmt(h.bonus_awarded)}</Badge> : <Badge>trial</Badge>}</li>)}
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
  const [pw, setPw] = useState({ current_password: '', new_password: '' });
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [err, setErr] = useState<Record<string, string>>({});
  const run = (k: string, fn: () => Promise<any>, ok: string) => async (e?: FormEvent) => {
    e?.preventDefault(); setErr({ ...err, [k]: '' }); setMsg({ ...msg, [k]: '' });
    try { await fn(); setMsg({ ...msg, [k]: ok }); refresh(); } catch (x: any) { setErr({ ...err, [k]: x.message }); }
  };
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Profile" />
      <ProfileCard />
      <Card title="Email address">
        <p className="muted mb-3 text-sm">Currently <b>{me?.user.email}</b>. We'll send a confirmation link to the new address; nothing changes until you click it.</p>
        <form onSubmit={run('email', () => api.post('/api/profile/email', { email }), 'Check the new inbox for a confirmation link.')} className="flex gap-3">
          <input className="input" type="email" placeholder="new@email.com" value={email} onChange={(e) => setEmail(e.target.value)} required /><Button>Send</Button>
        </form>
        {msg.email && <p className="mt-2 text-sm text-emerald-600">{msg.email}</p>}<div className="mt-2"><ErrorNote error={err.email} /></div>
      </Card>
      <Card title="Password">
        <form onSubmit={run('pw', () => api.post('/api/profile/password', pw), 'Password updated. Other sessions were signed out.')} className="grid gap-3 sm:grid-cols-2">
          <Field label="Current password"><input className="input" type="password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} required /></Field>
          <Field label="New password"><input className="input" type="password" minLength={8} value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} required /></Field>
          <div className="flex items-center gap-3 sm:col-span-2"><Button>Update password</Button>
            <button type="button" className="text-sm text-brand-600" onClick={() => run('pw', () => api.post('/api/profile/password-reset-email'), 'Reset link sent to your email.')()}>Email me a reset link instead</button></div>
        </form>
        {msg.pw && <p className="mt-2 text-sm text-emerald-600">{msg.pw}</p>}<div className="mt-2"><ErrorNote error={err.pw} /></div>
      </Card>
      {can('view_pages') && <Card title="Facebook connection">
        <p className="text-sm">{(pages.data ?? []).filter((p) => p.status === 'active').length} Page(s) connected.</p>
        <Link to="/pages" className="mt-2 inline-block text-sm font-medium text-brand-600">{can('connect_pages') ? 'Manage Pages →' : 'View Pages →'}</Link>
      </Card>}
    </div>
  );
}

/** Who you are, at a glance. The pencil opens the editor for your name and picture. */
function ProfileCard() {
  const { me } = useAuth();
  const [editing, setEditing] = useState(false);
  if (!me) return null;
  const name = me.user.name || me.user.email;
  const role = me.user.role === 'customer_admin' ? 'Owner' : 'Employee';
  return (
    <Card>
      <div className="flex items-center gap-4">
        <button type="button" onClick={() => setEditing(true)} title="Edit profile" aria-label="Edit profile picture" className="group relative shrink-0 rounded-full">
          <Avatar name={name} src={me.user.avatar} size={72} />
          <span className="absolute -bottom-0.5 -right-0.5 grid h-7 w-7 place-items-center rounded-full bg-white text-stone-600 shadow-sm ring-1 ring-stone-200 transition-colors group-hover:text-brand-600 dark:bg-stone-800 dark:text-stone-300 dark:ring-stone-700"><Pencil className="h-3.5 w-3.5" /></span>
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold">{me.user.name || 'Add your name'}</p>
          <p className="muted truncate text-sm">{me.user.email}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs"><Badge tone={me.user.role === 'customer_admin' ? 'green' : undefined}>{role}</Badge>{me.tenant?.name && <span className="muted truncate">{me.tenant.name}</span>}</p>
        </div>
        <button type="button" onClick={() => setEditing(true)} title="Edit profile" aria-label="Edit profile" className="grid h-9 w-9 shrink-0 place-items-center self-start rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 dark:hover:text-white"><Pencil className="h-4 w-4" /></button>
      </div>
      {editing && <ProfileEditor onClose={() => setEditing(false)} />}
    </Card>
  );
}

/** Edit your name and picture: upload and crop a photo, or pick an animal avatar. Nothing is saved until Save. */
function ProfileEditor({ onClose }: { onClose: () => void }) {
  const { me, refresh } = useAuth();
  const [name, setName] = useState(me?.user.name ?? '');
  const [avatar, setAvatar] = useState<string | null>(me?.user.avatar ?? null);
  const [source, setSource] = useState<string | null>(null);
  const [color, setColor] = useState(parseAnimal(me?.user.avatar)?.color ?? 'emerald');
  const [crop, setCrop] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // The uncropped original, so a photo can be cropped again.
  useEffect(() => { api.get('/api/profile/avatar').then((r) => setSource(r.avatar_source)).catch(() => {}); }, []);
  const isPhoto = !!avatar?.startsWith('data:');
  const animal = parseAnimal(avatar);
  const upload = async (f?: File) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { setErr('Pick a PNG, JPEG or WebP photo.'); return; }
    try { setCrop(await loadPicture(f)); setErr(null); } catch { setErr('That photo couldn’t be read. Try another one.'); }
  };
  const pickColor = (k: string) => { setColor(k); if (animal) setAvatar(`animal:${animal.animal}:${k}`); };
  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      if (name.trim() !== (me?.user.name ?? '')) await api.put('/api/profile', { name: name.trim() });
      if (avatar !== (me?.user.avatar ?? null)) await api.put('/api/profile/avatar', { avatar, avatar_source: isPhoto ? source : null });
      await refresh(); onClose();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Edit profile">
      <form onSubmit={save} className="space-y-5">
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => fileRef.current?.click()} title="Upload a photo" className="group relative shrink-0 rounded-full">
            <Avatar name={name || me?.user.email || '?'} src={avatar} size={80} />
            <span className="absolute inset-0 grid place-items-center rounded-full bg-stone-950/50 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"><Camera className="h-5 w-5" /></span>
          </button>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" aria-label="Upload a photo" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" />{isPhoto ? 'Change photo' : 'Upload a photo'}</Button>
            {isPhoto && source && <Button type="button" variant="secondary" size="sm" onClick={() => setCrop(source)}><Crop className="h-4 w-4" />Crop</Button>}
            {avatar && <Button type="button" variant="ghost" size="sm" onClick={() => { setAvatar(null); setSource(null); }}><X className="h-4 w-4" />Remove</Button>}
          </div>
        </div>
        {crop && <Cropper src={crop} onCancel={() => setCrop(null)} onDone={(d) => { setAvatar(d); setSource(crop); setCrop(null); }} />}
        <div>
          <p className="label">Or pick an avatar</p>
          <div className="grid w-fit grid-cols-5 gap-2.5">
            {ANIMAL_KEYS.map((k) => {
              const on = animal?.animal === k;
              return (
                <button key={k} type="button" aria-label={`Avatar ${k}`} aria-pressed={on} onClick={() => setAvatar(`animal:${k}:${color}`)}
                  className={`block rounded-full ring-offset-2 ring-offset-white transition-shadow dark:ring-offset-stone-900 ${on ? 'ring-2 ring-brand-600' : 'hover:ring-2 hover:ring-stone-300 dark:hover:ring-stone-600'}`}>
                  <AnimalAvatar animal={k} color={color} size={44} />
                </button>
              );
            })}
          </div>
          <p className="label mt-4">Background color</p>
          <div className="flex flex-wrap gap-2.5">
            {COLOR_KEYS.map((k) => (
              <button key={k} type="button" aria-label={`Color ${k}`} aria-pressed={color === k} onClick={() => pickColor(k)}
                className={`grid h-7 w-7 place-items-center rounded-full ${ROLE_COLOR[k].solid} ring-offset-2 ring-offset-white transition-shadow dark:ring-offset-stone-900 ${color === k ? 'ring-2 ring-stone-900 dark:ring-white' : 'hover:ring-2 hover:ring-stone-300'}`}>
                {color === k && <Check className={`h-3.5 w-3.5 ${k === 'white' || k === 'gray' ? 'text-stone-900' : 'text-white'}`} strokeWidth={3} />}
              </button>
            ))}
          </div>
        </div>
        <Field label="Your name" hint="Your team sees this name and picture.">
          <input className="input" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <ErrorNote error={err} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button loading={busy}>Save</Button>
        </div>
      </form>
    </Modal>
  );
}

export function Billing() {
  const { data, error, reload } = useApi<any>('/api/billing');
  const [plan, setPlan] = useState<any>(null);
  if (!data) return <Loading error={error} retry={reload} />;;
  const pct = data.usage.limit ? Math.min(100, (data.usage.used / data.usage.limit) * 100) : 0;
  const pending = data.payments.find((p: any) => p.status === 'pending');
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Billing" subtitle="Pay by bank transfer or USDT (TRC20)." />
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <Card title="Current plan">
          <p className="text-2xl font-semibold">{data.subscription?.name}</p>
          <p className="mt-1 flex items-center gap-2 text-sm"><StatusBadge status={data.subscription?.status ?? 'expired'} />{data.subscription?.renews_at && <span className="muted">{data.subscription.status === 'trial' ? 'trial ends' : 'renews'} {new Date(data.subscription.renews_at).toLocaleDateString()}</span>}</p>
        </Card>
        <Card title="Messages this cycle" className="md:col-span-2">
          <p className="text-2xl font-semibold tabular-nums">{fmt(data.usage.used)} <span className="muted text-base font-normal">/ {fmt(data.usage.limit)}</span></p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700"><div className="h-full bg-brand-600 transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} /></div>
          <p className="muted mt-2 text-xs">Shared by your whole team. Resets on each payment.</p>
        </Card>
      </div>
      {pending && <p className="mb-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Your {pending.plan_name} payment is being reviewed. {data.payment_details.support?.sla}</p>}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        {data.plans.map((p: any) => (
          <div key={p.key} className={`card flex flex-col p-5 ${p.is_current ? 'ring-2 ring-brand-600' : ''}`}>
            <p className="font-semibold">{p.name}</p>
            <p className="mt-1 text-2xl font-semibold">{p.key === 'custom' ? 'Let’s talk' : <>{money(p.price_usd)}<span className="muted text-sm font-normal">/mo</span></>}</p>
            <ul className="mt-3 flex-1 space-y-1.5 text-xs">{(p.features ?? []).map((f: string) => <li key={f} className="flex gap-1.5"><Check className="h-3.5 w-3.5 shrink-0 text-brand-600" />{f}</li>)}</ul>
            {p.key === 'custom' ? <a href={`mailto:${data.payment_details.support?.email || 'support@pagehero.example'}?subject=Custom plan`} className="mt-4"><Button variant="secondary" className="w-full">Contact us</Button></a>
              : <Button className="mt-4 w-full" variant={p.is_current ? 'secondary' : 'primary'} disabled={!!pending} onClick={() => setPlan(p)}>{p.is_current ? 'Renew' : 'Choose'}</Button>}
          </div>
        ))}
      </div>
      <Card title="Payment history" className="mt-6" pad={false}>
        {!data.payments.length ? <p className="muted p-5 text-sm">No payments yet.</p> : (
          <table className="w-full"><thead className="border-b border-stone-200 dark:border-stone-800"><tr><th className="th">Date</th><th className="th">Plan</th><th className="th">Amount</th><th className="th">Method</th><th className="th">Status</th><th className="th">Note</th><th className="th" /></tr></thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">{data.payments.map((p: any) => (
              <tr key={p.id}><td className="td text-xs">{dt(p.created_at)}</td><td className="td">{p.plan_name}</td><td className="td">{money(p.amount_usd)}</td><td className="td text-xs">{p.method === 'crypto' ? 'USDT TRC20' : 'Bank transfer'}</td><td className="td"><StatusBadge status={p.status} /></td><td className="td muted text-xs">{p.review_note}</td>
                <td className="td"><button className="text-xs text-brand-600" onClick={async () => { try { const r = await api.get(`/api/billing/payments/${p.id}/receipt`); window.open(r.url, '_blank'); } catch (e: any) { alert(e.message); } }}>Receipt</button></td></tr>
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
    if (!file) return setErr('Upload your receipt to continue');
    if (file.size > 5 * 1024 * 1024) return setErr('File is too large (max 5 MB)');
    const fd = new FormData();
    fd.append('plan_key', plan.key); fd.append('method', method); if (txid) fd.append('crypto_tx_id', txid); fd.append('receipt', file);
    setBusy(true); setErr(null);
    try { await api.post('/api/billing/payments', fd); setDone(true); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const Row = ({ k, v }: { k: string; v: string }) => <div className="flex items-center justify-between gap-3 border-b border-stone-100 py-2 text-sm dark:border-stone-800"><span className="muted">{k}</span><span className="flex items-center gap-2 font-mono">{v}<CopyButton text={v} /></span></div>;
  return (
    <Modal open onClose={() => { setDone(false); onClose(); }} title={`Pay for ${plan.name} · ${money(plan.price_usd)}/month`}>
      {done ? (
        <div className="py-4 text-center"><Check className="mx-auto h-10 w-10 text-emerald-500" /><p className="mt-3 font-semibold">Receipt received</p><p className="muted mt-1 text-sm">{details.support?.sla} We'll notify you as soon as your plan is active.</p>
          {details.support?.whatsapp && <a className="mt-3 inline-block text-sm text-brand-600" href={`https://wa.me/${details.support.whatsapp.replace(/\D/g, '')}`}>Payment stuck? Message support</a>}</div>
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
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-stone-300 p-5 text-sm dark:border-stone-700">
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
      <PageHeader title="Activity log" subtitle="Key actions in your workspace." />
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
