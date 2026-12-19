import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Button, ErrorNote, Field, Logo, PasswordInput, Tabs, usePageTitle } from '../../components/ui';

export function AuthPage() {
  const [sp] = useSearchParams();
  const [tab, setTab] = useState<'signin' | 'signup' | 'forgot'>(sp.get('tab') === 'signup' || sp.get('ref') ? 'signup' : sp.get('tab') === 'forgot' ? 'forgot' : 'signin');
  const [form, setForm] = useState({ email: '', password: '', name: '', business_name: '' });
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { refresh, me } = useAuth();
  const nav = useNavigate();
  const ref = sp.get('ref') ?? undefined;
  usePageTitle(tab === 'signup' ? 'Create account' : tab === 'forgot' ? 'Reset password' : 'Sign in');
  useEffect(() => { if (me) nav('/app'); }, [me]);
  // Links such as "Start free trial" change ?tab= while this page is already open: follow them.
  const urlTab = sp.get('tab') === 'signup' || sp.get('ref') ? 'signup' : sp.get('tab') === 'forgot' ? 'forgot' : 'signin';
  useEffect(() => { setTab(urlTab); setErr(null); setMsg(null); }, [urlTab]);

  const set = (k: keyof typeof form) => (e: any) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null); setMsg(null); setBusy(true);
    try {
      if (tab === 'signin') await api.post('/api/auth/login', { email: form.email, password: form.password });
      else if (tab === 'signup') await api.post('/api/auth/signup', { ...form, ref });
      else { await api.post('/api/auth/forgot', { email: form.email }); setMsg('If that email has an account, a reset link is on its way. Invited employees get a new invite link instead.'); return; }
      await refresh();
      nav(tab === 'signup' ? '/pages?welcome=1' : '/app');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-paper px-4 py-16">
      <div className="card pop-in w-full max-w-md p-8">
        <div className="mb-6 text-center"><Logo className="text-xl" /></div>
        {tab !== 'forgot' && <div className="mb-6 flex justify-center"><Tabs value={tab} onChange={(v) => { setTab(v); setErr(null); setMsg(null); setForm((f) => ({ ...f, password: '' })); }} items={[{ value: 'signin', label: 'Sign in' }, { value: 'signup', label: 'Create account' }]} /></div>}
        {tab === 'forgot' && <h1 className="mb-4 text-center text-lg font-medium">Reset your password</h1>}
        <form key={tab} onSubmit={submit} className="fade-in space-y-4">
          {tab === 'signup' && <>
            <Field label="Your name"><input className="input" autoFocus value={form.name} onChange={set('name')} required autoComplete="name" /></Field>
            <Field label="Business name"><input className="input" value={form.business_name} onChange={set('business_name')} required autoComplete="organization" /></Field>
          </>}
          <Field label="Email"><input className="input" type="email" autoFocus={tab !== 'signup'} value={form.email} onChange={set('email')} required autoComplete="email" /></Field>
          {tab !== 'forgot' && <Field label="Password" hint={tab === 'signup' ? 'At least 8 characters' : undefined}>
            <PasswordInput value={form.password} onChange={set('password')} required minLength={tab === 'signup' ? 8 : 1} autoComplete={tab === 'signup' ? 'new-password' : 'current-password'} />
          </Field>}
          <ErrorNote error={err} />
          {msg && <p className="fade-in rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">{msg}</p>}
          <Button className="w-full" loading={busy}>{tab === 'signin' ? 'Sign in' : tab === 'signup' ? 'Start my 7-day trial' : 'Send reset link'}</Button>
        </form>
        <div className="muted mt-5 text-center text-sm">
          {tab === 'signin' && <button onClick={() => setTab('forgot')} className="font-medium text-brand-600 hover:underline">Forgot your password?</button>}
          {tab === 'forgot' && <button onClick={() => setTab('signin')} className="font-medium text-brand-600 hover:underline">Back to sign in</button>}
          {tab === 'signup' && <p>By creating an account you agree to our <Link to="/terms" className="text-brand-600">Terms</Link> and <Link to="/privacy" className="text-brand-600">Privacy policy</Link>. You connect Facebook after you sign in.</p>}
          {ref && tab === 'signup' && <p className="mt-2 text-xs">Referral code <span className="font-mono font-medium">{ref}</span> applied</p>}
        </div>
      </div>
    </div>
  );
}

