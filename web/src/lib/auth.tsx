import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { clearDrafts, connectRealtime, disconnectRealtime } from './hooks';

export interface Me {
  user: { id: string; email: string; name: string; role: 'customer_admin' | 'employee'; email_verified: boolean; avatar?: string | null };
  tenant: { id: string; name: string; status: string; plan_key: string; plan_name: string };
  subscription: { status: string; renews_at: string } | null;
  permissions: string[];
  visibility: any;
  usage: { used: number; limit: number; remaining: number };
  supportWhatsapp: string;
  supportEmail: string;
}

const Ctx = createContext<{ me: Me | null; loading: boolean; refresh: () => Promise<void>; can: (p: string) => boolean; isAdmin: boolean; logout: () => Promise<void>;
  /** Why the first check of the session failed, when it wasn't a refusal: the person may well still be signed in. */
  failed: string | null }>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try { setMe(await api.get<Me>('/api/auth/me')); setFailed(null); }
    catch (e: any) {
      // Only a refusal means signed out. After a network or server error, keep what is known and offer a retry.
      if (e.status === 401 || e.status === 403) { setMe(null); setFailed(null); } else setFailed(e.message);
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  // Signed out in another tab, or by an admin: leave the screen instead of showing it empty.
  useEffect(() => {
    const check = () => { api.get<Me>('/api/auth/me').catch((e) => { if (e.status === 401) setMe(null); }); };
    window.addEventListener('maybe-signed-out', check);
    return () => window.removeEventListener('maybe-signed-out', check);
  }, []);
  useEffect(() => { if (me) connectRealtime(); else disconnectRealtime(); }, [!!me]);
  const logout = async () => { await api.post('/api/auth/logout'); clearDrafts(); setMe(null); };
  const can = (p: string) => !!me && (me.user.role === 'customer_admin' || me.permissions.includes(p));
  return <Ctx.Provider value={{ me, loading, refresh, can, isAdmin: me?.user.role === 'customer_admin', logout, failed }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
