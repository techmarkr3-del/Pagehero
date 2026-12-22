import { useState, type CSSProperties, type ReactNode } from 'react';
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

const TRIGGER = 'flex h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-stone-200 bg-surface px-3 text-sm font-medium shadow-sm transition-colors hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:hover:bg-stone-800';
const PANEL = 'absolute top-full z-20 mt-2 w-[296px] rounded-2xl border border-stone-200/70 bg-surface p-3 shadow-xl shadow-stone-900/10 dark:border-stone-800 dark:bg-stone-900 dark:shadow-black/40';
const NAV = 'grid h-8 w-8 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 disabled:opacity-30 dark:hover:bg-stone-800';
const longDate = (d: string) => fromYmd(d).toLocaleDateString(undefined, { dateStyle: 'long' });
const dayClass = (picked: boolean, off: boolean, isToday: boolean) =>
  `h-9 w-full rounded-lg tabular-nums disabled:cursor-default disabled:text-stone-300 dark:disabled:text-stone-700 ${picked ? 'bg-brand-600 font-medium text-white dark:text-stone-950' : off ? '' : 'hover:bg-stone-200/70 dark:hover:bg-stone-800'} ${isToday && !picked ? 'font-semibold text-brand-600' : ''}`;

/** The month on screen, and which way it last moved, so the new one comes in from that side. */
function useMonth() {
  const [at, setAt] = useState({ month: new Date(), way: 0 });
  return { ...at, flip: (d: Date, way: number) => setAt({ month: new Date(d.getFullYear(), d.getMonth(), 1), way }) };
}

/** A month with arrows on both sides. `day` draws each date and gets the style that puts the 1st under its weekday. */
function Month({ month, way, flip, noBefore, noNext, onMouseLeave, day }:
  { month: Date; way: number; flip: (d: Date, way: number) => void; noBefore?: boolean; noNext?: boolean; onMouseLeave?: () => void; day: (d: string, n: number, style?: CSSProperties) => ReactNode }) {
  const y = month.getFullYear(), m = month.getMonth();
  const lead = (new Date(y, m, 1).getDay() + 6) % 7;
  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className={NAV} aria-label="Month before" disabled={noBefore} onClick={() => flip(new Date(y, m - 1, 1), -1)}><ChevronLeft className="h-4 w-4" /></button>
        <p key={`${y}-${m}`} className="anim-step text-sm font-medium" style={{ '--step-from': `${way * 8}px` } as CSSProperties} aria-live="polite">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
        <button type="button" className={NAV} aria-label="Next month" disabled={noNext} onClick={() => flip(new Date(y, m + 1, 1), 1)}><ChevronRight className="h-4 w-4" /></button>
      </div>
      <div key={`${y}-${m}`} style={{ '--step-from': `${way * 12}px` } as CSSProperties} className="anim-step grid grid-cols-7 gap-y-0.5 text-center text-sm" onMouseLeave={onMouseLeave}>
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <span key={d} className="muted pb-1 text-xs">{d}</span>)}
        {Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => day(ymd(new Date(y, m, i + 1)), i + 1, i === 0 ? { gridColumnStart: lead + 1 } : undefined))}
      </div>
    </>
  );
}

/** A day from the same calendar, and a time. `value`, `min` and `max` are local times as YYYY-MM-DDTHH:mm. */
export function DateTimePick({ value, onChange, min, max }: { value: string; onChange: (v: string) => void; min: string; max: string }) {
  const [open, setOpen] = useState(false);
  const cal = useMonth();
  const box = useDismiss(open, () => setOpen(false));
  const panel = usePresence(open);
  const [date, time] = value.split('T');
  const [h, mi] = time.split(':').map(Number);
  const [first, last] = [min.slice(0, 10), max.slice(0, 10)];
  const today = ymd(new Date());
  const pad = (n: number) => String(n).padStart(2, '0');
  const set = (hour: number, minute: number) => onChange(`${date}T${pad(hour)}:${pad(minute)}`);
  const label = new Date(value).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  // Every five minutes, plus the exact minute a saved draft may have.
  const minutes = [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), mi])].sort((a, b) => a - b);
  const month = ymd(cal.month).slice(0, 7);
  return (
    <div className="relative w-fit" ref={box}>
      <button type="button" onClick={() => { if (!open) cal.flip(fromYmd(date), 0); setOpen(!open); }} aria-expanded={open} aria-label={`Send on: ${label}`} className={TRIGGER}>
        <CalendarDays className="h-4 w-4 text-stone-400" />{label}<ChevronDown className={`h-4 w-4 text-stone-400 transition-transform duration-200 ease-out ${open ? 'rotate-180' : ''}`} />
      </button>
      {panel.shown && (
        <div className={`${PANEL} left-0 origin-top-left ${panel.closing ? 'anim-pop-out' : 'anim-pop'}`}>
          <Month {...cal} noBefore={month <= first.slice(0, 7)} noNext={month >= last.slice(0, 7)} day={(d, n, style) => {
            const off = d < first || d > last;
            return <button key={d} type="button" style={style} disabled={off} onClick={() => onChange(`${d}T${time}`)} aria-label={longDate(d)} aria-pressed={d === date} className={dayClass(d === date, off, d === today)}>{n}</button>;
          }} />
          <div className="mt-3 flex items-center gap-1.5 border-t border-stone-100 pt-3 dark:border-stone-800">
            <span className="muted mr-auto text-xs">Time</span>
            <select className="input !w-auto" aria-label="Hour" value={h % 12} onChange={(e) => set(Number(e.target.value) + (h >= 12 ? 12 : 0), mi)}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{i || 12}</option>)}</select>
            <select className="input !w-auto" aria-label="Minute" value={mi} onChange={(e) => set(h, Number(e.target.value))}>{minutes.map((x) => <option key={x} value={x}>{pad(x)}</option>)}</select>
            <select className="input !w-auto" aria-label="AM or PM" value={h >= 12 ? 'PM' : 'AM'} onChange={(e) => set((h % 12) + (e.target.value === 'PM' ? 12 : 0), mi)}><option>AM</option><option>PM</option></select>
          </div>
        </div>
      )}
    </div>
  );
}

