import { useEffect, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Button, ErrorNote, Modal, SlideTabs } from '../../components/ui';
import { MessageEditor } from '../../components/MessageEditor';
import { fillTags, toMeta } from '../../lib/format';

/** The server's limits. */
const MAX_BODY = 1024;
const MAX_MESSAGES = 4;
const LETTERS = 'ABCD';

export interface Draft { title: string; texts: string[] }
const EMPTY: Draft = { title: '', texts: [''] };

/** What was typed stays in this browser tab until it is sent, so closing the panel loses nothing. */
const KEPT = 'ph.new-template';
const kept = (): Draft => { try { return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(KEPT) ?? '{}') }; } catch { return EMPTY; } };
const keep = (d: Draft | null) => { try { if (d) sessionStorage.setItem(KEPT, JSON.stringify(d)); else sessionStorage.removeItem(KEPT); } catch { /* private window: it just isn't kept */ } };

/** The checks speak of placeholders; the person writing only sees name tags. */
const PLAIN: Record<string, string> = {
  braces: 'Take out the { and } signs.',
  leading: 'Start with a word, such as “Hi”. Meta does not allow a tag first.',
  trailing: 'Add a few words after the last tag. Meta does not allow a tag at the end.',
  density: 'Write a bit more around the tags. Meta wants more text than tags.',
  length: `Make it shorter. Meta allows ${MAX_BODY} characters.`,
};

function Step({ n, title, sub, children }: { n: number; title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="flex gap-3">
      <span className="mt-px grid h-6 w-6 shrink-0 place-items-center rounded-full bg-stone-100 text-xs font-semibold dark:bg-stone-800">{n}</span>
      <div className="min-w-0 flex-1"><h3 className="text-sm font-semibold leading-6">{title}</h3>{sub && <p className="muted text-xs leading-5">{sub}</p>}<div className="mt-2.5">{children}</div></div>
    </section>
  );
}

export function NewTemplate({ open, copy, onClose, onSent }: { open: boolean; copy?: Draft | null; onClose: () => void; onSent: () => void }) {
  return <Modal open={open} onClose={onClose} title="New template" wide><Panel copy={copy} onSent={onSent} /></Modal>;
}

