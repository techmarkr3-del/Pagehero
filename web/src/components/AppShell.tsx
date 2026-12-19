import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Bell, Building2, CreditCard, MailCheck, Gift, Inbox, LayoutDashboard, LibraryBig, LogOut, Megaphone, Moon, Search,
  Sun, Tags, User, Users, Contact, ScrollText, MessageCircle, Menu, History } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { useApi, useRealtime } from '../lib/hooks';
import { Avatar, Bar, Logo, useDismiss } from './ui';
import { ago, fmt } from '../lib/format';
import { CommandPalette } from './CommandPalette';
import { useTheme } from '../lib/theme';

interface Item { to: string; label: string; icon: ReactNode; show?: boolean }

export function AppShell() {
  const { me, can, isAdmin, logout, refresh } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const { dark, toggle: toggleTheme } = useTheme();
  const [palette, setPalette] = useState(false);
  const [bell, setBell] = useState(false);
  const [mobile, setMobile] = useState(false);
  const bellRef = useDismiss(bell, () => setBell(false));
  // Close the phone menu whenever the screen changes.
  useEffect(() => { setMobile(false); }, [loc.pathname]);
  const notes = useApi<any[]>('/api/notifications');
  useRealtime('notification', () => { notes.reload(); refresh(); });
  useRealtime('campaign', () => refresh());

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);


  if (!me) return null;
  const groups: { title: string; items: Item[] }[] = [
    { title: 'Workspace', items: [
      { to: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard />, show: can('view_dashboard') },
      { to: '/pages', label: 'Pages', icon: <Building2 />, show: can('view_pages') },
      { to: '/leads', label: 'Leads', icon: <Contact />, show: can('view_leads') },
      { to: '/labels', label: 'Labels', icon: <Tags />, show: can('manage_labels') || can('view_leads') },
    ] },
    { title: 'Messaging', items: [
      { to: '/inbox', label: 'Inbox', icon: <Inbox />, show: can('view_inbox') },
      { to: '/library', label: 'Library', icon: <LibraryBig /> },
      { to: '/campaigns', label: 'Campaigns', icon: <Megaphone />, show: can('create_campaigns') || can('view_campaign_results') },
      { to: '/logs', label: 'Logs', icon: <ScrollText />, show: can('view_logs') },
    ] },
    { title: 'Account', items: [
      { to: '/referrals', label: 'Referrals', icon: <Gift />, show: isAdmin },
      { to: '/employees', label: 'Employees', icon: <Users />, show: isAdmin },
      { to: '/activity', label: 'Activity log', icon: <History />, show: isAdmin },
      { to: '/profile', label: 'Profile', icon: <User /> },
      { to: '/billing', label: 'Billing', icon: <CreditCard />, show: isAdmin },
    ] },
  ];
  const unread = (notes.data ?? []).filter((n) => !n.read_at).length;
  const pct = me.usage.limit ? Math.min(100, Math.round((me.usage.used / me.usage.limit) * 100)) : 0;

  const sidebar = (
    <aside className="flex h-full w-64 flex-col border-r border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">
      <Link to="/app" className="flex h-16 items-center px-5"><Logo /></Link>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-2">
        {groups.map((g) => (
          <div key={g.title}>
            <p className="px-3 pb-2 text-xs text-stone-500 dark:text-stone-500">{g.title}</p>
            {g.items.filter((i) => i.show !== false).map((i) => (
              <NavLink key={i.to} to={i.to} onClick={() => setMobile(false)}
                className={({ isActive }) => `mb-0.5 flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0 [&_svg]:stroke-[1.75] ${isActive ? 'bg-stone-100 font-medium text-stone-900 shadow-[inset_0_0_0_1px_rgb(28_25_23/0.06)] dark:bg-stone-800 dark:text-white [&_svg]:text-brand-600 dark:[&_svg]:text-brand-500' : 'text-stone-600 hover:bg-stone-100/70 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800/60 dark:hover:text-white [&_svg]:text-stone-400'}`}>
                {i.icon}{i.label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="flex items-center gap-3 border-t border-stone-200 p-4 dark:border-stone-800">
        <Avatar name={me.user.name || me.user.email} size={32} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{me.user.name || 'You'}</p>
          <p className="muted truncate text-xs">{me.user.email}</p>
        </div>
        <button title="Sign out" aria-label="Sign out" onClick={async () => { await logout(); nav('/auth'); }} className="rounded-md p-1.5 text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 dark:hover:text-white"><LogOut className="h-4 w-4" /></button>
      </div>
    </aside>
  );

  return (
    <div className="flex h-full">
      <div className="hidden lg:block">{sidebar}</div>
      {mobile && <div className="fixed inset-0 z-40 flex lg:hidden" onClick={() => setMobile(false)}><div className="drawer-in shadow-lg" onClick={(e) => e.stopPropagation()}>{sidebar}</div><div className="fade-in flex-1 bg-stone-950/40" /></div>}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-3 border-b border-stone-200 bg-white px-4 dark:border-stone-800 dark:bg-stone-900 lg:px-6">
          <button className="-ml-1 rounded-lg p-2 transition-colors hover:bg-stone-100 lg:hidden dark:hover:bg-stone-800" aria-label="Open menu" title="Open menu" onClick={() => setMobile(true)}><Menu className="h-5 w-5" /></button>
          <button onClick={() => setPalette(true)} className="flex h-9 w-full max-w-sm items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 text-sm text-stone-500 transition-colors hover:border-stone-300 dark:border-stone-700 dark:bg-stone-800">
            <Search className="h-4 w-4" /> Search <kbd className="ml-auto flex h-5 items-center rounded border border-b-2 border-stone-200 bg-white px-1.5 font-mono text-[11px] text-stone-500 dark:border-stone-600 dark:bg-stone-900">⌘K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-2">
            <Link to={isAdmin ? '/billing' : '#'} title="Messages used this billing cycle (shared by the whole workspace)"
              className="hidden h-9 items-center gap-3 rounded-lg px-3 text-xs transition-colors hover:bg-stone-100 sm:flex dark:hover:bg-stone-800">
              <Bar pct={pct} tone={pct > 90 ? 'warn' : 'brand'} className="h-1.5 w-16" />
              <span className="font-mono tabular-nums text-stone-500 dark:text-stone-400">{fmt(me.usage.used)} / {fmt(me.usage.limit)}</span>
            </Link>
            {loc.pathname.startsWith('/inbox') && <a href={me.supportWhatsapp ? `https://wa.me/${me.supportWhatsapp.replace(/\D/g, '')}` : `mailto:${me.supportEmail || 'support@pagehero.example'}`} target="_blank" rel="noreferrer"
              className="rounded-lg p-2 transition-colors hover:bg-stone-100 dark:hover:bg-stone-800" title="Talk to support" aria-label="Talk to support"><MessageCircle className="h-4 w-4" /></a>}
            <button onClick={toggleTheme} className="rounded-lg p-2 transition-colors hover:bg-stone-100 dark:hover:bg-stone-800" title={dark ? 'Switch to light mode' : 'Switch to dark mode'} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</button>
            <div className="relative" ref={bellRef}>
              <button aria-label="Notifications" aria-expanded={bell} onClick={() => { setBell(!bell); if (!bell && unread) api.post('/api/notifications/read').then(() => notes.reload()); }} className="relative rounded-lg p-2 transition-colors hover:bg-stone-100 dark:hover:bg-stone-800" title="Notifications">
                <Bell className="h-4 w-4" />{unread > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-500" />}
              </button>
              {bell && (
                <div className="card drop-in absolute right-0 z-30 mt-2 w-80 overflow-hidden shadow-md">
                  <p className="flex h-11 items-center border-b border-stone-200 px-4 text-sm font-medium dark:border-stone-800">Notifications</p>
                  <div className="max-h-96 overflow-y-auto">
                    {(notes.data ?? []).length === 0 && <p className="muted p-4 text-sm">No notifications</p>}
                    {(notes.data ?? []).map((n) => (
                      <Link key={n.id} to={n.link ?? '#'} onClick={() => setBell(false)} className="block border-b border-stone-100 px-4 py-3 transition-colors hover:bg-stone-50 dark:border-stone-800 dark:hover:bg-stone-800">
                        <p className="text-sm font-medium">{n.title}</p>{n.body && <p className="muted text-xs">{n.body}</p>}<p className="muted mt-0.5 text-[11px]">{ago(n.created_at)}</p>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>
        {me.tenant.status !== 'active' && <div className="bg-rose-600 px-6 py-2 text-sm text-white">This workspace is suspended. Contact support to restore access.</div>}
        {!me.user.email_verified && <VerifyBanner />}
        <main className="flex-1 overflow-y-auto p-4 lg:p-8"><div key={loc.pathname} className="page-enter"><Outlet /></div></main>
      </div>
      <SupportWidget number={me.supportWhatsapp} email={me.supportEmail} />
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}

function VerifyBanner() {
  const [sent, setSent] = useState(false);
  return (
    <div className="flex items-center gap-3 border-b border-amber-200/60 bg-amber-50 px-6 py-2 text-sm text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
      <MailCheck className="h-4 w-4 shrink-0" /> Confirm your email address with the link we sent you
      <button className="font-medium underline underline-offset-2" disabled={sent} onClick={() => api.post('/api/auth/resend-verification').then(() => setSent(true))}>{sent ? 'Sent. Check your inbox' : 'Resend link'}</button>
    </div>
  );
}

export function SupportWidget({ number, email }: { number?: string; email?: string }) {
  const href = number ? `https://wa.me/${number.replace(/\D/g, '')}` : `mailto:${email || 'support@pagehero.example'}`;
  // The Inbox fills the screen with the reply box and lead panel, so there the button lives in the top bar instead.
  const inInbox = useLocation().pathname.startsWith('/inbox');
  if (inInbox) return null;
  return (
    <a href={href} target="_blank" rel="noreferrer" title="Talk to support" aria-label="Talk to support"
      className={`fixed bottom-5 right-5 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-700 shadow-md transition-[background-color,color,transform] duration-150 hover:bg-stone-50 hover:text-stone-900 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700`}>
      <MessageCircle className="h-5 w-5" />
    </a>
  );
}
