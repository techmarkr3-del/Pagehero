import { Children, createContext, Fragment, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type HTMLAttributes, type InputHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent, type ReactNode, type Ref, type SelectHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, Eye, EyeOff, X, Loader2, Lock, MoreHorizontal, Search, Upload } from 'lucide-react';
import { fmt, initials } from '../lib/format';
import { AnimalAvatar, parseAnimal } from './animals';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'facebook';
const variants: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 dark:text-stone-950',
  secondary: 'border border-stone-300 bg-surface hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800',
  ghost: 'hover:bg-stone-100 dark:hover:bg-stone-800',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
  facebook: 'bg-[#166fe5] text-white hover:bg-[#1464cf]',
};
type Size = 'sm' | 'md';
const buttonClass = (variant: Variant, size: Size, more: string) => `inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-[background-color,border-color,color,opacity,scale] duration-150 ease-out active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50 ${size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-4 text-sm'} ${variants[variant]} ${more}`;

export function Button({ variant = 'primary', loading, className = '', children, size = 'md', ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; size?: Size }) {
  return (
    <button {...rest} disabled={rest.disabled || loading} className={buttonClass(variant, size, className)}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}{children}
    </button>
  );
}

/** A link that looks like a Button. `to` goes to a screen of the app, `href` anywhere else. */
export function ButtonLink({ to, href, variant = 'primary', size = 'md', className = '', children, onClick }:
  { to?: string; href?: string; variant?: Variant; size?: Size; className?: string; children: ReactNode; onClick?: () => void }) {
  const cls = buttonClass(variant, size, className);
  return to ? <Link to={to} onClick={onClick} className={cls}>{children}</Link> : <a href={href} onClick={onClick} className={cls}>{children}</a>;
}

const iconButton = (on?: boolean, danger?: boolean, more = '') => `relative grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-colors after:absolute after:-inset-1 focus-visible:outline-2 focus-visible:outline-brand-600 disabled:opacity-40 sm:after:hidden [&_svg]:h-4 [&_svg]:w-4 ${on
  ? 'bg-stone-100 text-stone-900 dark:bg-stone-800 dark:text-white'
  : `text-stone-500 dark:text-stone-400 ${danger ? 'hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400' : 'hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 dark:hover:text-white'}`} ${more}`;

/** A 32px square button with only an icon. `label` is its tooltip and what screen readers say. On phones it takes taps a little outside its edge. */
export function IconButton({ label, on, danger, className, children, ...rest }:
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'> & { label: string; on?: boolean; danger?: boolean }) {
  return <button type="button" title={label} aria-label={label} {...rest} className={iconButton(on, danger, className)}>{children}</button>;
}

/** An IconButton that opens another site. */
export function IconLink({ label, href, children }: { label: string; href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer" title={label} aria-label={label} className={iconButton()}>{children}</a>;
}

const tones: Record<string, string> = {
  gray: 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-400',
  yellow: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400',
  red: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400',
  blue: 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-200',
};
/** A small tag for a state. One color means one thing: green is good, yellow waits or is paused, red needs fixing, teal is under way. */
export function Badge({ tone = 'gray', children }: { tone?: keyof typeof tones | string; children: ReactNode }) {
  return <span className={`inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-xs font-medium [&_svg]:h-3 [&_svg]:w-3 ${tones[tone] ?? tones.gray}`}>{children}</span>;
}

export const statusTone = (s: string) => ({ approved: 'green', sent: 'green', completed: 'green', active: 'green', delivered: 'green', read: 'green',
  pending: 'yellow', scheduled: 'blue', sending: 'blue', pending_approval: 'yellow', paused: 'yellow', invited: 'yellow', trial: 'blue',
  rejected: 'red', failed: 'red', suspended: 'red', cancelled: 'gray', revoked: 'red', draft: 'gray', expired: 'gray' } as Record<string, string>)[s] ?? 'gray';

export function StatusBadge({ status }: { status: string }) {
  const text = status.replace(/_/g, ' ');
  return <Badge tone={statusTone(status)}>{text.charAt(0).toUpperCase() + text.slice(1)}</Badge>;
}

const channel = (c: number) => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
/** A label's fill and a text color that can be read on it: dark text on light colors, white on the rest, deepening the fill a little where white needs it. */
function labelFill(color: string): CSSProperties {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return { background: color, color: '#fff' };
  let rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const onWhite = () => 1.05 / (0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]) + 0.05);
  if (onWhite() < 3.5) return { background: color, color: '#1c1917' };
  while (onWhite() < 4.55) rgb = rgb.map((c) => c * 0.98);
  return { background: `rgb(${rgb.map(Math.round).join(' ')})`, color: '#fff' };
}