function Panel({ copy, onSent }: { copy?: Draft | null; onSent: () => void }) {
  const { can } = useAuth();
  const [d, setD] = useState<Draft>(() => copy ?? kept());
  const [at, setAt] = useState(0);
  const [found, setFound] = useState<{ of: string; issues: { code: string; message: string }[]; at: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const people = useApi<{ items: any[] }>(can('view_leads') || can('view_inbox') ? '/api/leads?limit=20' : null);
  const customers = (people.data?.items ?? []).filter((l) => l.name);
  const [who, setWho] = useState('');
  const customer = customers.find((l) => l.id === who) ?? customers[0];

  const change = (next: Draft) => { setD(next); setErr(null); if (!copy) keep(next); };
  const text = d.texts[at];
  const many = d.texts.length > 1;
  // A copied template may carry details that are typed when sending. Compared messages can only use names.
  const comparable = !d.texts.some((t) => t.includes('{='));

  const key = JSON.stringify(d.texts);
  useEffect(() => {
    let stale = false;
    const t = setTimeout(async () => {
      try {
        const all = await Promise.all(d.texts.map((x) => api.post('/api/templates/validate', { name: 'x', ...toMeta(x) })));
        const bad = all.findIndex((r) => r.issues.length);
        if (!stale) setFound({ of: key, issues: bad < 0 ? [] : all[bad].issues, at: Math.max(bad, 0) });
      } catch { if (!stale) setFound({ of: key, issues: [], at: 0 }); /* the server checks again when it is sent */ }
    }, 300);
    return () => { stale = true; clearTimeout(t); };
  }, [key]);

  const empty = d.texts.findIndex((t) => !t.trim());
  const todo = !d.title.trim() && empty >= 0 && !many ? 'Name your template and write your message.'
    : empty >= 0 ? (many ? `Write message ${LETTERS[empty]} to continue.` : 'Write your message to continue.')
      : !d.title.trim() ? 'Name your template to continue.' : null;
  const problems = found?.of === key && empty < 0 ? found.issues : [];
  const send = async () => {
    setErr(null); setBusy(true);
    try {
      await api.post('/api/templates', { title: d.title.trim(), messages: d.texts.map(toMeta), submit: true });
      if (!copy) keep(null);
      onSent();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const addMessage = () => { change({ ...d, texts: [...d.texts, ''] }); setAt(d.texts.length); };

  return (
    <div>
      <div className="grid gap-7 md:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-6">
          <Step n={1} title="Name your template" sub="Only your team sees this.">
            <input className="input" aria-label="Template name" maxLength={100} placeholder="For example: Order ready" value={d.title} onChange={(e) => change({ ...d, title: e.target.value })} />
          </Step>
          <Step n={2} title="Write your message" sub={many ? (d.texts.length === 2 ? 'Half your customers get A, half get B.' : 'Your customers are split evenly between them.') : undefined}>
            {many && (
              <div className="mb-2.5 flex flex-wrap items-center gap-2">
                <SlideTabs label="Message" value={String(at)} onChange={(v) => setAt(Number(v))} items={d.texts.map((_, i) => ({ value: String(i), label: d.texts.length > 2 ? LETTERS[i] : `Message ${LETTERS[i]}` }))} />
                {d.texts.length < MAX_MESSAGES && <Button size="sm" variant="ghost" onClick={addMessage}><Plus className="h-3.5 w-3.5" />Add</Button>}
                <button type="button" title={`Remove message ${LETTERS[at]}`} aria-label={`Remove message ${LETTERS[at]}`} onClick={() => { change({ ...d, texts: d.texts.filter((_, i) => i !== at) }); setAt(Math.max(0, at - 1)); }}
                  className="ml-auto grid h-8 w-8 place-items-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-rose-600 dark:hover:bg-stone-800"><X className="h-4 w-4" /></button>
              </div>
            )}
            <MessageEditor key={`${at}/${d.texts.length}`} label={many ? `Message ${LETTERS[at]}` : 'Message'} placeholder="Hi, your order is ready to collect…" maxLength={MAX_BODY} value={text}
              onChange={(v) => change({ ...d, texts: d.texts.map((t, i) => (i === at ? v : t)) })} />
            <p className="muted mt-2 text-xs">Names fill in from each customer’s Facebook profile.</p>
            {!many && comparable && <button type="button" onClick={addMessage} className="mt-3 flex items-center gap-1.5 text-xs font-medium text-brand-700 hover:underline dark:text-brand-300"><Plus className="h-3.5 w-3.5" />Try a second message and compare replies</button>}
          </Step>
        </div>
        <aside className="rounded-2xl bg-stone-50 p-4 md:self-start dark:bg-stone-950/60">
          <p className="text-sm font-semibold">What your customer sees</p>
          <div className="mt-4 flex items-end gap-2">
            <Avatar name={customer?.page_name ?? 'Your Page'} src={customer?.page_picture_url} size={26} />
            <div className="min-w-0 flex-1 whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-stone-200 px-3.5 py-2.5 text-sm leading-relaxed dark:bg-stone-800">
              {text.trim() ? fillTags(text.trim(), customer?.name ?? 'Alex Khan').replace(/\{=([^{}]*)\}/g, '$1') : <span className="muted">Your message will show here.</span>}
            </div>
          </div>
          {text.trim() && (customers.length > 0 ? (
            <label className="muted mt-4 flex items-center gap-1 text-xs">Shown for
              <span className="relative min-w-0 text-stone-900 dark:text-stone-100">
                <select value={customer.id} onChange={(e) => setWho(e.target.value)} className="w-full cursor-pointer appearance-none truncate rounded bg-transparent pr-5 font-medium focus-visible:outline-2 focus-visible:outline-brand-600">
                  {customers.map((l) => <option key={l.id} value={l.id} className="text-stone-900">{l.name}</option>)}
                </select>
                <ChevronDown aria-hidden className="pointer-events-none absolute right-0 top-1/2 h-3.5 w-3.5 -translate-y-1/2" />
              </span>
            </label>
          ) : <p className="muted mt-4 text-xs">Shown for a sample customer.</p>)}
        </aside>
      </div>
      <div className="mt-6 space-y-3 border-t border-stone-200 pt-4 dark:border-stone-700">
        <ErrorNote error={err} />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div aria-live="polite">
            {todo && !problems.length ? <p className="muted text-sm">{todo}</p>
              : problems.length ? <ul className="space-y-1 text-sm text-rose-600 dark:text-rose-400">{problems.map((i) => <li key={i.code}>{many && `Message ${LETTERS[found!.at]}: `}{PLAIN[i.code] ?? i.message}</li>)}</ul>
                : found?.of !== key ? <p className="muted text-sm">Checking your message…</p>
                : <><p className="flex items-center gap-1.5 text-sm font-medium"><Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />No problems found</p><p className="muted mt-0.5 text-xs">Meta approves it first. Then you pick a Page and start a campaign.</p></>}
          </div>
          <div className="flex shrink-0 justify-end"><Button onClick={send} loading={busy} disabled={!!todo || found?.of !== key || problems.length > 0}>Send for approval</Button></div>
        </div>
      </div>
    </div>
  );
}
