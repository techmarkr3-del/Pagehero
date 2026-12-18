import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, X } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { fmt, money } from '../../lib/format';
import { detectPromotional } from '../../lib/promo';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const btnPrimary = `inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-accent px-5 font-medium text-white transition-[background-color,transform] duration-150 ease-out hover:bg-accent-hover active:scale-[0.98] dark:text-paper ${focus}`;
const btnSecondary = `inline-flex h-12 items-center justify-center rounded-lg border border-hair bg-paper-card px-5 font-medium text-ink transition-colors duration-150 hover:bg-paper-raised ${focus}`;
const h2 = 'text-3xl font-medium leading-[1.12] tracking-[-0.02em] text-balance sm:text-[40px]';
const lead = 'mt-4 max-w-xl text-base leading-7 text-ink-2';
const wrap = 'mx-auto max-w-6xl px-6';

const CTA = ({ children = 'Start your free trial' }: { children?: string }) => (
  <Link to="/auth?tab=signup" className={btnPrimary}>
    {children} <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
  </Link>
);

/** Signature detail: a template name on a small ticket stub. Used only where a Utility message appears. */
export function Stub({ children }: { children: string }) {
  return (
    <span className="inline-flex h-6 items-center gap-2 rounded-[4px] border border-hair bg-paper-card px-2 font-mono text-[11px] text-ink-2">
      <span className="h-1.5 w-1.5 rounded-full bg-paper-raised ring-1 ring-hair" />
      {children}
    </span>
  );
}

/** A Utility update as a printed order slip. */
function Slip({ name, children, meta, big = false }: { name: string; children: string; meta?: [string, string]; big?: boolean }) {
  return (
    <div className={`relative rounded-lg border border-hair bg-paper-card shadow-[0_1px_0_rgb(31_27_22/0.04),0_8px_16px_-12px_rgb(31_27_22/0.25)] ${big ? 'px-6 pb-6 pt-7' : 'px-4 pb-4 pt-5'}`}>
      <span aria-hidden className="absolute inset-x-3 top-2 border-t border-dashed border-ink-3/40" />
      <span aria-hidden className="absolute -left-1.5 top-[3px] h-3 w-3 rounded-full border-r border-hair bg-paper" />
      <span aria-hidden className="absolute -right-1.5 top-[3px] h-3 w-3 rounded-full border-l border-hair bg-paper" />
      <div className="flex items-center justify-between gap-2">
        <Stub>{name}</Stub>
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent"><Check className="h-3 w-3" strokeWidth={2} /> Approved Utility</span>
      </div>
      <p className={big ? 'mt-4 text-xl leading-8 tracking-[-0.01em] sm:text-2xl sm:leading-9' : 'mt-3'}>{children}</p>
      {meta && (
        <div className="mt-3 flex justify-between border-t border-hair pt-2 font-mono text-[11px] tabular-nums text-ink-3">
          <span>{meta[0]}</span><span>{meta[1]}</span>
        </div>
      )}
    </div>
  );
}

export function Home() {
  const plans = useApi<any[]>('/api/public/plans');
  const showcase = useApi<any[]>('/api/public/templates');
  return (
    <main>
      <Opening />
      <Templates list={showcase.data ?? []} />
      <WordingCheck />
      <Campaigns />
      <TeamView />
      <Features />
      <Steps />
      <Pricing plans={plans.data ?? []} />
      <Faq />
      <Closing />
    </main>
  );
}

/* ───────────── Opening: the inbox leads, the title sits under it, chats from other Pages run down the side ───────────── */

type Msg = { from: 'them' | 'us'; text: string } | { slip: string; text: string; meta: [string, string] };
type Chat = { name: string; page: string; preview: string; time: string; thread: Msg[] };

