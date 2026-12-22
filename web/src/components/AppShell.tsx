import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Bell, ChevronRight, Crown, LogOut, Settings, UserRound, Building2, CreditCard, FileText, Gift, Headset, LayoutDashboard, LibraryBig, Megaphone, Moon, Search,
  Tags, Users, Contact, ScrollText, MessageCircle, MessagesSquare, Menu, History, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { useApi, useRealtime } from '../lib/hooks';
import { Avatar, Fill, Logo, PremiumFrame, Swap, useDismiss, usePresence } from './ui';
import { ago, fmt } from '../lib/format';
import { CommandPalette } from './CommandPalette';
import { useTheme } from '../lib/theme';
import { ring, unlockSounds } from '../lib/sounds';

interface Item { to: string; label: string; icon: ReactNode; show?: boolean }

const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
/** Words and a place to go for each alert the server sends. */
const ALERT: Record<string, { text: (n: number) => string; to: string; admin?: boolean }> = {
  closing_chats: { text: (n) => `${plural(n, 'chat')} about to pass Meta’s 24-hour reply limit`, to: '/inbox' },
  lost_pages: { text: (n) => `${plural(n, 'Page')} lost the Facebook connection`, to: '/pages' },
  approvals: { text: (n) => `${plural(n, 'campaign')} waiting for your approval`, to: '/campaigns' },
  rejected_templates: { text: (n) => `${plural(n, 'template')} rejected by Meta`, to: '/library' },
  low_messages: { text: (n) => `Only ${fmt(n)} messages left this cycle`, to: '/billing', admin: true },
};

const short = (n: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n ?? 0);

