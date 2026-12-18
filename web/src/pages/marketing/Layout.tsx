import { Link, Outlet } from 'react-router-dom';
import { Logo } from '../../components/ui';
import { SupportWidget } from '../../components/AppShell';
import { useApi } from '../../lib/hooks';

export function MarketingLayout() {
  const support = useApi<any>('/api/public/support');
  return (
    <div className="min-h-full bg-white dark:bg-slate-950">
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur dark:border-slate-800 dark:bg-slate-950/80">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-5">
          <Link to="/"><Logo /></Link>
          <nav className="hidden gap-6 text-sm font-medium text-slate-600 md:flex dark:text-slate-400">
            <a href="/#features" className="hover:text-slate-900 dark:hover:text-white">Features</a>
            <a href="/#how" className="hover:text-slate-900 dark:hover:text-white">How it works</a>
            <a href="/#pricing" className="hover:text-slate-900 dark:hover:text-white">Pricing</a>
            <a href="/#faq" className="hover:text-slate-900 dark:hover:text-white">FAQ</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link to="/auth" className="rounded-lg px-3 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800">Sign in</Link>
            <Link to="/auth?tab=signup" className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">Start free trial</Link>
          </div>
        </div>
      </header>
      <Outlet />
      <footer className="border-t border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-4">
          <div className="md:col-span-2">
            <Logo />
            <p className="muted mt-3 max-w-sm text-sm">One workspace for every Facebook Page you run: a shared Messenger inbox, organised leads, and compliant Utility updates sent at a steady, safe pace.</p>
            <p className="muted mt-4 text-xs">Page Hero is an independent product and is not affiliated with, endorsed or sponsored by Meta Platforms, Inc. Facebook and Messenger are trademarks of Meta.</p>
          </div>
          <div>
            <p className="text-sm font-semibold">Product</p>
            <ul className="muted mt-3 space-y-2 text-sm"><li><a href="/#features">Features</a></li><li><a href="/#pricing">Pricing</a></li><li><Link to="/auth">Sign in</Link></li></ul>
          </div>
          <div>
            <p className="text-sm font-semibold">Legal & support</p>
            <ul className="muted mt-3 space-y-2 text-sm">
              <li><Link to="/privacy">Privacy policy</Link></li><li><Link to="/terms">Terms & conditions</Link></li>
              <li><a href={`mailto:${support.data?.email ?? 'support@pagehero.example'}`}>Email support</a></li>
            </ul>
          </div>
        </div>
        <p className="muted border-t border-slate-200 py-5 text-center text-xs dark:border-slate-800">© {new Date().getFullYear()} Page Hero. All rights reserved.</p>
      </footer>
      <SupportWidget number={support.data?.whatsapp} />
    </div>
  );
}
