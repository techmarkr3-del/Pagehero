import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, Contact, Inbox, Megaphone, Users } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { fmt, money } from '../../lib/format';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const btnPrimary = `inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-accent px-5 font-medium text-white transition-[background-color,transform] duration-150 ease-out hover:bg-accent-hover active:scale-[0.98] dark:text-paper ${focus}`;
const btnSecondary = `inline-flex h-12 items-center justify-center rounded-lg border border-hair bg-paper-card px-5 font-medium text-ink transition-colors duration-150 hover:bg-paper-raised ${focus}`;
const h2 = 'text-3xl font-medium leading-[1.15] tracking-[-0.02em] sm:text-[40px]';
const lead = 'mt-4 max-w-xl text-base leading-7 text-ink-2';

const CTA = ({ children = 'Start your free trial' }: { children?: string }) => (
  <Link to="/auth?tab=signup" className={btnPrimary}>
    {children} <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
  </Link>
);

/** Signature detail: a template name on a small ticket stub. Used only where a Utility message appears. */
export function Stub({ children }: { children: string }) {
  return (
    <span className="inline-flex h-6 items-center gap-2 rounded-[4px] border border-hair bg-paper-card pl-2 pr-2 font-mono text-[11px] text-ink-2">
      <span className="h-1.5 w-1.5 rounded-full bg-paper-raised ring-1 ring-hair" />
      {children}
    </span>
  );
}