/** Small token-based pages: reset password, verify email, confirm new email, accept invite. */
export function TokenPage({ kind }: { kind: 'reset' | 'verify' | 'confirm' | 'invite' }) {
  const [sp] = useSearchParams();
  const token = sp.get('token') ?? '';
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle');
  const [err, setErr] = useState<string | null>(null);
  const [pw, setPw] = useState('');
  const [name, setName] = useState('');
  const [invite, setInvite] = useState<any>(null);
  const { refresh } = useAuth();
  const nav = useNavigate();

  useEffect(() => {
    if (kind === 'verify') api.post('/api/auth/verify-email', { token }).then(() => setState('done')).catch((e) => { setErr(e.message); setState('error'); });
    if (kind === 'confirm') api.post('/api/auth/confirm-email-change', { token }).then(() => setState('done')).catch((e) => { setErr(e.message); setState('error'); });
    if (kind === 'invite') api.get(`/api/auth/invite/${encodeURIComponent(token)}`).then((d) => { setInvite(d); setName(d.name ?? ''); }).catch((e) => { setErr(e.message); setState('error'); });
  }, [kind, token]);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    try {
      if (kind === 'reset') { await api.post('/api/auth/reset', { token, password: pw }); setState('done'); }
      if (kind === 'invite') { await api.post('/api/auth/invite/accept', { token, password: pw, name }); await refresh(); nav('/app'); }
    } catch (e: any) { setErr(e.message); }
  };
  const titles = { reset: 'Choose a new password', verify: 'Verifying your email', confirm: 'Confirming your new email', invite: 'Join your team on Page Hero' };
  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-16">
      <div className="card pop-in w-full max-w-md p-8">
        <h1 className="mb-4 text-lg font-medium">{titles[kind]}</h1>
        {state === 'done' && <p className="fade-in text-sm">{kind === 'reset' ? 'Your new password is saved.' : kind === 'verify' ? 'Your email is confirmed.' : 'Your new email is confirmed.'} <Link to="/auth" className="font-medium text-brand-600 hover:underline">Continue to sign in</Link></p>}
        {state === 'error' && <ErrorNote error={err} />}
        {state === 'idle' && (kind === 'reset' || (kind === 'invite' && invite)) && (
          <form onSubmit={submit} className="space-y-4">
            {invite && <p className="muted text-sm">You were invited to <b>{invite.workspace}</b> as <b>{invite.email}</b>.</p>}
            {invite?.existing_account && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
              You already have a Page Hero account. Enter its password to join as an employee. Your own empty workspace, <b>{invite.current_workspace}</b>, will be closed.</p>}
            {kind === 'invite' && !invite?.existing_account && <Field label="Your name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} required /></Field>}
            {invite?.existing_account
              ? <Field label="Your current password"><PasswordInput autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
              : <Field label="Password" hint="At least 8 characters"><PasswordInput autoComplete="new-password" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} /></Field>}
            {invite?.existing_account && <p className="muted text-xs">Forgot it? <Link to="/auth?tab=forgot" className="font-medium text-brand-600">Reset your password</Link>, then open this link again.</p>}
            <ErrorNote error={err} />
            <Button className="w-full">{kind === 'invite' ? 'Join workspace' : 'Save password'}</Button>
          </form>
        )}
        {state === 'idle' && (kind === 'verify' || kind === 'confirm') && <p className="muted flex items-center gap-2 text-sm"><span className="h-4 w-4 animate-spin rounded-full border-2 border-stone-300 border-t-brand-600" />One moment</p>}
      </div>
    </div>
  );
}
