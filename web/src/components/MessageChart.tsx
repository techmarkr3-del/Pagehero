import { useState, type CSSProperties } from 'react';
import { fmt } from '../lib/format';

export interface Slot { at: string; received: number; sent: number; failed: number }

/** A round number at or above the tallest bar that splits evenly in two. */
function axisTop(max: number) {
  if (max <= 2) return 2;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 6, 8, 10].map((m) => m * p).find((v) => v >= max && v % 2 === 0) ?? 10 * p;
}

/** Messages received and sent, side by side for each hour or day. */
export function MessageChart({ series, step, showReceived, table }: { series: Slot[]; step: 'hour' | 'day' | 'week'; showReceived: boolean; table: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const hourly = step === 'hour';
  const label = (at: string, long = false) => (long && step === 'week' ? 'Week of ' : '') + new Date(at).toLocaleString(undefined, hourly
    ? { hour: 'numeric', ...(long ? { minute: '2-digit', weekday: 'short' } as const : {}) }
    : { day: 'numeric', month: 'short', ...(long && step === 'day' ? { weekday: 'short' } as const : {}) });
  const top = axisTop(Math.max(0, ...series.map((s) => Math.max(s.received, s.sent))));
  const every = Math.ceil(series.length / 7);

  if (table) {
    return (
      <div className="anim-fade h-60 overflow-y-auto"><table className="w-full text-sm tabular-nums">
        <thead className="sticky top-0 bg-surface dark:bg-stone-900"><tr className="text-right text-xs text-stone-500"><th className="py-1 text-left font-medium">{{ hour: 'Hour', day: 'Day', week: 'Week' }[step]}</th>{showReceived && <th className="font-medium">Received</th>}<th className="font-medium">Sent</th><th className="font-medium">Failed</th></tr></thead>
        <tbody>{[...series].reverse().map((s) => (
          <tr key={s.at} className="border-t border-stone-100 text-right dark:border-stone-800"><td className="py-1.5 text-left">{label(s.at, true)}</td>{showReceived && <td>{fmt(s.received)}</td>}<td>{fmt(s.sent)}</td><td>{fmt(s.failed)}</td></tr>
        ))}</tbody>
      </table></div>
    );
  }

  const h = hover === null ? null : series[hover];
  return (
    <div className="flex h-60 gap-2 text-[11px] text-stone-500 dark:text-stone-400">
      <div className="mb-5 flex flex-col justify-between text-right tabular-nums" aria-hidden>{[top, top / 2, 0].map((t) => <span key={t} className="-my-2 leading-4">{fmt(t)}</span>)}</div>
      <div className="relative min-w-0 flex-1" onMouseLeave={() => setHover(null)}>
        <div className="absolute inset-x-0 bottom-5 top-0">
          {[0, 50, 100].map((y) => <div key={y} className="absolute inset-x-0 h-px bg-stone-200 dark:bg-stone-800" style={{ top: `${y}%` }} />)}
          <div className="absolute inset-0 flex">
            {series.map((s, i) => (
              <div key={s.at} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}
                className={`flex min-w-0 flex-1 items-end justify-center gap-px px-[2px] ${hover === i ? 'bg-stone-500/10' : ''}`}>
                {showReceived && <Bar n={s.received} top={top} color="var(--chart-in)" delay={(i / series.length) * 200} />}
                <Bar n={s.sent} top={top} color="var(--chart-out)" delay={(i / series.length) * 200} />
              </div>
            ))}
          </div>
        </div>
        {series.every((s) => !s.received && !s.sent) && <p className="pointer-events-none absolute inset-x-0 top-[38%] text-center text-sm">No messages in this period.</p>}
        <div className="absolute inset-x-0 bottom-0 flex h-4" aria-hidden>
          {series.map((s, i) => <span key={s.at} className="relative min-w-0 flex-1">{(series.length - 1 - i) % every === 0 && <span className={`absolute whitespace-nowrap leading-4 ${i === series.length - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2'}`}>{label(s.at)}</span>}</span>)}
        </div>
        {h && hover !== null && (
          <div className="card pointer-events-none absolute top-1 z-10 w-36 px-3 py-2 text-xs text-stone-700 dark:text-stone-200"
            style={hover < series.length / 2 ? { left: `calc(${((hover + 1) / series.length) * 100}% + 6px)` } : { right: `calc(${(1 - hover / series.length) * 100}% + 6px)` }}>
            <p className="mb-1 font-medium">{label(h.at, true)}</p>
            {showReceived && <p className="flex justify-between"><span>Received</span><span className="tabular-nums">{fmt(h.received)}</span></p>}
            <p className="flex justify-between"><span>Sent</span><span className="tabular-nums">{fmt(h.sent)}</span></p>
            {h.failed > 0 && <p className="flex justify-between"><span>Failed</span><span className="tabular-nums">{fmt(h.failed)}</span></p>}
          </div>
        )}
      </div>
    </div>
  );
}

function Bar({ n, top, color, delay }: { n: number; top: number; color: string; delay: number }) {
  return <div className="anim-grow w-full max-w-5 rounded-t" style={{ height: `${(n / top) * 100}%`, minHeight: n ? 2 : 0, background: color, '--delay': `${delay}ms` } as CSSProperties} />;
}
