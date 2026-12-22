import { useEffect, useRef, useState } from 'react';
import { Check, CircleCheck, ListChecks, Megaphone, RotateCcw, Tag } from 'lucide-react';
import { fmt } from '../../lib/format';
import { Reveal, reducedMotion, useSeen } from './motion';

const pages = [
  { name: 'Northwind Coffee Co.', people: 1240, text: 'Good news Alex: order #10482 has shipped and should arrive by Friday.' },
  { name: 'Bluebird Fitness Studio', people: 960, text: 'Reminder: Alex, your class is on Friday at 6:00 PM.' },
  { name: 'Harbor Dental Clinic', people: 800, text: 'Reminder: Alex, your appointment is on June 3 at 2:30 PM.' },
];
const people = ['Olivia M.', 'Liam J.', 'Aisha R.', 'Noah W.', 'Sofia R.', 'Ethan B.', 'Mei C.', 'Lucas S.', 'Priya S.', 'Omar H.'];
const RUN_MS = 4200;
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4fb39c]';

/** A sample campaign visitors can run. It plays once by itself when it scrolls into view. Nothing is sent. */
export function CampaignDemo({ heading }: { heading: string }) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const [picked, setPicked] = useState([true, true, true]);
  const [k, setK] = useState(0); // how far the send has got, 0 to 1
  const [running, setRunning] = useState(false);
  const raf = useRef(0);
  const total = pages.reduce((n, p, i) => n + (picked[i] ? p.people : 0), 0);
  const failed = Math.round(total * 0.004 * k), sent = Math.round(total * k) - failed;
  const done = k === 1;
  const text = pages[Math.max(0, picked.indexOf(true))].text;

  const run = () => {
    cancelAnimationFrame(raf.current);
    if (reducedMotion()) { setK(1); return; }
    setK(0); setRunning(true);
    const t0 = performance.now();
    const tick = (t: number) => {
      const x = Math.min(1, Math.max(0, (t - t0) / RUN_MS));
      setK(x);
      if (x < 1) raf.current = requestAnimationFrame(tick); else setRunning(false);
    };
    raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => { if (seen) run(); return () => cancelAnimationFrame(raf.current); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [seen]);
  const toggle = (i: number) => {
    const next = picked.map((v, j) => (j === i ? !v : v));
    if (!next.some(Boolean)) return; // a campaign needs at least one Page
    setPicked(next); setK(0);
  };
  // The latest few people a message went to, newest first.
  const at = Math.floor(k * 26);
  const feed = done ? [] : Array.from({ length: Math.min(4, at) }, (_, i) => at - i);

  return (
    <section id="campaigns" className="mx-auto max-w-[1600px] rounded-[36px] bg-[#1f1b16] text-[#efe9de] ring-1 ring-hair sm:rounded-[48px]">
      <div className="mx-auto max-w-[1240px] px-5 py-16 sm:px-10 sm:py-24">
        <Reveal><h2 className={`mx-auto max-w-3xl text-center ${heading}`}>Run one campaign on several Pages</h2></Reveal>
        <div className="mt-10 grid gap-10 sm:mt-14 lg:grid-cols-[5fr_7fr] lg:gap-16">
          {/* Setup */}
          <div className="rounded-[28px] bg-[#2b2620] p-5 sm:p-7">
            <div role="group" aria-label="Pages to send from" className="space-y-2">
              {pages.map((p, i) => (
                <button key={p.name} onClick={() => toggle(i)} aria-pressed={picked[i]} disabled={running}
                  className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left ${picked[i] ? 'bg-[#4fb39c]/18' : 'bg-white/5 hover:bg-white/10'} ${focus}`}>
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-md ${picked[i] ? 'bg-[#4fb39c] text-[#161513]' : 'border border-white/30'}`}>{picked[i] && <Check className="anim-badge h-4 w-4" strokeWidth={2.5} />}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                  <span className="text-sm tabular-nums opacity-70">{fmt(p.people)}</span>
                </button>
              ))}
            </div>
            <p className="mt-5 flex items-center gap-2 text-sm opacity-80"><Tag className="h-4 w-4" strokeWidth={1.75} />People labelled “New order” or “Booking”</p>
            <p key={text} className="anim-msg mt-4 min-h-[5.5rem] rounded-2xl rounded-bl-[4px] bg-[#efe9de] px-5 py-4 text-[#1f1b16]">{text}</p>
            <button onClick={run} disabled={running}
              className={`mt-5 flex h-14 w-full items-center justify-center gap-2.5 rounded-xl bg-[#4fb39c] text-lg font-medium text-[#161513] transition-[background-color,transform] hover:bg-[#6cc4ae] active:scale-[0.98] disabled:opacity-60 ${focus}`}>
              {done ? <RotateCcw className="h-5 w-5" strokeWidth={2} /> : <Megaphone className={`h-5 w-5 ${running ? 'anim-nudge' : ''}`} strokeWidth={2} />}
              {running ? 'Sending' : done ? 'Run it again' : 'Run campaign'}
            </button>
            <p className="mt-3 text-center text-sm opacity-70">Sample only. No messages are sent.</p>
          </div>

          {/* Result */}
          <div ref={ref} className="flex flex-col justify-between gap-10">
            <div>
              <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                <span className="text-[clamp(4.5rem,11.5vw,10.5rem)] font-medium leading-[0.8] tracking-[-0.06em]">{fmt(sent)}</span>
                <span className="text-xl opacity-70 sm:text-2xl">of {fmt(total)} sent</span>
              </div>
              <div className="mt-10 h-6 overflow-hidden rounded-full bg-white/10 sm:h-8">
                <div className="h-full w-full origin-left rounded-full bg-[#4fb39c]" style={{ transform: `translateX(${(k - 1) * 100}%)` }} />
              </div>
            </div>
            <div className="h-[13.5rem] overflow-hidden" aria-hidden={!done}>
              {done ? (
                <div className="anim-page grid h-full grid-cols-2 gap-3">
                  <p className="rounded-2xl bg-white/5 p-5"><CircleCheck className="h-7 w-7 text-[#4fb39c]" strokeWidth={1.5} /><span className="mt-4 block text-3xl font-medium tracking-[-0.03em]">{fmt(sent)}</span><span className="opacity-70">messages sent</span></p>
                  <p className="rounded-2xl bg-white/5 p-5"><ListChecks className="h-7 w-7 text-[#e59a5c]" strokeWidth={1.5} /><span className="mt-4 block text-3xl font-medium tracking-[-0.03em]">{fmt(failed)}</span><span className="opacity-70">failed, with Meta’s reason for each</span></p>
                </div>
              ) : feed.map((n, i) => (
                <p key={n} className="anim-drop mb-2 flex items-center gap-3 rounded-2xl bg-white/5 px-4 py-2.5 transition-opacity" style={{ opacity: 1 - i * 0.22 }}>
                  <Check className="h-5 w-5 shrink-0 text-[#4fb39c]" strokeWidth={2} /><span className="font-medium">{people[n % people.length]}</span>
                  <span className="ml-auto truncate text-sm opacity-70">{pages.filter((_, j) => picked[j])[n % picked.filter(Boolean).length].name}</span>
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
