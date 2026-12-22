import { Bell, CalendarClock, Download, Image as ImageIcon, Mic, Play, ScrollText, ShieldCheck, Smile, Tag, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import { Reveal, useLoop, useSeen } from './motion';

type Scene = (p: { active: boolean }) => ReactNode;
const bubble = 'w-fit rounded-2xl bg-paper px-4 py-3';

/** Types "/hours", offers the saved reply, then sends it. */
const SavedReplies: Scene = ({ active }) => {
  const step = useLoop(12, 420, active);
  const typed = '/hours'.slice(0, Math.min(6, step));
  const sent = step >= 9;
  return (
    <div className="flex h-full flex-col justify-end gap-3">
      <p className={`${bubble} rounded-bl-[4px]`}>What time do you open?</p>
      {sent ? <p className="anim-msg ml-auto w-fit rounded-2xl rounded-br-[4px] bg-accent px-4 py-3 text-white dark:text-paper">We are open 8 am to 6 pm, Monday to Saturday.</p>
        : step >= 6 && <div className="anim-pop-up rounded-2xl border border-hair bg-paper-raised px-4 py-3"><p className="font-medium">Opening hours</p><p className="truncate text-sm text-ink-2">We are open 8 am to 6 pm, Monday to Saturday.</p></div>}
      <p className="flex h-12 items-center rounded-full bg-paper px-5 text-ink-2">{sent ? 'Aa' : <span className="text-ink">{typed}<span className="ml-px inline-block h-5 w-0.5 translate-y-1 bg-accent" /></span>}</p>
    </div>
  );
};

const bars = [30, 55, 80, 45, 95, 60, 35, 75, 100, 50, 70, 40, 85, 55, 30, 65, 90, 45, 60, 35];
const Voice: Scene = ({ active }) => {
  const step = useLoop(9, 1000, active);
  return (
    <div className="flex h-full items-center">
      <div className="flex w-full items-center gap-4 rounded-full bg-accent py-3 pl-3 pr-5 text-white dark:text-paper">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/20"><Play className="h-5 w-5 fill-current" /></span>
        <span className="flex h-10 flex-1 items-center justify-between overflow-hidden">
          {bars.map((h, i) => <span key={i} className={`wave w-[3px] rounded-full bg-current ${active ? '' : '[animation-play-state:paused]'}`} style={{ height: `${h}%`, animationDelay: `${(i % 7) * -170}ms` }} />)}
        </span>
        <span className="text-sm tabular-nums">0:0{step + 1}</span>
      </div>
    </div>
  );
};

const Reactions: Scene = ({ active }) => {
  const step = useLoop(5, 800, active);
  const faces = ['❤️', '👍', '😂', '😮'];
  return (
    <div className="flex h-full flex-col justify-center">
      <div className="mb-3 flex w-fit gap-1 rounded-full border border-hair bg-paper-raised px-3 py-2 text-2xl">
        {faces.map((f, i) => <span key={f} className={`transition-transform duration-300 ease-out ${step === i ? '-translate-y-2 scale-150' : ''}`}>{f}</span>)}
      </div>
      <p className={`${bubble} relative rounded-bl-[4px]`}>It arrived. Thank you!{step === 4 && <span className="anim-badge absolute -bottom-3 -right-2 rounded-full bg-paper-card px-1.5 text-lg shadow-sm">❤️</span>}</p>
    </div>
  );
};

const tags = [['New order', 'bg-emerald-600'], ['VIP', 'bg-amber-700'], ['Needs follow-up', 'bg-rose-600']];
const Labels: Scene = ({ active }) => {
  const step = useLoop(4, 900, active);
  return (
    <div className="flex h-full flex-col justify-center gap-4">
      <p className="text-2xl font-medium tracking-[-0.02em]">Olivia Martinez</p>
      <div className="flex min-h-[5.25rem] flex-wrap content-start gap-2">
        {tags.slice(0, step + 1).map(([t, c]) => <span key={t} className={`anim-badge h-fit rounded-full px-4 py-1.5 font-medium text-white ${c}`}>{t}</span>)}
      </div>
    </div>
  );
};

const days = [['Tue', 22], ['Wed', 23], ['Thu', 24], ['Fri', 25]] as const;
const Schedule: Scene = ({ active }) => {
  const step = useLoop(4, 1100, active);
  return (
    <div className="flex h-full flex-col justify-center gap-4">
      <div className="relative grid grid-cols-4 text-center">
        <span className="absolute inset-y-0 left-0 w-1/4 rounded-2xl bg-accent transition-transform duration-500 ease-out" style={{ transform: `translateX(${step * 100}%)` }} />
        {days.map(([d, n], i) => (
          <span key={d} className={`relative py-4 transition-colors duration-300 ${step === i ? 'text-white dark:text-paper' : ''}`}><span className="block text-sm opacity-80">{d}</span><span className="text-2xl font-medium">{n}</span></span>
        ))}
      </div>
      <p className="text-ink-2">{step === 0 ? 'Sends today' : `Sends ${days[step][0]} ${days[step][1]}`} at 9:00 am</p>
    </div>
  );
};

const alerts = [['Liam Johnson', 'Harbor Dental Clinic'], ['Aisha Rahman', 'Northwind Coffee Co.'], ['Noah Williams', 'Bluebird Fitness Studio']];
const Alerts: Scene = ({ active }) => {
  const step = useLoop(4, 1000, active);
  return (
    <div className="flex h-full flex-col justify-center gap-2">
      <div className="min-h-[13rem] space-y-2">
        {alerts.slice(0, step + 1).map(([n, p]) => (
          <div key={n} className="anim-drop flex items-center gap-3 rounded-2xl bg-paper px-4 py-2.5">
            <img src="/favicon.svg" alt="" className="h-9 w-9" /><p className="min-w-0"><span className="block font-medium">{n}</span><span className="block truncate text-sm text-ink-2">{p}</span></p>
          </div>
        ))}
      </div>
    </div>
  );
};

const tiles: { icon: typeof Bell; title: string; body: string; scene: Scene; at: string }[] = [
  { icon: Zap, title: 'Saved replies', body: 'Type / and pick an answer.', scene: SavedReplies, at: 'lg:col-span-5' },
  { icon: Mic, title: 'Voice messages', body: 'Record and send from the chat.', scene: Voice, at: 'lg:col-span-4' },
  { icon: Smile, title: 'Reactions', body: 'Answer with one tap.', scene: Reactions, at: 'lg:col-span-3' },
  { icon: Tag, title: 'Labels', body: 'Sort customers, then message a group.', scene: Labels, at: 'lg:col-span-4' },
  { icon: CalendarClock, title: 'Scheduled sending', body: 'Plan a campaign up to 3 days ahead.', scene: Schedule, at: 'lg:col-span-4' },
  { icon: Bell, title: 'Browser alerts', body: 'Know when a customer writes.', scene: Alerts, at: 'lg:col-span-4' },
];

function Tile({ icon: Icon, title, body, scene: Scene }: (typeof tiles)[number]) {
  const [ref, active] = useSeen<HTMLDivElement>(false);
  return (
    <div ref={ref} className="flex h-full flex-col rounded-[28px] bg-paper-card p-6 sm:p-7">
      <div aria-hidden className="h-52 sm:h-60"><Scene active={active} /></div>
      <h3 className="mt-6 flex items-center gap-2.5 text-xl font-medium tracking-[-0.02em]"><Icon className="h-5 w-5 text-accent" strokeWidth={1.75} />{title}</h3>
      <p className="mt-1 text-ink-2">{body}</p>
    </div>
  );
}

/** Everyday tools, each shown by a small looping example that runs only while it is on screen. */
export function MoreFeatures({ heading }: { heading: string }) {
  return (
    <section className="mx-auto max-w-[1240px] px-4 pt-24 sm:px-6 sm:pt-36">
      <Reveal><h2 className={`text-center ${heading}`}>More tools for every chat</h2></Reveal>
      <div className="mt-10 grid gap-4 sm:mt-14 sm:grid-cols-2 lg:grid-cols-12">
        {tiles.map((t, i) => <Reveal key={t.title} delay={(i % 3) * 90} className={t.at}><Tile {...t} /></Reveal>)}
      </div>
      <ul className="mt-10 grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
        {([[ImageIcon, 'Photos and videos'], [ShieldCheck, 'Approve before sending'], [Download, 'Export leads to CSV'], [ScrollText, 'Log of every send']] as const).map(([Icon, t]) => (
          <li key={t} className="flex items-center gap-3 sm:text-lg"><Icon className="h-5 w-5 shrink-0 opacity-70" strokeWidth={1.75} />{t}</li>
        ))}
      </ul>
    </section>
  );
}
