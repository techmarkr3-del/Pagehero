import { useState, type ReactNode } from 'react';
import { ChevronDown, Layers } from 'lucide-react';
import { Avatar, dropdownClass, SearchBox, useDismiss, usePresence } from './ui';

/** Pick one Page, or all of them: a button with the current Page that opens a list of pictures and names. `align` is the side its list lines up with. */
export function PagePicker({ pages, value, onChange, align = 'left', className = '' }: { pages: any[]; value: string; onChange: (id: string) => void; align?: 'left' | 'right'; className?: string }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const close = () => { setOpen(false); setTerm(''); };
  const box = useDismiss(open, close);
  const panel = usePresence(open);
  const shown = pages.filter((p) => p.name.toLowerCase().includes(term.trim().toLowerCase()));
  const current = pages.find((p) => p.id === value);
  const all = (size: string) => <span className={`grid shrink-0 place-items-center rounded-full bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-300 ${size}`}><Layers className="h-4 w-4" /></span>;
  const count = (n: number) => n > 0 && <span title={`${n} unread`} className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-rose-600 px-1.5 text-[11px] font-semibold tabular-nums text-white">{n > 99 ? '99+' : n}</span>;
  const row = (id: string, picture: ReactNode, name: string, unread: number, off = false) => (
    <button key={id} aria-pressed={value === id} onClick={() => { onChange(id); close(); }}
      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${value === id ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-stone-100 dark:hover:bg-stone-800'}`}>
      {picture}<span className="min-w-0 flex-1"><span className="block truncate" title={name}>{name}</span>{off && <span className="muted block text-xs font-normal">Disconnected</span>}</span>{count(unread)}
    </button>
  );
  return (
    <div className={`relative min-w-0 ${className}`} ref={box}>
      <button onClick={() => (open ? close() : setOpen(true))} aria-expanded={open} aria-label={`Page: ${current?.name ?? 'All Pages'}`}
        className={`${dropdownClass} w-full pl-1.5 pr-3`}>
        {current ? <Avatar name={current.name} src={current.picture_url} size={26} /> : all('h-[26px] w-[26px]')}
        <span className="min-w-0 flex-1 truncate">{current?.name ?? 'All Pages'}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-stone-400 transition-transform duration-200 ease-out ${open ? 'rotate-180' : ''}`} />
      </button>
      {panel.shown && (
        <div className={`absolute top-full z-20 mt-2 w-full min-w-72 ${align === 'left' ? 'left-0 origin-top-left' : 'right-0 origin-top-right'} rounded-2xl border border-stone-200/70 bg-surface p-2 shadow-xl shadow-stone-900/10 dark:border-stone-800 dark:bg-stone-900 dark:shadow-black/40 ${panel.closing ? 'anim-pop-out' : 'anim-pop'}`}>
          {pages.length > 7 && <SearchBox autoFocus className="mb-1" label="Find a Page" value={term} onChange={setTerm} />}
          <div className="max-h-80 space-y-0.5 overflow-y-auto">
            {!term && row('', all('h-9 w-9'), 'All Pages', pages.reduce((t, p) => t + (p.unread ?? 0), 0))}
            {shown.map((p) => row(p.id, <Avatar name={p.name} src={p.picture_url} size={36} />, p.name, p.unread ?? 0, p.status === 'revoked'))}
            {shown.length === 0 && <p className="muted px-3 py-2 text-sm">No Page with that name.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
