import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useTheme } from '../../lib/theme';
import { Logo, useDismiss } from '../../components/ui';
import { SupportWidget } from '../../components/AppShell';
import { useApi } from '../../lib/hooks';

const navLink = 'rounded-md px-3 py-2 text-ink-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent';

export function MarketingLayout() {
  const support = useApi<any>('/api/public/support');
  const { dark, toggle } = useTheme();
  const [menu, setMenu] = useState(false);
  const loc = useLocation();
  useEffect(() => { setMenu(false); }, [loc.pathname, loc.hash]);
  const menuRef = useDismiss(menu, () => setMenu(false));
  const links: [string, string][] = [['/#features', 'Features'], ['/#how', 'How it works'], ['/#pricing', 'Pricing'], ['/#faq', 'FAQ']];
  return (
    <div className="min-h-full bg-paper text-ink">
      <header ref={menuRef} className="sticky top-0 z-30 border-b border-hair bg-paper/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link to="/" className="text-ink"><Logo /></Link>
          <nav className="hidden items-center text-sm md:flex">
            {links.map(([href, label]) => <a key={href} href={href} className={navLink}>{label}</a>)}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={toggle} title={dark ? 'Switch to light mode' : 'Switch to dark mode'} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="hidden h-9 w-9 items-center justify-center rounded-lg text-ink-2 transition-colors hover:bg-paper-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-accent sm:flex">
              {dark ? <Sun className="h-4 w-4" strokeWidth={1.75} /> : <Moon className="h-4 w-4" strokeWidth={1.75} />}
            </button>
            <Link to="/auth" className={`${navLink} hidden text-sm sm:inline-flex`}>Sign in</Link>
            <Link to="/auth?tab=signup" className="inline-flex h-9 items-center whitespace-nowrap rounded-lg bg-accent px-3 text-sm sm:px-4 font-medium text-white transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:text-paper">Start free trial</Link>
            <button onClick={() => setMenu(!menu)} aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-2 transition-colors hover:bg-paper-raised hover:text-ink md:hidden">
              {menu ? <X className="h-4 w-4" strokeWidth={1.75} /> : <Menu className="h-4 w-4" strokeWidth={1.75} />}
            </button>
          </div>
        </div>
        {menu && (
          <nav className="drop-in border-t border-hair px-6 pb-4 pt-2 md:hidden">
            {[...links, ['/auth', 'Sign in'] as [string, string]].map(([href, label]) => (
              <a key={href} href={href} onClick={() => setMenu(false)} className="flex h-11 items-center border-b border-hair text-ink-2 transition-colors hover:text-ink">{label}</a>
            ))}
            <button onClick={toggle} className="flex h-11 w-full items-center gap-2 text-ink-2 transition-colors hover:text-ink">
              {dark ? <Sun className="h-4 w-4" strokeWidth={1.75} /> : <Moon className="h-4 w-4" strokeWidth={1.75} />}{dark ? 'Light mode' : 'Dark mode'}
            </button>
          </nav>
        )}
      </header>
      <Outlet />
      <footer className="border-t border-hair">
        <div className="mx-auto grid max-w-6xl gap-12 px-6 py-16 md:grid-cols-4">
          <div className="md:col-span-2">
            <Logo />
            <p className="mt-4 max-w-sm text-sm leading-6 text-ink-2">One workspace for every Facebook Page you run: a shared Messenger inbox, labelled leads, and Utility updates sent at a steady pace.</p>
            <p className="mt-4 max-w-sm text-xs leading-5 text-ink-3">Page Hero is an independent product and is not affiliated with, endorsed or sponsored by Meta Platforms, Inc. Facebook and Messenger are trademarks of Meta.</p>
          </div>
          <div>
            <p className="text-sm font-medium">Product</p>
            <ul className="mt-4 space-y-2 text-sm text-ink-2">
              <li><a href="/#features" className="transition-colors hover:text-ink">Features</a></li>
              <li><a href="/#pricing" className="transition-colors hover:text-ink">Pricing</a></li>
              <li><Link to="/auth" className="transition-colors hover:text-ink">Sign in</Link></li>
            </ul>
          </div>
          <div>
            <p className="text-sm font-medium">Legal &amp; support</p>
            <ul className="mt-4 space-y-2 text-sm text-ink-2">
              <li><Link to="/privacy" className="transition-colors hover:text-ink">Privacy policy</Link></li>
              <li><Link to="/terms" className="transition-colors hover:text-ink">Terms &amp; conditions</Link></li>
              <li><a href={`mailto:${support.data?.email ?? 'support@pagehero.example'}`} className="transition-colors hover:text-ink">Email support</a></li>
            </ul>
          </div>
        </div>
        <div className="mx-auto max-w-6xl border-t border-hair px-6 py-6 text-xs text-ink-3">© {new Date().getFullYear()} Page Hero. All rights reserved.</div>
      </footer>
      <SupportWidget number={support.data?.whatsapp} email={support.data?.email} />
    </div>
  );
}
