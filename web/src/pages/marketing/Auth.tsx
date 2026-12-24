import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi } from '../../lib/hooks';
import { Button, ButtonLink, Collapse, ErrorNote, Field, Logo, Notice, PasswordField, Swap, Tabs, usePageTitle } from '../../components/ui';

const googleErrors: Record<string, string> = {
  cancelled: 'Google sign-in was cancelled.',
  state: 'That Google sign-in expired. Try again.',
  exchange: 'Google sign-in didn\'t work. Try again in a moment.',
  unverified: 'Google hasn\'t verified the email on that account. Verify it with Google, or sign in with a password.',
  other_google: 'This email is linked to a different Google account. Use that one, or sign in with your password.',
  disabled: 'This account is disabled. Ask your workspace admin.',
  suspended: 'This workspace is suspended. Contact support.',
};

/** Google's own four-colour G, which its branding rules ask for unchanged. */
const GoogleMark = () => (
  <svg viewBox="0 0 48 48" aria-hidden className="h-[18px] w-[18px]">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

export function AuthPage() {
  const [sp] = useSearchParams();
  return sp.get('tab') === 'google' ? <GoogleSignup /> : <AuthForm />;
}

/** Last step for someone new who came from Google: name the business. */
function GoogleSignup() {
  const { data, error } = useApi<{ email: string; name: string }>('/api/auth/google/signup');
  const [name, setName] = useState<string | null>(null);
  const [business, setBusiness] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { refresh } = useAuth();
  const nav = useNavigate();
  usePageTitle('Create account');
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      await api.post('/api/auth/google/signup', { name: name ?? data?.name ?? '', business_name: business });
      await refresh();
      nav('/pages?welcome=1');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <main className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-paper px-4 py-16">
      <div className="card anim-page w-full max-w-md p-8">
        <div className="mb-6 text-center"><Logo className="text-xl" /></div>
        {error && <div className="space-y-4"><ErrorNote error={error} /><ButtonLink to="/auth" variant="secondary" className="w-full">Back to sign in</ButtonLink></div>}
        {data && <>
          <h1 className="text-center text-lg font-semibold">One last step</h1>
          <p className="muted mb-6 mt-1 break-words text-center text-sm">Signed in with Google as {data.email}</p>
          <form onSubmit={submit} className="space-y-4">
            <Field label="Your name"><input className="input" value={name ?? data.name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoComplete="name" /></Field>
            <Field label="Business name"><input className="input" value={business} onChange={(e) => setBusiness(e.target.value)} required maxLength={120} autoFocus autoComplete="organization" /></Field>
            <ErrorNote error={err} />
            <Button className="w-full" loading={busy}>Start my 7-day trial</Button>
          </form>
          <p className="muted mt-5 text-center text-sm">By creating an account you agree to our <Link to="/terms" className="link">Terms</Link> and <Link to="/privacy" className="link">Privacy policy</Link>.</p>
        </>}
      </div>
    </main>
  );
}

function AuthForm() {
  const [sp] = useSearchParams();
  const [tab, setTab] = useState<'signin' | 'signup' | 'forgot'>(sp.get('tab') === 'signup' || sp.get('ref') ? 'signup' : sp.get('tab') === 'forgot' ? 'forgot' : 'signin');
  const [form, setForm] = useState({ email: '', password: '', name: '', business_name: '' });
  const googleError = sp.get('google_error');
  const [err, setErr] = useState<string | null>(googleError && (googleErrors[googleError] ?? googleErrors.exchange));
  const google = useApi<{ enabled: boolean }>('/api/auth/google/status').data?.enabled;
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { refresh, me } = useAuth();
  const nav = useNavigate();
  const ref = sp.get('ref') ?? undefined;
  usePageTitle(tab === 'signup' ? 'Create account' : tab === 'forgot' ? 'Reset password' : 'Sign in');
  useEffect(() => { if (me) nav('/app'); }, [me]);
  // Links such as "Start free trial" change ?tab= while this page is already open: follow them.
  const urlTab = sp.get('tab') === 'signup' || sp.get('ref') ? 'signup' : sp.get('tab') === 'forgot' ? 'forgot' : 'signin';
  const lastTab = useRef(urlTab);
  useEffect(() => {
    if (lastTab.current === urlTab) return; // on arrival, keep an error that came back from Google
    lastTab.current = urlTab;
    setTab(urlTab); setErr(null); setMsg(null);
  }, [urlTab]);

  const set = (k: keyof typeof form) => (e: any) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null); setMsg(null); setBusy(true);
    try {
      if (tab === 'signin') await api.post('/api/auth/login', { email: form.email, password: form.password });
      else if (tab === 'signup') await api.post('/api/auth/signup', { ...form, ref });
      else { await api.post('/api/auth/forgot', { email: form.email }); setMsg('If an account exists for that email, a reset link (or a new invite link) is on its way.'); return; }
      await refresh();
      nav(tab === 'signup' ? '/pages?welcome=1' : '/app');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <main className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-paper px-4 py-16">
      <div className="card anim-page w-full max-w-md p-8">
        <div className="mb-6 text-center"><Logo className="text-xl" /></div>
        {tab !== 'forgot' && <h1 className="sr-only">{tab === 'signup' ? 'Create your account' : 'Sign in to Page Hero'}</h1>}
        {tab !== 'forgot' && <div className="mb-6 flex justify-center"><Tabs value={tab} onChange={(v) => { setTab(v); setErr(null); setMsg(null); setForm((f) => ({ ...f, password: '' })); }} items={[{ value: 'signin', label: 'Sign in' }, { value: 'signup', label: 'Create account' }]} /></div>}
        {tab === 'forgot' && <h1 className="mb-4 text-center text-lg font-semibold">Reset your password</h1>}
        <form onSubmit={submit} className="space-y-4">
          <Collapse open={tab === 'signup'} className="!mb-0"><div className="space-y-4 pb-2">
            <Field label="Your name"><input className="input" value={form.name} onChange={set('name')} required autoComplete="name" /></Field>
            <Field label="Business name"><input className="input" value={form.business_name} onChange={set('business_name')} required autoComplete="organization" /></Field>
          </div></Collapse>
          <Field label="Email"><input className="input" type="email" value={form.email} onChange={set('email')} required autoComplete="email" /></Field>
          {tab !== 'forgot' && <PasswordField label="Password" hint={tab === 'signup' ? 'At least 8 characters' : undefined} value={form.password} onChange={set('password')} required minLength={tab === 'signup' ? 8 : 1} autoComplete={tab === 'signup' ? 'new-password' : 'current-password'} />}
          <ErrorNote error={err} />
          {msg && <Notice tone="green">{msg}</Notice>}
          <Button className="w-full" loading={busy}><Swap id={tab}>{tab === 'signin' ? 'Sign in' : tab === 'signup' ? 'Start my 7-day trial' : 'Send reset link'}</Swap></Button>
        </form>
        <Collapse open={!!google && tab !== 'forgot'}>
          <div className="muted my-3 flex items-center gap-3 text-xs before:h-px before:flex-1 before:bg-stone-200 after:h-px after:flex-1 after:bg-stone-200 dark:before:bg-stone-800 dark:after:bg-stone-800">or</div>
          <ButtonLink href={`/api/auth/google${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`} variant="secondary" className="w-full"><GoogleMark />Continue with Google</ButtonLink>
        </Collapse>
        <div key={tab} className="anim-fade muted mt-5 text-center text-sm">
          {tab === 'signin' && <button onClick={() => setTab('forgot')} className="link">Forgot your password?</button>}
          {tab === 'forgot' && <button onClick={() => setTab('signin')} className="link">Back to sign in</button>}
          {tab === 'signup' && <p>By creating an account you agree to our <Link to="/terms" className="link">Terms</Link> and <Link to="/privacy" className="link">Privacy policy</Link>. You'll connect Facebook after signing in.</p>}
          {ref && tab === 'signup' && <p className="mt-2 text-xs">Referral code <b>{ref}</b> applied.</p>}
        </div>
      </div>
    </main>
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
  const [resent, setResent] = useState(false);
  const { refresh, me } = useAuth();
  const nav = useNavigate();
  const used = useRef('');

  useEffect(() => {
    // These links work once, so each is sent once.
    if (used.current === `${kind}:${token}`) return;
    used.current = `${kind}:${token}`;
    setErr(null); setState('idle');
    if (!token) { setErr('This link is incomplete. Open it again from the email.'); setState('error'); return; }
    if (kind === 'verify') api.post('/api/auth/verify-email', { token }).then(() => { setState('done'); refresh(); }).catch((e) => { setErr(e.message); setState('error'); });
    if (kind === 'confirm') api.post('/api/auth/confirm-email-change', { token }).then(() => { setState('done'); refresh(); }).catch((e) => { setErr(e.message); setState('error'); });
    if (kind === 'invite') api.get(`/api/auth/invite/${encodeURIComponent(token)}`).then((d) => { setInvite(d); setName(d.name ?? ''); }).catch((e) => { setErr(e.message); setState('error'); });
  }, [kind, token]);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    try {
      if (kind === 'reset') { await api.post('/api/auth/reset', { token, password: pw }); setState('done'); }
      if (kind === 'invite') { await api.post('/api/auth/invite/accept', { token, password: pw, name }); await refresh(); nav('/app'); }
    } catch (e: any) { setErr(e.message); }
  };
  const resend = async () => { setErr(null); try { await api.post('/api/auth/resend-verification'); setResent(true); } catch (e: any) { setErr(e.message); } };
  // A verify link opened a second time: nothing is wrong, the email is already confirmed.
  const alreadyVerified = kind === 'verify' && state === 'error' && !!me?.user.email_verified;
  const open = me ? <ButtonLink to="/app">Open Page Hero</ButtonLink> : <ButtonLink to="/auth">Sign in</ButtonLink>;
  const titles = { reset: 'Choose a new password', verify: 'Verifying your email', confirm: 'Confirming your new email', invite: 'Join your team on Page Hero' };
  usePageTitle(titles[kind]);
  return (
    <main className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-16">
      <div className="card anim-page w-full max-w-md p-8">
        <h1 className="mb-4 text-lg font-semibold">{titles[kind]}</h1>
        {state === 'done' && <div className="anim-drop space-y-4"><p className="text-sm">{kind === 'reset' ? 'Your new password is saved.' : 'Your email is confirmed.'}</p>{open}</div>}
        {alreadyVerified && <div className="space-y-4"><p className="text-sm">Your email is already confirmed.</p>{open}</div>}
        {state === 'error' && !alreadyVerified && (
          <div className="space-y-4">
            <ErrorNote error={err} />
            {resent && <Notice tone="green">A new link is on its way to {me?.user.email}.</Notice>}
            {kind === 'verify' && !me && <p className="muted text-sm">If you already confirmed your email, just sign in. You can also ask for a new link there.</p>}
            {kind === 'confirm' && <p className="muted text-sm">Ask for a new link in your profile.</p>}
            {kind === 'invite' && <p className="muted text-sm">Ask the person who invited you for a new link. Already joined? Sign in.</p>}
            <div className="flex flex-wrap gap-2">
              {kind === 'reset' && <ButtonLink to="/auth?tab=forgot">Send a new link</ButtonLink>}
              {kind === 'verify' && me && !resent && <Button onClick={resend}>Send a new link</Button>}
              {kind === 'confirm' && me ? <ButtonLink to="/profile">Open my profile</ButtonLink> : kind === 'verify' && me ? <ButtonLink to="/app" variant="secondary">Open Page Hero</ButtonLink> : kind !== 'reset' && open}
            </div>
          </div>
        )}
        {state === 'idle' && (kind === 'reset' || (kind === 'invite' && invite)) && (
          <form onSubmit={submit} className="anim-fade space-y-4">
            {invite && <p className="muted text-sm">You were invited to <b>{invite.workspace}</b> as <b>{invite.email}</b>.</p>}
            {invite?.existing_account && <Notice tone="yellow">
              You already have a Page Hero account. Enter its password to join as an employee. Your own empty workspace, <b>{invite.current_workspace}</b>, will be closed.</Notice>}
            {kind === 'invite' && !invite?.existing_account && <Field label="Your name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} required /></Field>}
            {invite?.existing_account
              ? <PasswordField label="Your current password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
              : <PasswordField label="Password" hint="At least 8 characters" autoComplete="new-password" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} />}
            {invite?.existing_account && <p className="muted text-xs">Forgot it? <Link to="/auth?tab=forgot" className="link">Reset your password</Link>, then open this link again.</p>}
            <ErrorNote error={err} />
            {kind === 'reset' && err && <p className="text-sm"><Link to="/auth?tab=forgot" className="link">Send a new link</Link></p>}
            <Button className="w-full">{kind === 'invite' ? 'Join workspace' : 'Save password'}</Button>
          </form>
        )}
        {state === 'idle' && (kind === 'verify' || kind === 'confirm') && <p className="muted text-sm">One moment…</p>}
      </div>
    </main>
  );
}
