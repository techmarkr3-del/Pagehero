import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from './lib/auth';
import { AppShell } from './components/AppShell';
import { Spinner } from './components/ui';
import { MarketingLayout } from './pages/marketing/Layout';
import { Home } from './pages/marketing/Home';
import { AuthPage, TokenPage } from './pages/marketing/Auth';
import { Privacy, Terms } from './pages/marketing/Legal';
import { Dashboard } from './pages/app/Dashboard';
import { PagesScreen } from './pages/app/Pages';
import { Leads } from './pages/app/Leads';
import { Labels } from './pages/app/Labels';
import { Inbox } from './pages/app/Inbox';
import { Library } from './pages/app/Library';
import { CampaignDetail, CampaignList, CampaignWizard } from './pages/app/Campaigns';
import { Logs } from './pages/app/Logs';
import { Activity, Billing, Profile, Referrals } from './pages/app/Account';
import { Employees, Security } from './pages/app/Team';
import { AdminAccount, AdminAccounts, AdminAudit, AdminLayout, AdminLogin, AdminOverview, AdminPayments, AdminPlans, AdminSettings } from './pages/admin/Admin';

function RequireAuth({ children }: { children: ReactNode }) {
  const { me, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Spinner />;
  if (!me) return <Navigate to={`/auth?next=${encodeURIComponent(loc.pathname)}`} replace />;
  return <>{children}</>;
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  return isAdmin ? <>{children}</> : <Navigate to="/dashboard" replace />;
}

/** Employees without dashboard access land on the first screen they can use. */
function Landing() {
  const { can } = useAuth();
  return <Navigate to={can('view_dashboard') ? '/dashboard' : can('view_inbox') ? '/inbox' : '/profile'} replace />;
}

export default function App() {
  return (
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
      </Route>
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/app" element={<Landing />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/pages" element={<PagesScreen />} />
        <Route path="/leads" element={<Leads />} />
        <Route path="/labels" element={<Labels />} />
        <Route path="/inbox" element={<Inbox />} />
        <Route path="/library" element={<Library />} />
        <Route path="/campaigns" element={<CampaignList />} />
        <Route path="/campaigns/new" element={<CampaignWizard />} />
        <Route path="/campaigns/:id" element={<CampaignDetail />} />
        <Route path="/logs" element={<Logs />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/referrals" element={<AdminOnly><Referrals /></AdminOnly>} />
        <Route path="/employees" element={<AdminOnly><Employees /></AdminOnly>} />
        <Route path="/security" element={<AdminOnly><Security /></AdminOnly>} />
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
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
