import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { api } from '../lib/api';
import { Avatar, StatusBadge, useFocusTrap, usePresence } from './ui';
import { useAuth } from '../lib/auth';

export function CommandPalette({ open, instant, onClose }: { open: boolean; instant?: boolean; onClose: () => void }) {
  const [term, setTerm] = useState('');
  const [res, setRes] = useState<any>(null);
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  const [at, setAt] = useState(0);
  const nav = useNavigate();
  const { can, isAdmin } = useAuth();
  const query = term.trim();
  useEffect(() => {
    setFailed(false);
    if (query.length < 2) { setRes(null); return; }
    let live = true;
    const t = setTimeout(() => api.get(`/api/search?q=${encodeURIComponent(query)}`)
      .then((r) => { if (live) setRes(r); }).catch(() => { if (live) { setRes(null); setFailed(true); } }), 200);
    return () => { live = false; clearTimeout(t); };
  }, [query, turn]);
  useEffect(() => setAt(0), [query, res]);
  const { shown, closing } = usePresence(open);
  const trap = useFocusTrap(open);
  // People who use the shortcut open this all day, so for them it is simply there, and simply gone.
  const still = useRef(false);
  if (open) still.current = !!instant;
  // Clear the search once it has faded out, so the closing panel doesn't change under the eye.
  useEffect(() => { if (!shown) setTerm(''); }, [shown]);
  useEffect(() => { document.getElementById(`find-${at}`)?.scrollIntoView({ block: 'nearest' }); }, [at]);
  if (!shown || (closing && still.current)) return null;
  const go = (to: string) => { nav(to); onClose(); };
  // Only offer screens this person can open.
  const screens = ([['Chats', '/inbox', can('view_inbox')], ['Dashboard', '/dashboard', can('view_dashboard')], ['Pages', '/pages', can('view_pages')], ['Leads', '/leads', can('view_leads')],
    ['Labels', '/labels', can('manage_labels') || can('view_leads')], ['Library', '/library', true], ['Campaigns', '/campaigns', can('create_campaigns') || can('view_campaign_results')],
    ['New campaign', '/campaigns/new', can('create_campaigns')], ['Logs', '/logs', can('view_logs')], ['Referrals', '/referrals', isAdmin], ['Employees', '/employees', isAdmin],
    ['Activity log', '/activity', isAdmin], ['Billing', '/billing', isAdmin], ['Profile', '/profile', true]] as [string, string, boolean][])
    .filter(([l, , ok]) => ok && l.toLowerCase().includes(query.toLowerCase()));
  const options: { key: string; to: string; body: ReactNode }[] = [
    ...screens.map(([l, to]) => ({ key: to, to, body: <>Go to {l}</> })),
    ...(res?.leads ?? []).map((l: any) => ({ key: l.id, to: `/inbox?lead=${l.id}`, body: <><Avatar name={l.name} src={l.profile_pic_url} size={24} /><span className="min-w-0 truncate">{l.name}</span> <span className="muted ml-auto text-xs">{l.psid}</span></> })),
    ...(res?.templates ?? []).map((t: any) => ({ key: t.id, to: '/library', body: <><span className="min-w-0 truncate">Template · {t.name}</span> <span className="ml-auto"><StatusBadge status={t.meta_status} /></span></> })),
    ...(res?.campaigns ?? []).map((c: any) => ({ key: c.id, to: `/campaigns/${c.id}`, body: <><span className="min-w-0 truncate">Campaign · {c.name}</span> <span className="ml-auto"><StatusBadge status={c.status} /></span></> })),
  ];
  const current = Math.min(at, options.length - 1);
  const onKey = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
    else if (step && options.length) { e.preventDefault(); setAt((current + step + options.length) % options.length); }
    else if (e.key === 'Enter' && e.target instanceof HTMLInputElement && options[current]) { e.preventDefault(); go(options[current].to); }
  };
  return (
    <div inert={closing} className={`fixed inset-0 z-50 flex items-start justify-center bg-stone-950/50 p-4 pt-[12vh] backdrop-blur-sm ${still.current ? '' : closing ? 'anim-fade-out' : 'anim-fade'}`} onMouseDown={closing ? undefined : onClose}>
      <div ref={trap} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Search" onKeyDown={onKey}
        className={`card w-full max-w-xl overflow-hidden outline-none ${still.current ? '' : closing ? 'anim-modal-out' : 'anim-modal'}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-stone-200 px-4 dark:border-stone-800">
          <Search className="h-4 w-4 text-stone-400" />
          <input autoFocus value={term} onChange={(e) => setTerm(e.target.value)} role="combobox" aria-expanded aria-controls="find-list" aria-autocomplete="list" aria-activedescendant={options.length ? `find-${current}` : undefined}
            aria-label="Search by name, PSID, template or campaign" placeholder="Search by name, PSID, template or campaign…" className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none" />
        </div>
        <div className="max-h-96 overflow-y-auto p-2 text-sm">
          <div id="find-list" role="listbox" aria-label="Results">
            {options.map((o, i) => (
              <div key={o.key} id={`find-${i}`} role="option" aria-selected={i === current} onClick={() => go(o.to)} onMouseMove={() => i !== current && setAt(i)}
                className={`flex min-h-9 w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left ${i === current ? 'bg-stone-100 dark:bg-stone-800' : ''}`}>{o.body}</div>
            ))}
          </div>
          {failed ? <p role="alert" className="p-3">Could not search. <button className="link" onClick={() => setTurn(turn + 1)}>Try again</button></p>
            : !options.length && <p role="status" className="muted p-3">{query.length < 2 || res ? 'No results.' : 'Searching…'}</p>}
        </div>
      </div>
    </div>
  );
}