/** A customer label, in its own color. */
export function LabelChip({ color, children }: { color: string; children: ReactNode }) {
  return <span className="inline-flex h-5 items-center rounded-full px-2 text-xs font-medium" style={labelFill(color)}>{children}</span>;
}

/** A customer label to turn on and off: an outline when off, filled when on. */
export function LabelToggle({ color, on, onClick, disabled, children }: { color: string; on: boolean; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick} style={on ? { ...labelFill(color), borderColor: color } : { borderColor: color }}
    className="rounded-full border px-2.5 py-1 text-xs font-medium text-stone-700 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-default dark:text-stone-200">{children}</button>;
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

/** The size of every screen title, for the few that do not use PageHeader. */
export const titleClass = 'text-[28px] font-medium leading-tight tracking-[-0.01em]';

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  usePageTitle(title);
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className={titleClass}>{title}</h1>{subtitle && <p className="muted mt-1 text-sm">{subtitle}</p>}</div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** A row of headline numbers in one card, with a thin line between them. */
export function NumberStrip({ children, className = '' }: { children: ReactNode; className?: string }) {
  const n = Children.toArray(children).length;
  const cols = n === 2 ? 'sm:grid-cols-2' : n === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-4';
  // The 1px gaps let the grid's own color show through as the lines.
  return <div className={`card overflow-hidden ${className}`}><div className={`grid gap-px bg-stone-200 dark:bg-stone-800 ${cols}`}>{children}</div></div>;
}

/** One number in a NumberStrip. `aside` sits right after the number, `note` at the end of the line. */
export function NumberTile({ label, value, aside, note, title }: { label: string; value: ReactNode; aside?: ReactNode; note?: ReactNode; title?: string }) {
  return (
    <div className="min-w-0 bg-surface px-5 py-3 dark:bg-stone-900" title={title}>
      <p className="muted truncate text-xs">{label}</p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className={numberClass}>{value}</span>
        {aside}
        {note && <span className="muted ml-auto text-xs">{note}</span>}
      </p>
    </div>
  );
}
export const numberClass = 'text-xl font-medium leading-tight tabular-nums tracking-[-0.01em]';

/** `heading` makes the title the page's main heading, for a page that is only this message. */
export function Empty({ icon, title, body, action, small, heading }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode; small?: boolean; heading?: boolean }) {
  const Title = heading ? 'h1' : 'p';
  return (
    <div className={`flex flex-col items-center justify-center px-6 text-center ${small ? 'py-8' : 'py-14'}`}>
      {icon && <div className="mb-4 rounded-xl border border-stone-200 p-3 text-stone-500 dark:border-stone-800 dark:text-stone-400">{icon}</div>}
      <Title className="max-w-full break-words font-medium">{title}</Title>
      {body && <p className="muted mt-1 max-w-sm text-sm">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** A search or filter that found nothing, with a way back to the full list. */
export function NoMatch({ what, term, onClear }: { what: string; term?: string; onClear: () => void }) {
  return <Empty icon={<Search className="h-5 w-5" />} title={term ? `No ${what} match “${term}”` : `No ${what} match these filters`}
    action={<Button variant="secondary" size="sm" onClick={onClear}>{term ? 'Clear search' : 'Clear filters'}</Button>} />;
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
export function Pop({ open, still, className = '', children, ref, ...rest }: HTMLAttributes<HTMLDivElement> & { open: boolean; still?: boolean; ref?: Ref<HTMLDivElement> }) {
  const { shown, closing } = usePresence(open);
  // A menu takes the focus when it opens, so the arrow keys work at once, and gives it back when it closes.
  const panel = useRef<HTMLDivElement | null>(null);
  const menu = rest.role === 'menu';
  useEffect(() => {
    if (!open || !menu) return;
    const back = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus({ preventScroll: true });
    return () => { if (panel.current?.contains(document.activeElement)) back?.focus({ preventScroll: true }); };
  }, [open, menu]);
  const setPanel = (el: HTMLDivElement | null) => { panel.current = el; if (typeof ref === 'function') ref(el); else if (ref) ref.current = el; };
  if (still) return open ? <div onKeyDown={menuKeys} {...rest} ref={setPanel} className={className}>{children}</div> : null;
  if (!shown) return null;
  return <div onKeyDown={menuKeys} {...rest} ref={setPanel} className={`${closing ? 'anim-pop-out' : 'anim-pop'} ${className}`}>{children}</div>;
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

/** A thin bar that fills up to `pct`. */
export function ProgressBar({ pct, className = '', fill, ...rest }: HTMLAttributes<HTMLSpanElement> & { pct: number; fill?: string }) {
  return <span className={`relative block h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700 ${className}`} {...rest}><Fill pct={pct} className={fill} /></span>;
}

/** The numbered circle of a step: grey before it, teal while on it, a green check once done. */
export function StepDot({ n, state }: { n: number; state: 'todo' | 'now' | 'done' }) {
  return (
    <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold transition-colors duration-200 ${state === 'done' ? 'bg-emerald-500 text-white' : state === 'now' ? 'bg-brand-600 text-white dark:text-stone-950' : 'bg-stone-200 dark:bg-stone-700'}`}>
      <Swap id={state === 'done'}>{state === 'done' ? <Check className="h-3 w-3" /> : n}</Swap>
    </span>
  );
}

/** A slider from `min` to `max`. The track fills up to the handle, like the level sliders in Employee access. */
export function RangeSlider({ value, onChange, min = 0, max, step = 1, label, valueText, className = '' }: { value: number; onChange: (v: number) => void; min?: number; max: number; step?: number; label: string; valueText?: string; className?: string }) {
  return <input type="range" min={min} max={max} step={step} value={value} aria-label={label} aria-valuetext={valueText} onChange={(e) => onChange(Number(e.target.value))}
    className={`range ${className}`} style={{ '--at': (value - min) / (max - min || 1) } as CSSProperties} />;
}

/** One color in a row of colors. `style` or `className` paints it. */
export function ColorDot({ on, onPick, label, className = '', style, dark }: { on: boolean; onPick: () => void; label: string; className?: string; style?: CSSProperties; dark?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={on} onClick={onPick} style={style} className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${pickRing(on)} ${className}`}>
      {on && <Check className={`anim-badge h-4 w-4 ${dark ? 'text-stone-900' : 'text-white'}`} strokeWidth={3} />}
    </button>
  );
}

/** One round picture in a set. */
export function PictureDot({ on, onPick, label, children }: { on: boolean; onPick: () => void; label: string; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} aria-pressed={on} onClick={onPick} className={`relative block rounded-full ${pickRing(on)}`}>
      {children}{on && <span className="absolute -bottom-1 -right-1 rounded-full ring-2 ring-surface dark:ring-stone-900"><PickMark on /></span>}
    </button>
  );
}
const pickRing = (on: boolean) => `ring-offset-2 ring-offset-surface transition-shadow focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-600 dark:ring-offset-stone-900 ${on ? 'ring-2 ring-brand-600' : 'hover:ring-2 hover:ring-stone-300 dark:hover:ring-stone-600'}`;

/** A message as the customer sees it in Messenger, next to the Page's picture. */
export function MessageBubble({ page, picture, children }: { page?: string; picture?: string | null; children: ReactNode }) {
  return (
    <div className="flex items-end gap-2">
      <Avatar name={page || 'Your Page'} src={picture} size={26} />
      <div className="w-fit min-w-0 max-w-md whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-stone-200 px-3.5 py-2.5 text-sm leading-relaxed dark:bg-stone-800">{children}</div>
    </div>
  );
}

/** The small button for uploading a picture or a sound. */
export function UploadButton({ children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return <Button type="button" size="sm" variant="secondary" {...rest}>{!rest.loading && <Upload className="h-3.5 w-3.5" />}{children}</Button>;
}

/** The dashed area for uploading a document. Click it or drop a file on it. */
export function DropArea({ file, accept, onFile, children }: { file: File | null; accept: string; onFile: (f: File | null) => void; children: ReactNode }) {
  const [over, setOver] = useState(false);
  return (
    <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f && accept.split(',').includes(f.type)) onFile(f); }}
      className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-5 text-center text-sm transition-colors hover:border-brand-500 ${over ? 'border-brand-500' : 'border-stone-300 dark:border-stone-700'}`}>
      <Upload className="h-5 w-5 text-stone-400" />{file ? <span className="font-medium">{file.name}</span> : <span>{children}</span>}
      <input type="file" accept={accept} className="hidden" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
    </label>
  );
}

/** Colors and icons of a row in a side menu. Add the row's own layout. */
export const sideItem = (on: boolean) => `rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-brand-600 [&_svg]:shrink-0 [&_svg]:stroke-[1.75] ${on ? 'bg-stone-100 font-medium text-stone-900 shadow-[inset_0_0_0_1px_rgb(28_25_23/0.06)] dark:bg-stone-800 dark:text-white [&_svg]:text-brand-600 dark:[&_svg]:text-brand-500' : 'text-stone-600 hover:bg-stone-100/70 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800/60 dark:hover:text-white [&_svg]:text-stone-400'}`;
export const sideRow = 'mb-0.5 flex h-9 items-center gap-3 px-3 text-sm [&_svg]:h-4 [&_svg]:w-4';

/** For a table row that opens something: a click anywhere on it counts, except on its own links and buttons. */
export const rowOpens = (go: () => void) => ({
  className: 'cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-800/50',
  onClick: (e: MouseEvent<HTMLElement>) => { if (!(e.target as HTMLElement).closest('a,button,input,select,label') && !window.getSelection()?.toString()) go(); },
});

/** Closes a floating panel on Escape or a press outside it. */
export function useDismiss(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close.current(); };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Escape from inside the panel goes back to the button that opened it.
      if (ref.current?.contains(document.activeElement)) ref.current.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
      close.current();
    };
    // Next tick, so the press that opened the panel does not close it again.
    const t = setTimeout(() => document.addEventListener('pointerdown', down), 0);
    window.addEventListener('keydown', key);
    return () => { clearTimeout(t); document.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key); };
  }, [open]);
  return ref;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const focusable = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.getClientRects().length > 0 && !x.closest('[inert]'));
const traps: object[] = [];
/**
 * For a dialog: focus moves in when it opens, Tab stays inside, and focus goes back where it was when it closes.
 * Put the ref on the dialog together with `tabIndex={-1}`.
 */
export function useFocusTrap<T extends HTMLElement = HTMLDivElement>(open: boolean) {
  const ref = useRef<T>(null);
  // Read while rendering, before a field with autoFocus takes the focus.
  const from = useRef<Element | null>(null);
  const was = useRef(false);
  if (open && !was.current) from.current = document.activeElement;
  was.current = open;
  useEffect(() => {
    if (!open) return;
    const me = {};
    traps.push(me);
    const back = from.current as HTMLElement | null;
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true });
    const tab = (e: KeyboardEvent) => {
      const el = ref.current;
      if (e.key !== 'Tab' || !el || traps[traps.length - 1] !== me) return;
      const all = focusable(el), at = document.activeElement;
      const first = all[0] ?? el, last = all[all.length - 1] ?? el;
      if (!el.contains(at) || (e.shiftKey ? at === first || at === el : at === last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    };
    document.addEventListener('keydown', tab);
    return () => {
      document.removeEventListener('keydown', tab);
      traps.splice(traps.indexOf(me), 1);
      const at = document.activeElement;
      if (back?.isConnected && (!at || at === document.body || ref.current?.contains(at) || !at.isConnected)) back.focus({ preventScroll: true });
    };
  }, [open]);
  return ref;
}

/** Arrow keys, Home and End move between the choices of a menu or list. */
export function menuKeys(e: ReactKeyboardEvent<HTMLElement>) {
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=menuitem], [role=option]')];
  const at = all.indexOf(document.activeElement as HTMLElement);
  const to = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? (at + 1) % all.length : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? (at <= 0 ? all.length : at) - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : -1;
  if (to < 0 || !all.length) return;
  e.preventDefault();
  all[to].focus();
}

/** A panel that slides in from the side over a dimmed page. The caller hides it, with `className`, where the panel has room to stay open. */
export function SideDrawer({ open, onClose, label, side = 'left', className = '', children }: { open: boolean; onClose: () => void; label: string; side?: 'left' | 'right'; className?: string; children: ReactNode }) {
  const { shown, closing } = usePresence(open, 200);
  const ref = useDismiss(open, onClose);
  const trap = useFocusTrap(open);
  if (!shown) return null;
  return (
    <div ref={ref} inert={closing} className={`fixed inset-0 z-40 flex ${side === 'right' ? 'justify-end' : ''} ${className}`}>
      <div className={`absolute inset-0 bg-stone-950/40 ${closing ? 'anim-fade-out' : 'anim-fade'}`} onClick={onClose} />
      <div ref={trap} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} style={side === 'right' ? { '--drawer-from': '100%' } as CSSProperties : undefined}
        className={`relative h-full max-w-[85vw] outline-none ${closing ? 'anim-drawer-out' : 'anim-drawer'}`}>{children}</div>
    </div>
  );
}

/** Lets a wide table scroll sideways. When it does, the keyboard can reach it too. */
export function ScrollX({ label, className = 'overflow-x-auto', children }: { label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const see = () => setScrolls(el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight);
    const o = new ResizeObserver(see);
    o.observe(el); if (el.firstElementChild) o.observe(el.firstElementChild);
    return () => o.disconnect();
  }, []);
  return <div ref={ref} className={`${className} focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600`} {...(scrolls ? { tabIndex: 0, role: 'region', 'aria-label': label } : {})}>{children}</div>;
}

const openModals: object[] = [];

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean | 'xl' | 'sm' }) {
  // Only an open modal listens for Escape, and the listener stays put across renders. A closed modal that still
  // listened could re-render the page mid-event and drop the open modal's listener, so Escape did nothing.
  const close = useRef(onClose);
  close.current = onClose;
  const leaving = useLeaving();
  const live = open && !leaving;
  useEffect(() => {
    if (!live) return;
    const me = {};
    openModals.push(me);
    // Escape closes only the modal on top, not the ones behind it.
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && openModals[openModals.length - 1] === me) { e.stopImmediatePropagation(); close.current(); } };
    window.addEventListener('keydown', k, true);
    return () => { openModals.splice(openModals.indexOf(me), 1); window.removeEventListener('keydown', k, true); };
  }, [live]);
  const trap = useFocusTrap(live);
  const { shown, closing: shutting } = usePresence(open);
  const closing = shutting || leaving;
  // While it fades out, show what it held when it closed, not whatever the page has cleared since.
  const last = useRef({ title, children });
  if (open) last.current = { title, children };
  if (!shown) return null;
  return (
    <div inert={closing} className={`fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-stone-950/50 p-4 pt-[8vh] backdrop-blur-sm ${closing ? 'anim-fade-out' : 'anim-fade'}`} onMouseDown={closing ? undefined : onClose}>
      <div ref={trap} tabIndex={-1} role="dialog" aria-modal="true" aria-label={last.current.title} className={`card w-full outline-none ${closing ? 'anim-modal-out' : 'anim-modal'} ${wide === 'xl' ? 'max-w-5xl' : wide === 'sm' ? 'max-w-sm' : wide ? 'max-w-3xl' : 'max-w-lg'}`} onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex h-12 items-center justify-between gap-3 border-b border-stone-200 px-5 dark:border-stone-800">
          <h2 className="min-w-0 truncate font-medium">{last.current.title}</h2>
          <IconButton label="Close" onClick={onClose} className="-mr-2"><X /></IconButton>
        </header>
        <div className="p-5">{last.current.children}</div>
      </div>
    </div>
  );
}

/** The bottom of a modal: Cancel and the main button on the right, above a thin line. `note` sits on the left. Put it last in the modal. */
export function ModalFooter({ note, children }: { note?: ReactNode; children: ReactNode }) {
  return (
    <footer className="-mx-5 -mb-5 mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-stone-200 px-5 py-3 dark:border-stone-800">
      {note && <div className="muted mr-auto min-w-0 text-xs">{note}</div>}
      <div className="ml-auto flex shrink-0 justify-end gap-2">{children}</div>
    </footer>
  );
}

/** The box of every menu and dropdown panel. The caller places it and sets its width. */
export const menuPanel = 'rounded-xl border border-stone-200 bg-surface shadow-lg dark:border-stone-800 dark:bg-stone-900';
/** One row in a menu: icon, then text. */
export const menuRow = 'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-brand-600 dark:hover:bg-stone-800 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0 [&>svg]:text-stone-400';
export const MenuLine = () => <div className="my-1 border-t border-stone-200 dark:border-stone-800" />;

export function MenuButton({ icon, label, hint, danger, onClick }: { icon: ReactNode; label: string; hint?: string; danger?: boolean; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={`${menuRow} ${danger ? 'text-rose-600 dark:text-rose-400 [&>svg]:!text-current' : ''}`}>
      {icon}<span className="min-w-0 flex-1">{label}{hint && <span className="muted block truncate text-xs">{hint}</span>}</span>
    </button>
  );
}

export type MenuAction = { icon: ReactNode; label: string; danger?: boolean; onClick: () => void };
/** A "⋯" button that opens a short list of actions. A line sets the dangerous ones apart. */
export function MoreMenu({ label, items }: { label: string; items: (MenuAction | false)[] }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const list = items.filter(Boolean) as MenuAction[];
  return (
    <div ref={ref} className="relative">
      <IconButton label={label} on={open} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><MoreHorizontal /></IconButton>
      <Pop open={open} role="menu" className={`${menuPanel} absolute right-0 top-full z-20 mt-1.5 w-52 origin-top-right p-1.5`}>
        {list.map((i, at) => (
          <Fragment key={i.label}>
            {i.danger && at > 0 && !list[at - 1].danger && <MenuLine />}
            <MenuButton {...i} onClick={() => { ref.current?.querySelector('button')?.focus(); setOpen(false); i.onClick(); }} />
          </Fragment>
        ))}
      </Pop>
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

/** A password box with its label and a button that shows what was typed. */
export function PasswordField({ label, hint, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: string; hint?: ReactNode }) {
  const id = useId();
  const [seen, setSeen] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <div className="relative">
        <input {...rest} id={id} type={seen ? 'text' : 'password'} className="input !pr-10" aria-describedby={hint ? `${id}-hint` : undefined} />
        <IconButton label={seen ? 'Hide password' : 'Show password'} onClick={() => setSeen(!seen)} className="!absolute right-1 top-1/2 !h-8 !w-8 -translate-y-1/2">{seen ? <EyeOff /> : <Eye />}</IconButton>
      </div>
      {hint && <span id={`${id}-hint`} className="muted mt-1 block text-xs">{hint}</span>}
    </div>
  );
}

export function ErrorNote({ error }: { error?: string | null }) {
  if (!error) return null;
  return <Notice tone="red">{error}</Notice>;
}

const noticeTones = {
  red: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
  green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  yellow: 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300',
  teal: 'bg-brand-50 text-brand-800 dark:bg-brand-500/10 dark:text-brand-200',
};
export type NoticeTone = keyof typeof noticeTones;

/** A message in a colored box: red for a problem, green for done, yellow for a warning, teal for a tip. */
export function Notice({ tone, icon, actions, className = '', children }: { tone: NoticeTone; icon?: ReactNode; actions?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div role={tone === 'red' ? 'alert' : undefined} className={`anim-drop flex flex-wrap items-center gap-2 rounded-lg px-4 py-3 text-sm ${noticeTones[tone]} ${className}`}>
      <div className="flex min-w-0 flex-1 basis-48 gap-2 [&>svg]:mt-0.5 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0">{icon}<div className="min-w-0 flex-1">{children}</div></div>
      {actions}
    </div>
  );
}

/** The picture of a switch, for a row that is itself the switch. */
export function SwitchTrack({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={`relative block h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-brand-600' : 'bg-stone-300 dark:bg-stone-700'}`}>
      <span className={`glide absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform duration-200 ease-out ${on ? 'translate-x-5' : ''}`} />
    </span>
  );
}

/** An on/off switch. */
export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:opacity-50"><SwitchTrack on={on} /></button>
  );
}

