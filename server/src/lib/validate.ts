import { z } from 'zod';
import { badRequest } from './errors.js';

export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) throw badRequest(r.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; '), r.error.issues);
  return r.data;
}

export const uuid = z.string().uuid();
export const pageQuery = (q: any) => ({
  limit: Math.min(Math.max(Number(q.limit) || 50, 1), 200),
  offset: Math.max(Number(q.offset) || 0, 0),
});
export { z };
