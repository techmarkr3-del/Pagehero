/**
 * Utility-template validation. Runs server-side (authoritative) and is mirrored in the web client.
 * This app uses positional placeholders ({{1}}, {{2}}, …) everywhere — never named ones.
 */
const PROMO_WORDS = [
  'sale', 'discount', '% off', 'percent off', 'limited time', 'buy now', 'shop now', 'promo', 'coupon', 'deal',
  'offer ends', 'free gift', 'special offer', 'black friday', 'cyber monday', 'flash sale', 'exclusive offer',
  'save big', 'act now', 'don’t miss', "don't miss", 'hurry', 'clearance', 'lowest price', 'best price', 'bogo',
];

export interface TemplateIssue { code: string; message: string }

export function extractPlaceholders(body: string): string[] {
  return [...body.matchAll(/\{\{([^{}]*)\}\}/g)].map((m) => m[1]);
}

export function validateUtilityTemplate(input: { name: string; body: string; examples: string[]; header?: string | null }): TemplateIssue[] {
  const issues: TemplateIssue[] = [];
  const { body } = input;
  if (!/^[a-z0-9_]{1,512}$/.test(input.name)) issues.push({ code: 'name', message: 'Name must use lowercase letters, numbers and underscores only' });
  if (!body.trim()) issues.push({ code: 'empty', message: 'Body text is required' });
  if (body.length > 1024) issues.push({ code: 'length', message: 'Body must be 1024 characters or fewer' });

  // Malformed braces: any brace not part of a well-formed {{…}} pair.
  const stripped = body.replace(/\{\{[^{}]*\}\}/g, '');
  if (/[{}]/.test(stripped)) issues.push({ code: 'braces', message: 'Malformed braces — placeholders look like {{1}}' });

  const ph = extractPlaceholders(body);
  ph.forEach((p) => {
    if (!/^\d+$/.test(p)) issues.push({ code: 'placeholder_chars', message: `Placeholder {{${p}}} must be a number like {{1}} (no letters, spaces or symbols)` });
  });
  const nums = ph.filter((p) => /^\d+$/.test(p)).map(Number);
  const uniq = [...new Set(nums)];
  if (uniq.length) {
    const sorted = [...uniq].sort((a, b) => a - b);
    if (sorted[0] !== 1 || sorted.some((n, i) => n !== i + 1)) issues.push({ code: 'sequence', message: 'Placeholders must be sequential, starting at {{1}}' });
    const firstSeen = uniq;
    if (firstSeen.some((n, i) => n !== i + 1)) issues.push({ code: 'order', message: 'Placeholders must appear in order ({{1}} before {{2}})' });
  }
  const trimmed = body.trim();
  if (/^\{\{[^{}]*\}\}/.test(trimmed)) issues.push({ code: 'leading', message: 'Body cannot start with a placeholder' });
  if (/\{\{[^{}]*\}\}[.!?]?$/.test(trimmed)) issues.push({ code: 'trailing', message: 'Body cannot end with a placeholder' });
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  if (uniq.length && words < uniq.length * 3 + 2) issues.push({ code: 'density', message: 'Too many placeholders for the message length — add more fixed text' });
  if (input.examples.length < uniq.length || input.examples.slice(0, uniq.length).some((e) => !e?.trim()))
    issues.push({ code: 'examples', message: 'Every placeholder needs a realistic example value' });
  const promo = detectPromotional(`${input.header ?? ''} ${body}`);
  if (promo.length) issues.push({ code: 'promotional', message: `Reads as marketing, not a transactional update (${promo.join(', ')}). Utility templates must be transactional.` });
  return issues;
}

export function detectPromotional(text: string): string[] {
  const t = text.toLowerCase();
  return PROMO_WORDS.filter((w) => t.includes(w));
}

export function renderTemplate(body: string, values: string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_, n) => values[Number(n) - 1] ?? `{{${n}}}`);
}
