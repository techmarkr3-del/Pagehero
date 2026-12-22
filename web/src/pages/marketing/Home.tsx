import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, EyeOff, Image as ImageIcon, Link2, LockKeyhole, Phone, ScrollText, Send, Store, UserRound } from 'lucide-react';
import { AnimalAvatar } from '../../components/animals';
import { useApi } from '../../lib/hooks';
import { fmt, money } from '../../lib/format';
import { CampaignDemo } from './CampaignDemo';
import { HeroFlow } from './HeroFlow';
import { MoreFeatures } from './MoreFeatures';
import { Reveal } from './motion';
import { Tour } from './Tour';
import sampleCustomer from '../../assets/sample-customer.webp';
import tiger from '../../assets/landing/peek-tiger.webp';
import fox from '../../assets/landing/peek-fox.webp';
import panda from '../../assets/landing/peek-panda.webp';
import koala from '../../assets/landing/peek-koala.webp';
import rabbit from '../../assets/landing/peek-rabbit.webp';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const pill = `inline-flex h-14 items-center justify-center rounded-full px-8 text-lg font-semibold transition-[background-color,transform] duration-150 ease-out active:scale-[0.97] ${focus}`;
const primary = `${pill} bg-accent text-white hover:bg-accent-hover dark:text-paper`;
const h2 = 'text-balance text-[38px] font-semibold leading-[1.06] tracking-[-0.04em] sm:text-[60px]';
const wrap = 'mx-auto max-w-[1240px] px-4 sm:px-6';
const gap = 'pt-24 sm:pt-36';