const chats: Chat[] = [
  { name: 'Olivia M.', page: 'Northwind Downtown', preview: 'Has my order shipped yet?', time: '2m', thread: [
    { from: 'them', text: 'Hi, has my order #10482 shipped yet?' },
    { from: 'us', text: 'Not yet. We’ll message you here when it ships.' },
    { slip: 'shipping_update', text: 'Good news Olivia: order #10482 has shipped and should arrive by Friday.', meta: ['Order #10482', 'Sent 10:42'] },
  ] },
  { name: 'Liam J.', page: 'Northwind Roastery', preview: 'Can I move my pickup to 5 pm?', time: '9m', thread: [
    { from: 'them', text: 'Can I move my pickup to 5 pm?' },
    { from: 'us', text: 'Done. Your order will be ready at the counter at 5.' },
    { from: 'them', text: 'Perfect, thanks' },
  ] },
  { name: 'Aisha R.', page: 'Northwind Downtown', preview: 'Do you still have the Ethiopia beans?', time: '14m', thread: [
    { from: 'them', text: 'Do you still have the Ethiopia beans?' },
    { from: 'us', text: 'Yes, a few bags left. Want us to hold one for you?' },
  ] },
  { name: 'Noah W.', page: 'Northwind Airport', preview: 'Got it, thank you', time: '1h', thread: [
    { slip: 'payment_received', text: 'Hi Noah, we received your payment of $45.00 for invoice INV-2093. Thank you.', meta: ['INV-2093', 'Sent 09:15'] },
    { from: 'them', text: 'Got it, thank you' },
  ] },
  { name: 'Mei T.', page: 'Northwind Roastery', preview: 'Booking for 6 on Saturday', time: '2h', thread: [
    { from: 'them', text: 'Booking for 6 on Saturday, around 11?' },
    { slip: 'booking_confirmed', text: 'Your reservation for 6 guests on Saturday is confirmed, Mei. See you soon.', meta: ['Saturday 11:00', 'Sent 08:02'] },
  ] },
];

