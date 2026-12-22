import { Coffee, Dumbbell, Flower2, Stethoscope, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { reducedMotion, useSeen } from './motion';

type Page = { name: string; icon: LucideIcon; tile: string; stroke: string; path: string };
/** Lines are drawn in a 1200 × 600 box: each runs from a Page's card to the edge of the phone. */
const pages: Page[] = [
  { name: 'Northwind Coffee', icon: Coffee, tile: 'bg-orange-700', stroke: '#c2410c', path: 'M300 150 C 390 150, 380 250, 462 250' },
  { name: 'Harbor Dental', icon: Stethoscope, tile: 'bg-blue-600', stroke: '#2563eb', path: 'M900 150 C 810 150, 820 250, 738 250' },
  { name: 'Bluebird Fitness', icon: Dumbbell, tile: 'bg-emerald-700', stroke: '#047857', path: 'M300 430 C 390 430, 380 340, 462 340' },
  { name: 'Juniper Flowers', icon: Flower2, tile: 'bg-rose-600', stroke: '#e11d48', path: 'M900 430 C 810 430, 820 340, 738 340' },
];
const messages = [
  { page: 0, from: 'Aisha Rahman', text: 'Is the Ethiopia roast back?' },
  { page: 1, from: 'Liam Johnson', text: 'Do you open on Saturday?' },
  { page: 2, from: 'Olivia Martinez', text: 'Can I move my class to Friday?' },
  { page: 3, from: 'Mei Chen', text: 'Can you deliver by noon?' },
  { page: 0, from: 'Ethan Brown', text: 'Is my order ready for pickup?' },
  { page: 1, from: 'Sofia Rossi', text: 'I need to change my appointment' },
  { page: 2, from: 'Noah Williams', text: 'I paid the invoice, thank you' },
  { page: 3, from: 'Lucas Silva', text: 'The roses were beautiful!' },
];
const FLY_MS = 900, STEP_MS = 2400, ROWS = 6;
const spots = ['left-0 top-[92px]', 'right-0 top-[92px]', 'left-0 top-[372px]', 'right-0 top-[372px]'];

/** Messages leave each Page's card, travel along a line and land in the one inbox on the phone. */
export function HeroFlow() {
  const [ref, active] = useSeen<HTMLDivElement>(false);
  // `n` is the message being sent now; it lands in the phone when `landed` catches up.
  const [n, setN] = useState(ROWS - 1);
  const [landed, setLanded] = useState(ROWS - 1);
  useEffect(() => {
    if (!active || reducedMotion()) return;
    const t = n === landed ? setTimeout(() => setN(n + 1), STEP_MS - FLY_MS) : setTimeout(() => setLanded(n), FLY_MS);
    return () => clearTimeout(t);
  }, [active, n, landed]);
  const at = (i: number) => messages[i % messages.length];
  const flying = n !== landed ? at(n).page : -1;
  const rows = Array.from({ length: ROWS }, (_, i) => landed - i);
  const latest = (page: number) => { for (let i = n; ; i--) if (at(i + messages.length).page === page) return at(i + messages.length); };

  return (
    <div ref={ref} aria-hidden className="relative mx-auto mt-10 max-w-[1200px] sm:mt-6">
      {/* Phones: a row of Page icons above the inbox */}
      <div className="mb-6 flex justify-center gap-4 lg:hidden">
        {pages.map((p, i) => (
          <span key={p.name} className={`grid h-14 w-14 place-items-center rounded-2xl text-white transition-transform duration-300 ease-out ${p.tile} ${flying === i ? 'translate-y-3 scale-110' : ''}`}><p.icon className="h-7 w-7" strokeWidth={1.75} /></span>
        ))}
      </div>

      <svg viewBox="0 0 1200 600" className="absolute inset-0 hidden h-[600px] w-full lg:block" preserveAspectRatio="none" fill="none">
        {pages.map((p, i) => (
          <g key={p.name}>
            <path d={p.path} stroke="var(--hair)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            {flying === i && <path key={n} d={p.path} pathLength={1} stroke={p.stroke} strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke" className="flow-line" />}
          </g>
        ))}
      </svg>
      {pages.map((p, i) => {
        const m = latest(i);
        return (
          <div key={p.name} className={`absolute hidden w-[300px] lg:block ${spots[i]}`}>
            <div className={`rounded-3xl bg-paper-card p-4 shadow-[0_24px_48px_-24px_rgb(31_27_22/0.35)] transition-transform duration-300 ease-out ${flying === i ? 'scale-[1.04]' : ''}`}>
              <div className="flex items-center gap-3">
                <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-white ${p.tile}`}><p.icon className="h-6 w-6" strokeWidth={1.75} /></span>
                <p className="font-semibold">{p.name}</p>
              </div>
              <p key={m.text} className="anim-msg mt-3 w-fit rounded-2xl rounded-bl-[4px] bg-paper px-3.5 py-2.5 text-[15px] leading-snug">{m.text}</p>
            </div>
          </div>
        );
      })}

      {/* The inbox */}
      <div className="relative mx-auto h-[540px] w-[290px] overflow-hidden rounded-[46px] border-[9px] border-[#1f1b16] bg-paper-card shadow-[0_60px_90px_-40px_rgb(7_48_42/0.7)] dark:border-[#3a352e] lg:h-[600px]">
        <div className="flex items-center justify-between px-5 pb-3 pt-6">
          <p className="text-2xl font-semibold tracking-[-0.03em]">Chats</p>
          <span key={landed} className="anim-badge grid h-7 min-w-7 place-items-center rounded-full bg-accent px-2 text-sm font-semibold text-white dark:text-paper">{rows.length}</span>
        </div>
        <ul className="px-2.5">
          {rows.map((i, pos) => {
            const m = at(i), p = pages[m.page];
            return (
              <li key={i} className={`mb-1 flex items-center gap-3 rounded-2xl px-2.5 py-3 ${pos === 0 ? 'row-in bg-accent-soft' : ''}`}>
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-white ${p.tile}`}><p.icon className="h-5 w-5" strokeWidth={1.75} /></span>
                <span className="min-w-0 text-[14px] leading-snug"><span className="block truncate font-semibold">{m.from}</span><span className="block truncate text-ink-2">{m.text}</span><span className="block truncate text-[12px] text-ink-3">{p.name}</span></span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
