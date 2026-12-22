import { Contact, LayoutDashboard, MessagesSquare } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTheme } from '../../lib/theme';
import chatsLight from '../../assets/landing/chats-light.webp';
import chatsDark from '../../assets/landing/chats-dark.webp';
import dashboardLight from '../../assets/landing/dashboard-light.webp';
import dashboardDark from '../../assets/landing/dashboard-dark.webp';
import leadsLight from '../../assets/landing/leads-light.webp';
import leadsDark from '../../assets/landing/leads-dark.webp';
import { reducedMotion, useSeen } from './motion';

const tabs = [
  { icon: MessagesSquare, title: 'Chats', text: 'Answer every Page from one list.', light: chatsLight, dark: chatsDark, crop: 'object-[34%_0]', alt: 'The Chats screen: conversations from three Pages in one list, with one customer’s chat open.' },
  { icon: LayoutDashboard, title: 'Dashboard', text: 'See who is still waiting for a reply.', light: dashboardLight, dark: dashboardDark, crop: 'object-[34%_0]', alt: 'The Dashboard screen: messages received and sent, reply rate, a daily chart and customers waiting for a reply.' },
  { icon: Contact, title: 'Leads', text: 'Find and label everyone who wrote to you.', light: leadsLight, dark: leadsDark, crop: 'object-[34%_0]', alt: 'The Leads screen: a list of customers with their Page, labels and last message.' },
];
const TURN_MS = 5000;

/** Real product screens. The tabs move on by themselves until the visitor picks one. */
export function Tour() {
  const { dark } = useTheme();
  const [ref, active] = useSeen<HTMLDivElement>(false);
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(() => !reducedMotion());
  useEffect(() => {
    if (!active || !auto) return;
    const t = setTimeout(() => setI((x) => (x + 1) % tabs.length), TURN_MS);
    return () => clearTimeout(t);
  }, [active, auto, i]);
  const pick = (n: number) => { setAuto(false); setI(n); };
  const t = tabs[i];
  return (
    <div ref={ref}>
      <div role="tablist" aria-label="Product screens" className="grid grid-cols-3 gap-2 sm:gap-3"
        onKeyDown={(e) => {
          const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (!d) return;
          const n = (i + d + tabs.length) % tabs.length; pick(n);
          (e.currentTarget.children[n] as HTMLElement).focus();
        }}>
        {tabs.map((x, n) => (
          <button key={x.title} role="tab" id={`tour-tab-${n}`} aria-controls="tour-screen" aria-selected={i === n} tabIndex={i === n ? 0 : -1} onClick={() => pick(n)}
            className={`relative overflow-hidden rounded-3xl p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:p-6 ${i === n ? 'bg-paper-card' : 'hover:bg-paper-card/50'}`}>
            <x.icon className={`h-7 w-7 ${i === n ? 'text-accent' : 'text-ink-3'}`} strokeWidth={1.5} />
            <span className="mt-4 block text-lg font-semibold tracking-[-0.02em] sm:text-2xl">{x.title}</span>
            <span className="mt-1 hidden text-ink-2 sm:block">{x.text}</span>
            {i === n && auto && active && <span key={i} className="tab-timer absolute inset-x-0 bottom-0 h-1 bg-accent" style={{ animationDuration: `${TURN_MS}ms` }} />}
          </button>
        ))}
      </div>
      <p className="mt-4 px-1 text-ink-2 sm:hidden">{t.text}</p>
      <div id="tour-screen" role="tabpanel" aria-labelledby={`tour-tab-${i}`} className="mt-4 overflow-hidden rounded-[28px] border border-hair shadow-[0_50px_90px_-48px_rgb(7_48_42/0.6)] sm:mt-6">
        <img key={i} src={dark ? t.dark : t.light} alt={t.alt} className={`tour-in block h-[440px] w-full object-cover sm:aspect-[2000/1139] sm:h-auto sm:object-top ${t.crop}`} />
      </div>
    </div>
  );
}