/** How every choice looks: a teal border and a light teal fill once picked. */
export const pickClass = (on: boolean) => `rounded-xl border transition-colors ${on ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-stone-200 hover:border-stone-300 dark:border-stone-700 dark:hover:border-stone-600'}`;

/** The check on a picked choice. Square where several can be picked, round where only one can. */
export function PickMark({ on, many }: { on: boolean; many?: boolean }) {
  return (
    <span aria-hidden className={`grid h-5 w-5 shrink-0 place-items-center border transition-colors ${many ? 'rounded-md' : 'rounded-full'} ${on ? 'border-brand-600 bg-brand-600 text-white dark:text-stone-950' : 'border-stone-300 dark:border-stone-600'}`}>
      {on && <Check className="anim-badge h-3 w-3" strokeWidth={3} />}
    </span>
  );
}

/** One choice of a set, as a card. With `many` several can be picked, otherwise give the set one `name`. */
export function PickCard({ on, onPick, many, name, className = '', children }: { on: boolean; onPick: () => void; many?: boolean; name?: string; className?: string; children: ReactNode }) {
  return (
    <label className={`relative flex cursor-pointer items-center gap-3 p-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-600 ${pickClass(on)} ${className}`}>
      <input type={many ? 'checkbox' : 'radio'} name={name} checked={on} onChange={onPick} className="sr-only" />
      <span className="flex min-w-0 flex-1 items-center gap-3">{children}</span>
      <PickMark on={on} many={many} />
    </label>
  );
}