export function Home() {
  const plans = useApi<any[]>('/api/public/plans');
  const support = useApi<any>('/api/public/support');
  useEffect(() => { document.title = 'Page Hero: Messenger inbox for all your Facebook Pages'; }, []);
  return (
    <main className="overflow-x-clip pb-4 sm:pb-6">
      {/* Hero */}
      <section className={`${wrap} pt-14 text-center sm:pt-20`}>
        <h1 className="rise mx-auto max-w-[980px] text-balance text-[clamp(2.75rem,6.6vw,5.75rem)] font-semibold leading-[1] tracking-[-0.05em]">Every Page’s messages in one inbox</h1>
        <p className="rise mx-auto mt-6 max-w-[34rem] text-lg leading-8 text-ink-2 [animation-delay:80ms] sm:text-xl">Your team answers customers from all your Facebook Pages without switching between them.</p>
        <div className="rise mt-8 [animation-delay:160ms]"><Link to="/auth?tab=signup" className={primary}>Start free trial</Link></div>
        <p className="rise mt-4 text-sm text-ink-3 [animation-delay:160ms]">7 days free. No card needed.</p>
        <div className="shot-in text-left"><HeroFlow /></div>
      </section>

      {/* Product screens */}
      <section id="features" className={`${wrap} ${gap}`}>
        <Reveal><h2 className={`mx-auto mb-10 max-w-3xl text-center sm:mb-14 ${h2}`}>One place to reply, track and follow up</h2></Reveal>
        <Reveal><Tour /></Reveal>
      </section>

      <div className="px-2 pt-24 sm:px-4 sm:pt-36"><CampaignDemo heading={h2} /></div>
      <MoreFeatures heading={h2} />
      <TeamView />

      {/* How it works */}
      <section id="how" className={`${wrap} ${gap}`}>
        <Reveal><h2 className={`text-center ${h2}`}>Start in three steps</h2></Reveal>
        <ol className="relative mt-12 grid gap-12 text-center sm:mt-16 md:grid-cols-3">
          <span aria-hidden className="absolute left-[17%] right-[17%] top-12 hidden border-t-2 border-dashed border-ink-3/30 md:block" />
          {([[Link2, 'Connect your Pages', 'Sign in with Facebook and choose them.', 'bg-blue-600'],
            [UserRound, 'Invite your team', 'Decide what each person can see.', 'bg-orange-700'],
            [Send, 'Reply and send updates', 'Start with a ready-made template.', 'bg-emerald-700']] as const).map(([Icon, t, b, c], i) => (
            <li key={t} className="relative"><Reveal delay={i * 140}>
              <span className={`mx-auto grid h-24 w-24 place-items-center rounded-[32px] text-white ring-[14px] ring-paper ${c}`}><Icon className="h-10 w-10" strokeWidth={1.5} /></span>
              <p className="mt-6 text-2xl font-semibold tracking-[-0.03em]">{t}</p>
              <p className="mt-2 text-ink-2">{b}</p>
            </Reveal></li>
          ))}
        </ol>
      </section>

      {/* Pricing */}
      <section id="pricing" className={`${wrap} ${gap}`}>
        <Reveal><div className="text-center"><h2 className={h2}>Monthly pricing</h2>
          <p className="mx-auto mt-5 max-w-xl text-lg leading-7 text-ink-2">Every plan includes unlimited Pages. Your team shares one monthly message quota. Pay by bank transfer or USDT (TRC20).</p></div></Reveal>
        <div className="mt-12 grid items-center gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(plans.data ?? []).map((p, i) => {
            const hot = i === 2;
            return (
              <div key={p.key} className={`flex flex-col rounded-[28px] p-7 transition-transform duration-300 ease-out hover:-translate-y-1.5 ${hot ? 'bg-field text-field-ink shadow-[0_40px_70px_-36px_rgb(7_48_42/0.8)] lg:py-12' : 'bg-paper-card'}`}>
                <div className="flex items-center justify-between"><p className="text-lg font-semibold">{p.name}</p>{hot && <span className="text-sm">Most popular</span>}</div>
                <p className="mt-5 flex items-baseline gap-1"><span className="text-5xl font-semibold tracking-[-0.05em]">{money(p.price_usd)}</span><span className="opacity-75">/mo</span></p>
                <p className="mt-3 opacity-85">{fmt(p.monthly_message_quota)} messages<br />{p.employee_seat_limit} employee seat{p.employee_seat_limit === 1 ? '' : 's'}</p>
                <ul className="mt-6 flex-1 space-y-2.5">
                  {(p.features ?? []).filter((f: string) => !/messages \/ month|employee seat/i.test(f)).map((f: string) => <li key={f} className="flex gap-2.5"><Check className="mt-1 h-4 w-4 shrink-0" strokeWidth={2} />{f}</li>)}
                </ul>
                <Link to="/auth?tab=signup" className={`mt-8 flex h-12 items-center justify-center rounded-full font-semibold ${hot ? 'bg-[#f3f4f6] text-[#0f6b5c] hover:bg-white focus-visible:outline-white' : 'bg-paper-raised hover:bg-accent-soft'} ${focus}`}>Start free trial</Link>
              </div>
            );
          })}
        </div>
        <p className="mt-8 text-center text-ink-2">Need more messages or seats? <a href={`mailto:${support.data?.email || 'support@pagehero.example'}?subject=Custom plan`} className="font-semibold text-accent underline decoration-accent/30 underline-offset-4 hover:decoration-accent">Ask about a custom plan</a>.</p>
      </section>

      {/* FAQ */}
      <section id="faq" className={`mx-auto max-w-[820px] px-4 sm:px-6 ${gap}`}>
        <Reveal><h2 className={`text-center ${h2}`}>Common questions</h2></Reveal>
        <div className="mt-12 space-y-3">
            {[['Can I send promotions?', 'No. Page Hero only sends Utility (transactional) templates: order, booking, payment and account updates. Promotional content is blocked before it reaches Meta, which protects your Pages.'],
              ['Who can receive messages?', 'Only people who have already messaged your Page on Messenger. We never send SMS, email or other channels.'],
              ['Is my data safe with my team?', 'You decide which Pages and leads each employee sees, and can mask customer names, photos and Page details. These rules are enforced on our servers, not just hidden in the screen.'],
              ['What happens to my Facebook connection?', 'We store your Page token encrypted. It can stop working if you change your Facebook password, remove the app, or Meta takes action on the Page. If that happens, reconnect the Page from the Pages screen.']].map(([q, a]) => (
              <details key={q} className="group rounded-3xl bg-paper-card px-6">
                <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 rounded-md py-5 font-medium ${focus} [&::-webkit-details-marker]:hidden`}>
                  {q}
                  <ChevronDown className="h-4 w-4 shrink-0 text-ink-3 transition-transform duration-200 ease-out group-open:rotate-180" strokeWidth={1.75} />
                </summary>
                <p className="anim-drop -mt-1 max-w-2xl pb-6 text-sm leading-6 text-ink-2">{a}</p>
              </details>
            ))}
        </div>
      </section>

      {/* Last call */}
      <section className="px-2 pt-24 sm:px-4 sm:pt-36">
        <div className="overflow-hidden rounded-[36px] bg-field px-4 pt-16 text-center text-field-ink sm:rounded-[48px] sm:pt-24">
          <Reveal><h2 className="text-balance text-[clamp(2.75rem,6.6vw,5.75rem)] font-semibold leading-[1] tracking-[-0.05em]">Try it free for 7 days</h2>
            <p className="mt-5 text-lg opacity-85">1,000 messages, unlimited Pages and one employee.</p>
            <Link to="/auth?tab=signup" className={`${pill} mt-8 bg-[#f3f4f6] text-[#0f6b5c] hover:bg-white focus-visible:outline-white`}>Start free trial</Link></Reveal>
          <div aria-hidden className="mt-12 flex justify-center sm:mt-16">
            {[tiger, fox, panda, koala, rabbit].map((src, i) => <Reveal key={src} delay={i * 90} className="peek -mx-2 w-1/5 max-w-[230px]"><img src={src} alt="" width={480} height={480} loading="lazy" className="block w-full transition-transform duration-300 ease-out hover:-translate-y-1" /></Reveal>)}
          </div>
        </div>
      </section>
    </main>
  );
}

const accessParts = [['name', UserRound, 'Name'], ['photo', ImageIcon, 'Photo'], ['phone', Phone, 'Phone'], ['page', Store, 'Page']] as const;

/** A working copy of the access settings: each switch changes what the sample employee sees. Hidden text matches how the app masks it. */
function TeamView() {
  const [show, setShow] = useState({ name: false, photo: false, phone: false, page: true });
  const soft = 'anim-fade inline-block';
  return (
    <section className={`${wrap} ${gap}`}>
      <div className="grid items-center gap-12 lg:grid-cols-[7fr_5fr] lg:gap-20">
        <Reveal>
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
                  <p className="whitespace-nowrap text-[28px] font-medium leading-tight tracking-[-0.03em] sm:text-[40px]"><span key={String(show.name)} className={soft}>{show.name ? 'Maya Torres' : 'Ma** ******'}</span></p>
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
        </Reveal>
        <Reveal delay={100} className="order-first lg:order-none">
          <h2 className={h2}>Your team sees only what you allow</h2>
          <p className="mt-5 text-lg leading-7 text-ink-2">Turn a switch on or off to see what changes for Sam.</p>
          <ul className="mt-8 space-y-4 text-lg">
            {([[EyeOff, 'Hidden details never leave our servers'], [LockKeyhole, 'Facebook access is stored encrypted'], [ScrollText, 'Your team’s actions are logged']] as const).map(([Icon, t]) => <li key={t} className="flex items-center gap-3"><Icon className="h-6 w-6 shrink-0 text-accent" strokeWidth={1.5} />{t}</li>)}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