export function Home() {
  const plans = useApi<any[]>('/api/public/plans');
  const showcase = useApi<any[]>('/api/public/templates');
  const support = useApi<any>('/api/public/support');
  useEffect(() => { document.title = 'Page Hero · Messenger inbox and Utility campaigns'; }, []);
  const root = useReveal([plans.data, showcase.data]);
  return (
    <main ref={root}>
      {/* Hero */}
      <section className="mx-auto grid min-h-[calc(100svh-4rem)] max-w-6xl items-center gap-12 px-6 py-16 lg:grid-cols-[11fr_13fr] lg:gap-14 lg:py-20">
        <div className="rise">
          <h1 className="text-[40px] font-medium leading-[1.06] tracking-[-0.03em] sm:text-[56px]">
            Every Facebook Page. Every Messenger chat. One inbox.
          </h1>
          <p className="mt-6 max-w-[34rem] text-lg leading-7 text-ink-2">
            Page Hero puts Messenger chats from all your Facebook Pages in one shared inbox. Your team replies there, and you can send order, booking and payment updates to people who have already messaged your Pages.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <CTA />
            <a href="#how" className={btnSecondary}>See how it works</a>
          </div>
          <p className="mt-4 text-sm text-ink-3">7 days free with 1,000 messages. No card needed.</p>
        </div>
        <div className="rise [animation-delay:80ms]"><HeroPreview /></div>
      </section>

      {/* Facts */}
      <section className="border-y border-hair">
        <dl className="reveal mx-auto grid max-w-6xl grid-cols-2 gap-y-6 px-6 py-8 md:grid-cols-4">
          {[['Unlimited', 'Facebook Pages per workspace'], ['Utility only', 'promotions are blocked before they reach Meta'], ['7 days', 'free trial with every feature'], ['1 inbox', 'for your whole team']].map(([a, b]) => (
            <div key={b} className="pr-6 text-sm leading-5 md:border-hair md:pl-6 md:first:pl-0 md:[&:not(:first-child)]:border-l">
              <dt className="font-medium text-ink">{a}</dt>
              <dd className="text-ink-2">{b}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Utility showcase */}
      <section className="reveal mx-auto grid max-w-6xl gap-12 px-6 py-24 lg:grid-cols-[4fr_8fr]">
        <div>
          <p className="text-sm font-medium text-ink-3">Utility messages</p>
          <h2 className={`mt-3 ${h2}`}>Order, booking and payment updates</h2>
          <p className={lead}>Utility templates cover confirmations, reminders and status changes. Start from a pre-approved template or write your own. Page Hero checks your wording for promotional content before you submit it to Meta.</p>
        </div>
        <div className="grid gap-x-8 sm:grid-cols-2">
          {(showcase.data ?? []).map((t, i) => (
            <div key={t.name} className="reveal border-t border-hair py-5" style={{ transitionDelay: `${(i % 2) * 60 + Math.floor(i / 2) * 40}ms` }}>
              <div className="flex items-center justify-between gap-3">
                <Stub>{t.name}</Stub>
                <span className="text-xs text-ink-3">{t.topic}</span>
              </div>
              <p className="mt-3 text-sm leading-6 text-ink-2">{t.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="features" className="border-t border-hair">
        <div className="mx-auto max-w-6xl px-6 py-24">
          <h2 className={`reveal max-w-xl ${h2}`}>What your team gets</h2>
          <div className="mt-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [Inbox, 'Shared inbox', 'All Pages in one list with filters, unread view, canned replies and live updates.'],
              [Megaphone, 'Bulk campaigns', 'Pick Pages, target by label, choose an approved template and send, now or later.'],
              [Contact, 'Leads and labels', 'Everyone who messages your Pages becomes a lead you can label, add notes to and target.'],
              [Users, 'Team access', 'Invite employees, choose which Pages and leads they see, and hide customer names and photos.'],
            ].map(([Icon, title, body]: any, i: number) => (
              <div key={title} className="reveal" style={{ transitionDelay: `${i * 70}ms` }}>
                <Icon className="h-[18px] w-[18px] text-ink-3" strokeWidth={1.5} />
                <p className="mt-4 font-medium">{title}</p>
                <p className="mt-2 text-sm leading-6 text-ink-2">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="border-t border-hair bg-paper-card">
        <div className="mx-auto max-w-6xl px-6 py-24">
          <h2 className={`reveal ${h2}`}>Get started in four steps</h2>
          <ol className="mt-12 grid gap-8 md:grid-cols-4 md:gap-0">
            {[['Create your workspace', 'Sign up with email. Your 7-day trial starts right away.'],
              ['Connect your Pages', 'Sign in with Facebook and choose the Pages to manage.'],
              ['Pick your templates', 'Copy a pre-approved Utility template or submit your own.'],
              ['Send and reply', 'Run a campaign, then handle replies from the shared inbox.']].map(([t, b], i) => (
              <li key={t} className="reveal border-t border-hair pt-6 md:pr-8" style={{ transitionDelay: `${i * 90}ms` }}>
                <span className="font-mono text-xs tabular-nums text-ink-3">Step {i + 1}</span>
                <p className="mt-3 font-medium">{t}</p>
                <p className="mt-2 text-sm leading-6 text-ink-2">{b}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Deep dives */}
      <section className="border-t border-hair">
        <div className="mx-auto grid max-w-6xl gap-6 px-6 py-24 md:grid-cols-2">
          {[
            ['Campaigns', ['Target several Pages in one send', 'Include and exclude audiences by label', 'Schedule up to 3 days ahead', 'Sends at a steady pace on each Page', 'Results for each recipient, with Meta’s error reason', 'Optional admin approval before anything goes out']],
            ['Shared inbox', ['Browser alerts for new messages', 'Search by name or Messenger ID, filter by Page or unread', 'Labels and private notes on every lead', 'Saved replies for common questions', 'Human-agent replies after the 24-hour window closes', 'Per-employee Page access and name masking']],
          ].map(([title, items]: any, i: number) => (
            <div key={title} className="reveal rounded-2xl border border-hair bg-paper-card p-8" style={{ transitionDelay: `${i * 80}ms` }}>
              <h3 className="text-xl font-medium tracking-[-0.01em]">{title}</h3>
              <ul className="mt-6 space-y-3">
                {items.map((i: string) => (
                  <li key={i} className="flex gap-3 text-sm leading-6 text-ink-2">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-ink-3" strokeWidth={1.75} />{i}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Trial banner */}
      <section className="mx-auto max-w-6xl px-6 pb-24">
        <div className="reveal grid items-center gap-10 rounded-2xl bg-ink p-8 text-paper md:grid-cols-[7fr_5fr] md:p-12">
          <div>
            <h2 className={h2}>Try every feature free for 7 days</h2>
            <p className="mt-4 max-w-md leading-7 text-paper/70">Connect your Pages, invite one employee and send your first Utility campaign before you pay. No card needed.</p>
            <Link to="/auth?tab=signup" className={`mt-8 inline-flex h-12 items-center gap-2 rounded-lg bg-paper px-5 font-medium text-ink transition-colors hover:bg-paper-raised ${focus}`}>
              Start free trial <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
            </Link>
          </div>
          <dl className="grid grid-cols-3 divide-x divide-paper/15 border-y border-paper/15">
            {[['1,000', 'trial messages'], ['1', 'employee seat'], ['Unlimited', 'Pages']].map(([a, b]) => (
              <div key={b} className="px-4 py-6 first:pl-0">
                <dt className="text-2xl font-medium tabular-nums tracking-[-0.01em]">{a}</dt>
                <dd className="mt-1 text-sm text-paper/60">{b}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="border-t border-hair bg-paper-card">
        <div className="mx-auto max-w-6xl px-6 py-24">
          <h2 className={`reveal ${h2}`}>Monthly pricing</h2>
          <p className={`reveal ${lead}`}>Every plan includes unlimited Pages, the shared inbox and Utility campaigns. Your whole team shares one monthly message quota. Pay by bank transfer or USDT (TRC20).</p>
          <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {(plans.data ?? []).map((p, i) => {
              const hot = i === 2;
              return (
                <div key={p.key} className={`reveal flex flex-col rounded-2xl border bg-paper p-6 transition-[border-color,opacity,transform] ${hot ? 'border-accent' : 'border-hair hover:border-ink-3/40'}`} style={{ transitionDelay: `${i * 60}ms` }}>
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
          <p className="mt-8 text-sm text-ink-2">Need more messages or seats? <a href={`mailto:${support.data?.email || 'support@pagehero.example'}?subject=Custom plan`} className="font-medium text-accent underline decoration-accent/30 underline-offset-4 transition-colors hover:decoration-accent">Ask about a custom plan</a></p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-hair">
        <div className="reveal mx-auto grid max-w-6xl gap-12 px-6 py-24 lg:grid-cols-[4fr_8fr]">
          <h2 className={h2}>Common questions</h2>
          <div className="divide-y divide-hair border-y border-hair">
            {[['Can I send promotions?', 'No. Page Hero only sends Utility (transactional) templates: order, booking, payment and account updates. Promotional content is blocked before it reaches Meta, which protects your Pages.'],
              ['Who can receive messages?', 'Only people who have already messaged your Page on Messenger. We never send SMS, email or other channels.'],
              ['Is my data safe with my team?', 'You decide which Pages and leads each employee sees, and can mask customer names, photos and Page details. These rules are enforced on our servers, not just hidden in the screen.'],
              ['What happens to my Facebook connection?', 'We store your Page token encrypted. It can stop working if you change your Facebook password, remove the app, or Meta takes action on the Page. If that happens, reconnect the Page from the Pages screen.']].map(([q, a]) => (
              <details key={q} className="group">
                <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 rounded-md py-5 font-medium ${focus} [&::-webkit-details-marker]:hidden`}>
                  {q}
                  <ChevronDown className="h-4 w-4 shrink-0 text-ink-3 transition-transform duration-200 ease-out group-open:rotate-180" strokeWidth={1.75} />
                </summary>
                <p className="fade-in -mt-1 max-w-2xl pb-6 text-sm leading-6 text-ink-2">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-hair">
        <div className="reveal mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 px-6 py-24 md:flex-row md:items-center">
          <h2 className={`max-w-xl ${h2}`}>Answer every Page from one inbox</h2>
          <CTA>Create your workspace</CTA>
        </div>
      </section>
    </main>
  );
}

const chats = [
  { name: 'Olivia M.', page: 'Northwind Downtown', text: 'Has my order shipped yet?', time: '2m' },
  { name: 'Liam J.', page: 'Northwind Roastery', text: 'Can I move my pickup to 5 pm?', time: '9m' },
  { name: 'Aisha R.', page: 'Northwind Downtown', text: 'Do you still have the Ethiopia beans?', time: '14m' },
  { name: 'Noah W.', page: 'Northwind Airport', text: 'Got it, thank you', time: '1h' },
  { name: 'Mei T.', page: 'Northwind Roastery', text: 'Booking for 6 on Saturday', time: '2h' },
];

/** Adds .is-in to every .reveal element once it scrolls into view. Runs again when late data adds new elements. */
function useReveal(deps: unknown[]) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const els = [...(ref.current?.querySelectorAll<HTMLElement>('.reveal:not(.is-in)') ?? [])];
    if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('is-in')); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

/** The hero plays one short scene: a question, a reply, then the Utility update lands and the send meter moves. */
function useScene() {
  const [step, setStep] = useState(0);
  const [sent, setSent] = useState(1212);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setStep(3); setSent(1240); return; }
    const t = [setTimeout(() => setStep(1), 500), setTimeout(() => setStep(2), 1300), setTimeout(() => setStep(3), 2100)];
    return () => t.forEach(clearTimeout);
  }, []);
  useEffect(() => {
    if (step < 3 || sent >= 1240) return;
    // Counts the last few sends up to the shown figure, then stops.
    const id = setTimeout(() => setSent((s) => Math.min(1240, s + 2)), 45);
    return () => clearTimeout(id);
  }, [step, sent]);
  return { step, sent };
}

function HeroPreview() {
  const { step, sent } = useScene();
  const show = (n: number) => (step >= n ? 'msg-in' : 'invisible');
  return (
    <div className="overflow-hidden rounded-2xl border border-hair bg-paper-card shadow-[0_1px_2px_rgb(31_27_22/0.04),0_24px_48px_-24px_rgb(31_27_22/0.22)]">
      {/* Window bar */}
      <div className="flex h-12 items-center justify-between border-b border-hair px-4 text-[13px]">
        <span className="font-medium">Northwind Coffee Co.</span>
        <span className="text-ink-3">Inbox · 3 Pages</span>
      </div>

      <div className="grid sm:grid-cols-[208px_1fr]">
        {/* Conversation list */}
        <ul className="hidden border-r border-hair p-2 sm:block">
          {chats.map((c, i) => (
            <li key={c.name} className={`rounded-lg px-3 py-2 transition-colors duration-500 ${i === 0 ? 'bg-paper-raised' : ''}`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[13px] font-medium">{c.name}{i === 0 && <span aria-hidden className={`h-1.5 w-1.5 rounded-full bg-accent transition-opacity duration-300 ${step >= 1 ? 'opacity-0' : 'opacity-100'}`} />}</span>
                <span className="font-mono text-[11px] tabular-nums text-ink-3">{c.time}</span>
              </div>
              <p className="truncate text-xs leading-5 text-ink-2">{c.text}</p>
              <p className="truncate text-[11px] leading-4 text-ink-3">{c.page}</p>
            </li>
          ))}
        </ul>

        {/* Thread */}
        <div className="flex flex-col gap-3 bg-paper p-4 text-[13px] leading-5">
          <p className="text-[11px] text-ink-3">Olivia M. via Northwind Downtown</p>
          <div className="max-w-[80%] rounded-2xl rounded-bl-[4px] bg-paper-raised px-3 py-2">Hi, has my order #10482 shipped yet?</div>
          <div className={`ml-auto max-w-[80%] rounded-2xl rounded-br-[4px] bg-accent px-3 py-2 text-white dark:text-paper ${show(1)}`}>Not yet. We’ll message you here when it ships.</div>

          {/* The moment: a Utility update as a printed order slip */}
          <div className={`relative mt-2 rounded-lg border border-hair bg-paper-card px-4 pb-4 pt-5 ${show(2)} shadow-[0_1px_0_rgb(31_27_22/0.04),0_8px_16px_-12px_rgb(31_27_22/0.25)]`}>
            <span aria-hidden className="absolute inset-x-3 top-2 border-t border-dashed border-ink-3/40" />
            <span aria-hidden className="absolute -left-1.5 top-[3px] h-3 w-3 rounded-full border-r border-hair bg-paper" />
            <span aria-hidden className="absolute -right-1.5 top-[3px] h-3 w-3 rounded-full border-l border-hair bg-paper" />
            <div className="flex items-center justify-between gap-2">
              <Stub>shipping_update</Stub>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent"><Check className="h-3 w-3" strokeWidth={2} /> Approved Utility</span>
            </div>
            <p className="mt-3">Good news Olivia: order #10482 has shipped and should arrive by Friday.</p>
            <div className="mt-3 flex justify-between border-t border-hair pt-2 font-mono text-[11px] tabular-nums text-ink-3">
              <span>Order #10482</span><span>Sent 10:42</span>
            </div>
          </div>
        </div>
      </div>

      {/* Pacing meter */}
      <div className="border-t border-hair px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13px]">
          <span><span className="font-medium">Shipped today</span> <span className="text-ink-3">· shipping_update</span></span>
          <span className="font-mono text-[11px] tabular-nums text-ink-2">{sent.toLocaleString('en-US')} of 3,000 sent · 40 a minute</span>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-paper-raised">
          <div className="bar-fill h-full rounded-full bg-accent" style={{ transform: `scaleX(${step >= 3 ? sent / 3000 : 0.36})` }} />
        </div>
      </div>
    </div>
  );
}
