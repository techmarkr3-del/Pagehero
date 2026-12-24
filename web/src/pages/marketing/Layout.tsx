import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useTheme } from '../../lib/theme';
import { Collapse, Logo, Swap, useDismiss } from '../../components/ui';
import { supportHref, SupportWidget } from '../../components/AppShell';
import { useApi } from '../../lib/hooks';

const LINKS = [['/#features', 'Features'], ['/#how', 'How it works'], ['/#pricing', 'Pricing'], ['/#faq', 'FAQ']] as const;
const iconBtn = 'h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-2 transition-colors hover:bg-paper-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-accent';
const menuLink = 'flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] text-ink transition-colors hover:bg-paper-raised focus-visible:outline-2 focus-visible:outline-accent';
const navLink = 'rounded-md px-3 py-2 text-ink-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent';

export function MarketingLayout() {
  const support = useApi<any>('/api/public/support');
  const { dark, toggle } = useTheme();
  const themeLabel = dark ? 'Switch to light mode' : 'Switch to dark mode';
  const [menu, setMenu] = useState(false);
  const menuRef = useDismiss(menu, () => setMenu(false));
  const loc = useLocation();
  useEffect(() => setMenu(false), [loc.pathname, loc.search]);
  // A section link opened from another page arrives before the section is drawn, so go to it once it is.
  useEffect(() => { if (loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView(); }, [loc.pathname, loc.hash]);
  return (
    <div className="min-h-full bg-paper text-ink">
      <header ref={menuRef} className="sticky top-0 z-30 border-b border-hair bg-paper/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-3 px-4 sm:gap-6 sm:px-6">
          <Link to="/" className="shrink-0 whitespace-nowrap text-ink"><Logo /></Link>
          <nav className="hidden items-center text-sm md:flex">
            {LINKS.map(([to, label]) => <a key={to} href={to} className={navLink}>{label}</a>)}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={toggle} title={themeLabel} aria-label={themeLabel} className={`hidden md:flex ${iconBtn}`}>
              <Swap id={dark}>{dark ? <Sun className="h-4 w-4" strokeWidth={1.75} /> : <Moon className="h-4 w-4" strokeWidth={1.75} />}</Swap>
            </button>
            <Link to="/auth" className={`${navLink} hidden whitespace-nowrap text-sm sm:block`}>Sign in</Link>
            <Link to="/auth?tab=signup" className="press inline-flex h-9 items-center whitespace-nowrap rounded-lg bg-accent px-3 sm:px-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:text-paper">Start free trial</Link>
            <button onClick={() => setMenu(!menu)} title={menu ? 'Close menu' : 'Open menu'} aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu} aria-controls="site-menu" className={`flex md:hidden ${iconBtn}`}>
              <Swap id={menu}>{menu ? <X className="h-5 w-5" strokeWidth={1.75} /> : <Menu className="h-5 w-5" strokeWidth={1.75} />}</Swap>
            </button>
          </div>
        </div>
        <Collapse open={menu} className="md:hidden">
          <nav id="site-menu" aria-label="Site" className="border-t border-hair px-3 py-2" onClick={(e) => { if ((e.target as HTMLElement).closest('a')) setMenu(false); }}>
            {LINKS.map(([to, label]) => <a key={to} href={to} className={menuLink}>{label}</a>)}
            <Link to="/auth" className={`${menuLink} sm:hidden`}>Sign in</Link>
            <a href={supportHref(support.data?.whatsapp, support.data?.email)} target="_blank" rel="noreferrer" className={menuLink}>Talk to support</a>
            <button onClick={toggle} className={`${menuLink} w-full`}>{themeLabel}</button>
          </nav>
        </Collapse>
      </header>
      <Outlet />
      <footer className="border-t border-hair">
        <div className="mx-auto grid max-w-[1280px] gap-12 px-6 py-16 md:grid-cols-4">
          <div className="md:col-span-2">
            <Logo />
            <p className="mt-4 max-w-sm text-sm leading-6 text-ink-2">One workspace for every Facebook Page you run: a shared Messenger inbox, labelled leads, and Utility updates sent at a steady pace.</p>
            <p className="mt-4 max-w-sm text-xs leading-5 text-ink-3">Page Hero is an independent product and is not affiliated with, endorsed or sponsored by Meta Platforms, Inc. Facebook and Messenger are trademarks of Meta.</p>
          </div>
          <div>
            <p className="text-sm font-medium">Product</p>
            <ul className="mt-4 space-y-1 text-sm text-ink-2">
              <li><a href="/#features" className="inline-block py-0.5 transition-colors hover:text-ink">Features</a></li>
              <li><a href="/#pricing" className="inline-block py-0.5 transition-colors hover:text-ink">Pricing</a></li>
              <li><Link to="/auth" className="inline-block py-0.5 transition-colors hover:text-ink">Sign in</Link></li>
            </ul>
          </div>
          <div>
            <p className="text-sm font-medium">Legal &amp; support</p>
            <ul className="mt-4 space-y-1 text-sm text-ink-2">
              <li><Link to="/privacy" className="inline-block py-0.5 transition-colors hover:text-ink">Privacy policy</Link></li>
              <li><Link to="/terms" className="inline-block py-0.5 transition-colors hover:text-ink">Terms &amp; conditions</Link></li>
              <li><a href={`mailto:${support.data?.email ?? 'support@pagehero.example'}`} className="inline-block py-0.5 transition-colors hover:text-ink">Email support</a></li>
            </ul>
          </div>
        </div>
        <div className="mx-auto max-w-[1280px] border-t border-hair px-6 py-6 text-xs text-ink-3">© {new Date().getFullYear()} Page Hero. All rights reserved.</div>
      </footer>
      <SupportWidget number={support.data?.whatsapp} email={support.data?.email} />
    </div>
  );
}
