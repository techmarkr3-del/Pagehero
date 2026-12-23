import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Check, FileText, Film, Image as ImageIcon, MessageSquareText, SendHorizontal, UserCheck } from 'lucide-react';
import { AnimalAvatar } from '../../components/animals';
import { menuPanel, Pop } from '../../components/ui';
import { useLoop, useSeen } from './motion';

/** Everything opens at once while a reply is typed, the reply is sent, and after a while it all closes and starts again. With reduced motion all of it is simply open. */
const STEPS = 18, STEP_MS = 500, SENT = 4;
const useOpening = (active: boolean) => {
  const step = useLoop(STEPS, STEP_MS, active);
  return (from: number, to = STEPS) => step >= from && step < to;
};

const row = 'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm';
const deep = 'shadow-[0_24px_48px_-16px_rgb(7_48_42/0.55)]';
/** The picture shrinks with the window, so its pop-ups do too. */
const fit = 'scale-[0.56] md:scale-[0.62] lg:scale-[0.8] xl:scale-100';

const Reactions = () => (
  <div className="flex items-center gap-0.5 rounded-full border border-stone-200 bg-surface p-1 shadow-lg dark:border-stone-700 dark:bg-stone-800">
    {['❤️', '👍', '😂', '😮', '🙏'].map((f, i) => <span key={f} className={`grid h-8 w-8 place-items-center rounded-full text-xl leading-none ${i ? '' : 'bg-stone-200 dark:bg-stone-700'}`}>{f}</span>)}
  </div>
);

const attach = [[ImageIcon, 'Photos'], [Film, 'Video'], [FileText, 'Document'], [MessageSquareText, 'Saved replies']] as const;
const AttachMenu = () => (
  <div className={`${menuPanel} w-44 p-1.5`}>
    {attach.map(([Icon, label], i) => <p key={label} className={`${row} ${i ? '' : 'bg-stone-100 dark:bg-stone-800'}`}><Icon className="h-4 w-4 text-stone-400" />{label}</p>)}
  </div>
);

const team = [['panda', 'emerald', 'Sam Carter'], ['fox', 'orange', 'Dana Lee'], ['koala', 'blue', 'Chris Reed']] as const;
const AssignMenu = () => (
  <div className={`${menuPanel} ${deep} w-52 p-1.5`}>
    <p className="flex items-center gap-1.5 px-2.5 pb-1 pt-1.5 text-xs font-medium text-stone-500 dark:text-stone-400"><UserCheck className="h-3.5 w-3.5" />Assign this chat</p>
    {team.map(([a, c, name], i) => (
      <p key={name} className={`${row} py-1.5 ${i ? '' : 'bg-brand-50 text-brand-800 dark:bg-brand-500/10 dark:text-brand-200'}`}><AnimalAvatar animal={a} color={c} size={24} /><span className="flex-1">{name}</span>{!i && <Check className="h-4 w-4" />}</p>
    ))}
  </div>
);

