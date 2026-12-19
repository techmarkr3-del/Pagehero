export const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString());
export const money = (n: number | string | null | undefined) => (n == null ? 'Custom' : `$${Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`);
export function ago(d: string | Date | null | undefined) {
  if (!d) return '—';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(d).toLocaleDateString();
}
export const dt = (d: string | null | undefined) => (d ? new Date(d).toLocaleString() : '—');
export const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
export const renderTemplate = (body: string, values: string[]) => body.replace(/\{\{(\d+)\}\}/g, (_, n) => values[Number(n) - 1] || `{{${n}}}`);
export const placeholderCount = (body: string) => new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => m[1])).size;
/** One date format across the app, for example 18 Jan 2027. */
export const day = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