/** A search field: an icon on the left, and `label` as the hint inside. */
export function SearchBox({ value, onChange, label, hint = label, className = '', autoFocus }: { value: string; onChange: (v: string) => void; label: string; hint?: string; className?: string; autoFocus?: boolean }) {
  return (
    <div className={`relative ${className}`}>
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
      <input type="search" autoFocus={autoFocus} className="input !pl-9" aria-label={label} placeholder={hint} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** A dropdown for short lists of words. To choose a Page, use PagePicker. */
export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={`relative block ${className}`}>
      <select {...rest} className="input cursor-pointer appearance-none truncate !pr-9 disabled:cursor-default disabled:opacity-60">{children}</select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
    </span>
  );
}

/** The button of a dropdown that opens its own panel. Same size and border as a field. */
export const dropdownClass = 'flex h-[38px] items-center gap-2 rounded-lg border border-stone-300 bg-surface text-left text-sm font-medium transition-colors hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800';

/** The number beside a tab's name. */
export function TabCount({ n }: { n?: number }) {
  return n === undefined ? null : <span className="ml-1.5 text-xs tabular-nums opacity-75">{fmt(n)}</span>;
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
        body="Ask your admin for access." action={<ButtonLink to="/app" variant="secondary">Go to my start page</ButtonLink>} />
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
      {retry && <button onClick={retry} className="link mt-3">Try again</button>}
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
        <div className="flex gap-2"><input className="input flex-1 font-mono text-xs" aria-label="Invite link" readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} /><CopyButton text={link.url} /></div>
        <p className="muted text-xs">The link works once and expires in 3 days. Getting a new link turns off the old one.</p>
      </div>}
    </Modal>
  );
}