type Box = [x: number, y: number, w: number, h: number];
const place = ([x, y, w, h]: Box, [W, H]: number[]): CSSProperties => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%` });

/** Lifts a piece of the picture towards the visitor. It grows over its own spot, so the piece never shows twice. */
const SIZE = [2000, 1194];
const BTN: Box = [18, 91, 318, 57], ROW: Box = [356, 325, 443, 111];
const Lift = ({ src, box, up, className }: { src: string; box: Box; up: boolean; className: string }) => {
  const [x, y, w, h] = box, [W, H] = SIZE;
  return (
    <div className={`absolute transition-[scale] ease-[var(--ease-out)] ${up ? 'scale-[1.2] duration-[360ms]' : 'scale-100 duration-150'} ${className}`}
      style={{ ...place(box, SIZE), backgroundImage: `url(${src})`, backgroundSize: `${(W / w) * 100}% ${(H / h) * 100}%`, backgroundPosition: `${(x / (W - w)) * 100}% ${(y / (H - h)) * 100}%` }}>
      <span className={`absolute inset-0 rounded-[inherit] outline outline-1 outline-white/30 transition-opacity ${deep} ${up ? 'opacity-100 duration-[360ms]' : 'opacity-0 duration-150'}`} />
    </div>
  );
};

/** Someone writes in the message box. It covers the empty box of the picture, and the thumb becomes a send button. */
const box = 'absolute flex items-center bg-[#f3f5f7] dark:bg-[#1b1918]';
function Typing({ text, field, button, size }: { text: string; field: CSSProperties; button: CSSProperties; size: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setN((v) => Math.min(v + 1, text.length)), 1300 / text.length);
    return () => clearInterval(t);
  }, [text]);
  return (
    <>
      <div className={`${box} whitespace-nowrap ${size}`} style={field}>{text.slice(0, n)}<span className="ml-px h-[1.2em] w-px bg-brand-600" /></div>
      <div className={`${box} justify-center text-brand-600`} style={button}><SendHorizontal className="anim-pop h-[80%] w-[80%] fill-current" /></div>
    </>
  );
}

const PHONE = [780, 1600];

/** Holds the hero picture and opens the app's own pop-ups on it, each where the app would open it. Places are in % of the picture. */
export function HeroPops({ src, children }: { src: string; children: ReactNode }) {
  const [ref, active] = useSeen<HTMLDivElement>(false);
  const open = useOpening(active);
  return (
    <div ref={ref} className="scroll-settle relative hidden sm:block">
      {children}
      <div aria-hidden className="hero-pops pointer-events-none absolute inset-0 [container-type:inline-size] text-stone-900 dark:text-stone-100">
        <Lift src={src} box={BTN} up={open(1)} className="origin-right rounded-[0.95cqw]" />
        <Lift src={src} box={ROW} up={open(1)} className="rounded-[0.7cqw]" />
        <Pop open={open(1)} className={`absolute left-[60.5%] top-[62.4%] origin-left ${fit}`}><Reactions /></Pop>
        {open(1, SENT) && <Typing text="See you both on Friday at 6 pm!" size="text-[1.06cqw]" field={place([962, 1126, 480, 38], SIZE)} button={place([1502, 1124, 44, 44], SIZE)} />}
        <Pop open={open(SENT)} className="absolute right-[22.2%] top-[71.4%] origin-bottom-right text-right">
          <p className="rounded-[1.6cqw] bg-brand-600 px-[1cqw] py-[0.6cqw] text-[1.06cqw] leading-[1.6] text-white dark:text-stone-950">See you both on Friday at 6 pm!</p>
          <p className="muted mt-[0.4cqw] text-[0.78cqw]">Sam Carter · Just now</p>
        </Pop>
        <Pop open={open(1)} className={`absolute bottom-[7.6%] left-[42.3%] origin-bottom-left ${fit}`}><AttachMenu /></Pop>
        <Pop open={open(1)} className={`absolute -right-[2%] top-[77%] origin-top-right ${fit}`}><AssignMenu /></Pop>
      </div>
    </div>
  );
}

/** The same idea on the phone picture, where the menu closes to make room for the sent message. */
export function PhonePops({ children }: { children: ReactNode }) {
  const [ref, active] = useSeen<HTMLDivElement>(false);
  const open = useOpening(active);
  return (
    <div ref={ref} className="scroll-settle relative mx-auto max-w-[320px] sm:hidden">
      {children}
      <div aria-hidden className="hero-pops pointer-events-none absolute inset-0 [container-type:inline-size] text-stone-900 dark:text-stone-100">
        <Pop open={open(1)} className="absolute bottom-[53.4%] left-[12.3%] origin-bottom-left scale-[0.8]"><Reactions /></Pop>
        <Pop open={open(1, SENT)} className="absolute bottom-[8%] left-[3%] origin-bottom-left scale-[0.84]"><AttachMenu /></Pop>
        {open(1, SENT) && <Typing text="See you both on Friday!" size="text-[3.85cqw]" field={place([196, 1502, 410, 56], PHONE)} button={place([684, 1504, 52, 52], PHONE)} />}
        <Pop open={open(SENT)} className="absolute right-[3.1%] top-[81.5%] origin-bottom-right text-right">
          <p className="rounded-[5cqw] bg-brand-600 px-[3.5cqw] py-[2.1cqw] text-[3.85cqw] leading-[1.6] text-white dark:text-stone-950">See you both on Friday!</p>
          <p className="muted mt-[1cqw] text-[2.9cqw]">Sam Carter · Just now</p>
        </Pop>
      </div>
    </div>
  );
}
