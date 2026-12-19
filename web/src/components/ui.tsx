import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { X, Loader2, Lock, Check, AlertCircle, MoreHorizontal, Eye, EyeOff } from 'lucide-react';
import { createPortal } from 'react-dom';
import { initials } from '../lib/format';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const variants: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 dark:text-stone-950',
  secondary: 'border border-stone-300 bg-white hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800',
  ghost: 'hover:bg-stone-100 dark:hover:bg-stone-800',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
};

export function Button({ variant = 'primary', loading, className = '', children, size = 'md', ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; size?: 'sm' | 'md' }) {
  return (
    <button {...rest} disabled={rest.disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50 ${size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-4 text-sm'} ${variants[variant]} ${className}`}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}{children}
    </button>
  );
}

const tones: Record<string, string> = {
  gray: 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-400',
  yellow: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400',
  red: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400',
  blue: 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-200',
};
export function Badge({ tone = 'gray', children }: { tone?: keyof typeof tones | string; children: ReactNode }) {
  return <span className={`inline-flex h-5 items-center rounded-md px-1.5 text-xs font-medium ${tones[tone] ?? tones.gray}`}>{children}</span>;
}

export const statusTone = (s: string) => ({ approved: 'green', sent: 'green', completed: 'green', active: 'green', delivered: 'green', read: 'green',
  pending: 'yellow', scheduled: 'blue', sending: 'blue', pending_approval: 'yellow', paused: 'yellow', invited: 'yellow', trial: 'blue',
  rejected: 'red', failed: 'red', suspended: 'red', cancelled: 'gray', revoked: 'red', draft: 'gray', expired: 'gray' } as Record<string, string>)[s] ?? 'gray';

export function StatusBadge({ status }: { status: string }) {
  const t = status.replace(/_/g, ' ');
  return <Badge tone={statusTone(status)}>{t.charAt(0).toUpperCase() + t.slice(1)}</Badge>;
}

export function Card({ title, actions, children, className = '', pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="flex h-12 items-center justify-between gap-3 border-b border-stone-200 px-5 dark:border-stone-800">
          <h2 className="text-sm font-medium">{title}</h2>{actions}
        </header>
      )}
      <div className={pad ? 'p-5' : ''}>{children}</div>
    </section>
  );
}

/** Sets the browser tab title for the current screen. */
export function usePageTitle(title?: string) {
  useEffect(() => { document.title = title ? `${title} · Page Hero` : 'Page Hero'; }, [title]);
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  usePageTitle(title);
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-[28px] font-medium leading-tight tracking-[-0.01em]">{title}</h1>{subtitle && <p className="muted mt-1 text-sm">{subtitle}</p>}</div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="card p-5">
      <p className="muted text-sm">{label}</p>
      <p className="mt-3 text-[28px] font-medium leading-none tabular-nums tracking-[-0.01em]">{typeof value === 'number' ? <Count n={value} /> : value}</p>
      {hint && <p className="muted mt-3 text-xs">{hint}</p>}
    </div>
  );
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** A number that tweens from its last value to the new one, so a change reads as a change. */
export function Count({ n, format = (v: number) => v.toLocaleString() }: { n: number; format?: (v: number) => string }) {
  const [shown, setShown] = useState(n);
  const from = useRef(n);
  const first = useRef(true);
  useEffect(() => {
    // The first render counts up from zero, later changes tween from the previous figure.
    const start = first.current ? 0 : from.current;
    first.current = false;
    if (reduced() || start === n) { setShown(n); from.current = n; return; }
    let raf = 0; const t0 = performance.now(); const dur = 600;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(start + (n - start) * e));
      if (k < 1) raf = requestAnimationFrame(tick); else from.current = n;
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); from.current = n; };
  }, [n]);
  return <>{format(shown)}</>;
}

/** A thin progress bar. It fills with a transform, so it animates without layout work. */
export function Bar({ pct, tone = 'brand', className = 'h-1.5' }: { pct: number; tone?: 'brand' | 'warn'; className?: string }) {
  const [p, setP] = useState(0);
  useEffect(() => { const r = requestAnimationFrame(() => setP(Math.max(0, Math.min(100, pct)))); return () => cancelAnimationFrame(r); }, [pct]);
  return (
    <span role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} className={`relative block overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700 ${className}`}>
      <span className={`bar-fill absolute inset-0 rounded-full ${tone === 'warn' ? 'bg-rose-500' : 'bg-brand-600'}`} style={{ transform: `scaleX(${p / 100})` }} />
    </span>
  );
}

