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
/** Customer details that can fill a placeholder. Meta shares a customer's name with a Page, and nothing like a city, age or school. */
export const PERSON_TAGS = [{ tag: 'first_name', label: 'First name', example: 'Alex' }, { tag: 'last_name', label: 'Last name', example: 'Khan' }, { tag: 'name', label: 'Full name', example: 'Alex Khan' }] as const;
export type PersonTag = (typeof PERSON_TAGS)[number]['tag'];
/** Shows [first name] and so on where each customer's own detail will go. */
export const showTags = (value: string) => value.replace(/\{(first_name|last_name|name)\}/g, (_, t) => (t === 'name' ? '[customer’s name]' : `[${t.replace('_', ' ')}]`));

/** Fills the name tags in for one customer, the way the server does when it sends. */
export function fillTags(value: string, fullName: string) {
  const [first, ...rest] = (fullName.trim() || 'there').split(/\s+/);
  const by: Record<string, string> = { first_name: first, last_name: rest.join(' ') || first, name: [first, ...rest].join(' ') };
  return value.replace(/\{(first_name|last_name|name)\}/g, (_, t) => by[t]);
}

/** What the team calls a template. Ones from Meta only have Meta's own name, like order_confirmation. */
export const templateTitle = (t: { title?: string | null; name: string }) => t.title ?? (t.name[0].toUpperCase() + t.name.slice(1)).replace(/_/g, ' ');

/**
 * The text while someone writes it: {first_name} and so on for the name tags, and {=#10482} for any other detail a copied
 * template brings along, holding its example. Meta gets numbered placeholders instead.
 */
export const DRAFT_TOKEN = /\{(first_name|last_name|name)\}|\{=([^{}]*)\}/g;
export function toMeta(draft: string) {
  const seen: string[] = [];
  const body = draft.trim().replace(DRAFT_TOKEN, (token) => {
    if (!seen.includes(token)) seen.push(token);
    return `{{${seen.indexOf(token) + 1}}}`;
  });
  return {
    body,
    tags: seen.map((s) => PERSON_TAGS.find((t) => s === `{${t.tag}}`)?.tag ?? null),
    examples: seen.map((s) => PERSON_TAGS.find((t) => s === `{${t.tag}}`)?.example ?? s.slice(2, -1)),
  };
}
export const toDraft = (t: { body_text: string; example_values: string[]; variables_count: number; variable_tags?: (PersonTag | null)[] }) => {
  const start = startingValues(t, '{first_name}');
  return t.body_text.replace(/\{\{(\d+)\}\}/g, (_, n) => start[n - 1] || `{=${(t.example_values?.[n - 1] || `Detail ${n}`).replace(/[{}]/g, '')}}`);
};

/**
 * What to start a template's values with. Example values never go out: a tagged placeholder becomes {first_name} and
 * so on, which is each customer's own, a name becomes {name}, and the rest stays empty until someone fills it in.
 */
export const startingValues = (t: { body_text: string; example_values: string[]; variables_count: number; variable_tags?: (PersonTag | null)[] }, name = '{name}') =>
  Array.from({ length: t.variables_count }, (_, i) =>
    t.variable_tags?.[i] ? `{${t.variable_tags[i]}}`
      : t.example_values?.[i] === 'Alex' || new RegExp(`\\b(hi|hello|hey|dear|hola|bonjour|salam)\\s+\\{\\{${i + 1}\\}\\}`, 'i').test(t.body_text) ? name : '');
/** Every detail in it is a customer's own name, so it can go to many people with nothing to type. */
export const fillsItself = (t: Parameters<typeof startingValues>[0]) => startingValues(t).every(Boolean);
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
