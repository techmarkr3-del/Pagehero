import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { connectRealtime, disconnectRealtime } from './hooks';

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

const Ctx = createContext<{ me: Me | null; loading: boolean; refresh: () => Promise<void>; can: (p: string) => boolean; isAdmin: boolean; logout: () => Promise<void> }>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try { setMe(await api.get<Me>('/api/auth/me')); } catch { setMe(null); } finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { if (me) connectRealtime(); else disconnectRealtime(); }, [!!me]);
  const logout = async () => { await api.post('/api/auth/logout'); setMe(null); };
  const can = (p: string) => !!me && (me.user.role === 'customer_admin' || me.permissions.includes(p));
  return <Ctx.Provider value={{ me, loading, refresh, can, isAdmin: me?.user.role === 'customer_admin', logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
