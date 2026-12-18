import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { api } from '../lib/api';
import { Avatar, StatusBadge } from './ui';

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [term, setTerm] = useState('');
  const [res, setRes] = useState<any>(null);
  const nav = useNavigate();
  useEffect(() => {
    if (term.trim().length < 2) { setRes(null); return; }
    const t = setTimeout(() => api.get(`/api/search?q=${encodeURIComponent(term)}`).then(setRes).catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [term]);
  useEffect(() => { if (!open) setTerm(''); }, [open]);
  if (!open) return null;
  const go = (to: string) => { nav(to); onClose(); };
  const pagesNav = [['Dashboard', '/dashboard'], ['Inbox', '/inbox'], ['Campaigns', '/campaigns'], ['New campaign', '/campaigns/new'], ['Library', '/library'], ['Leads', '/leads'], ['Billing', '/billing']];
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 p-4 pt-[12vh] backdrop-blur-sm" onMouseDown={onClose}>
      <div className="card w-full max-w-xl overflow-hidden" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 dark:border-slate-800">
          <Search className="h-4 w-4 text-slate-400" />
          <input autoFocus value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && onClose()}
            placeholder="Search by name, PSID, template or campaign…" className="h-12 flex-1 bg-transparent text-sm outline-none" />
        </div>
        <div className="max-h-96 overflow-y-auto p-2 text-sm">
          {!res && pagesNav.filter(([l]) => l.toLowerCase().includes(term.toLowerCase())).map(([l, to]) => (
            <button key={to} onClick={() => go(to)} className="block w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800">Go to {l}</button>
          ))}
          {res && <>
            {res.leads.map((l: any) => (
              <button key={l.id} onClick={() => go(`/inbox?lead=${l.id}`)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800">
                <Avatar name={l.name} src={l.profile_pic_url} size={24} /> {l.name} <span className="muted ml-auto text-xs">{l.psid}</span>
              </button>
            ))}
            {res.templates.map((t: any) => <button key={t.id} onClick={() => go('/library')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800">Template · {t.name} <span className="ml-auto"><StatusBadge status={t.meta_status} /></span></button>)}
            {res.campaigns.map((c: any) => <button key={c.id} onClick={() => go(`/campaigns/${c.id}`)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800">Campaign · {c.name} <span className="ml-auto"><StatusBadge status={c.status} /></span></button>)}
            {!res.leads.length && !res.templates.length && !res.campaigns.length && <p className="muted p-3">No results.</p>}
          </>}
        </div>
      </div>
    </div>
  );
}
