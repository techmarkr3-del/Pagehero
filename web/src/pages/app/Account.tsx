import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, Camera, Check, Crop, Crown, Gift, Landmark, Loader2, MessageSquare, Pencil, Upload, Volume2, Wallet, X } from 'lucide-react';
import { Cropper, loadPicture } from '../../components/picture';
import { AnimalAvatar, ANIMAL_KEYS, COLOR_KEYS, parseAnimal, ROLE_COLOR } from '../../components/animals';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { customSound, getSound, MAX_CLIP_SECONDS, previewSound, removeSound, setSound, SOUNDS, uploadSound, type SoundKind } from '../../lib/sounds';
import { Avatar, Badge, PremiumFrame, Button, Card, Collapse, CopyButton, ErrorNote, Field, Fill, Modal, PageHeader, Loading, Presence, Stat, StatusBadge, Swap, Tabs } from '../../components/ui';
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
  const { hash } = useLocation();
  // The picture menu's Settings item links to /profile#account.
  useEffect(() => { if (hash === '#account') document.getElementById('account')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [hash]);
  // The space at the bottom on phones keeps the support button off the last card.
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-16 lg:pb-0">
      <ProfileHeader />
      <UsageTiles />
      <div id="account" className="card scroll-mt-20 divide-y divide-stone-100 px-5 py-1 dark:divide-stone-800"><AccountRows /></div>
    </div>
  );
}

