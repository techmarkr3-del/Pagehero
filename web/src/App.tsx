import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect, useRef, type ReactNode } from 'react';
import { newBuildAvailable } from './lib/api';
import { useAuth } from './lib/auth';
import { AppShell } from './components/AppShell';
import { Loading, NoAccess, Spinner } from './components/ui';
import { MarketingLayout } from './pages/marketing/Layout';
import { Home } from './pages/marketing/Home';
import { AuthPage, TokenPage } from './pages/marketing/Auth';
import { NotFound } from './pages/marketing/NotFound';
import { Privacy, Terms } from './pages/marketing/Legal';
import { Dashboard } from './pages/app/Dashboard';
import { PagesScreen } from './pages/app/Pages';
import { Leads } from './pages/app/Leads';
import { Labels } from './pages/app/Labels';
import { Inbox } from './pages/app/Inbox';
import { Library } from './pages/app/Library';
import { CampaignDetail, CampaignList, CampaignWizard } from './pages/app/Campaigns';
import { Logs } from './pages/app/Logs';
import { Activity } from './pages/app/Activity';
import { Billing, Profile, Referrals } from './pages/app/Account';
import { Employees } from './pages/app/Team';
import { AdminAccount, AdminAccounts, AdminAudit, AdminLayout, AdminLogin, AdminOverview, AdminPayments, AdminPlans, AdminSettings } from './pages/admin/Admin';

function RequireAuth({ children }: { children: ReactNode }) {
  const { me, loading, failed, refresh } = useAuth();
  const loc = useLocation();
  if (loading) return <Spinner />;
  if (!me && failed) return <Loading error={failed} retry={refresh} />;
  if (!me) return <Navigate to={`/auth?next=${encodeURIComponent(loc.pathname)}`} replace />;
  return <>{children}</>;
}

/** Renders a no-access screen when the person holds none of the listed permissions. */
function Need({ any, what, children }: { any: string[]; what: string; children: ReactNode }) {
  const { can } = useAuth();
  return any.some(can) ? <>{children}</> : <NoAccess what={what} />;
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  return isAdmin ? <>{children}</> : <Navigate to="/app" replace />;
}

/** Employees without dashboard access land on the first screen they can use. */
function Landing() {
  const { can } = useAuth();
  const first: [string, string][] = [['view_dashboard', '/dashboard'], ['view_inbox', '/inbox'], ['view_leads', '/leads'], ['create_campaigns', '/campaigns'],
    ['view_campaign_results', '/campaigns'], ['manage_templates', '/library'], ['view_logs', '/logs'], ['view_pages', '/pages']];
  return <Navigate to={first.find(([p]) => can(p))?.[1] ?? '/profile'} replace />;
}

/** After a deploy, the next click to another screen loads the new version instead of running old code. */
function ReloadOnNewBuild() {
  const loc = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (newBuildAvailable) window.location.reload();
  }, [loc.pathname]);
  return null;
}

export default function App() {
  return (<>
    <ReloadOnNewBuild />
    <Routes>
      <Route element={<MarketingLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/reset-password" element={<TokenPage kind="reset" />} />
        <Route path="/verify-email" element={<TokenPage kind="verify" />} />
        <Route path="/confirm-email" element={<TokenPage kind="confirm" />} />
        <Route path="/invite" element={<TokenPage kind="invite" />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/app" element={<Landing />} />
        <Route path="/dashboard" element={<Need any={['view_dashboard']} what="the dashboard"><Dashboard /></Need>} />
        <Route path="/pages" element={<Need any={['view_pages']} what="Facebook Pages"><PagesScreen /></Need>} />
        <Route path="/leads" element={<Need any={['view_leads']} what="leads"><Leads /></Need>} />
        <Route path="/labels" element={<Need any={['manage_labels', 'view_leads']} what="labels"><Labels /></Need>} />
        <Route path="/inbox" element={<Need any={['view_inbox']} what="conversations"><Inbox /></Need>} />
        <Route path="/library" element={<Library />} />
        <Route path="/campaigns" element={<Need any={['create_campaigns', 'view_campaign_results']} what="campaigns"><CampaignList /></Need>} />
        <Route path="/campaigns/new" element={<Need any={['create_campaigns']} what="creating campaigns"><CampaignWizard /></Need>} />
        <Route path="/campaigns/:id" element={<Need any={['view_campaign_results']} what="campaign results"><CampaignDetail /></Need>} />
        <Route path="/logs" element={<Need any={['view_logs']} what="message logs"><Logs /></Need>} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/settings" element={<Navigate to="/profile#account" replace />} />
        <Route path="/referrals" element={<AdminOnly><Referrals /></AdminOnly>} />
        <Route path="/employees" element={<AdminOnly><Employees /></AdminOnly>} />
        {/* What employees can see is now set on each employee. Old links land there. */}
        <Route path="/security" element={<Navigate to="/employees" replace />} />
        <Route path="/activity" element={<AdminOnly><Activity /></AdminOnly>} />
        <Route path="/billing" element={<AdminOnly><Billing /></AdminOnly>} />
      </Route>
      <Route path="/admin/login" element={<AdminLogin />} />
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<AdminOverview />} />
        <Route path="payments" element={<AdminPayments />} />
        <Route path="accounts" element={<AdminAccounts />} />
        <Route path="accounts/:id" element={<AdminAccount />} />
        <Route path="plans" element={<AdminPlans />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="audit" element={<AdminAudit />} />
      </Route>
    </Routes>
  </>);
}
