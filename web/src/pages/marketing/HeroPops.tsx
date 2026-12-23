import type { ReactNode } from 'react';
import { Check, FileText, Film, Image as ImageIcon, MessageSquareText, Send, UserCheck } from 'lucide-react';
import { AnimalAvatar } from '../../components/animals';
import { menuPanel, Pop } from '../../components/ui';
import { useLoop, useSeen } from './motion';
import liam from '../../assets/landing/liam.webp';

/** Opens one after another, stays open for a while, then everything closes and starts again. With reduced motion all of it is simply open. */
const STEPS = 16, STEP_MS = 850;
const useOpening = (active: boolean) => {
  const step = useLoop(STEPS, STEP_MS, active);
  return (from: number) => step >= from;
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
    {attach.map(([Icon, label], i) => <p key={label} className={`${row} ${i === 3 ? 'bg-stone-100 dark:bg-stone-800' : ''}`}><Icon className="h-4 w-4 text-stone-400" />{label}</p>)}
  </div>
);

const SavedReplies = () => (
  <div className={`${menuPanel} w-60 p-1.5`}>
    <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-stone-500 dark:text-stone-400">Saved replies</p>
    {[['Opening hours', 'We are open 8 am to 6 pm.'], ['Booking confirmed', 'Your spot is saved. See you soon.']].map(([t, b], i) => (
      <p key={t} className={`rounded-lg px-2.5 py-1.5 ${i ? 'bg-stone-100 dark:bg-stone-800' : ''}`}><span className="block text-sm font-medium">{t}</span><span className="muted block truncate text-xs">{b}</span></p>
    ))}
  </div>
);

/** A second chat in its own small window. The answer arrives after the question. */
const ChatWindow = ({ answered }: { answered: boolean }) => (
  <div className={`${menuPanel} ${deep} w-64 overflow-hidden`}>
    <p className="flex items-center gap-2.5 border-b border-stone-200 px-3 py-2 dark:border-stone-800">
      <img src={liam} alt="" className="h-8 w-8 rounded-full" />
      <span className="min-w-0 text-sm leading-tight"><span className="block font-semibold">Liam Johnson</span><span className="muted block truncate text-xs">Harbor Dental Clinic</span></span>
    </p>
    <div className="flex h-[6.75rem] flex-col gap-2 bg-canvas p-3 text-sm dark:bg-stone-950">
      <p className="w-fit rounded-2xl rounded-bl-[4px] bg-surface px-3 py-2 dark:bg-stone-800">Do you open on Saturday?</p>
      {answered && <p className="anim-msg ml-auto w-fit rounded-2xl rounded-br-[4px] bg-accent px-3 py-2 text-white dark:text-paper">Yes, from 9 am to 2 pm.</p>}
    </div>
    <p className="flex items-center justify-between px-3 py-2 text-sm text-stone-400">Aa<Send className="h-4 w-4 text-accent" /></p>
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

/** Holds the hero picture and opens the app's own pop-ups on it, each where the app would open it. Places are in % of the picture. */
export function HeroPops({ children }: { children: ReactNode }) {
  const [ref, active] = useSeen<HTMLDivElement>(false);
  const open = useOpening(active);
  return (
    <div ref={ref} className="scroll-settle relative hidden sm:block">
      {children}
      <div aria-hidden className="pointer-events-none absolute inset-0 text-stone-900 dark:text-stone-100">
        <Pop open={open(1)} className={`absolute left-[60.5%] top-[62.4%] origin-left ${fit}`}><Reactions /></Pop>
        <Pop open={open(2)} className={`absolute -bottom-[3.5%] -left-[2%] origin-bottom-left ${fit}`}><ChatWindow answered={open(5)} /></Pop>
        <Pop open={open(3)} className={`absolute bottom-[7.6%] left-[42.3%] origin-bottom-left ${fit}`}><AttachMenu /></Pop>
        <Pop open={open(4)} className={`absolute bottom-[7.6%] left-[57.8%] origin-bottom-left ${fit}`}><SavedReplies /></Pop>
        <Pop open={open(6)} className={`absolute -right-[2%] top-[77%] origin-top-right ${fit}`}><AssignMenu /></Pop>
      </div>
    </div>
  );
}

/** The same idea on the phone picture, which has room for two. */
export function PhonePops({ children }: { children: ReactNode }) {
  const [ref, active] = useSeen<HTMLDivElement>(false);
  const open = useOpening(active);
  return (
    <div ref={ref} className="scroll-settle relative mx-auto max-w-[320px] sm:hidden">
      {children}
      <div aria-hidden className="pointer-events-none absolute inset-0 text-stone-900 dark:text-stone-100">
        <Pop open={open(1)} className="absolute bottom-[53.4%] left-[12.3%] origin-bottom-left scale-[0.8]"><Reactions /></Pop>
        <Pop open={open(3)} className="absolute bottom-[8%] left-[3%] origin-bottom-left scale-[0.84]"><AttachMenu /></Pop>
      </div>
    </div>
  );
}
