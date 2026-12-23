import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bell, CalendarClock, Check, ChevronDown, CreditCard, Image as ImageIcon, EyeOff, Link2, LockKeyhole, Phone, ScrollText, Search, Send, ShieldCheck, StickyNote, Store, UserRound, Zap } from 'lucide-react';
import { ANIMALS, AnimalAvatar } from '../../components/animals';
import { useApi } from '../../lib/hooks';
import { fmt, money } from '../../lib/format';
import { useTheme } from '../../lib/theme';
import { CampaignDemo } from './CampaignDemo';
import { MoreFeatures } from './MoreFeatures';
import { Reveal, useLoop, useSeen } from './motion';
import sampleCustomer from '../../assets/sample-customer.webp';
import chatsLight from '../../assets/landing/chats-light.webp';
import chatsDark from '../../assets/landing/chats-dark.webp';
import phoneLight from '../../assets/landing/phone-light.webp';
import phoneDark from '../../assets/landing/phone-dark.webp';
import dashboardLight from '../../assets/landing/dashboard-light.webp';
import dashboardDark from '../../assets/landing/dashboard-dark.webp';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const focusOnField = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
const btnPrimary = `inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-accent px-5 font-medium text-white transition-[background-color,scale] duration-150 ease-out hover:bg-accent-hover active:scale-[0.97] dark:text-paper ${focus}`;
const btnSecondary = `inline-flex h-12 items-center justify-center rounded-lg border border-hair bg-paper-card px-5 font-medium text-ink transition-[background-color,scale] duration-150 ease-out hover:bg-paper-raised active:scale-[0.97] ${focus}`;
const btnOnField = `inline-flex h-14 items-center justify-center gap-2 rounded-lg bg-[#f3f4f6] px-7 text-lg font-medium text-[#0f6b5c] transition-[background-color,scale] duration-150 ease-out hover:bg-white active:scale-[0.97] ${focusOnField}`;
const h2 = 'text-balance text-[40px] font-medium leading-[1.05] tracking-[-0.03em] sm:text-[64px]';
const lead = 'mt-4 max-w-xl text-lg leading-7 text-ink-2';
const shot = 'block w-full rounded-2xl border border-hair shadow-[0_40px_80px_-32px_rgb(7_48_42/0.55)]';

const Point = ({ icon: Icon, children }: { icon: typeof Bell; children: ReactNode }) => (
  <li className="flex items-center gap-3 text-base sm:text-lg"><Icon className="h-5 w-5 shrink-0 opacity-70" strokeWidth={1.75} />{children}</li>
);

