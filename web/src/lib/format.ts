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

/**
 * What to start a template's values with. Example values never go out: a name becomes {name}, which is each
 * customer's own name, and the rest stays empty until someone fills it in.
 */
export const startingValues = (t: { body_text: string; example_values: string[]; variables_count: number }, name = '{name}') =>
  Array.from({ length: t.variables_count }, (_, i) =>
    t.example_values?.[i] === 'Alex' || new RegExp(`\\b(hi|hello|hey|dear|hola|bonjour|salam)\\s+\\{\\{${i + 1}\\}\\}`, 'i').test(t.body_text) ? name : '');
export const exampleHint = (t: { example_values: string[] }, i: number) => (t.example_values?.[i] ? `e.g. ${t.example_values[i]}` : `Value for {{${i + 1}}}`);
/** "Today", "Yesterday" or the date, for the heading above each day's rows. */
function dayLabel(d: Date) {
  const now = new Date();
  const back = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n).toDateString();
  if (d.toDateString() === back(0)) return 'Today';
  if (d.toDateString() === back(1)) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } as const : {}) });
}
/** Splits rows that are already in time order into days. */
export function byDay<T>(items: T[], at: (item: T) => string) {
  const days: { label: string; items: T[] }[] = [];
  for (const i of items) {
    const label = dayLabel(new Date(at(i)));
    if (days.at(-1)?.label === label) days.at(-1)!.items.push(i); else days.push({ label, items: [i] });
  }
  return days;
}
