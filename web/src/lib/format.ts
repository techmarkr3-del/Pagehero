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
const shiftPlaceholders = (text: string, above: number, by: number) => text.replace(/\{\{(\d+)\}\}/g, (m, n) => (Number(n) > above ? `{{${Number(n) + by}}}` : m));
/** Puts a new placeholder where the cursor is and renumbers the later ones, since Meta wants them in order. */
export function addPlaceholder(body: string, at: number) {
  // A cursor inside {{1}} moves to the end of it.
  for (const m of body.matchAll(/\{\{\d+\}\}/g)) if (at > m.index && at < m.index + m[0].length) at = m.index + m[0].length;
  const before = body.slice(0, at), after = body.slice(at);
  const n = Math.max(0, ...[...before.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]))) + 1;
  const head = `${before}${before && !/\s$/.test(before) ? ' ' : ''}{{${n}}}`;
  return { body: head + (/^[\p{L}\p{N}{]/u.test(after) ? ' ' : '') + shiftPlaceholders(after, n - 1, 1), n, cursor: head.length };
}
/** Takes {{n}} out of the text and closes the gap in the numbering. */
export const removePlaceholder = (body: string, n: number) => shiftPlaceholders(body.replace(new RegExp(` ?\\{\\{${n}\\}\\}`, 'g'), ''), n, -1);

/** Customer details that can fill a placeholder. Meta shares a customer's name with a Page, and nothing like a city, age or school. */
export const PERSON_TAGS = [{ tag: 'first_name', label: 'First name', example: 'Alex' }, { tag: 'last_name', label: 'Last name', example: 'Khan' }, { tag: 'name', label: 'Full name', example: 'Alex Khan' }] as const;
export type PersonTag = (typeof PERSON_TAGS)[number]['tag'];
/** Shows [first name] and so on where each customer's own detail will go. */
export const showTags = (value: string) => value.replace(/\{(first_name|last_name|name)\}/g, (_, t) => (t === 'name' ? '[customer’s name]' : `[${t.replace('_', ' ')}]`));

/**
 * What to start a template's values with. Example values never go out: a tagged placeholder becomes {first_name} and
 * so on, which is each customer's own, a name becomes {name}, and the rest stays empty until someone fills it in.
 */
export const startingValues = (t: { body_text: string; example_values: string[]; variables_count: number; variable_tags?: (PersonTag | null)[] }, name = '{name}') =>
  Array.from({ length: t.variables_count }, (_, i) =>
    t.variable_tags?.[i] ? `{${t.variable_tags[i]}}`
      : t.example_values?.[i] === 'Alex' || new RegExp(`\\b(hi|hello|hey|dear|hola|bonjour|salam)\\s+\\{\\{${i + 1}\\}\\}`, 'i').test(t.body_text) ? name : '');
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
