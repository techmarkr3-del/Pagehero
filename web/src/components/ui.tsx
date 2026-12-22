import { createContext, Fragment, useContext, useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { Link } from 'react-router-dom';
import { X, Loader2, Lock } from 'lucide-react';
import { initials } from '../lib/format';
import { AnimalAvatar, parseAnimal } from './animals';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const variants: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 dark:text-stone-950',
  secondary: 'border border-stone-300 bg-surface hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800',
  ghost: 'hover:bg-stone-100 dark:hover:bg-stone-800',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
};

export function Button({ variant = 'primary', loading, className = '', children, size = 'md', ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; size?: 'sm' | 'md' }) {
  return (
    <button {...rest} disabled={rest.disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-[background-color,border-color,color,opacity,scale] duration-150 ease-out active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50 ${size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-4 text-sm'} ${variants[variant]} ${className}`}>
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
  return <Badge tone={statusTone(status)}>{status.replace(/_/g, ' ')}</Badge>;
}

export function Card({ title, actions, children, className = '', pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="flex min-h-12 items-center justify-between gap-3 border-b border-stone-200 px-5 py-2 dark:border-stone-800">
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
      <p className="mt-3 text-[28px] font-medium leading-none tabular-nums tracking-[-0.01em]">{value}</p>
      {hint && <p className="muted mt-3 text-xs">{hint}</p>}
    </div>
  );
}

export function Empty({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon && <div className="mb-4 rounded-xl border border-stone-200 p-3 text-stone-500 dark:border-stone-800 dark:text-stone-400">{icon}</div>}
      <p className="font-medium">{title}</p>
      {body && <p className="muted mt-1 max-w-sm text-sm">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** How long a closing dialog or menu stays on screen to fade out; matches the "-out" classes in index.css. */
export const EXIT_MS = 150;

/**
 * Keeps something on screen for a short exit animation after it closes.
 * `shown` says whether to render it, `closing` whether it is on its way out.
 */
export function usePresence(open: boolean, ms = EXIT_MS) {
  const [shown, setShown] = useState(open);
  useEffect(() => {
    if (open) { setShown(true); return; }
    const t = setTimeout(() => setShown(false), ms);
    return () => clearTimeout(t);
  }, [open, ms]);
  return { shown: open || shown, closing: !open && shown };
}

const Leaving = createContext(false);
/** True inside a <Presence> whose content has just been taken away and is fading out. */
export const useLeaving = () => useContext(Leaving);

/**
 * Gives a dialog that is rendered only while it is needed, like `{edit && <EditModal … />}`, time to animate out:
 * the last content stays for the exit. Every opening starts fresh, so nothing typed before is carried over.
 */
export function Presence({ children }: { children: ReactNode }) {
  const on = !!children;
  const { shown } = usePresence(on);
  const last = useRef<ReactNode>(null);
  const [turn, setTurn] = useState(0);
  const [was, setWas] = useState(on);
  if (on !== was) { setWas(on); if (on) setTurn(turn + 1); }
  if (on) last.current = children;
  if (!shown) return null;
  return <Leaving.Provider value={!on}><Fragment key={turn}>{last.current}</Fragment></Leaving.Provider>;
}

/**
 * A menu or small panel that grows out of the button it belongs to. Give it the origin-* class of that corner.
 * With `still` it comes and goes at once, for panels opened by typing.
 */
export function Pop({ open, still, className = '', children, ...rest }: HTMLAttributes<HTMLDivElement> & { open: boolean; still?: boolean; ref?: Ref<HTMLDivElement> }) {
  const { shown, closing } = usePresence(open);
  if (still) return open ? <div {...rest} className={className}>{children}</div> : null;
  if (!shown) return null;
  return <div {...rest} className={`${closing ? 'anim-pop-out' : 'anim-pop'} ${className}`}>{children}</div>;
}

/** Opens and shuts a part of the page in place. What is open when the page appears does not animate. */
export function Collapse({ open, children, className = '' }: { open: boolean; children: ReactNode; className?: string }) {
  const { shown, closing } = usePresence(open);
  const still = useRef(open);
  if (!open) still.current = false;
  const last = useRef(children);
  if (open) last.current = children;
  if (!shown) return null;
  // The 4px of room inside the clip keeps focus rings whole.
  return (
    <div className={`${closing ? 'anim-open-out' : still.current ? '' : 'anim-open'} ${className}`}>
      <div className="-mx-1 min-h-0 overflow-hidden px-1"><div className="py-1">{last.current}</div></div>
    </div>
  );
}

/** Shows one icon or word at a time and eases in the next one when `id` changes. Still when it first appears. */
export function Swap({ id, children, className = '' }: { id: string | number | boolean; children: ReactNode; className?: string }) {
  const [first] = useState(id);
  const [moved, setMoved] = useState(false);
  if (!moved && id !== first) setMoved(true);
  return <span key={String(id)} className={`inline-flex items-center gap-[inherit] ${moved ? 'anim-swap' : ''} ${className}`}>{children}</span>;
}

/** The filled part of a progress bar. Its track needs overflow-hidden. */
export function Fill({ pct, className = 'bg-brand-600' }: { pct: number; className?: string }) {
  return <span className={`anim-fill block h-full w-full rounded-full ${className}`} style={{ '--pct': Math.min(100, Math.max(0, pct)) } as CSSProperties} />;
}

/** Closes a floating panel on Escape or a press outside it. */
export function useDismiss(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close.current(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    // Next tick, so the press that opened the panel does not close it again.
    const t = setTimeout(() => document.addEventListener('pointerdown', down), 0);
    window.addEventListener('keydown', key);
    return () => { clearTimeout(t); document.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key); };
  }, [open]);
  return ref;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean | 'xl' }) {
  // Only an open modal listens for Escape, and the listener stays put across renders. A closed modal that still
  // listened could re-render the page mid-event and drop the open modal's listener, so Escape did nothing.
  const close = useRef(onClose);
  close.current = onClose;
  const leaving = useLeaving();
  const live = open && !leaving;
  useEffect(() => {
    if (!live) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [live]);
  const { shown, closing: shutting } = usePresence(open);
  const closing = shutting || leaving;
  // While it fades out, show what it held when it closed, not whatever the page has cleared since.
  const last = useRef({ title, children });
  if (open) last.current = { title, children };
  if (!shown) return null;
  return (
    <div inert={closing} className={`fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-stone-950/50 p-4 pt-[8vh] backdrop-blur-sm ${closing ? 'anim-fade-out' : 'anim-fade'}`} onMouseDown={closing ? undefined : onClose}>
      <div className={`card w-full ${closing ? 'anim-modal-out' : 'anim-modal'} ${wide === 'xl' ? 'max-w-5xl' : wide ? 'max-w-3xl' : 'max-w-lg'}`} onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex h-12 items-center justify-between border-b border-stone-200 px-5 dark:border-stone-800">
          <h2 className="font-medium">{last.current.title}</h2>
          <button onClick={onClose} className="rounded p-1 hover:bg-stone-100 dark:hover:bg-stone-800" aria-label="Close"><X className="h-4 w-4" /></button>
        </header>
        <div className="p-5">{last.current.children}</div>
      </div>
    </div>
  );
}

/** A gold ring around the avatar of someone whose workspace is on a paid plan. */
export function PremiumFrame({ on, children, title }: { on?: boolean; children: ReactNode; title?: string }) {
  if (!on) return <>{children}</>;
  return (
    <span title={title} className="inline-flex shrink-0 rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-orange-500 p-[2px]">
      <span className="inline-flex rounded-full bg-surface p-[2px] dark:bg-stone-900">{children}</span>
    </span>
  );
}

export function Avatar({ name, src, size = 36, blur }: { name: string; src?: string | null; size?: number; blur?: boolean }) {
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const dark = document.documentElement.classList.contains('dark');
  // Facebook profile photo links expire; fall back to initials instead of a broken image.
  const [failed, setFailed] = useState<string | null>(null);
  const animal = parseAnimal(src);
  if (animal) return <AnimalAvatar animal={animal.animal} color={animal.color} size={size} />;
  if (src && failed !== src) return <img src={src} alt="" onError={() => setFailed(src)} referrerPolicy="no-referrer" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return (
    <div className={`flex shrink-0 items-center justify-center rounded-full text-xs font-medium ${blur ? 'blur-[2px]' : ''}`}
      style={{ width: size, height: size, background: blur ? '#a8a29e' : `hsl(${hue} ${dark ? '14% 24%' : '24% 90%'})`, color: `hsl(${hue} ${dark ? '24% 78%' : '30% 30%'})` }}>
      {blur ? '' : initials(name.replace(/\*/g, ''))}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return <label className="block"><span className="label">{label}</span>{children}{hint && <span className="muted mt-1 block text-xs">{hint}</span>}</label>;
}

export function ErrorNote({ error }: { error?: string | null }) {
  if (!error) return null;
  return <p className="anim-drop rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>;
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  return (
    <label className={`flex items-start justify-between gap-4 py-2 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <span><span className="text-sm font-medium">{label}</span>{hint && <span className="muted block text-xs">{hint}</span>}</span>
      <button type="button" disabled={disabled} onClick={() => onChange(!checked)} role="switch" aria-checked={checked}
        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? 'bg-brand-600' : 'bg-stone-300 dark:bg-stone-700'}`}>
        <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-surface shadow-sm transition-transform duration-200 ease-out ${checked ? 'translate-x-4' : ''}`} />
      </button>
    </label>
  );
}

/**
 * A row of choices whose highlight slides to the picked one. The row is drawn twice: the copy on top is styled as picked
 * and clipped to the picked choice, so background and text change together as the clip moves.
 */
export function SlideTabs<T extends string>({ value, onChange, items, label }: { value: T | 'custom'; onChange: (v: T) => void; items: { value: T; label: ReactNode }[]; label?: string }) {
  const row = useRef<HTMLDivElement>(null);
  const [clip, setClip] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const at = items.findIndex((i) => i.value === value);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      const b = el.children[at] as HTMLElement | undefined;
      setClip(b && at >= 0 && el.offsetWidth ? `inset(2px ${el.clientWidth - b.offsetLeft - b.offsetWidth}px 2px ${b.offsetLeft}px round 6px)` : null);
    };
    measure();
    // Labels can change width (a count, a font that loads late), so keep the clip on its choice.
    const ro = new ResizeObserver(measure);
    for (const c of el.children) ro.observe(c);
    return () => ro.disconnect();
  }, [at, items.length]);
  // The first placement is instant. Only later moves glide.
  useEffect(() => { if (!clip) { setReady(false); return; } const f = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(f); }, [!clip]);
  const cell = 'flex h-8 items-center whitespace-nowrap rounded-md px-3 text-sm font-medium';
  return (
    <div ref={row} role={label ? 'radiogroup' : undefined} aria-label={label} className="relative inline-flex rounded-lg border border-stone-200 bg-stone-100 p-0.5 dark:border-stone-800 dark:bg-stone-900">
      {items.map((i) => (
        <button key={i.value} type="button" onClick={() => onChange(i.value)} {...(label ? { role: 'radio', 'aria-checked': value === i.value } : { 'aria-pressed': value === i.value })}
          className={`${cell} text-stone-500 transition-colors hover:text-stone-900 dark:text-stone-400 dark:hover:text-white`}>{i.label}</button>
      ))}
      {clip && (
        <div aria-hidden className={`pointer-events-none absolute inset-0 flex p-0.5 ${ready ? 'tab-glide' : ''}`} style={{ clipPath: clip }}>
          {items.map((i) => <span key={i.value} className={`${cell} bg-surface text-stone-900 shadow-[inset_0_0_0_1px_rgb(28_25_23/0.08)] dark:bg-stone-800 dark:text-white`}>{i.label}</span>)}
        </div>
      )}
    </div>
  );
}

export function Tabs<T extends string>(props: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[] }) {
  return <SlideTabs {...props} />;
}

export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('copied'); } catch { setState('failed'); }
    setTimeout(() => setState('idle'), 2000);
  };
  return <Button variant="secondary" size="sm" type="button" disabled={!text} onClick={copy} title={state === 'failed' ? 'Your browser blocked copying. Select the text and copy it instead.' : undefined}>
    <Swap id={state}>{state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy blocked' : 'Copy'}</Swap></Button>;
}

/** Shown instead of a screen the signed-in person has no permission for. */
export function NoAccess({ what }: { what: string }) {
  usePageTitle('No access');
  return (
    <div className="card mx-auto mt-10 max-w-md">
      <Empty icon={<Lock className="h-5 w-5" />} title={`You don't have access to ${what}`}
        body="Ask your admin for access." action={<Link to="/app"><Button variant="secondary">Go to my start page</Button></Link>} />
    </div>
  );
}

/** Spinner while loading; if the request failed, the error and a retry button instead of spinning forever. */
export function Loading({ error, retry }: { error?: string | null; retry?: () => void }) {
  if (!error) return <Spinner />;
  return (
    <div className="mx-auto max-w-md p-10 text-center">
      <p className="mb-3 font-medium">Could not load this</p>
      <ErrorNote error={error} />
      {retry && <button onClick={retry} className="mt-3 text-sm font-medium text-brand-600 hover:underline">Try again</button>}
    </div>
  );
}

export function Spinner() { return <div className="anim-wait flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-brand-600" /></div>; }

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold ${className}`}>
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
