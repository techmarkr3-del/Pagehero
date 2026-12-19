import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerDownLeft, Search } from 'lucide-react';
import { api } from '../lib/api';
import { Avatar, StatusBadge } from './ui';
import { useAuth } from '../lib/auth';

type Row = { key: string; to: string; node: React.ReactNode };

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [term, setTerm] = useState('');
  const [res, setRes] = useState<any>(null);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  const { can, isAdmin } = useAuth();
  useEffect(() => {
    if (term.trim().length < 2) { setRes(null); return; }
    const t = setTimeout(() => api.get(`/api/search?q=${encodeURIComponent(term)}`).then(setRes).catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [term]);
  useEffect(() => { if (!open) { setTerm(''); setRes(null); } }, [open]);
  useEffect(() => { setActive(0); }, [term, res]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' }); }, [active]);
  if (!open) return null;
  const go = (to: string) => { nav(to); onClose(); };
  // Only offer screens this person can open.
  const pagesNav = ([['Dashboard', '/dashboard', can('view_dashboard')], ['Inbox', '/inbox', can('view_inbox')], ['Campaigns', '/campaigns', can('create_campaigns') || can('view_campaign_results')],
    ['New campaign', '/campaigns/new', can('create_campaigns')], ['Library', '/library', true], ['Leads', '/leads', can('view_leads')], ['Billing', '/billing', isAdmin]] as [string, string, boolean][])
    .filter(([, , ok]) => ok);

  const rows: Row[] = !res
    ? pagesNav.filter(([l]) => l.toLowerCase().includes(term.toLowerCase())).map(([l, to]) => ({ key: to, to, node: <><span className="muted">Go to</span> {l}</> }))
    : [
      ...res.leads.map((l: any) => ({ key: `l${l.id}`, to: `/inbox?lead=${l.id}`, node: <><Avatar name={l.name} src={l.profile_pic_url} size={24} /> {l.name} <span className="muted ml-auto font-mono text-xs">{l.psid}</span></> })),
      ...res.templates.map((t: any) => ({ key: `t${t.id}`, to: '/library', node: <><span className="muted">Template</span> <span className="font-mono">{t.name}</span> <span className="ml-auto"><StatusBadge status={t.meta_status} /></span></> })),
      ...res.campaigns.map((c: any) => ({ key: `c${c.id}`, to: `/campaigns/${c.id}`, node: <><span className="muted">Campaign</span> {c.name} <span className="ml-auto"><StatusBadge status={c.status} /></span></> })),
    ];

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(rows.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter' && rows[active]) { e.preventDefault(); go(rows[active].to); }
  };

  return (
    <div className="fade-in fixed inset-0 z-50 flex items-start justify-center bg-stone-950/50 p-4 pt-[12vh]" onMouseDown={onClose}>
      <div className="card pop-in w-full max-w-xl overflow-hidden shadow-lg" role="dialog" aria-modal="true" aria-label="Search" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-stone-200 px-4 dark:border-stone-800">
          <Search className="h-4 w-4 text-stone-400" />
          <input autoFocus value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={onKey} aria-label="Search"
            placeholder="Name, PSID, template or campaign" className="h-12 flex-1 bg-transparent text-sm outline-none" />
          <kbd className="flex h-5 items-center rounded border border-b-2 border-stone-200 px-1.5 font-mono text-[11px] text-stone-500 dark:border-stone-600">Esc</kbd>
        </div>
        <div ref={list} className="max-h-96 overflow-y-auto p-2 text-sm" role="listbox">
          {rows.map((r, i) => (
            <button key={r.key} data-i={i} role="option" aria-selected={i === active} onMouseMove={() => setActive(i)} onClick={() => go(r.to)}
              className={`flex h-10 w-full items-center gap-2 rounded-lg px-3 text-left ${i === active ? 'bg-stone-100 dark:bg-stone-800' : ''}`}>
              {r.node}{i === active && !res && <CornerDownLeft className="ml-auto h-3.5 w-3.5 text-stone-400" />}
            </button>
          ))}
          {res && !rows.length && <p className="muted p-3">Nothing matches “{term}”</p>}
        </div>
      </div>
    </div>
  );
}