export function Home() {
  const plans = useApi<any[]>('/api/public/plans');
  const support = useApi<any>('/api/public/support');
  const { dark } = useTheme();
  useEffect(() => { document.title = 'Page Hero: Messenger inbox for all your Facebook Pages'; }, []);
  return (
    <main>
      {/* Hero. Clipped, not hidden: a hidden overflow would stop the scroll effects inside from following the page. */}
      <section className="relative overflow-clip">
        <div aria-hidden className="absolute inset-x-0 top-0 bottom-72 bg-field lg:bottom-56" />
        <div className="relative mx-auto max-w-[1280px] px-6 pt-12 text-field-ink sm:pt-16">
          <h1 className="text-[clamp(3.25rem,10.4vw,9rem)] font-medium leading-[0.95] tracking-[-0.045em]"><span className="line-up"><span>All your Pages.</span></span><span className="line-up [--line-delay:110ms]"><span>One inbox.</span></span></h1>
          <div className="rise mt-8 flex flex-col gap-8 [animation-delay:260ms] lg:flex-row lg:items-end lg:justify-between">
            <p className="max-w-[33rem] text-lg leading-7 sm:text-xl sm:leading-8">Your team answers Messenger chats from every Facebook Page in one place.</p>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5 lg:flex-row-reverse">
              <Link to="/auth?tab=signup" className={btnOnField}>Start free trial</Link>
              <p className="text-sm opacity-80">7 days free. No card needed.</p>
            </div>
          </div>
        </div>
        <div className="shot-in relative mx-auto mt-10 max-w-[1280px] px-6 pb-16 sm:mt-14 sm:pb-24">
          <img src={dark ? chatsDark : chatsLight} width={2000} height={1194} fetchPriority="high" className={`scroll-settle ${shot} hidden sm:block`}
            alt="The Page Hero inbox: chats from a coffee shop, a fitness studio and a dental clinic in one list, some with their name hidden and photo blurred, and one customer’s chat open." />
          <img src={dark ? phoneDark : phoneLight} width={780} height={1600} className={`scroll-settle ${shot} mx-auto max-w-[320px] rounded-[28px] sm:hidden`}
            alt="A Messenger chat open in Page Hero on a phone." />
          <HeroToasts />
          <ul className="mt-10 grid grid-cols-2 gap-x-6 gap-y-5 text-ink lg:grid-cols-4">
            <Point icon={Bell}>Browser alerts</Point>
            <Point icon={Zap}>Saved replies</Point>
            <Point icon={StickyNote}>Labels and notes</Point>
            <Point icon={Search}>Search and filters</Point>
          </ul>
        </div>
      </section>

      {/* Explainer video */}
      <section id="video" className="border-t border-hair">
        <div className="mx-auto max-w-[1280px] px-6 py-20 sm:py-32">
          <Reveal><h2 className={h2}>See Page Hero in action</h2></Reveal>
          {/* YouTube refuses to play (error 153) without a referrer, and our server's default policy sends none. */}
          <iframe src="https://www.youtube-nocookie.com/embed/H1ZRR_u9JoI?rel=0" title="Page Hero explainer video" loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; fullscreen; picture-in-picture; web-share" allowFullScreen
            className={`${shot} mt-10 aspect-video bg-field sm:mt-14`} />
        </div>
      </section>

      <Updates />
      <CampaignDemo heading={h2} />
      <MoreFeatures heading={h2} />
      <TeamView />

      {/* Dashboard */}
      <section className="mx-auto max-w-[1280px] px-6 py-20 sm:py-32">
        <Reveal><h2 className={h2}>See who is still waiting</h2>
        <p className={lead}>Reply times, campaign results and open chats for every Page.</p></Reveal>
        {/* On phones the picture is cropped to its busiest part, so the numbers stay readable. */}
        <div className="scroll-grow mt-10 overflow-hidden rounded-2xl border border-hair shadow-[0_40px_80px_-32px_rgb(7_48_42/0.45)] sm:mt-14">
          <img src={dark ? dashboardDark : dashboardLight} width={2000} height={1139} loading="lazy" className="block h-[420px] w-full object-cover object-[34%_0] sm:h-auto"
            alt="The Page Hero dashboard: messages received and sent, reply rate, a daily chart, and the customers waiting for a reply." />
        </div>
      </section>

      <UseCases />

      {/* How it works */}
      <section id="how" className="border-t border-hair bg-paper-card">
        <div className="mx-auto max-w-[1280px] px-6 py-20 sm:py-32">
          <Reveal><h2 className={h2}>Start in three steps</h2></Reveal>
          <ol className="mt-12 grid gap-10 sm:mt-16 md:grid-cols-3">
            {([[Link2, 'Connect your Pages', 'Sign in with Facebook and choose them.'],
              [UserRound, 'Invite your team', 'Decide what each person can see.'],
              [Send, 'Reply and send updates', 'Start with a ready-made template.']] as const).map(([Icon, t, b], i) => (
              <li key={t}><Reveal delay={i * 120}>
                <span className="grid h-20 w-20 place-items-center rounded-2xl bg-field text-field-ink"><Icon className="h-9 w-9" strokeWidth={1.5} /></span>
                <p className="mt-6 text-2xl font-medium tracking-[-0.02em]">{t}</p>
                <p className="mt-2 text-ink-2">{b}</p>
              </Reveal></li>
            ))}
          </ol>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="border-t border-hair bg-paper-card">
        <div className="mx-auto max-w-[1280px] px-6 py-24">
          <Reveal><h2 className={h2}>Monthly pricing</h2></Reveal>
          <p className={lead}>Every plan includes unlimited Pages. Your team shares one monthly message quota. Pay by bank transfer or USDT (TRC20).</p>
          <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {(plans.data ?? []).map((p, i) => {
              const hot = i === 2;
              return (
                <div key={p.key} className={`flex flex-col rounded-xl border bg-paper p-6 shadow-sm transition-transform duration-300 ease-out hover:-translate-y-1.5 ${hot ? 'border-accent' : 'border-hair'}`}>
                  <div className="flex h-6 items-center justify-between">
                    <p className="font-medium">{p.name}</p>
                    {hot && <span className="text-xs font-medium text-accent">Most popular</span>}
                  </div>
                  <p className="mt-4 flex items-baseline gap-1"><span className="text-4xl font-medium tabular-nums tracking-[-0.02em]">{money(p.price_usd)}</span><span className="text-sm text-ink-3">/mo</span></p>
                  <p className="mt-2 font-mono text-xs tabular-nums text-ink-3">{fmt(p.monthly_message_quota)} messages · {p.employee_seat_limit} seat{p.employee_seat_limit === 1 ? '' : 's'}</p>
                  <ul className="mt-6 flex-1 space-y-2 border-t border-hair pt-6">
                    {(p.features ?? []).map((f: string) => (
                      <li key={f} className="flex gap-2 text-sm leading-6 text-ink-2"><Check className="mt-1 h-4 w-4 shrink-0 text-ink-3" strokeWidth={1.75} />{f}</li>
                    ))}
                  </ul>
                  <Link to="/auth?tab=signup" className={`mt-8 h-10 rounded-lg text-sm ${hot ? btnPrimary.replace('h-12', 'h-10') : btnSecondary.replace('h-12', 'h-10')}`}>Start free trial</Link>
                </div>
              );
            })}
          </div>
          <p className="mt-8 text-sm text-ink-2">Need more messages or seats? <a href={`mailto:${support.data?.email || 'support@pagehero.example'}?subject=Custom plan`} className="font-medium text-accent underline decoration-accent/30 underline-offset-4 transition-colors hover:decoration-accent">Ask about a custom plan</a>.</p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-hair">
        <div className="mx-auto grid max-w-[1280px] gap-12 px-6 py-24 lg:grid-cols-[4fr_8fr]">
          <h2 className={h2}>Common questions</h2>
          <div className="divide-y divide-hair border-y border-hair">
            {[['Can I send promotions?', 'No. Page Hero only sends Utility (transactional) templates: order, booking, payment and account updates. Promotional content is blocked before it reaches Meta, which protects your Pages.'],
              ['Who can receive messages?', 'Only people who have already messaged your Page on Messenger. We never send SMS, email or other channels.'],
              ['Is my data safe with my team?', 'You decide which Pages and leads each employee sees, and can mask customer names, photos and Page details. These rules are enforced on our servers, not just hidden in the screen.'],
              ['What happens to my Facebook connection?', 'We store your Page token encrypted. It can stop working if you change your Facebook password, remove the app, or Meta takes action on the Page. If that happens, reconnect the Page from the Pages screen.']].map(([q, a]) => (
              <details key={q} className="faq group">
                <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 rounded-md py-5 font-medium ${focus} [&::-webkit-details-marker]:hidden`}>
                  {q}
                  <ChevronDown className="h-4 w-4 shrink-0 text-ink-3 transition-transform duration-200 ease-out group-open:rotate-180" strokeWidth={1.75} />
                </summary>
                <p className="-mt-1 max-w-2xl pb-6 text-sm leading-6 text-ink-2">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Last call */}
      <section className="bg-field text-field-ink">
        <div className="mx-auto max-w-[1280px] px-6 py-20 sm:py-32">
          <Reveal><h2 className="text-[clamp(3rem,9vw,8rem)] font-medium leading-[0.95] tracking-[-0.045em]">Try it free<br />for 7 days.</h2></Reveal>
          <div className="mt-10 flex flex-col gap-6 sm:flex-row sm:items-center">
            <Link to="/auth?tab=signup" className={btnOnField}>Start free trial <ArrowRight className="h-5 w-5" strokeWidth={1.75} /></Link>
            <p className="opacity-80">1,000 messages, unlimited Pages and one employee. No card needed.</p>
          </div>
        </div>
      </section>
    </main>
  );
}

const toasts = [
  ['Liam Johnson', 'Do you open on Saturday?', 'Harbor Dental Clinic'],
  ['As**** ******', 'Is the Ethiopia roast back?', 'Northwind Coffee Co.'],
  ['Noah Williams', 'I paid the invoice, thank you', 'Bluebird Fitness Studio'],
  ['Emma Scott', 'Can I book a cleaning for May?', 'Harbor Dental Clinic'],
  ['Michael Anderson', 'Great, I am on my way', 'Northwind Coffee Co.'],
  ['So**** *****', 'Thank you, see you on Tuesday', 'Harbor Dental Clinic'],
  ['Jack Harris', 'Is there a yoga class tonight?', 'Bluebird Fitness Studio'],
];
const TOASTS_SHOWN = 3;

/**
 * New messages flying in over the hero picture. Each one lands on top, moves the others down, and the oldest fades out.
 * A name hidden in the picture is hidden here too.
 */
function HeroToasts() {
  const [ref, active] = useSeen<HTMLDivElement>(false);
  const latest = useLoop(toasts.length * 1000, 2200, active); // counts on past the list, so every arrival has its own key
  const first = Math.max(0, latest - TOASTS_SHOWN); // one more than is shown: the one on its way out
  return (
    <div ref={ref} aria-hidden className="scroll-drift pointer-events-none relative z-10 mx-auto -mt-32 h-[17.25rem] w-[19rem] origin-top-right sm:absolute sm:right-0 sm:top-[20%] sm:mt-0 sm:scale-75 lg:top-[36%] lg:scale-100 xl:-right-4">
      {Array.from({ length: latest - first + 1 }, (_, i) => first + i).map((n) => {
        const [name, text, page] = toasts[n % toasts.length], place = latest - n;
        return (
          <div key={n} className="absolute inset-x-0 top-0 transition-[transform,opacity] duration-500 ease-out" style={{ transform: `translateY(${place * 5.875}rem)`, opacity: place < TOASTS_SHOWN ? 1 : 0 }}>
            <div className="toast-in flex items-center gap-3 rounded-2xl border border-hair bg-paper-card px-4 py-3 text-ink shadow-[0_24px_48px_-16px_rgb(7_48_42/0.55)]">
              <img src="/favicon.svg" alt="" className="h-10 w-10" />
              <p className="min-w-0 text-sm leading-5"><span className="font-medium">{name}</span><span className="block truncate">{text}</span><span className="block truncate text-ink-2">{page}</span></p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const updates = [
  { icon: UserRound, from: 'Northwind Coffee Co.', text: 'Hi Alex, your account is ready to use. Reply here if you need any help.', at: 'lg:col-span-7' },
  { icon: CalendarClock, from: 'Harbor Dental Clinic', text: 'Reminder: Alex, your appointment is on June 3 at 2:30 PM.', at: 'lg:col-span-5' },
  { icon: CreditCard, from: 'Bluebird Fitness Studio', text: 'Hi Alex, we received your payment of $45.00. Thank you.', at: 'lg:col-span-5' },
  { icon: Phone, from: 'Northwind Coffee Co.', text: 'Hi Alex, we received your support request. Someone from our team will reply here soon.', at: 'lg:col-span-7' },
];

/** Account, booking, payment and support updates, shown as oversized Messenger bubbles. */
function Updates() {
  const [ref, seen] = useSeen<HTMLDivElement>();
  return (
    <section id="features" className="mx-auto max-w-[1280px] px-6 py-20 sm:py-32">
      <Reveal><h2 className={`max-w-4xl ${h2}`}>Send the updates customers wait for</h2>
      <p className={lead}>Account, booking and payment updates, sent to people who have already messaged your Page.</p></Reveal>
      <div ref={ref} className="mt-10 grid gap-4 sm:mt-14 lg:grid-cols-12">
        {updates.map((u, i) => (
          <div key={u.text} style={{ transitionDelay: `${i * 90}ms` }}
            className={`flex flex-col justify-between gap-10 rounded-[32px] rounded-bl-lg p-7 transition-[opacity,transform] duration-500 ease-out sm:p-9 ${u.at} ${i % 3 === 0 ? 'bg-field text-field-ink' : 'bg-paper-card text-ink'} ${seen ? '' : 'translate-y-6 opacity-0'}`}>
            <p className="flex items-center gap-3 text-sm opacity-80"><u.icon className="h-6 w-6" strokeWidth={1.5} />{u.from}</p>
            <p className="text-[22px] leading-[1.3] tracking-[-0.015em] sm:text-[30px]">{u.text}</p>
          </div>
        ))}
      </div>
      <p className="mt-8 flex items-start gap-3 text-ink-2"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-accent" strokeWidth={1.75} />Promotions are blocked before they reach Meta, which protects your Pages.</p>
    </section>
  );
}

const useCases = [
  { animal: 'fox', bg: 'bg-orange-700', who: 'Cafés and shops', text: 'Tell customers their order is ready to collect.' },
  { animal: 'koala', bg: 'bg-blue-600', who: 'Clinics', text: 'Remind patients about their next appointment.' },
  { animal: 'tiger', bg: 'bg-emerald-700', who: 'Gyms and studios', text: 'Move a booking without leaving the chat.' },
];

/** Who the product suits, and how customer data is protected. Examples, not customer quotes. */
function UseCases() {
  return (
    <section className="border-t border-hair">
      <div className="mx-auto max-w-[1280px] px-6 py-20 sm:py-32">
        <Reveal><h2 className={`max-w-4xl ${h2}`}>For any business that lives in Messenger</h2></Reveal>
        <div className="mt-10 grid gap-4 sm:mt-14 md:grid-cols-3">
          {useCases.map((c, i) => (
            <Reveal key={c.who} delay={i * 110}>
              <div className={`group relative h-[420px] overflow-hidden rounded-[28px] p-7 text-white ${c.bg}`}>
                <p className="text-lg">{c.who}</p>
                <p className="mt-2 text-[26px] font-medium leading-[1.2] tracking-[-0.02em]">{c.text}</p>
                <img src={ANIMALS[c.animal]} alt="" loading="lazy" className="absolute -bottom-1 left-1/2 w-56 -translate-x-1/2 transition-transform duration-500 ease-out group-hover:-translate-y-2 group-hover:scale-105" style={{ transformOrigin: 'bottom' }} />
              </div>
            </Reveal>
          ))}
        </div>
        <ul className="mt-10 grid gap-5 md:grid-cols-3">
          <Point icon={LockKeyhole}>Facebook access is stored encrypted</Point>
          <Point icon={EyeOff}>Hidden details never leave our servers</Point>
          <Point icon={ScrollText}>Your team’s actions are logged</Point>
        </ul>
      </div>
    </section>
  );
}

const accessParts = [['name', UserRound, 'Name'], ['photo', ImageIcon, 'Photo'], ['phone', Phone, 'Phone'], ['page', Store, 'Page']] as const;

/** The same people as in the pictures above. Pointing at one shows who they are. */
const team = [
  { animal: 'fox', color: 'orange', name: 'Dana Lee', role: 'Owner' },
  { animal: 'panda', color: 'emerald', name: 'Sam Carter', role: 'Agent' },
  { animal: 'koala', color: 'blue', name: 'Chris Reed', role: 'Manager' },
];

/** A working copy of the access settings: each switch changes what the sample employee sees. Hidden text matches how the app masks it. */
function TeamView() {
  const [show, setShow] = useState({ name: false, photo: false, phone: false, page: true });
  const soft = 'anim-fade inline-block';
  return (
    <section className="overflow-hidden border-b border-hair bg-paper-card">
      <div className="mx-auto grid max-w-[1280px] gap-12 px-6 pt-20 sm:pt-32 lg:grid-cols-2 lg:gap-20">
        <div className="flex flex-col justify-between gap-14">
          <div>
            <Reveal><h2 className={h2}>Your team sees only what you allow</h2>
            <p className={lead}>Turn a switch on or off to see what changes for Sam.</p></Reveal>
          </div>
          <div className="hidden items-end lg:flex">
            {team.map((t, i) => (
              <Reveal key={t.name} delay={i * 110} className={i ? '-ml-5' : ''}>
                {/* The outer circle stays put, so the pointer never slips off the avatar while it rises. */}
                <div role="img" aria-label={`${t.name}, ${t.role}`} className="group relative rounded-full">
                  <div className="rounded-full ring-8 ring-paper-card transition-transform duration-[400ms] ease-out will-change-transform group-hover:-translate-y-2.5"><AnimalAvatar animal={t.animal} color={t.color} size={168} /></div>
                  <span className="pointer-events-none absolute bottom-full left-1/2 mb-6 origin-bottom -translate-x-1/2 translate-y-2 scale-95 whitespace-nowrap rounded-xl bg-ink px-4 py-2 text-center leading-5 text-paper opacity-0 transition-[opacity,translate,scale] duration-200 ease-out group-hover:translate-y-0 group-hover:scale-100 group-hover:opacity-100">
                    <span className="block font-medium">{t.role}</span><span className="block text-sm opacity-80">{t.name}</span>
                    <span className="absolute left-1/2 top-full -mt-1.5 h-3 w-3 -translate-x-1/2 rotate-45 rounded-[2px] bg-ink" />
                  </span>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
        <div className="pb-20 sm:pb-32">
          <div className="overflow-hidden rounded-[28px] border border-hair bg-paper-card shadow-[0_40px_80px_-32px_rgb(7_48_42/0.45)]">
            <div className="flex items-center gap-3 bg-field px-5 py-4 text-field-ink sm:px-7">
              <AnimalAvatar animal="panda" color="emerald" size={44} />
              <p className="text-lg font-medium">What Sam sees</p>
              <span className="ml-auto text-sm opacity-80">Inbox agent</span>
            </div>

            <div className="bg-paper px-5 py-7 sm:px-7 sm:py-9">
              <div className="flex items-center gap-4 sm:gap-6">
                <span className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-full bg-paper-raised text-ink-3 sm:h-28 sm:w-28">
                  {show.photo ? <img src={sampleCustomer} alt="Sample customer" className="anim-fade h-full w-full object-cover" /> : <UserRound className="anim-fade h-10 w-10 sm:h-14 sm:w-14" strokeWidth={1.25} />}
                </span>
                <div className="min-w-0">
                  <p className="whitespace-nowrap text-[28px] font-medium leading-tight tracking-[-0.03em] sm:text-[40px]"><span key={String(show.name)} className={soft}>{show.name ? 'Maya Turner' : 'Ma** ******'}</span></p>
                  <p className="mt-2 flex items-center gap-2 text-ink-2"><Phone className="h-4 w-4 shrink-0 text-ink-3" strokeWidth={1.75} /><span key={String(show.phone)} className={soft}>{show.phone ? '+15550100142' : '+•••••••••42'}</span></p>
                  <p className="mt-1 flex items-center gap-2 text-ink-2"><Store className="h-4 w-4 shrink-0 text-ink-3" strokeWidth={1.75} /><span key={String(show.page)} className={soft}>{show.page ? 'Northwind Coffee Co.' : 'No******* ****** ***'}</span></p>
                </div>
              </div>
              <div className="mt-7 space-y-2">
                <p className="w-fit max-w-[85%] rounded-2xl rounded-bl-[4px] bg-paper-card px-4 py-3">Hi, it’s <span key={String(show.name)} className={soft}>{show.name ? 'Maya' : 'Ma**'}</span>. Is my order ready?</p>
                <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-[4px] bg-accent px-4 py-3 text-white dark:text-paper">Yes, you can pick it up from 5 pm.</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-hair p-4 sm:grid-cols-4 sm:p-5" role="group" aria-label="What Sam can see">
              {accessParts.map(([k, Icon, label]) => {
                const on = show[k];
                return (
                  <button key={k} role="switch" aria-checked={on} onClick={() => setShow((s) => ({ ...s, [k]: !s[k] }))}
                    className={`rounded-2xl p-4 text-left ${on ? 'bg-accent-soft' : 'bg-paper hover:bg-paper-raised'} ${focus}`}>
                    <span className="flex items-center justify-between">
                      <Icon className={`h-6 w-6 ${on ? 'text-accent' : 'text-ink-3'}`} strokeWidth={1.5} />
                      <span className={`flex h-6 w-10 items-center rounded-full p-0.5 transition-colors duration-200 ${on ? 'bg-accent' : 'bg-ink-3/50'}`}>
                        <span className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out ${on ? 'translate-x-4' : ''}`} />
                      </span>
                    </span>
                    <span className="mt-4 block font-medium">{label}</span>
                    <span aria-hidden className="block text-sm text-ink-2">{on ? 'Shown' : 'Hidden'}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
