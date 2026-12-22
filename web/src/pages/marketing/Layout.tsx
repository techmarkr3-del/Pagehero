import { Link, Outlet } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../lib/theme';
import { Logo } from '../../components/ui';
import { SupportWidget } from '../../components/AppShell';
import { useApi } from '../../lib/hooks';

const navLink = 'rounded-md px-3 py-2 text-ink-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent';

export function MarketingLayout() {
  const support = useApi<any>('/api/public/support');
  const { dark, toggle } = useTheme();
  return (
    <div className="min-h-full bg-paper pt-3 text-ink">
      <header className="sticky top-3 z-30 mx-auto w-[calc(100%-1.5rem)] max-w-[980px] rounded-full bg-paper-card/90 shadow-[0_12px_36px_-16px_rgb(31_27_22/0.4)] ring-1 ring-hair backdrop-blur">
        <div className="flex h-16 items-center gap-4 pl-6 pr-3">
          <Link to="/" className="text-ink"><Logo /></Link>
          <nav className="hidden items-center text-sm md:flex">
            <a href="/#features" className={navLink}>Features</a>
            <a href="/#how" className={navLink}>How it works</a>
            <a href="/#pricing" className={navLink}>Pricing</a>
            <a href="/#faq" className={navLink}>FAQ</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={toggle} title={dark ? 'Switch to light mode' : 'Switch to dark mode'} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-2 transition-colors hover:bg-paper-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
              {dark ? <Sun className="h-4 w-4" strokeWidth={1.75} /> : <Moon className="h-4 w-4" strokeWidth={1.75} />}
            </button>
            <Link to="/auth" className={`${navLink} whitespace-nowrap text-sm`}>Sign in</Link>
            <Link to="/auth?tab=signup" className="hidden h-10 items-center rounded-full bg-accent px-5 text-sm font-medium text-white transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:text-paper sm:inline-flex">Start free trial</Link>
          </div>
        </div>
      </header>
      <Outlet />
      <footer>
        <div className="mx-auto grid max-w-[1280px] gap-12 px-6 py-16 md:grid-cols-4">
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
        <div className="mx-auto max-w-[1280px] border-t border-hair px-6 py-6 text-xs text-ink-3">© {new Date().getFullYear()} Page Hero. All rights reserved.</div>
      </footer>
      <SupportWidget number={support.data?.whatsapp} email={support.data?.email} />
    </div>
  );
}
