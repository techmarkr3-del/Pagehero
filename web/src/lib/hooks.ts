import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

/** Small data-fetching hook: { data, error, status, loading, reload }. `status` is the HTTP status of the error; 0 means the server wasn't reached. */
export function useApi<T = any>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null);
  const [loading, setLoading] = useState(!!url);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!url) return;
    const id = ++seq.current;
    setLoading(true);
    try {
      const d = await api.get<T>(url);
      if (id === seq.current) { setData(d); setError(null); setStatus(null); }
    } catch (e: any) {
      if (id === seq.current) { setError(e.message); setStatus(e.status ?? null); }
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [url]);
  useEffect(() => { reload(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [reload, ...deps]);
  return { data, setData, error, status, loading, reload };
}

/**
 * Text someone is still typing, kept for this tab so that switching chats or refreshing doesn't lose it.
 * `saved` is what the box holds when there is no draft. Setting the text back to `saved` ends the draft.
 */
export function useDraft(key: string, saved = '') {
  const id = `draft:${key}`;
  const [draft, setDraft] = useState<string | null>(() => sessionStorage.getItem(id));
  const set = (v: string) => {
    if (v === saved) { sessionStorage.removeItem(id); setDraft(null); return; }
    try { sessionStorage.setItem(id, v); } catch { /* storage is full: the text still stays on screen */ }
    setDraft(v);
  };
  return [draft ?? saved, set] as const;
}
export function clearDrafts() { for (const k of Object.keys(sessionStorage)) if (k.startsWith('draft:')) sessionStorage.removeItem(k); }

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

/** True while the screen matches a media query, such as `(min-width: 80rem)`. */
export function useMedia(query: string) {
  const [on, setOn] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const see = () => setOn(m.matches);
    see(); m.addEventListener('change', see);
    return () => m.removeEventListener('change', see);
  }, [query]);
  return on;
}
