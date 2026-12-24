import { z } from 'zod';
import { badRequest } from './errors.js';

export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) throw badRequest(r.error.issues.map(friendly).join('; '), r.error.issues);
  return r.data;
}

/** Turns a validation issue into a sentence a customer can act on, e.g. "Email: enter a valid email address". */
function friendly(i: z.ZodIssue): string {
  const field = i.path.filter((p) => typeof p === 'string').join(' ').replace(/_/g, ' ');
  const label = field ? field[0].toUpperCase() + field.slice(1) : 'Input';
  let msg = i.message;
  if (/invalid email/i.test(msg)) msg = 'enter a valid email address';
  else if (i.code === 'too_small' && i.type === 'string') msg = Number(i.minimum) <= 1 ? 'this field is required' : `use at least ${i.minimum} characters`;
  else if (i.code === 'too_big' && i.type === 'string') msg = `use at most ${i.maximum} characters`;
  else if (/^Required$/i.test(msg)) msg = 'this field is required';
  return `${label}: ${msg}`;
}

export const uuid = z.string().uuid();
/** Part of a LIKE pattern that matches exactly what was typed, so % and _ are not wildcards. */
export const likeTerm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[\\%_]/g, '\\$&');

export const pageQuery = (q: any) => ({
  limit: Math.min(Math.max(Number(q.limit) || 50, 1), 200),
  offset: Math.max(Number(q.offset) || 0, 0),
});
export { z };
