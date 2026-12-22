import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { api } from '../lib/api';
import { Avatar, StatusBadge, usePresence } from './ui';
import { useAuth } from '../lib/auth';

export function CommandPalette({ open, instant, onClose }: { open: boolean; instant?: boolean; onClose: () => void }) {
  const [term, setTerm] = useState('');
  const [res, setRes] = useState<any>(null);
  const nav = useNavigate();
  const { can, isAdmin } = useAuth();
  useEffect(() => {
    if (term.trim().length < 2) { setRes(null); return; }
    const t = setTimeout(() => api.get(`/api/search?q=${encodeURIComponent(term)}`).then(setRes).catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [term]);
  const { shown, closing } = usePresence(open);
  // People who use the shortcut open this all day, so for them it is simply there, and simply gone.
  const still = useRef(false);
  if (open) still.current = !!instant;
  // Clear the search once it has faded out, so the closing panel doesn't change under the eye.
  useEffect(() => { if (!shown) setTerm(''); }, [shown]);
  if (!shown || (closing && still.current)) return null;
  const go = (to: string) => { nav(to); onClose(); };
  // Only offer screens this person can open.
  const pagesNav = ([['Dashboard', '/dashboard', can('view_dashboard')], ['Inbox', '/inbox', can('view_inbox')], ['Campaigns', '/campaigns', can('create_campaigns') || can('view_campaign_results')],
    ['New campaign', '/campaigns/new', can('create_campaigns')], ['Library', '/library', true], ['Leads', '/leads', can('view_leads')], ['Billing', '/billing', isAdmin]] as [string, string, boolean][])
    .filter(([, , ok]) => ok);
  return (
    <div className={`fixed inset-0 z-50 flex items-start justify-center bg-stone-950/50 p-4 pt-[12vh] backdrop-blur-sm ${still.current ? '' : closing ? 'anim-fade-out' : 'anim-fade'}`} onMouseDown={closing ? undefined : onClose}>
      <div className={`card w-full max-w-xl overflow-hidden ${still.current ? '' : closing ? 'anim-modal-out' : 'anim-modal'}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-stone-200 px-4 dark:border-stone-800">
          <Search className="h-4 w-4 text-stone-400" />
          <input autoFocus value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && onClose()}
            placeholder="Search by name, PSID, template or campaign…" className="h-12 flex-1 bg-transparent text-sm outline-none" />
        </div>
        <div className="max-h-96 overflow-y-auto p-2 text-sm">
          {!res && pagesNav.filter(([l]) => l.toLowerCase().includes(term.toLowerCase())).map(([l, to]) => (
            <button key={to} onClick={() => go(to)} className="block w-full rounded-lg px-3 py-2 text-left hover:bg-stone-100 dark:hover:bg-stone-800">Go to {l}</button>
          ))}
          {res && <>
            {res.leads.map((l: any) => (
              <button key={l.id} onClick={() => go(`/inbox?lead=${l.id}`)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-stone-100 dark:hover:bg-stone-800">
                <Avatar name={l.name} src={l.profile_pic_url} size={24} /> {l.name} <span className="muted ml-auto text-xs">{l.psid}</span>
              </button>
            ))}
            {res.templates.map((t: any) => <button key={t.id} onClick={() => go('/library')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-stone-100 dark:hover:bg-stone-800">Template · {t.name} <span className="ml-auto"><StatusBadge status={t.meta_status} /></span></button>)}
            {res.campaigns.map((c: any) => <button key={c.id} onClick={() => go(`/campaigns/${c.id}`)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-stone-100 dark:hover:bg-stone-800">Campaign · {c.name} <span className="ml-auto"><StatusBadge status={c.status} /></span></button>)}
            {!res.leads.length && !res.templates.length && !res.campaigns.length && <p className="muted p-3">No results.</p>}
          </>}
        </div>
      </div>
    </div>
  );
}