/** A label as people see it everywhere: a colored dot and the name on a quiet chip. */
export function LabelChip({ name, color, count, on, onClick, disabled }: { name: string; color: string; count?: number; on?: boolean; onClick?: () => void; disabled?: boolean }) {
  const cls = `inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors`;
  const inner = <><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />{name}{count != null && <span className="muted font-mono tabular-nums">{count}</span>}</>;
  if (!onClick) return <span className={`${cls} border-stone-200 bg-white text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300`}>{inner}</span>;
  return (
    <button type="button" aria-pressed={!!on} disabled={disabled} onClick={onClick}
      className={`${cls} disabled:cursor-default ${on ? 'border-stone-900 bg-stone-900 text-white dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900' : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800'}`}>
      {on && <Check className="h-3 w-3" strokeWidth={2} />}{inner}
    </button>
  );
}

/** Closes a popover on a click outside it or on Escape. */
export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const fn = useRef(close); fn.current = close;
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) fn.current(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') fn.current(); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  return ref;
}

/** A small "more actions" menu for rows that would otherwise carry four buttons. Drawn in a portal so a scrolling table can't clip it. */
export function Menu({ items, label = 'More actions' }: { items: ({ label: string; onClick: () => void; danger?: boolean } | false | null | undefined)[]; label?: string }) {
  const [pos, setPos] = useState<{ top: number; right: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const list = items.filter(Boolean) as { label: string; onClick: () => void; danger?: boolean }[];
  const close = () => setPos(null);
  useEffect(() => {
    if (!pos) return;
    const down = (e: MouseEvent) => { if (!panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); btn.current?.focus(); } };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    window.addEventListener('resize', close); window.addEventListener('scroll', close, true);
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>('button')?.focus());
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); window.removeEventListener('resize', close); window.removeEventListener('scroll', close, true); };
  }, [pos]);
  if (!list.length) return null;
  const toggle = () => {
    if (pos) return close();
    const r = btn.current!.getBoundingClientRect();
    const up = window.innerHeight - r.bottom < 40 * list.length + 24;
    setPos({ top: up ? r.top - 4 : r.bottom + 4, right: window.innerWidth - r.right, up });
  };
  const onKey = (e: React.KeyboardEvent) => {
    const els = [...(panel.current?.querySelectorAll<HTMLElement>('button') ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus(); }
  };
  return (
    <>
      <button ref={btn} type="button" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={!!pos} onClick={toggle}
        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 dark:hover:text-white ${pos ? 'bg-stone-100 text-stone-900 dark:bg-stone-800 dark:text-white' : ''}`}><MoreHorizontal className="h-4 w-4" /></button>
      {pos && createPortal(
        <div ref={panel} role="menu" onKeyDown={onKey} style={{ position: 'fixed', right: pos.right, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}
          className="card drop-in z-50 min-w-48 p-1 text-left shadow-md">
          {list.map((i) => (
            <button key={i.label} role="menuitem" type="button" onClick={() => { close(); i.onClick(); }}
              className={`flex h-8 w-full items-center rounded-md px-2.5 text-left text-sm outline-none transition-colors hover:bg-stone-100 focus-visible:bg-stone-100 dark:hover:bg-stone-800 dark:focus-visible:bg-stone-800 ${i.danger ? 'text-rose-600 dark:text-rose-400' : ''}`}>{i.label}</button>
          ))}
        </div>, document.body)}
    </>
  );
}

export function Empty({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="fade-in flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon && <div className="mb-4 rounded-xl border border-stone-200 p-3 text-stone-500 dark:border-stone-800 dark:text-stone-400">{icon}</div>}
      <p className="font-medium">{title}</p>
      {body && <p className="muted mt-1 max-w-sm text-sm">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Keeps something mounted for its exit animation after `open` turns false. */
function usePresence(open: boolean, ms = 150) {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) { setMounted(true); return; }
    if (!mounted) return;
    const t = setTimeout(() => setMounted(false), reduced() ? 0 : ms);
    return () => clearTimeout(t);
  }, [open]);
  return mounted;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean | 'xl' }) {
  // Only an open modal listens for Escape, and the listener stays put across renders. A closed modal that still
  // listened could re-render the page mid-event and drop the open modal's listener, so Escape did nothing.
  const close = useRef(onClose);
  close.current = onClose;
  const panel = useRef<HTMLDivElement>(null);
  const mounted = usePresence(open);
  // Keep the last content on screen while the dialog fades out.
  const last = useRef(children);
  if (open) last.current = children;
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', k);
    const before = document.activeElement as HTMLElement | null;
    // Focus the first field so people can type straight away; otherwise the dialog itself.
    requestAnimationFrame(() => {
      const el = panel.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panel.current?.querySelector<HTMLElement>('input:not([type=hidden]):not([readonly]):not([type=checkbox]):not([type=radio]), textarea, select');
      (el ?? panel.current)?.focus({ preventScroll: true });
    });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = overflow; before?.focus?.({ preventScroll: true }); };
  }, [open]);
  if (!mounted) return null;
  return (
    <div className={`fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-stone-950/50 p-4 pt-[8vh] ${open ? 'fade-in' : 'fade-out'}`} onMouseDown={onClose}>
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={`card w-full outline-none shadow-lg ${open ? 'pop-in' : 'pop-out'} ${wide === 'xl' ? 'max-w-5xl' : wide ? 'max-w-3xl' : 'max-w-lg'}`} onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex h-12 items-center justify-between border-b border-stone-200 px-5 dark:border-stone-800">
          <h2 className="font-medium">{title}</h2>
          <button onClick={onClose} className="rounded-md p-1 text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 dark:hover:text-white" aria-label="Close"><X className="h-4 w-4" /></button>
        </header>
        <div className="p-5">{open ? children : last.current}</div>
      </div>
    </div>
  );
}

/* Toasts and confirm dialogs. Any screen can call toast() or confirmDialog() without a provider; <Overlays /> draws them. */
type ToastItem = { id: number; text: ReactNode; tone: 'ok' | 'error' };
type ConfirmReq = { title: string; body?: ReactNode; confirm?: string; danger?: boolean; resolve: (v: boolean) => void };
const bus = { toasts: [] as ToastItem[], confirm: null as ConfirmReq | null, subs: new Set<() => void>() };
const emit = () => bus.subs.forEach((f) => f());
let toastId = 0;
export function toast(text: ReactNode, tone: 'ok' | 'error' = 'ok') {
  const id = ++toastId;
  bus.toasts = [...bus.toasts, { id, text, tone }].slice(-3); emit();
  setTimeout(() => { bus.toasts = bus.toasts.filter((t) => t.id !== id); emit(); }, tone === 'error' ? 6000 : 3200);
}
/** In place of window.confirm: a dialog in the app's own style. Resolves true when confirmed. */
export function confirmDialog(o: Omit<ConfirmReq, 'resolve'>) {
  return new Promise<boolean>((resolve) => { bus.confirm = { ...o, resolve }; emit(); });
}

export function Overlays() {
  const [, force] = useState(0);
  useLayoutEffect(() => { const f = () => force((n) => n + 1); bus.subs.add(f); return () => { bus.subs.delete(f); }; }, []);
  const c = bus.confirm;
  const [shown, setShown] = useState<ConfirmReq | null>(null);
  if (c && c !== shown) setShown(c);
  const answer = (v: boolean) => { c?.resolve(v); bus.confirm = null; emit(); };
  return createPortal(<>
    <Modal open={!!c} onClose={() => answer(false)} title={shown?.title ?? ''}>
      {shown?.body && <div className="muted text-sm">{shown.body}</div>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => answer(false)}>Keep it</Button>
        <ConfirmButton danger={shown?.danger} onClick={() => answer(true)}>{shown?.confirm ?? 'Confirm'}</ConfirmButton>
      </div>
    </Modal>
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex flex-col items-center gap-2 px-4">
      {bus.toasts.map((t) => (
        <div key={t.id} role="status" className="toast-in pointer-events-auto flex max-w-md items-center gap-2.5 rounded-xl bg-stone-900 px-4 py-2.5 text-sm text-stone-50 shadow-lg dark:bg-stone-100 dark:text-stone-900">
          {t.tone === 'ok' ? <Check className="h-4 w-4 shrink-0 text-brand-200 dark:text-brand-700" strokeWidth={2} /> : <AlertCircle className="h-4 w-4 shrink-0 text-rose-300 dark:text-rose-600" />}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  </>, document.body);
}

function ConfirmButton({ danger, onClick, children }: { danger?: boolean; onClick: () => void; children: ReactNode }) {
  return <button data-autofocus onClick={onClick} className={`inline-flex h-9 items-center justify-center rounded-lg px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 ${danger ? 'bg-rose-600 hover:bg-rose-700 focus-visible:outline-rose-600' : 'bg-brand-600 hover:bg-brand-700 focus-visible:outline-brand-600 dark:text-stone-950'}`}>{children}</button>;
}

export function Avatar({ name, src, size = 36, blur }: { name: string; src?: string | null; size?: number; blur?: boolean }) {
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const dark = document.documentElement.classList.contains('dark');
  if (src) return <img src={src} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return (
    <div className={`flex shrink-0 items-center justify-center rounded-full text-xs font-medium ${blur ? 'blur-[2px]' : ''}`}
      style={{ width: size, height: size, background: blur ? '#a8a29e' : `hsl(${hue} ${dark ? '14% 24%' : '24% 90%'})`, color: `hsl(${hue} ${dark ? '24% 78%' : '30% 30%'})` }}>
      {blur ? '' : initials(name.replace(/\*/g, ''))}
    </div>
  );
}

/** A password field with a show and hide switch, so people can check what they typed. */
export function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block">
      <input {...props} type={show ? 'text' : 'password'} className={`input pr-10 ${props.className ?? ''}`} />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-stone-400 transition-colors hover:text-stone-700 dark:hover:text-stone-200">
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </span>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return <label className="block"><span className="label">{label}</span>{children}{hint && <span className="muted mt-1 block text-xs">{hint}</span>}</label>;
}

export function ErrorNote({ error }: { error?: string | null }) {
  if (!error) return null;
  return <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>;
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  return (
    <label className={`flex items-start justify-between gap-4 py-2 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <span><span className="text-sm font-medium">{label}</span>{hint && <span className="muted block text-xs">{hint}</span>}</span>
      <button type="button" disabled={disabled} onClick={() => onChange(!checked)} role="switch" aria-checked={checked}
        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? 'bg-brand-600' : 'bg-stone-300 dark:bg-stone-700'}`}>
        <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150 ${checked ? 'translate-x-4' : ''}`} />
      </button>
    </label>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[] }) {
  return (
    <div className="inline-flex rounded-lg border border-stone-200 bg-stone-100 p-0.5 dark:border-stone-800 dark:bg-stone-900">
      {items.map((i) => (
        <button key={i.value} onClick={() => onChange(i.value)}
          className={`h-8 whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors ${value === i.value ? 'bg-white text-stone-900 shadow-[0_0_0_1px_rgb(28_25_23/0.08)] dark:bg-stone-800 dark:text-white' : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-white'}`}>{i.label}</button>
      ))}
    </div>
  );
}

