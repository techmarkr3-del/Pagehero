import { Link } from 'react-router-dom';
import { ArrowRight, Check, CheckCircle2, Contact, Gauge, Inbox, Megaphone, ShieldCheck, Tags, Users, Zap } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { fmt, money } from '../../lib/format';

const CTA = ({ children = 'Start your free trial' }: { children?: string }) => (
  <Link to="/auth?tab=signup" className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-6 py-3 font-semibold text-white shadow-lg shadow-brand-600/25 hover:bg-brand-700">
    {children} <ArrowRight className="h-4 w-4" />
  </Link>
);

export function Home() {
  const plans = useApi<any[]>('/api/public/plans');
  const showcase = useApi<any[]>('/api/public/templates');
  return (
    <main>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_70%_0%,rgba(99,102,241,0.18),transparent)]" />
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 lg:grid-cols-2 lg:py-28">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-200">
              <Zap className="h-3.5 w-3.5" /> Built on Meta-approved Utility templates
            </span>
            <h1 className="mt-5 text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">Every Page. Every conversation. <span className="text-brand-600">One calm inbox.</span></h1>
            <p className="muted mt-5 max-w-lg text-lg">Page Hero gathers Messenger chats from all your Facebook Pages, helps your team answer faster, and sends order, booking and account updates to the right customers — without risking your Pages.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <CTA />
              <a href="#how" className="inline-flex items-center rounded-xl border border-slate-300 px-6 py-3 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-900">See how it works</a>
            </div>
            <p className="muted mt-4 text-sm">7-day trial · No card needed · Cancel any time</p>
          </div>
          <HeroMock />
        </div>
      </section>

      {/* Stat strip */}
      <section className="border-y border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-5 py-8 text-center md:grid-cols-4">
          {[['Unlimited', 'Facebook Pages per workspace'], ['Paced', 'bulk sending that respects limits'], ['7 days', 'free trial, full features'], ['1 inbox', 'for your whole team']].map(([a, b]) => (
            <div key={b}><p className="text-2xl font-extrabold text-brand-600">{a}</p><p className="muted text-sm">{b}</p></div>
          ))}
        </div>
      </section>

      {/* Utility showcase */}
      <section className="mx-auto max-w-6xl px-5 py-20">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-600">Utility messages</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight">Updates customers actually want to get</h2>
          <p className="muted mt-3">Utility templates are for transactional moments — confirmations, reminders and status changes. Start from a pre-approved template or write your own; we check it before it ever reaches Meta.</p>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(showcase.data ?? []).map((t, i) => (
            <div key={t.name} className="card p-5">
              <div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-xs font-bold text-white">{i + 1}</span><p className="font-semibold">{t.topic}</p></div>
              <p className="muted mt-3 text-sm leading-relaxed">{t.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="features" className="bg-slate-50 py-20 dark:bg-slate-900">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-center text-3xl font-bold tracking-tight">Everything your Messenger team needs</h2>
          <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {[
              [Inbox, 'Shared inbox', 'All Pages in one list with filters, unread view, canned replies and live updates.'],
              [Megaphone, 'Bulk campaigns', 'Pick Pages, target by label, choose an approved template and send — now or later.'],
              [Contact, 'Leads & labels', 'Every Messenger contact becomes a lead you can tag, note and segment.'],
              [Users, 'Teams with guardrails', 'Invite employees, choose which Pages and leads they see, and mask private details.'],
            ].map(([Icon, title, body]: any) => (
              <div key={title} className="card p-6">
                <Icon className="h-6 w-6 text-brand-600" />
                <p className="mt-4 font-semibold">{title}</p>
                <p className="muted mt-2 text-sm">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-6xl px-5 py-20">
        <h2 className="text-center text-3xl font-bold tracking-tight">Up and running in four steps</h2>
        <ol className="mt-12 grid gap-6 md:grid-cols-4">
          {[['Create your workspace', 'Sign up with email. Your 7-day trial starts right away.'],
            ['Connect your Pages', 'Sign in with Facebook and choose the Pages to manage.'],
            ['Pick your templates', 'Clone a pre-approved Utility template or submit your own.'],
            ['Send & reply', 'Run a campaign, then handle replies from the shared inbox.']].map(([t, b], i) => (
            <li key={t} className="relative">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-600 font-bold text-white">{i + 1}</span>
              <p className="mt-4 font-semibold">{t}</p><p className="muted mt-1 text-sm">{b}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Deep dives */}
      <section className="bg-slate-50 py-20 dark:bg-slate-900">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 md:grid-cols-2">
          {[
            ['Campaigns that scale safely', Gauge, ['Target several Pages in one send', 'Include and exclude audiences by label', 'Schedule up to 3 days ahead', 'Steady pacing to stay within Meta limits', 'Per-recipient results with the real error reason', 'Optional admin approval before anything goes out']],
            ['An inbox built for teams', ShieldCheck, ['Live new-message alerts in the browser', 'Search by name or PSID, filter by Page or unread', 'Labels and private notes on every lead', 'Saved replies for common questions', 'Human-agent replies after the 24-hour window', 'Per-employee Page access and name masking']],
          ].map(([title, Icon, items]: any) => (
            <div key={title} className="card p-8">
              <Icon className="h-7 w-7 text-brand-600" />
              <h3 className="mt-4 text-xl font-bold">{title}</h3>
              <ul className="mt-5 space-y-3">{items.map((i: string) => <li key={i} className="flex gap-3 text-sm"><CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />{i}</li>)}</ul>
            </div>
          ))}
        </div>
      </section>

      {/* Trial banner */}
      <section className="mx-auto max-w-6xl px-5 py-20">
        <div className="rounded-3xl bg-gradient-to-br from-brand-600 to-brand-900 p-10 text-white md:p-14">
          <div className="grid items-center gap-8 md:grid-cols-2">
            <div>
              <h2 className="text-3xl font-bold">Try every feature free for 7 days</h2>
              <p className="mt-3 text-brand-100">Connect your Pages, invite a teammate and send your first Utility campaign before you pay anything.</p>
              <Link to="/auth?tab=signup" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 font-semibold text-brand-700 hover:bg-brand-50">Start free trial <ArrowRight className="h-4 w-4" /></Link>
            </div>
            <div className="grid grid-cols-3 gap-4 text-center">
              {[['1,000', 'trial messages'], ['1', 'team seat'], ['∞', 'Pages']].map(([a, b]) => <div key={b} className="rounded-2xl bg-white/10 p-4"><p className="text-2xl font-extrabold">{a}</p><p className="text-xs text-brand-100">{b}</p></div>)}
            </div>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="bg-slate-50 py-20 dark:bg-slate-900">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-center text-3xl font-bold tracking-tight">Simple monthly pricing</h2>
          <p className="muted mx-auto mt-3 max-w-xl text-center">Every plan includes unlimited Pages, the shared inbox and Utility campaigns. Message volume is shared by your whole team.</p>
          <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {(plans.data ?? []).map((p, i) => (
              <div key={p.key} className={`card flex flex-col p-6 ${i === 2 ? 'ring-2 ring-brand-600' : ''}`}>
                {i === 2 && <span className="mb-2 self-start rounded-full bg-brand-600 px-2 py-0.5 text-xs font-semibold text-white">Most popular</span>}
                <p className="font-semibold">{p.name}</p>
                <p className="mt-2"><span className="text-4xl font-extrabold">{money(p.price_usd)}</span><span className="muted">/mo</span></p>
                <p className="muted mt-1 text-sm">{fmt(p.monthly_message_quota)} messages · {p.employee_seat_limit} seat{p.employee_seat_limit === 1 ? '' : 's'}</p>
                <ul className="mt-5 flex-1 space-y-2.5">{(p.features ?? []).map((f: string) => <li key={f} className="flex gap-2 text-sm"><Check className="h-4 w-4 shrink-0 text-brand-600" />{f}</li>)}</ul>
                <Link to="/auth?tab=signup" className={`mt-6 rounded-lg px-4 py-2.5 text-center text-sm font-semibold ${i === 2 ? 'bg-brand-600 text-white hover:bg-brand-700' : 'border border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'}`}>Get started</Link>
              </div>
            ))}
          </div>
          <p className="muted mt-6 text-center text-sm">Need more volume or seats? <a href="mailto:support@pagehero.example" className="font-medium text-brand-600">Ask about a custom plan.</a> Payments by bank transfer or USDT (TRC20).</p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-3xl px-5 py-20">
        <h2 className="text-center text-3xl font-bold tracking-tight">Questions, answered</h2>
        <div className="mt-10 space-y-4">
          {[['Can I send promotions?', 'No. Page Hero only sends Utility (transactional) templates — order, booking, payment and account updates. Promotional content is blocked before it reaches Meta, which protects your Pages.'],
            ['Who can receive messages?', 'Only people who have already messaged your Page on Messenger. We never send SMS, email or other channels.'],
            ['Is my data safe with my team?', 'You decide which Pages and leads each employee sees, and can mask customer names, photos and Page details. These rules are enforced on our servers, not just hidden in the screen.'],
            ['What happens to my Facebook connection?', 'We store a revocable Page token, encrypted. It can stop working if you change your Facebook password or remove the app — you can reconnect in one click.']].map(([q, a]) => (
            <details key={q} className="card group p-5"><summary className="cursor-pointer list-none font-semibold">{q}</summary><p className="muted mt-3 text-sm">{a}</p></details>
          ))}
        </div>
      </section>

      <section className="border-t border-slate-200 py-20 text-center dark:border-slate-800">
        <h2 className="text-3xl font-bold tracking-tight">Give every customer a fast, clear answer</h2>
        <div className="mt-6"><CTA>Create your workspace</CTA></div>
      </section>
    </main>
  );
}

function HeroMock() {
  return (
    <div className="card relative overflow-hidden p-0 shadow-2xl shadow-brand-900/10">
      <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <span className="h-2.5 w-2.5 rounded-full bg-rose-400" /><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
        <span className="muted ml-3 text-xs">Inbox · Northwind Coffee Co.</span>
      </div>
      <div className="grid grid-cols-5">
        <div className="col-span-2 space-y-1 border-r border-slate-200 p-3 dark:border-slate-800">
          {['Olivia M.', 'Liam J.', 'Aisha R.', 'Noah W.'].map((n, i) => (
            <div key={n} className={`rounded-lg p-2 text-xs ${i === 0 ? 'bg-brand-50 dark:bg-brand-500/10' : ''}`}><p className="font-semibold">{n}</p><p className="muted truncate">Is my order ready?</p></div>
          ))}
        </div>
        <div className="col-span-3 space-y-3 p-4 text-sm">
          <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-slate-100 px-3 py-2 dark:bg-slate-800">Hi! Is my order ready for pickup?</div>
          <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-brand-600 px-3 py-2 text-white">It is! Order #10482 is waiting at the counter.</div>
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <p className="flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300"><Tags className="h-3.5 w-3.5" /> Utility · shipping_update · approved</p>
            <p className="mt-1">Good news Olivia: order #10482 has shipped and should arrive by Friday.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
