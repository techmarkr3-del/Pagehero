export class ApiError extends Error {
  status: number; code?: string; details?: any;
  constructor(status: number, message: string, code?: string, details?: any) { super(message); this.status = status; this.code = code; this.details = details; }
}

/**
 * True once the server is serving a newer build than the one in this tab.
 * Screens can disappear between builds, so the app reloads on the next navigation (see App.tsx).
 */
export let newBuildAvailable = false;
function checkBuild(res: Response) {
  const served = res.headers.get('x-app-build');
  if (served && served !== __BUILD_ID__) newBuildAvailable = true;
}

/** fetch, with a message people understand when the server can't be reached. */
async function reach(url: string, init: RequestInit) {
  try { return await fetch(url, init); } catch { throw new ApiError(0, 'Could not reach Page Hero. Check your internet connection.'); }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await reach(url, {
    method,
    credentials: 'include',
    headers: { 'x-requested-with': 'pagehero', ...(body && !isForm ? { 'content-type': 'application/json' } : {}) },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  checkBuild(res);
  if (res.status === 401 && !url.startsWith('/api/admin') && url !== '/api/auth/me') window.dispatchEvent(new Event('maybe-signed-out'));
  const text = await res.text();
  // A screen from an older build calling an endpoint that no longer exists: load the new version instead of showing "Not found".
  if (newBuildAvailable && (res.status === 404 || res.status === 410) && method === 'GET') { window.location.reload(); return new Promise<T>(() => {}); }
  const data = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`, data?.code, data?.details);
  return data as T;
}

/** Downloads a file from the API; a refusal throws ApiError instead of opening a raw JSON page. */
export async function download(url: string, filename: string) {
  const res = await reach(url, { credentials: 'include' });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.error ?? `Download failed (${res.status})`);
  }
  const href = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = href; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export const api = {
  get: <T = any>(url: string) => request<T>('GET', url),
  post: <T = any>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  put: <T = any>(url: string, body?: unknown) => request<T>('PUT', url, body ?? {}),
  del: <T = any>(url: string, body?: unknown) => request<T>('DELETE', url, body),
};