/** One button for the period on screen. It opens quick choices and a calendar: click one day, or a first and a last day. */
export function DateRange<R extends string>({ value, onChange, range, ranges, onRange }:
  { value: Dates | null; onChange: (d: Dates) => void; range: R; ranges: { value: R; label: string }[]; onRange: (r: R) => void }) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const cal = useMonth();
  const close = () => { setOpen(false); setStart(null); setHover(null); };
  const box = useDismiss(open, close);
  const panel = usePresence(open);
  const label = value ? datesLabel(value) : ranges.find((r) => r.value === range)?.label;
  const today = ymd(new Date());
  const show = () => { cal.flip(value ? fromYmd(value.to) : new Date(), 0); setOpen(true); };
  const choose = (from: string, to: string) => { onChange({ from, to }); close(); };
  const pick = (day: string) => { if (!start) { setStart(day); setHover(day); } else if (day < start) choose(day, start); else choose(start, day); };

  const ends = start ? [start, hover ?? start].sort() : value ? [value.from, value.to] : null;
  const shortcuts: [string, Dates][] = [
    ['Yesterday', { from: addDays(today, -1), to: addDays(today, -1) }],
    ['This month', { from: `${today.slice(0, 8)}01`, to: today }],
    ['Last month', { from: ymd(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1)), to: ymd(new Date(new Date().getFullYear(), new Date().getMonth(), 0)) }],
  ];
  const quick = (on: boolean) => `whitespace-nowrap rounded-lg px-1 py-1.5 text-xs font-medium transition-colors ${on ? 'bg-brand-600 text-white dark:text-stone-950' : 'bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700'}`;

  return (
    <div className="relative" ref={box}>
      <button onClick={() => (open ? close() : show())} aria-expanded={open} aria-label={`Dates: ${label}`} className={TRIGGER}>
        <CalendarDays className="h-4 w-4 text-stone-400" />{label}<ChevronDown className={`h-4 w-4 text-stone-400 transition-transform duration-200 ease-out ${open ? 'rotate-180' : ''}`} />
      </button>
      {panel.shown && (
        <div className={`${PANEL} right-0 origin-top-right ${panel.closing ? 'anim-pop-out' : 'anim-pop'}`}>
          <div className="mb-2 grid grid-cols-3 gap-1.5 border-b border-stone-100 pb-3 dark:border-stone-800">
            {ranges.map((r) => <button key={r.value} aria-pressed={!value && range === r.value} onClick={() => { onRange(r.value); close(); }} className={quick(!value && range === r.value)}>{r.label}</button>)}
            {shortcuts.map(([name, d]) => { const on = value?.from === d.from && value.to === d.to; return <button key={name} aria-pressed={on} onClick={() => choose(d.from, d.to)} className={quick(on)}>{name}</button>; })}
          </div>
          <Month {...cal} noNext={ymd(cal.month).slice(0, 7) >= today.slice(0, 7)} onMouseLeave={() => start && setHover(start)} day={(d, n, style) => {
            const off = d > today || (!!start && (d > addDays(start, MAX_DAYS - 1) || d < addDays(start, 1 - MAX_DAYS)));
            const inside = !!ends && d >= ends[0] && d <= ends[1], first = !!ends && d === ends[0], last = !!ends && d === ends[1];
            return (
              <div key={d} style={style} className={`${inside ? 'bg-brand-50 dark:bg-brand-500/15' : ''} ${first ? 'rounded-l-lg' : ''} ${last ? 'rounded-r-lg' : ''}`}>
                <button disabled={off} onClick={() => pick(d)} onMouseEnter={() => start && !off && setHover(d)} onFocus={() => start && setHover(d)}
                  aria-label={longDate(d)} aria-pressed={first || last} className={dayClass(first || last, off, d === today)}>{n}</button>
              </div>
            );
          }} />
          <p className="muted mt-2 text-xs">{start ? 'Now click the last day, or the same day again for one day.' : 'Or click the first day you want.'}</p>
        </div>
      )}
    </div>
  );
}