/** Account settings: your email, password and Facebook Pages. */
/** Your picture, name and email, with Edit beside the name. */
function ProfileHeader() {
  const { me } = useAuth();
  const [editing, setEditing] = useState(false);
  if (!me) return null;
  const premium = me.subscription?.status === 'active';
  const name = me.user.name || me.user.email;
  return (
    <div className="flex items-center gap-5 pb-2 pt-2">
      <button type="button" onClick={() => setEditing(true)} title="Edit profile" aria-label="Edit profile picture" className="shrink-0 rounded-full">
        <PremiumFrame on={premium} title={`${me.tenant.plan_name} plan`}><Avatar name={name} src={me.user.avatar} size={80} /></PremiumFrame>
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{me.user.name || 'Add your name'}</h1>
          <button type="button" onClick={() => setEditing(true)} className="flex items-center gap-1.5 rounded-md bg-stone-100 px-2 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700"><Pencil className="h-3.5 w-3.5" />Edit</button>
          {premium && <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"><Crown className="h-3.5 w-3.5" />{me.tenant.plan_name}</span>}
        </div>
        <p className="muted mt-1 truncate text-sm">{me.user.email}</p>
        <p className="muted mt-0.5 truncate text-xs">{me.user.role === 'customer_admin' ? 'Owner' : 'Employee'}{me.tenant?.name ? ` · ${me.tenant.name}` : ''}</p>
      </div>
      <Presence>{editing && <ProfileEditor onClose={() => setEditing(false)} />}</Presence>
    </div>
  );
}

const compact = (n: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n ?? 0);

/** Messages left this cycle, with a way to get more. */
function UsageTiles() {
  const { me, isAdmin } = useAuth();
  if (!me) return null;
  const { used, limit } = me.usage;
  const left = Math.max(0, limit - used);
  const pctLeft = limit ? Math.round((left / limit) * 100) : 0;
  return (
    <div>
      <div className="card flex flex-col p-5">
        <p className="muted flex items-center gap-2 text-sm"><MessageSquare className="h-4 w-4" />Messages</p>
        <div className="mt-4 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xl font-semibold tabular-nums">{compact(left)} left</p>
            <p className="muted text-xs">{pctLeft}% of {fmt(limit)} this cycle</p>
          </div>
          {isAdmin && <Link to="/billing" className="press shrink-0 rounded-lg bg-stone-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-stone-800 dark:bg-white dark:text-stone-900 dark:hover:bg-stone-200">{me.subscription?.status === 'active' ? 'Get more' : 'Upgrade'}</Link>}
        </div>
        <span className="relative mt-4 block h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700" title={`${fmt(used)} of ${fmt(limit)} used`}><Fill pct={Math.max(100 - pctLeft, used ? 2 : 0)} className={100 - pctLeft > 90 ? 'bg-rose-500' : 100 - pctLeft > 75 ? 'bg-amber-500' : 'bg-brand-600'} /></span>
      </div>
    </div>
  );
}

/** Email, password, Facebook Pages and sounds: slim rows in one card, opening in place. */
function AccountRows() {
  const { me, refresh, can } = useAuth();
  const pages = useApi<any[]>(can('view_pages') ? '/api/pages' : null);
  const [pw, setPw] = useState({ current_password: '', new_password: '' });
  const [email, setEmail] = useState('');
  const [open, setOpen] = useState<'email' | 'pw' | null>(null);
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [err, setErr] = useState<Record<string, string>>({});
  const run = (k: string, fn: () => Promise<any>, ok: string) => async (e?: FormEvent) => {
    e?.preventDefault(); setErr({ ...err, [k]: '' }); setMsg({ ...msg, [k]: '' });
    try { await fn(); setMsg({ ...msg, [k]: ok }); setOpen(null); refresh(); } catch (x: any) { setErr({ ...err, [k]: x.message }); }
  };
  const connected = (pages.data ?? []).filter((p) => p.status === 'active').length;
  return (
    <>
      <SettingRow title="Email" text={me?.user.email} action={open !== 'email' && <ActionButton onClick={() => setOpen('email')}>Change</ActionButton>}>
        <Collapse open={open === 'email'}>
          <form onSubmit={run('email', () => api.post('/api/profile/email', { email }), 'Check the new inbox for a confirmation link.')}>
            <div className="flex gap-2"><input className="input" type="email" placeholder="new@email.com" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} required /><Button>Send</Button><Button type="button" variant="ghost" onClick={() => setOpen(null)}>Cancel</Button></div>
            <p className="muted mt-1.5 text-xs">We'll email a link to the new address. Nothing changes until you click it.</p>
          </form>
        </Collapse>
        {msg.email && <p className="anim-drop text-sm text-emerald-600">{msg.email}</p>}<ErrorNote error={err.email} />
      </SettingRow>
      <SettingRow title="Password" text="••••••••" action={open !== 'pw' && <ActionButton onClick={() => setOpen('pw')}>Change</ActionButton>}>
        <Collapse open={open === 'pw'}>
          <form onSubmit={run('pw', () => api.post('/api/profile/password', pw), 'Password updated. Other sessions were signed out.')} className="space-y-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <input className="input" type="password" placeholder="Current password" aria-label="Current password" autoFocus value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} required />
              <input className="input" type="password" placeholder="New password (8+ characters)" aria-label="New password" minLength={8} value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} required />
            </div>
            <div className="flex flex-wrap items-center gap-2"><Button>Update</Button><Button type="button" variant="ghost" onClick={() => setOpen(null)}>Cancel</Button>
              <button type="button" className="ml-auto text-sm text-brand-600" onClick={() => run('pw', () => api.post('/api/profile/password-reset-email'), 'Reset link sent to your email.')()}>Email me a reset link</button></div>
          </form>
        </Collapse>
        {msg.pw && <p className="anim-drop text-sm text-emerald-600">{msg.pw}</p>}<ErrorNote error={err.pw} />
      </SettingRow>
      {can('view_pages') && <SettingRow title="Facebook Pages" text={`${connected} connected`}
        action={<Link to="/pages" className={actionClass}>{can('connect_pages') ? 'Manage' : 'View'}</Link>} />}
      {can('view_inbox') && <ReplyAlertRow />}
      <SoundRow kind="message" label="Message sound" />
      <SoundRow kind="notification" label="Notification sound" />
      <p className="muted py-2.5 text-xs">Sounds are saved on this device. You can upload an audio file up to 10 MB; the first {MAX_CLIP_SECONDS} seconds play.</p>
    </>
  );
}

