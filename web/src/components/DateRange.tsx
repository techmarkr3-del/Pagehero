import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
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

/** A calendar for looking at past dates: click one day, or a first and a last day. */
export function DateRange({ value, onChange }: { value: Dates | null; onChange: (d: Dates | null) => void }) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [month, setMonth] = useState(() => new Date());
  const close = () => { setOpen(false); setStart(null); setHover(null); };
  const box = useDismiss(open, close);
  const panel = usePresence(open);
  const today = ymd(new Date());
  const show = () => { const d = value ? fromYmd(value.to) : new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setOpen(true); };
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
  const nav = 'grid h-8 w-8 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 disabled:opacity-30 dark:hover:bg-stone-800';

  return (
    <div className="relative" ref={box}>
      <div className={`flex h-[38px] items-center rounded-lg border text-sm font-medium ${value ? 'border-brand-600 bg-brand-50 text-brand-800 dark:bg-brand-500/15 dark:text-brand-200' : 'border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900'}`}>
        <button onClick={() => (open ? close() : show())} aria-expanded={open} aria-label={value ? `Dates: ${datesLabel(value)}` : 'Choose dates'} title="Choose dates" className="flex h-full items-center gap-2 whitespace-nowrap px-2.5">
          <CalendarDays className="h-4 w-4" />{value && datesLabel(value)}
        </button>
        {value && <button onClick={() => { onChange(null); close(); }} aria-label="Clear dates" title="Clear dates" className="mr-1 rounded p-1 hover:bg-stone-500/15"><X className="h-3.5 w-3.5" /></button>}
      </div>
      {panel.shown && (
        <div className={`absolute right-0 top-full z-20 mt-2 w-[296px] origin-top-right rounded-2xl border border-stone-200/70 bg-white p-3 shadow-xl shadow-stone-900/10 dark:border-stone-800 dark:bg-stone-900 dark:shadow-black/40 ${panel.closing ? 'anim-pop-out' : 'anim-pop'}`}>
          <div className="mb-2 flex items-center justify-between">
            <button className={nav} aria-label="Month before" onClick={() => setMonth(new Date(y, m - 1, 1))}><ChevronLeft className="h-4 w-4" /></button>
            <p className="text-sm font-medium" aria-live="polite">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
            <button className={nav} aria-label="Next month" disabled={lastShown} onClick={() => setMonth(new Date(y, m + 1, 1))}><ChevronRight className="h-4 w-4" /></button>
          </div>
          <div className="grid grid-cols-7 gap-y-0.5 text-center text-sm" onMouseLeave={() => start && setHover(start)}>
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
          <p className="muted mt-2 text-xs">{start ? 'Now click the last day, or the same day again for one day.' : 'Click the first day.'}</p>
          <div className="mt-2 flex gap-1.5 border-t border-stone-100 pt-3 dark:border-stone-800">
            {shortcuts.map(([label, d]) => <button key={label} onClick={() => choose(d.from, d.to)} className="flex-1 whitespace-nowrap rounded-lg bg-stone-100 px-2 py-1.5 text-xs font-medium hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700">{label}</button>)}
          </div>
        </div>
      )}
    </div>
  );
}