export function AppShell() {
  const { me, can, isAdmin, logout, refresh } = useAuth();
  const nav = useNavigate();
  const { dark, toggle: toggleTheme } = useTheme();
  // Opened with the keyboard, search appears at once; from the button it fades in.
  const [palette, setPalette] = useState<false | 'key' | 'click'>(false);
  // On wide screens the menu can be hidden for more room; the choice is remembered.
  const [navOpen, setNavOpen] = useState(localStorage.navOpen !== '0');
  const toggleNav = () => { localStorage.navOpen = navOpen ? '0' : '1'; setNavOpen(!navOpen); };

  const [bell, setBell] = useState(false);
  const [mobile, setMobile] = useState(false);
  const notes = useApi<any[]>('/api/notifications');
  const alertsApi = useApi<{ kind: string; count: number }[]>('/api/alerts');
  const unreadChats = useApi<any>(can('view_inbox') ? '/api/leads?unread=true&limit=1' : null);
  const loc = useLocation();
  useEffect(unlockSounds, []);
  // Every session in the workspace hears about a notification, so ring only for one meant for this person.
  useRealtime('notification', (n) => { notes.reload(); refresh(); if (!n.user_id || n.user_id === me?.user.id) ring('notification'); });
  useRealtime('message', ({ lead, message }) => {
    unreadChats.reload(); alertsApi.reload();
    // No sound for the chat already being read.
    const reading = document.hasFocus() && loc.pathname.startsWith('/inbox') && new URLSearchParams(loc.search).get('lead') === lead.id;
    if (message?.direction === 'in' && !reading) ring('message');
  });
  const bellRef = useDismiss(bell, () => setBell(false));
  const [you, setYou] = useState(false);
  const youRef = useDismiss(you, () => setYou(false));
  const youPanel = usePresence(you);
  const bellPanel = usePresence(bell);
  const drawer = usePresence(mobile, 200);
  // A new screen starts at the top, not where the last one was scrolled to.
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => { mainRef.current?.scrollTo({ top: 0 }); }, [loc.pathname]);
  // Opening a chat marks it read, so the count follows the Inbox around.
  useEffect(() => { if (loc.pathname.startsWith('/inbox')) { const t = setTimeout(() => unreadChats.reload(), 600); return () => clearTimeout(t); } }, [loc.search, loc.pathname]);
  useRealtime('campaign', () => { refresh(); alertsApi.reload(); });
  // Alerts change as work gets done, so check again on each new screen and every few minutes.
  useEffect(() => { alertsApi.reload(); }, [loc.pathname]);
  useEffect(() => { const t = setInterval(() => alertsApi.reload(), 5 * 60_000); return () => clearInterval(t); }, []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => p || 'key'); } };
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
      { to: '/library', label: 'Library', icon: <LibraryBig /> },
      { to: '/campaigns', label: 'Campaigns', icon: <Megaphone />, show: can('create_campaigns') || can('view_campaign_results') },
      { to: '/logs', label: 'Logs', icon: <ScrollText />, show: can('view_logs') },
    ] },
    { title: 'Account', items: [
      { to: '/referrals', label: 'Referrals', icon: <Gift />, show: isAdmin },
      { to: '/employees', label: 'Employees', icon: <Users />, show: isAdmin },
      { to: '/activity', label: 'Activity log', icon: <History />, show: isAdmin },
      { to: '/billing', label: 'Billing', icon: <CreditCard />, show: isAdmin },
    ] },
  ];
  const unread = (notes.data ?? []).filter((n) => !n.read_at).length;
  const days = isAdmin && me.subscription?.renews_at ? Math.ceil((new Date(me.subscription.renews_at).getTime() - Date.now()) / 86400_000) : null;
  const alerts = [
    ...(alertsApi.data ?? []).filter((x) => ALERT[x.kind]).map((x) => ({ key: x.kind, text: ALERT[x.kind].text(x.count), to: ALERT[x.kind].admin && !isAdmin ? null : ALERT[x.kind].to })),
    ...(days !== null && days <= 7 ? [{ key: 'plan', text: days < 0 ? 'Your plan has expired' : days === 0 ? 'Your plan ends today' : `Your plan ends in ${plural(days, 'day')}`, to: '/billing' }] : []),
  ];
  const badge = unread + alerts.length;
  const chats = unreadChats.data?.total ?? 0;
  const premium = me.subscription?.status === 'active';
  const pct = me.usage.limit ? Math.min(100, Math.round((me.usage.used / me.usage.limit) * 100)) : 0;

  const sidebar = (
    <aside className="flex h-full w-64 flex-col border-r border-stone-200 bg-surface dark:border-stone-800 dark:bg-stone-900">
      <Link to="/app" className="flex h-14 items-center px-5"><Logo /></Link>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-2">
        {can('view_inbox') && (
          <NavLink to="/inbox" onClick={() => setMobile(false)}
            className={({ isActive }) => `flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors ${isActive ? 'bg-brand-600 text-white dark:text-stone-950' : 'bg-brand-50 text-brand-800 hover:bg-brand-100 dark:bg-brand-500/10 dark:text-brand-200 dark:hover:bg-brand-500/20'}`}>
            {() => (<>
              <MessagesSquare className="h-[18px] w-[18px] shrink-0" />Chats
              {chats > 0 && <span key={chats} className={`anim-badge ml-auto grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums bg-rose-600 text-white`} title={`${chats} unread chats`}>{chats > 99 ? '99+' : chats}</span>}
            </>)}
          </NavLink>
        )}
        {groups.map((g) => (
          <div key={g.title}>
            <p className="px-3 pb-2 text-xs text-stone-400 dark:text-stone-500">{g.title}</p>
            {g.items.filter((i) => i.show !== false).map((i) => (
              <NavLink key={i.to} to={i.to} onClick={() => setMobile(false)}
                className={({ isActive }) => `mb-0.5 flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0 [&_svg]:stroke-[1.75] ${isActive ? 'bg-stone-100 font-medium text-stone-900 shadow-[inset_0_0_0_1px_rgb(28_25_23/0.06)] dark:bg-stone-800 dark:text-white [&_svg]:text-brand-600 dark:[&_svg]:text-brand-500' : 'text-stone-600 hover:bg-stone-100/70 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800/60 dark:hover:text-white [&_svg]:text-stone-400'}`}>
                {i.icon}{i.label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  );

  return (
    <div className="flex h-full">
      {/* Hiding the menu slides it shut instead of making the page jump. */}
      <div inert={!navOpen} className={`hidden shrink-0 overflow-hidden transition-[width] duration-200 ease-out lg:block ${navOpen ? 'w-64' : 'w-0'}`}>{sidebar}</div>
      {drawer.shown && <div className="fixed inset-0 z-40 flex lg:hidden" onClick={() => setMobile(false)}><div className={drawer.closing ? 'anim-drawer-out' : 'anim-drawer'} onClick={(e) => e.stopPropagation()}>{sidebar}</div><div className={`flex-1 bg-stone-950/40 ${drawer.closing ? 'anim-fade-out' : 'anim-fade'}`} /></div>}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-stone-200 bg-surface px-4 dark:border-stone-800 dark:bg-stone-900 lg:px-6">
          <button className="lg:hidden" aria-label="Open menu" title="Open menu" onClick={() => setMobile(true)}><Menu className="h-5 w-5" /></button>
          <button className="hidden rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 lg:block dark:hover:bg-stone-800" aria-pressed={navOpen} aria-label={navOpen ? 'Hide menu' : 'Show menu'} title={navOpen ? 'Hide menu' : 'Show menu'} onClick={toggleNav}>
            <Swap id={navOpen} className="align-middle">{navOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}</Swap></button>
          <button onClick={() => setPalette('click')} className="flex h-8 w-full max-w-sm items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 text-sm text-stone-500 transition-colors hover:border-stone-300 dark:border-stone-700 dark:bg-stone-800">
            <Search className="h-4 w-4" /> Search <kbd className="ml-auto flex h-5 items-center rounded border border-b-2 border-stone-200 bg-surface px-1.5 font-mono text-[11px] text-stone-500 dark:border-stone-600 dark:bg-stone-900">⌘K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-2">
            {loc.pathname.startsWith('/inbox') && <a href={supportHref(me.supportWhatsapp, me.supportEmail)} target="_blank" rel="noreferrer" title="Talk to support" aria-label="Talk to support" className="rounded-lg p-2 text-emerald-600 transition-colors hover:bg-stone-100 dark:hover:bg-stone-800"><Headset className="h-4 w-4" /></a>}
            <div className="relative" ref={bellRef}>
              <button onClick={() => { setBell(!bell); if (!bell && unread) api.post('/api/notifications/read').then(() => notes.reload()); }} className="relative rounded-lg p-2 hover:bg-stone-100 dark:hover:bg-stone-800" title="Notifications" aria-label={badge ? `Notifications, ${badge} new` : 'Notifications'}>
                <Bell className="h-4 w-4" />{badge > 0 && <span key={badge} className="anim-badge absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-semibold tabular-nums text-white ring-2 ring-surface dark:ring-stone-900">{badge > 99 ? '99+' : badge}</span>}
              </button>
              {bellPanel.shown && (
                <div className={`card absolute right-0 z-30 mt-2 w-80 origin-top-right overflow-hidden ${bellPanel.closing ? 'anim-pop-out' : 'anim-pop'}`}>
                  <p className="flex h-11 items-center border-b border-stone-200 px-4 text-sm font-medium dark:border-stone-800">Notifications</p>
                  <div className="max-h-96 overflow-y-auto">
                    {alerts.length > 0 && (
                      <div className="border-b border-stone-200 dark:border-stone-800">
                        <p className="muted px-4 pb-1 pt-3 text-xs font-medium">Needs your attention</p>
                        {alerts.map((x) => {
                          const body = <><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"><AlertTriangle className="h-3 w-3" /></span><span className="flex-1 text-sm">{x.text}</span></>;
                          // Employees can't open Billing, so they only see the note.
                          if (!x.to) return <p key={x.key} className="flex gap-2.5 px-4 py-2.5">{body}</p>;
                          return <Link key={x.key} to={x.to} onClick={() => { if (x.key === 'closing_chats') localStorage.removeItem('chatPage'); setBell(false); }} className="flex gap-2.5 px-4 py-2.5 hover:bg-stone-50 dark:hover:bg-stone-800">{body}<ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" /></Link>;
                        })}
                      </div>
                    )}
                    {(notes.data ?? []).length === 0 && alerts.length === 0 && <p className="muted flex items-center gap-2 p-4 text-sm"><Bell className="h-4 w-4" />All caught up</p>}
                    {(notes.data ?? []).map((n) => (
                      <Link key={n.id} to={n.link ?? '#'} onClick={() => setBell(false)} className="block border-b border-stone-100 px-4 py-3 hover:bg-stone-50 dark:border-stone-800 dark:hover:bg-stone-800">
                        <p className="text-sm font-medium">{n.title}</p>{n.body && <p className="muted text-xs">{n.body}</p>}<p className="muted mt-0.5 text-[11px]">{ago(n.created_at)}</p>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {/* Your picture, top right: who you are, your plan and this cycle's messages, and a way to your profile. */}
            <div className="relative" ref={youRef}>
              <button onClick={() => setYou(!you)} title="Your profile" aria-label="Your profile" aria-expanded={you} className="ml-1 grid place-items-center rounded-full transition-opacity hover:opacity-90">
                <PremiumFrame on={premium}><Avatar name={me.user.name || me.user.email} src={me.user.avatar} size={30} /></PremiumFrame>
              </button>
              {youPanel.shown && (
                <div className={`card absolute right-0 z-30 mt-2 w-80 origin-top-right overflow-hidden p-2 ${youPanel.closing ? 'anim-pop-out' : 'anim-pop'}`}>
                  <Link to="/profile" onClick={() => setYou(false)} className="flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-stone-100 dark:hover:bg-stone-800">
                    <PremiumFrame on={premium}><Avatar name={me.user.name || me.user.email} src={me.user.avatar} size={40} /></PremiumFrame>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{me.user.name || 'You'}</span>
                      <span className="muted block truncate text-xs">{premium ? `${me.tenant.plan_name} plan` : me.subscription?.status === 'trial' ? 'Free trial' : 'No active plan'}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-stone-400" />
                  </Link>
                  <div className="mt-1 rounded-xl bg-stone-100 p-3 dark:bg-stone-800/70">
                    <Link to={isAdmin ? '/billing' : '#'} onClick={() => isAdmin && setYou(false)} className="block" title={`${fmt(me.usage.used)} of ${fmt(me.usage.limit)} messages used this cycle`}>
                      <span className="flex items-baseline justify-between text-xs"><span className="font-medium">Messages</span>
                        <span className="muted tabular-nums">{short(Math.max(0, me.usage.limit - me.usage.used))} left</span></span>
                      <span className="relative mt-2 block h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700"><Fill pct={Math.max(pct, me.usage.used ? 2 : 0)} className={pct > 90 ? 'bg-rose-500' : pct > 75 ? 'bg-amber-500' : 'bg-brand-600'} /></span>
                      <span className="muted mt-1.5 block text-[11px] tabular-nums">{fmt(me.usage.used)} of {fmt(me.usage.limit)} used this cycle</span>
                    </Link>
                    {isAdmin && (
                      <div className="mt-3 flex items-center gap-2 border-t border-stone-200 pt-3 dark:border-stone-700">
                        <Crown className="h-4 w-4 shrink-0 text-amber-500" />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{premium ? `${me.tenant.plan_name} plan` : 'Go premium'}</span>
                        <Link to="/billing" onClick={() => setYou(false)} className={`press shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${premium ? 'bg-surface text-stone-700 ring-1 ring-stone-200 hover:bg-stone-50 dark:bg-stone-900 dark:text-stone-200 dark:ring-stone-700' : 'bg-amber-400 text-stone-950 hover:bg-amber-300'}`}>{premium ? 'Manage' : 'Upgrade'}</Link>
                      </div>
                    )}
                  </div>
                  <nav className="mt-1 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0 [&_svg]:text-stone-400">
                    <MenuItem to="/profile" icon={<UserRound />} onClick={() => setYou(false)}>View profile</MenuItem>
                    <MenuItem to="/profile#account" icon={<Settings />} onClick={() => setYou(false)}>Settings</MenuItem>
                    <a href={supportHref(me.supportWhatsapp, me.supportEmail)} target="_blank" rel="noreferrer" onClick={() => setYou(false)} className={menuRow}><Headset />Help and support</a>
                    <button role="switch" aria-checked={dark} onClick={toggleTheme} className={menuRow}><Moon /><span className="flex-1">Dark mode</span>
                      <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${dark ? 'bg-brand-600' : 'bg-stone-300 dark:bg-stone-600'}`}><span className={`glide absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-surface shadow-sm transition-transform duration-200 ease-out ${dark ? 'translate-x-4' : ''}`} /></span></button>
                  </nav>
                  <div className="mt-1 border-t border-stone-100 pt-1 dark:border-stone-800">
                    <button onClick={async () => { setYou(false); await logout(); nav('/auth'); }} className={menuRow}><LogOut className="h-4 w-4 text-stone-400" />Sign out</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>
        {me.tenant.status !== 'active' && <div className="bg-rose-600 px-6 py-2 text-sm text-white">Workspace suspended. Contact support.</div>}
        {!me.user.email_verified && <VerifyBanner />}
        <main ref={mainRef} className="flex-1 overflow-y-auto p-4 lg:p-8"><div key={loc.pathname} className="anim-page"><Outlet /></div></main>
      </div>
      <SupportWidget number={me.supportWhatsapp} email={me.supportEmail} />
      <CommandPalette open={!!palette} instant={palette === 'key'} onClose={() => setPalette(false)} />
    </div>
  );
}

function VerifyBanner() {
  const [sent, setSent] = useState(false);
  return (
    <div className="flex items-center gap-3 bg-amber-50 px-6 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
      <FileText className="h-4 w-4" /> Verify your email.
      <button className="font-semibold underline" disabled={sent} onClick={() => api.post('/api/auth/resend-verification').then(() => setSent(true))}><Swap id={sent}>{sent ? 'Sent' : 'Resend link'}</Swap></button>
    </div>
  );
}

const menuRow = 'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm text-stone-700 transition-colors hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800';
function MenuItem({ to, icon, onClick, children }: { to: string; icon: ReactNode; onClick: () => void; children: ReactNode }) {
  return <Link to={to} onClick={onClick} className={menuRow}>{icon}{children}</Link>;
}
const supportHref = (number?: string, email?: string) => number ? `https://wa.me/${number.replace(/\D/g, '')}` : `mailto:${email || 'support@pagehero.example'}`;

export function SupportWidget({ number, email }: { number?: string; email?: string }) {
  const href = supportHref(number, email);
  // In Chats it moves to the top bar, so it never covers the chat or the details panel.
  if (useLocation().pathname.startsWith('/inbox')) return null;
  return (
    <a href={href} target="_blank" rel="noreferrer" title="Talk to support" aria-label="Talk to support"
      className={`press fixed bottom-5 right-5 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow-md transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600`}>
      <MessageCircle className="h-5 w-5" />
    </a>
  );
}