function Opening() {
  const [sel, setSel] = useState(0);
  const panelId = useId();
  const c = chats[sel];
  return (
    <section className={`${wrap} grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 pb-20 pt-8 sm:pt-10 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] lg:gap-y-10 lg:pb-24`}>
      {/* Thread: the lead story */}
      <div className="rise order-3 lg:order-none" id={panelId} aria-live="polite">
        <div className="overflow-hidden rounded-2xl border border-hair bg-paper-card shadow-[0_1px_2px_rgb(31_27_22/0.04),0_24px_48px_-28px_rgb(31_27_22/0.22)]">
          <div className="flex h-12 items-center justify-between gap-4 border-b border-hair px-5 text-[13px]">
            <span><span className="font-medium">{c.name}</span> <span className="text-ink-3">via {c.page}</span></span>
            <span className="hidden text-ink-3 sm:inline">Northwind Coffee Co. · 3 Pages</span>
          </div>
          <div key={sel} className="flex min-h-[18rem] flex-col justify-end gap-3 bg-paper p-5 text-sm leading-6 sm:min-h-[20rem] sm:p-6">
            {c.thread.map((m, i) => 'slip' in m ? (
              <div key={i} className="thread-in mt-1 max-w-md self-end" style={{ animationDelay: `${i * 60}ms` }}>
                <Slip name={m.slip} meta={m.meta}>{m.text}</Slip>
              </div>
            ) : (
              <div key={i} style={{ animationDelay: `${i * 60}ms` }}
                className={`thread-in max-w-[78%] rounded-2xl px-4 py-2 ${m.from === 'them' ? 'self-start rounded-bl-[4px] bg-paper-raised' : 'self-end rounded-br-[4px] bg-accent text-white dark:text-paper'}`}>
                {m.text}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Other conversations, from other Pages */}
      <div className="order-4 lg:order-none lg:row-span-2 lg:flex lg:flex-col lg:justify-between lg:gap-10">
        <div>
          <p className="text-sm text-ink-3">Waiting in the shared inbox</p>
          <ul className="-mx-6 mt-3 flex snap-x scroll-px-6 gap-2 overflow-x-auto px-6 pb-2 lg:mx-0 lg:block lg:space-y-1 lg:overflow-visible lg:px-0 lg:pb-0">
            {chats.map((ch, i) => (
              <li key={ch.name} className="w-56 shrink-0 snap-start lg:w-auto">
                <button type="button" onClick={() => setSel(i)} aria-controls={panelId} aria-pressed={i === sel}
                  className={`w-full rounded-lg border px-3 py-2.5 text-left transition-colors duration-150 ${focus} ${i === sel ? 'border-hair bg-paper-card' : 'border-transparent hover:bg-paper-raised/60'}`}>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-medium">{ch.name}</span>
                    <span className="font-mono text-[11px] tabular-nums text-ink-3">{ch.time}</span>
                  </span>
                  <span className="block truncate text-[13px] leading-5 text-ink-2">{ch.preview}</span>
                  <span className="block truncate text-xs leading-5 text-ink-3">{ch.page}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="hidden lg:block">
          <OpeningCopy />
        </div>
      </div>

      <h1 className="rise order-1 max-w-[15ch] text-[40px] font-medium leading-[1.04] tracking-[-0.03em] text-balance sm:text-[56px] lg:order-none lg:max-w-none lg:self-start lg:text-[60px]">
        Every Facebook Page. Every Messenger chat. One inbox.
      </h1>
      <div className="order-2 lg:hidden"><OpeningCopy /></div>
    </section>
  );
}

function OpeningCopy() {
  return (
    <>
      <p className="max-w-[34rem] text-base leading-7 text-ink-2">
        Page Hero puts Messenger chats from all your Facebook Pages in one shared inbox. Your team replies there, and you can send order, booking and payment updates to people who have already messaged your Pages.
      </p>
      <div className="mt-6 flex flex-wrap gap-3"><CTA /></div>
      <p className="mt-3 text-sm text-ink-3">7 days free with 1,000 messages. No card needed.</p>
    </>
  );
}

/* ───────────── Templates: pick one, see it as the customer will ───────────── */

function Templates({ list }: { list: { name: string; topic: string; body: string }[] }) {
  const [sel, setSel] = useState(0);
  const t = list[sel];
  return (
    <section className="border-t border-hair bg-paper-card">
      <div className={`${wrap} grid gap-12 py-24 lg:grid-cols-[5fr_7fr] lg:gap-16`}>
        <div>
          <h2 className={h2}>Order, booking and payment updates</h2>
          <p className={lead}>Utility templates cover confirmations, reminders and status changes. Start from a pre-approved template or write your own, then send it to people who have messaged your Pages.</p>
        </div>
        <div>
          <div className="min-h-[13rem] rounded-2xl bg-paper p-5 sm:p-8">
            <p className="text-xs text-ink-3">Northwind Downtown · {t?.topic ?? 'Utility'}</p>
            <div key={t?.name} className="thread-in mt-4">
              {t && <Slip big name={t.name}>{t.body}</Slip>}
            </div>
          </div>
          <div role="group" aria-label="Choose a template" className="mt-5 flex flex-wrap gap-2">
            {list.map((x, i) => (
              <button key={x.name} type="button" onClick={() => setSel(i)} aria-pressed={i === sel}
                className={`h-8 rounded-md border px-2.5 font-mono text-xs transition-colors duration-150 ${focus} ${i === sel ? 'border-ink/30 bg-paper text-ink' : 'border-hair text-ink-2 hover:bg-paper-raised hover:text-ink'}`}>
                {x.name}
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-ink-3">Samples from the template library. Names, orders and dates are examples.</p>
        </div>
      </div>
    </section>
  );
}

/* ───────────── Wording check: the scale change. Large type, a real working check. ───────────── */

const PROMO_SAMPLE = 'Flash sale this weekend only: 20% off every bag. Shop now!';
const UTILITY_SAMPLE = 'Hi Olivia, your order #10482 is ready for pickup at Northwind Downtown.';

function WordingCheck() {
  const [text, setText] = useState(PROMO_SAMPLE);
  const hits = detectPromotional(text);
  const empty = !text.trim();
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [text]);
  return (
    <section className="border-t border-hair">
      <div className={`${wrap} py-24 sm:py-32`}>
        <h2 className={`max-w-2xl ${h2}`}>Promotions stop before they reach Meta</h2>
        <p className={lead}>Page Hero only sends Utility messages. Every template and every campaign value goes through the same wording check. Edit the message to try it.</p>

        <label htmlFor={id} className="sr-only">Message to check</label>
        <textarea ref={box} id={id} value={text} onChange={(e) => setText(e.target.value)} rows={1} spellCheck={false}
          className={`mt-12 block w-full resize-none overflow-hidden border-y border-hair bg-transparent py-6 text-[28px] font-medium leading-[1.2] tracking-[-0.02em] outline-none transition-colors placeholder:text-ink-3 focus:border-ink/30 sm:text-[44px] lg:text-[56px]`}
          placeholder="Type a message" />

        <div className="mt-6 grid gap-6 md:grid-cols-[1fr_auto] md:items-start" aria-live="polite">
          {empty ? (
            <p className="text-ink-2">Type a message to check it.</p>
          ) : hits.length ? (
            <div className="flex gap-3">
              <X className="mt-1 h-5 w-5 shrink-0 text-ink" strokeWidth={2} />
              <div>
                <p className="font-medium">Blocked. This reads as marketing, not a transactional update.</p>
                <p className="mt-2 flex flex-wrap gap-2 text-sm text-ink-2">
                  Flagged:
                  {hits.map((h) => <span key={h} className="rounded-[4px] border border-hair bg-paper-card px-1.5 font-mono text-xs leading-5 text-ink">{h}</span>)}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex gap-3">
              <Check className="mt-1 h-5 w-5 shrink-0 text-accent" strokeWidth={2} />
              <div>
                <p className="font-medium">No promotional wording found.</p>
                <p className="mt-1 text-sm text-ink-2">Meta still reviews custom templates before you can send them.</p>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setText(UTILITY_SAMPLE)} className={`${btnSecondary} h-10 text-sm`}>Try an order update</button>
            <button type="button" onClick={() => setText(PROMO_SAMPLE)} className={`${btnSecondary} h-10 text-sm`}>Try a promotion</button>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ───────────── Campaigns: a run with its per-recipient results ───────────── */

const recipients: [string, string, string, string][] = [
  ['Olivia M.', 'Northwind Downtown', 'Sent', '10:42'],
  ['Liam J.', 'Northwind Roastery', 'Sent', '10:42'],
  ['Aisha R.', 'Northwind Downtown', 'Sent', '10:42'],
  ['Daniel K.', 'Northwind Airport', '(#551) This person isn’t available right now.', '10:43'],
  ['Mei T.', 'Northwind Roastery', 'Sent', '10:43'],
];

function Campaigns() {
  return (
    <section className="border-t border-hair bg-paper-card">
      <div className={`${wrap} grid gap-12 py-24 lg:grid-cols-[7fr_5fr] lg:gap-16`}>
        <figure className="order-2 lg:order-none">
          <div className="overflow-hidden rounded-2xl border border-hair bg-paper">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-hair px-5 py-4">
              <span><span className="font-medium">Shipped today</span> <span className="font-mono text-xs text-ink-3">shipping_update</span></span>
              <span className="text-[13px] text-ink-3">3 Pages · label “Ordered this week”</span>
            </div>
            <div className="px-5 py-4">
              <div className="flex items-baseline justify-between text-[13px]">
                <span className="text-ink-2">Sending at a steady pace</span>
                <span className="font-mono text-xs tabular-nums text-ink-2">1,240 of 3,000 sent</span>
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-paper-raised">
                <div className="h-full w-[41%] rounded-full bg-accent" />
              </div>
            </div>
            <table className="w-full border-t border-hair text-left text-[13px]">
              <thead className="text-xs text-ink-3">
                <tr><th className="px-5 py-2 font-medium">Recipient</th><th className="hidden px-3 py-2 font-medium sm:table-cell">Page</th><th className="px-3 py-2 font-medium">Result</th><th className="px-5 py-2 text-right font-medium">Time</th></tr>
              </thead>
              <tbody className="divide-y divide-hair border-t border-hair">
                {recipients.map(([n, p, r, t]) => (
                  <tr key={n} className={r === 'Sent' ? '' : 'bg-paper-raised/50'}>
                    <td className="whitespace-nowrap px-5 py-2.5 font-medium">{n}</td>
                    <td className="hidden whitespace-nowrap px-3 py-2.5 text-ink-2 sm:table-cell">{p}</td>
                    <td className={`px-3 py-2.5 ${r === 'Sent' ? 'text-ink-2' : 'text-ink'}`}>{r === 'Sent' ? r : <><span className="font-medium">Failed</span> <span className="text-ink-2">{r}</span></>}</td>
                    <td className="px-5 py-2.5 text-right font-mono text-xs tabular-nums text-ink-3">{t}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <figcaption className="mt-3 text-xs text-ink-3">Sample campaign. Failed sends show the reason Meta gave.</figcaption>
        </figure>
        <div className="order-1 lg:order-none">
          <h2 className={h2}>Send to several Pages at once</h2>
          <p className={lead}>Pick your Pages, choose who gets it by label, and send now or up to 3 days later. Messages go out at a steady pace on each Page, and you see the result for every person.</p>
          <ul className="mt-8 space-y-3 border-t border-hair pt-6">
            {['Include and exclude audiences by label', 'Schedule up to 3 days ahead', 'Results for each recipient, with Meta’s error reason', 'Optional admin approval before anything goes out'].map((i) => (
              <li key={i} className="flex gap-3 text-sm leading-6 text-ink-2"><Check className="mt-1 h-4 w-4 shrink-0 text-ink-3" strokeWidth={1.75} />{i}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ───────────── Team access: the same lead, seen by the owner and by an employee ───────────── */

function maskName(name: string) {
  let keep = Math.max(1, Math.ceil(name.replace(/\s/g, '').length * 0.25));
  return [...name].map((ch) => (/\s/.test(ch) ? ch : keep-- > 0 ? ch : '*')).join('');
}
const maskPhone = (p: string) => p.replace(/\d(?=\d{2})/g, '•');

function LeadCard({ masked }: { masked: boolean }) {
  const name = 'Olivia Martinez';
  const rows: [string, string][] = [
    ['Page', 'Northwind Downtown'],
    ['Phone', masked ? maskPhone('+14155550142') : '+14155550142'],
    ['Labels', 'Ordered this week, Pickup'],
  ];
  return (
    <div className="rounded-2xl border border-hair bg-paper-card p-6">
      <div className="flex items-center gap-3">
        <span aria-hidden className={`flex h-10 w-10 items-center justify-center rounded-full bg-paper-raised text-sm font-medium ${masked ? 'text-transparent blur-[3px]' : 'text-ink-2'}`}>OM</span>
        <span className="text-lg font-medium tracking-[-0.01em]">{masked ? maskName(name) : name}</span>
      </div>
      <dl className="mt-6 divide-y divide-hair border-t border-hair text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-ink-3">{k}</dt><dd className="font-mono text-[13px] tabular-nums text-ink-2">{v}</dd></div>
        ))}
      </dl>
    </div>
  );
}

function TeamView() {
  return (
    <section className="border-t border-hair">
      <div className={`${wrap} py-24`}>
        <div className="grid gap-6 lg:grid-cols-[5fr_7fr] lg:gap-16">
          <h2 className={h2}>Your team sees only what you allow</h2>
          <p className="max-w-xl text-base leading-7 text-ink-2 lg:pt-2">Choose which Pages and leads each employee can open. You can also hide customer names, photos, phone numbers and Page details. These rules are enforced on our servers, not just hidden on the screen.</p>
        </div>
        <div className="mt-14 grid gap-x-6 gap-y-10 md:grid-cols-2">
          <figure>
            <LeadCard masked={false} />
            <figcaption className="mt-3 text-sm text-ink-2">What you see as the owner</figcaption>
          </figure>
          <figure>
            <LeadCard masked />
            <figcaption className="mt-3 text-sm text-ink-2">What an employee sees with masking on</figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}

/* ───────────── Features: an index, not a grid of cards ───────────── */

function Features() {
  const rows: [string, string][] = [
    ['Shared inbox', 'All Pages in one list. Filter by Page or unread, search by name or Messenger ID, get browser alerts and live updates.'],
    ['Saved replies', 'Answer common questions in one click. Human-agent replies keep working after the 24-hour window closes.'],
    ['Leads and labels', 'Everyone who messages your Pages becomes a lead you can label, add private notes to and target in a campaign.'],
    ['Bulk campaigns', 'Pick Pages, target by label, choose an approved template and send now or later.'],
    ['Team access', 'Invite employees, choose which Pages and leads they see, and mask customer details.'],
  ];
  return (
    <section id="features" className="scroll-mt-16 border-t border-hair bg-paper-card">
      <div className={`${wrap} py-24`}>
        <h2 className={`max-w-xl ${h2}`}>What your team gets</h2>
        <dl className="mt-12 border-t border-hair">
          {rows.map(([t, b]) => (
            <div key={t} className="grid gap-2 border-b border-hair py-6 md:grid-cols-[5fr_7fr] md:gap-16">
              <dt className="text-xl font-medium tracking-[-0.01em]">{t}</dt>
              <dd className="max-w-xl text-base leading-7 text-ink-2">{b}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/* ───────────── Steps ───────────── */

function Steps() {
  return (
    <section id="how" className="scroll-mt-16 border-t border-hair">
      <div className={`${wrap} py-24`}>
        <h2 className={h2}>Get started in four steps</h2>
        <ol className="mt-12 grid gap-8 md:grid-cols-4 md:gap-0">
          {[['Create your workspace', 'Sign up with email. Your 7-day trial starts right away.'],
            ['Connect your Pages', 'Sign in with Facebook and choose the Pages to manage.'],
            ['Pick your templates', 'Copy a pre-approved Utility template or submit your own.'],
            ['Send and reply', 'Run a campaign, then handle replies from the shared inbox.']].map(([t, b], i) => (
            <li key={t} className="border-t border-hair pt-6 md:pr-8">
              <span className="font-mono text-xs tabular-nums text-ink-3">Step {i + 1}</span>
              <p className="mt-3 font-medium">{t}</p>
              <p className="mt-2 text-sm leading-6 text-ink-2">{b}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ───────────── Pricing ───────────── */

function Pricing({ plans }: { plans: any[] }) {
  return (
    <section id="pricing" className="scroll-mt-16 border-t border-hair bg-paper-card">
      <div className={`${wrap} py-24`}>
        <div className="grid gap-6 lg:grid-cols-[5fr_7fr] lg:gap-16">
          <h2 className={h2}>Monthly pricing</h2>
          <p className="max-w-xl text-base leading-7 text-ink-2 lg:pt-2">Every plan includes unlimited Pages, the shared inbox and Utility campaigns. Your whole team shares one monthly message quota. Pay by bank transfer or USDT (TRC20).</p>
        </div>
        <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {plans.map((p, i) => {
            const hot = i === 2;
            return (
              <div key={p.key} className={`flex flex-col rounded-2xl border bg-paper p-6 ${hot ? 'border-accent' : 'border-hair'}`}>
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
        <p className="mt-8 text-sm text-ink-2">Every plan starts with 7 days free. Need more messages or seats? <a href="mailto:support@pagehero.example" className="font-medium text-accent underline decoration-accent/30 underline-offset-4 transition-colors hover:decoration-accent">Ask about a custom plan</a></p>
      </div>
    </section>
  );
}

/* ───────────── FAQ ───────────── */

function Faq() {
  return (
    <section id="faq" className="scroll-mt-16 border-t border-hair">
      <div className={`${wrap} grid gap-12 py-24 lg:grid-cols-[5fr_7fr] lg:gap-16`}>
        <h2 className={h2}>Common questions</h2>
        <div className="divide-y divide-hair border-y border-hair">
          {[['Can I send promotions?', 'No. Page Hero only sends Utility (transactional) templates: order, booking, payment and account updates. Promotional content is blocked before it reaches Meta, which protects your Pages.'],
            ['Who can receive messages?', 'Only people who have already messaged your Page on Messenger. We never send SMS, email or other channels.'],
            ['Is my data safe with my team?', 'You decide which Pages and leads each employee sees, and can mask customer names, photos and Page details. These rules are enforced on our servers, not just hidden on the screen.'],
            ['What happens to my Facebook connection?', 'We store your Page token encrypted. It can stop working if you change your Facebook password, remove the app, or Meta takes action on the Page. If that happens, reconnect the Page from the Pages screen.']].map(([q, a]) => (
            <details key={q} className="group">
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
  );
}

/* ───────────── Closing: the trial, with its terms ───────────── */

function Closing() {
  return (
    <section className={`${wrap} pb-24`}>
      <div className="grid items-end gap-10 rounded-2xl bg-ink p-8 text-paper md:grid-cols-[7fr_5fr] md:p-12">
        <div>
          <h2 className={h2}>Try every feature free for 7 days</h2>
          <p className="mt-4 max-w-md leading-7 text-paper/70">Connect your Pages, invite one employee and send your first Utility campaign before you pay. No card needed.</p>
          <Link to="/auth?tab=signup" className={`mt-8 inline-flex h-12 items-center gap-2 rounded-lg bg-paper px-5 font-medium text-ink transition-colors hover:bg-paper-raised ${focus}`}>
            Create your workspace <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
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
  );
}

