import { useState, type CSSProperties } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useDismiss, usePresence } from './ui';

export interface Dates { from: string; to: string }
const MAX_DAYS = 366;

/** A date as YYYY-MM-DD on the viewer's own clock. */
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Local midnight of a YYYY-MM-DD date. */
export const fromYmd = (s: string) => new Date(`${s}T00:00:00`);
const addDays = (s: string, n: number) => { const d = fromYmd(s); d.setDate(d.getDate() + n); return ymd(d); };

export function datesLabel({ from, to }: Dates) {
  const year = new Date().getFullYear();
  const one = (s: string) => { const d = fromYmd(s); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() !== year ? { year: 'numeric' } as const : {}) }); };
  return from === to ? one(from) : `${one(from)} – ${one(to)}`;
}

/** One button for the period on screen. It opens quick choices and a calendar: click one day, or a first and a last day. */
export function DateRange<R extends string>({ value, onChange, range, ranges, onRange }:
  { value: Dates | null; onChange: (d: Dates) => void; range: R; ranges: { value: R; label: string }[]; onRange: (r: R) => void }) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [month, setMonth] = useState(() => new Date());
  // Which way the month last moved, so the new one comes in from that side.
  const [way, setWay] = useState(0);
  const flip = (to: Date, dir: number) => { setWay(dir); setMonth(to); };
  const close = () => { setOpen(false); setStart(null); setHover(null); };
  const box = useDismiss(open, close);
  const panel = usePresence(open);
  const label = value ? datesLabel(value) : ranges.find((r) => r.value === range)?.label;
  const today = ymd(new Date());
  const show = () => { const d = value ? fromYmd(value.to) : new Date(); flip(new Date(d.getFullYear(), d.getMonth(), 1), 0); setOpen(true); };
  const choose = (from: string, to: string) => { onChange({ from, to }); close(); };
  const pick = (day: string) => { if (!start) { setStart(day); setHover(day); } else if (day < start) choose(day, start); else choose(start, day); };

  const y = month.getFullYear(), m = month.getMonth();
  const lead = (new Date(y, m, 1).getDay() + 6) % 7;
  const days = Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => ymd(new Date(y, m, i + 1)));
  const ends = start ? [start, hover ?? start].sort() : value ? [value.from, value.to] : null;
  const lastShown = ymd(new Date(y, m + 1, 1)) > today;
  const shortcuts: [string, Dates][] = [
    ['Yesterday', { from: addDays(today, -1), to: addDays(today, -1) }],
    ['This month', { from: `${today.slice(0, 8)}01`, to: today }],
    ['Last month', { from: ymd(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1)), to: ymd(new Date(new Date().getFullYear(), new Date().getMonth(), 0)) }],
  ];
  const quick = (on: boolean) => `whitespace-nowrap rounded-lg px-1 py-1.5 text-xs font-medium transition-colors ${on ? 'bg-brand-600 text-white dark:text-stone-950' : 'bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700'}`;
  const nav = 'grid h-8 w-8 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 disabled:opacity-30 dark:hover:bg-stone-800';

  return (
    <div className="relative" ref={box}>
      <button onClick={() => (open ? close() : show())} aria-expanded={open} aria-label={`Dates: ${label}`}
        className="flex h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-stone-200 bg-surface px-3 text-sm font-medium shadow-sm transition-colors hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:hover:bg-stone-800">
        <CalendarDays className="h-4 w-4 text-stone-400" />{label}<ChevronDown className={`h-4 w-4 text-stone-400 transition-transform duration-200 ease-out ${open ? 'rotate-180' : ''}`} />
      </button>
      {panel.shown && (
        <div className={`absolute right-0 top-full z-20 mt-2 w-[296px] origin-top-right rounded-2xl border border-stone-200/70 bg-surface p-3 shadow-xl shadow-stone-900/10 dark:border-stone-800 dark:bg-stone-900 dark:shadow-black/40 ${panel.closing ? 'anim-pop-out' : 'anim-pop'}`}>
          <div className="mb-2 grid grid-cols-3 gap-1.5 border-b border-stone-100 pb-3 dark:border-stone-800">
            {ranges.map((r) => <button key={r.value} aria-pressed={!value && range === r.value} onClick={() => { onRange(r.value); close(); }} className={quick(!value && range === r.value)}>{r.label}</button>)}
            {shortcuts.map(([name, d]) => { const on = value?.from === d.from && value.to === d.to; return <button key={name} aria-pressed={on} onClick={() => choose(d.from, d.to)} className={quick(on)}>{name}</button>; })}
          </div>
          <div className="mb-2 flex items-center justify-between">
            <button className={nav} aria-label="Month before" onClick={() => flip(new Date(y, m - 1, 1), -1)}><ChevronLeft className="h-4 w-4" /></button>
            <p key={`${y}-${m}`} className="anim-step text-sm font-medium" style={{ '--step-from': `${way * 8}px` } as CSSProperties} aria-live="polite">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
            <button className={nav} aria-label="Next month" disabled={lastShown} onClick={() => flip(new Date(y, m + 1, 1), 1)}><ChevronRight className="h-4 w-4" /></button>
          </div>
          <div key={`${y}-${m}`} style={{ '--step-from': `${way * 12}px` } as CSSProperties} className="anim-step grid grid-cols-7 gap-y-0.5 text-center text-sm" onMouseLeave={() => start && setHover(start)}>
            {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <span key={d} className="muted pb-1 text-xs">{d}</span>)}
            {days.map((d, i) => {
              const off = d > today || (!!start && (d > addDays(start, MAX_DAYS - 1) || d < addDays(start, 1 - MAX_DAYS)));
              const inside = !!ends && d >= ends[0] && d <= ends[1], first = !!ends && d === ends[0], last = !!ends && d === ends[1];
              return (
                <div key={d} style={i === 0 ? { gridColumnStart: lead + 1 } : undefined} className={`${inside ? 'bg-brand-50 dark:bg-brand-500/15' : ''} ${first ? 'rounded-l-lg' : ''} ${last ? 'rounded-r-lg' : ''}`}>
                  <button disabled={off} onClick={() => pick(d)} onMouseEnter={() => start && !off && setHover(d)} onFocus={() => start && setHover(d)}
                    aria-label={fromYmd(d).toLocaleDateString(undefined, { dateStyle: 'long' })} aria-pressed={first || last}
                    className={`h-9 w-full rounded-lg tabular-nums disabled:cursor-default disabled:text-stone-300 dark:disabled:text-stone-700 ${first || last ? 'bg-brand-600 font-medium text-white dark:text-stone-950' : off ? '' : 'hover:bg-stone-200/70 dark:hover:bg-stone-800'} ${d === today && !(first || last) ? 'font-semibold text-brand-600' : ''}`}>{i + 1}</button>
                </div>
              );
            })}
          </div>
          <p className="muted mt-2 text-xs">{start ? 'Now click the last day, or the same day again for one day.' : 'Or click the first day you want.'}</p>
        </div>
      )}
    </div>
  );
}