export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('copied'); } catch { setState('failed'); }
    setTimeout(() => setState('idle'), 2000);
  };
  return <Button variant="secondary" size="sm" type="button" disabled={!text} onClick={copy} title={state === 'failed' ? 'Your browser blocked copying. Select the text and copy it instead.' : undefined}>
    {state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy blocked' : 'Copy'}</Button>;
}

/** Shown instead of a screen the signed-in person has no permission for. */
export function NoAccess({ what }: { what: string }) {
  usePageTitle('No access');
  return (
    <div className="card mx-auto mt-10 max-w-md">
      <Empty icon={<Lock className="h-5 w-5" />} title={`You don't have access to ${what}`}
        body="Your workspace admin decides what each employee can see. Ask them if you need this." action={<Link to="/app"><Button variant="secondary">Go to my start page</Button></Link>} />
    </div>
  );
}

/** Spinner while loading; if the request failed, the error and a retry button instead of spinning forever. */
export function Loading({ error, retry }: { error?: string | null; retry?: () => void }) {
  if (!error) return <Spinner />;
  return (
    <div className="mx-auto max-w-md p-10 text-center">
      <ErrorNote error={error} />
      {retry && <button onClick={retry} className="mt-3 text-sm font-medium text-brand-600 hover:underline">Try again</button>}
    </div>
  );
}

export function Spinner() { return <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-brand-600" /></div>; }

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap font-semibold ${className}`}>
      <img src="/favicon.svg" alt="" className="h-6 w-6" /> Page Hero
    </span>
  );
}

export type InviteLink = { email: string; url: string; emailSent: boolean; existing?: boolean };

/** After an invite: the link to copy, and whether the email actually went out. */
export function InviteLinkModal({ link, onClose }: { link: InviteLink | null; onClose: () => void }) {
  return (
    <Modal open={!!link} onClose={onClose} title="Invite link">
      {link && <div className="space-y-3 text-sm">
        <p>{link.emailSent ? <>We emailed this link to <b>{link.email}</b>. If it doesn't arrive, send them the link yourself.</> : <>No email went out: email isn't set up on this site, or the mail server refused it. Send this link to <b>{link.email}</b> yourself, on WhatsApp for example.</>}</p>
        {link.existing && <p className="muted">They already have a Page Hero account. They sign in with their own password to join your team.</p>}
        <div className="flex gap-2"><input className="input flex-1 font-mono text-xs" readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} /><CopyButton text={link.url} /></div>
        <p className="muted text-xs">The link works once and expires in 3 days. Getting a new link turns off the old one.</p>
      </div>}
    </Modal>
  );
}
