import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

/** Small data-fetching hook: { data, error, loading, reload }. */
export function useApi<T = any>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!url);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!url) return;
    const id = ++seq.current;
    setLoading(true);
    try {
      const d = await api.get<T>(url);
      if (id === seq.current) { setData(d); setError(null); }
    } catch (e: any) {
      if (id === seq.current) setError(e.message);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [url]);
  useEffect(() => { reload(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [reload, ...deps]);
  return { data, setData, error, loading, reload };
}

type Handler = (data: any) => void;
const listeners = new Map<string, Set<Handler>>();
let es: EventSource | null = null;

/** One shared SSE connection for the signed-in session. */
export function connectRealtime() {
  if (es) return;
  es = new EventSource('/api/auth/events', { withCredentials: true });
  for (const ev of ['message', 'reaction', 'campaign', 'notification', 'template']) {
    es.addEventListener(ev, (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      listeners.get(ev)?.forEach((h) => h(data));
    });
  }
  es.onerror = () => { /* the browser reconnects automatically */ };
}
export function disconnectRealtime() { es?.close(); es = null; }

export function useRealtime(event: string, handler: Handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const h: Handler = (d) => ref.current(d);
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event)!.add(h);
    return () => { listeners.get(event)!.delete(h); };
  }, [event]);
}