const WAITS = [[5, '5 minutes'], [10, '10 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours']] as const;
/** Get a notification when a customer waits this long and nobody has replied. */
function ReplyAlertRow() {
  const { data, setData, error } = useApi<{ minutes: number | null }>('/api/profile/reply-alert');
  const [err, setErr] = useState<string | null>(null);
  const pick = async (minutes: number | null) => {
    const before = data;
    setErr(null); setData({ minutes });
    try { await api.put('/api/profile/reply-alert', { minutes }); } catch (x: any) { setData(before); setErr(x.message); }
  };
  return (
    <SettingRow title="Late reply alert" text="Notify me if no one replies within" action={
      <select className="input !h-8 !w-28 shrink-0 !py-0 sm:!w-36" aria-label="Notify me if no one replies within" disabled={!data} value={data?.minutes ?? ''} onChange={(e) => pick(e.target.value ? Number(e.target.value) : null)}>
        <option value="">Off</option>
        {WAITS.map(([m, label]) => <option key={m} value={m}>{label}</option>)}
      </select>}>
      <ErrorNote error={err ?? error} />
    </SettingRow>
  );
}

/** Pick the sound for one kind of alert, or upload one. Choosing a sound plays it. */
function SoundRow({ kind, label }: { kind: SoundKind; label: string }) {
  const [sound, setChoice] = useState(() => getSound(kind));
  const [own, setOwn] = useState(() => customSound(kind));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sync = () => { setChoice(getSound(kind)); setOwn(customSound(kind)); };
  const pick = (key: string) => { setErr(null); setSound(kind, key); setChoice(key); previewSound(kind, key); };
  const upload = async (file?: File) => {
    if (!file) return;
    setErr(null); setBusy(true);
    try { await uploadSound(kind, file); sync(); previewSound(kind, 'custom'); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const iconClass = 'shrink-0 rounded-lg p-2 text-stone-500 transition-colors hover:bg-stone-100 disabled:opacity-40 disabled:hover:bg-transparent dark:hover:bg-stone-800';
  return (
    <div className="py-2">
      <div className="flex items-center gap-1.5">
        <div className="min-w-0 flex-1">
          <label htmlFor={`sound-${kind}`} className="block text-sm font-medium">{label}</label>
          {own && !busy && <button type="button" onClick={() => { setErr(null); removeSound(kind); sync(); }} aria-label={`Remove your ${label.toLowerCase()}`} className="mt-0.5 block text-xs text-brand-600 hover:underline">Remove my sound</button>}
          <input ref={fileRef} type="file" accept="audio/*" hidden aria-label={`File for ${label.toLowerCase()}`} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} title={own ? 'Replace your sound' : 'Upload your own sound'} aria-label={`${own ? 'Replace your' : 'Upload your own'} ${label.toLowerCase()}`} className={iconClass}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}</button>
        <select id={`sound-${kind}`} className="input !h-8 !w-28 truncate !py-0 sm:!w-36" value={sound} onChange={(e) => pick(e.target.value)}>
          {own && <option value="custom">{own.name}</option>}
          {SOUNDS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          <option value="none">No sound</option>
        </select>
        <button type="button" disabled={sound === 'none'} onClick={() => previewSound(kind, sound)} title="Play sound" aria-label={`Play the ${label.toLowerCase()}`} className={iconClass}><Volume2 className="h-4 w-4" /></button>
      </div>
      <ErrorNote error={err} />
    </div>
  );
}

function SettingRow({ title, text, action, children }: { title: string; text?: ReactNode; action?: ReactNode; children?: ReactNode }) {
  return (
    <section className="py-2">
      <div className="flex min-h-8 items-center gap-4">
        <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4"><h2 className="shrink-0 text-sm font-medium sm:w-36">{title}</h2>{text && <p className="muted truncate text-xs sm:text-sm">{text}</p>}</div>
        {action}
      </div>
      {children && <div className="my-2 empty:hidden">{children}</div>}
    </section>
  );
}
const actionClass = 'press shrink-0 rounded-lg border border-stone-200 bg-surface px-3 py-1 text-sm font-medium transition-colors hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800';
const ActionButton = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => <button type="button" onClick={onClick} className={actionClass}>{children}</button>;

/** Edit your name and picture: pick an animal avatar on a color, or upload and crop a photo. Nothing is saved until Save. */
function ProfileEditor({ onClose }: { onClose: () => void }) {
  const { me, refresh } = useAuth();
  const startAvatar = me?.user.avatar ?? null;
  const [name, setName] = useState(me?.user.name ?? '');
  const [avatar, setAvatar] = useState<string | null>(startAvatar);
  const [source, setSource] = useState<string | null>(null);
  const [color, setColor] = useState(parseAnimal(startAvatar)?.color ?? 'gray');
  const [crop, setCrop] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // The uncropped original, so a photo can be cropped again.
  useEffect(() => { api.get('/api/profile/avatar').then((r) => setSource(r.avatar_source)).catch(() => {}); }, []);
  const isPhoto = !!avatar?.startsWith('data:');
  const animal = parseAnimal(avatar);
  const changed = name.trim() !== (me?.user.name ?? '') || avatar !== startAvatar;
  const upload = async (f?: File) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { setErr('Pick a PNG, JPEG or WebP photo.'); return; }
    try { setCrop(await loadPicture(f)); setErr(null); } catch { setErr('That photo couldn’t be read. Try another one.'); }
  };
  const pickColor = (k: string) => { setColor(k); setAvatar(`animal:${animal?.animal ?? ANIMAL_KEYS[0]}:${k}`); };
  const save = async (e: FormEvent) => {
    e.preventDefault(); if (!changed) return onClose();
    setBusy(true); setErr(null);
    try {
      if (name.trim() !== (me?.user.name ?? '')) await api.put('/api/profile', { name: name.trim() });
      if (avatar !== startAvatar) await api.put('/api/profile/avatar', { avatar, avatar_source: isPhoto ? source : null });
      await refresh(); onClose();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Edit profile">
      <form onSubmit={save} className="space-y-5">
        {/* Your picture and name. Click or drop on the picture to upload a photo. */}
        <div className="flex items-start gap-4">
          <div className="shrink-0 text-center">
            <button type="button" onClick={() => fileRef.current?.click()} title="Upload a photo" aria-label="Upload a photo"
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files?.[0]); }}
              className={`group relative block rounded-full ring-offset-2 ring-offset-white dark:ring-offset-stone-900 ${drag ? 'ring-2 ring-brand-600' : ''}`}>
              <Swap id={avatar?.slice(-24) ?? 'none'}><Avatar name={name || me?.user.email || '?'} src={avatar} size={80} /></Swap>
              <span className="absolute inset-0 grid place-items-center rounded-full bg-black/45 opacity-0 transition-opacity group-hover:opacity-100"><Camera className="h-6 w-6 text-white" /></span>
              <span className="absolute -bottom-0.5 -right-0.5 grid h-7 w-7 place-items-center rounded-full border-2 border-white bg-brand-600 text-white shadow dark:border-stone-900"><Camera className="h-3.5 w-3.5" /></span>
            </button>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          <div className="min-w-0 flex-1">
            <Field label="Your name">
              <input className="input" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} required />
            </Field>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <button type="button" className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline dark:text-brand-400" onClick={() => fileRef.current?.click()}><Upload className="h-3.5 w-3.5" />{isPhoto ? 'Change photo' : 'Upload photo'}</button>
              {isPhoto && source && <button type="button" className="inline-flex items-center gap-1 text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-white" onClick={() => setCrop(source)}><Crop className="h-3.5 w-3.5" />Adjust</button>}
              {avatar && <button type="button" className="inline-flex items-center gap-1 text-stone-500 hover:text-red-600" onClick={() => { setAvatar(null); setSource(null); }}><X className="h-3.5 w-3.5" />Remove</button>}
            </div>
          </div>
        </div>

        <p className="label -mb-2">Or pick an avatar</p>
          <div className="space-y-4">
            <div className="grid grid-cols-5 gap-3">
              {ANIMAL_KEYS.map((k) => {
                const on = animal?.animal === k;
                return (
                  <button key={k} type="button" aria-label={`Avatar ${k}`} aria-pressed={on} onClick={() => setAvatar(`animal:${k}:${color}`)}
                    className={`mx-auto block rounded-full ring-offset-2 ring-offset-white transition duration-150 ease-out dark:ring-offset-stone-900 ${on ? 'ring-2 ring-brand-600' : 'opacity-90 hover:scale-105 hover:opacity-100'}`}>
                    <AnimalAvatar animal={k} color={color} size={52} />
                  </button>
                );
              })}
            </div>
            <div>
              <p className="label">Background</p>
              <div className="flex flex-wrap gap-2">
                {COLOR_KEYS.map((k) => (
                  <button key={k} type="button" aria-label={`Color ${k}`} aria-pressed={color === k} onClick={() => pickColor(k)}
                    className={`grid h-7 w-7 place-items-center rounded-full ${ROLE_COLOR[k].solid} ring-offset-2 ring-offset-white transition dark:ring-offset-stone-900 ${color === k ? 'ring-2 ring-brand-600' : 'hover:scale-110'}`}>
                    {color === k && <Check className={`anim-badge h-3.5 w-3.5 ${k === 'white' || k === 'gray' ? 'text-stone-800' : 'text-white'}`} strokeWidth={3} />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        <Presence>{crop && <Cropper src={crop} onCancel={() => setCrop(null)} onDone={(d) => { setAvatar(d); setSource(crop); setCrop(null); }} />}</Presence>

        <ErrorNote error={err} />
        <div className="flex items-center justify-between gap-2 border-t border-stone-100 pt-4 dark:border-stone-800">
          <p className="muted text-xs">Your team sees this name and picture.</p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button loading={busy} disabled={!changed}>Save</Button>
          </div>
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
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700"><Fill pct={pct} /></div>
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
      <Presence>{plan && <PaymentModal plan={plan} details={data.payment_details} qr={data.crypto_qr} onClose={() => { setPlan(null); reload(); }} />}</Presence>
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
    <Modal open onClose={onClose} title={`Pay for ${plan.name} · ${money(plan.price_usd)}/month`}>
      {done ? (
        <div className="anim-page py-4 text-center"><Check className="anim-draw mx-auto h-10 w-10 text-emerald-500" /><p className="mt-3 font-semibold">Receipt received</p><p className="muted mt-1 text-sm">{details.support?.sla} We'll notify you as soon as your plan is active.</p>
          {details.support?.whatsapp && <a className="mt-3 inline-block text-sm text-brand-600" href={`https://wa.me/${details.support.whatsapp.replace(/\D/g, '')}`}>Payment stuck? Message support</a>}</div>
      ) : (
        <div className="space-y-4">
          <Tabs value={method} onChange={setMethod} items={[{ value: 'bank_transfer', label: <span className="flex items-center gap-1.5"><Landmark className="h-4 w-4" />Bank transfer</span> }, { value: 'crypto', label: <span className="flex items-center gap-1.5"><Wallet className="h-4 w-4" />USDT (TRC20)</span> }]} />
          {method === 'bank_transfer' ? (
            <div key="bank" className="anim-fade"><Row k="Bank" v={bank.bank_name} /><Row k="Account name" v={bank.account_name} /><Row k="Account number" v={bank.account_number} /><Row k="IBAN" v={bank.iban} /><Row k="Amount" v={`${plan.price_usd} USD`} /></div>
          ) : (
            <div key="crypto" className="anim-fade space-y-3">
              <div className="flex gap-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"><AlertTriangle className="h-5 w-5 shrink-0" /><span><b>Send USDT on the TRON (TRC20) network only.</b> Sending on any other network, or any other coin, means the funds are lost and cannot be recovered.</span></div>
              <div className="flex justify-center"><img alt="Wallet QR code" className="h-40 w-40 rounded-lg bg-white p-2" src={qr} /></div>
              <Row k="Wallet" v={crypto.wallet_address} /><Row k="Amount" v={`${plan.price_usd} USDT`} />
              <Field label="Transaction ID (TXID)"><input className="input font-mono" value={txid} onChange={(e) => setTxid(e.target.value)} /></Field>
            </div>
          )}
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-stone-300 p-5 text-sm transition-colors hover:border-brand-500 dark:border-stone-700">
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
