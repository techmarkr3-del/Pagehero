import request from 'supertest';
import { createApp } from '../src/app.js';
import { migrate } from '../src/migrate.js';
import { seedBase } from '../src/seed.js';
import { one, q } from '../src/db.js';

export const app = createApp();
let ready: Promise<void> | null = null;
export const setup = () => (ready ??= (async () => { await migrate(false); await seedBase(); })());

let n = 0;
export const uniq = (p = 'u') => `${p}${Date.now().toString(36)}${(n++).toString(36)}@test.local`;

/** A supertest agent that keeps cookies and sends the CSRF header. */
export function client() {
  const agent = request.agent(app);
  const wrap = (m: 'get' | 'post' | 'put' | 'delete') => (url: string) => agent[m](url).set('x-requested-with', 'pagehero');
  return { agent, get: wrap('get'), post: wrap('post'), put: wrap('put'), del: wrap('delete') };
}

export async function signup(business = 'Acme') {
  const c = client();
  const email = uniq('owner');
  const r = await c.post('/api/auth/signup').send({ email, password: 'password123', name: 'Owner', business_name: business });
  if (r.status !== 201) throw new Error(`signup failed ${r.status} ${JSON.stringify(r.body)}`);
  const me = (await c.get('/api/auth/me')).body;
  return { c, email, tenantId: me.tenant.id as string, userId: me.user.id as string };
}

/** Connect the simulator's 3 Pages through the real OAuth endpoints. */
export async function connectPages(c: ReturnType<typeof client>) {
  const r = await c.get('/api/pages/connect');
  const url = new URL(r.body.url);
  const cb = await c.get(url.pathname + url.search);
  if (cb.status !== 302 || !cb.headers.location.includes('connected=')) throw new Error(`connect failed: ${cb.headers.location}`);
  return (await c.get('/api/pages')).body as any[];
}

/** A random PSID the simulator treats as reachable: it refuses any PSID ending in 13 (see meta/client.ts). */
const reachablePsid = () => { let p; do p = String(Math.floor(1e15 + Math.random() * 9e15)); while (p.endsWith('13')); return p; };

export async function inbound(c: ReturnType<typeof client>, pageId: string, name: string, psid: string = reachablePsid()) {
  const r = await c.post(`/api/pages/${pageId}/simulate-inbound`).send({ name, text: 'Hello there', psid });
  const lead = await one('SELECT id FROM leads WHERE psid=$1 AND page_id=$2', [r.body.psid, pageId]);
  return lead.id as string;
}

/** Create an employee directly (skipping the email) with permissions + Pages. */
export async function makeEmployee(owner: ReturnType<typeof client>, perms: string[], pageIds: string[]) {
  const email = uniq('emp');
  const r = await owner.post('/api/team/employees').send({ email, name: 'Emp', permissions: perms, page_ids: pageIds });
  if (r.status !== 201) throw new Error(`invite failed ${r.status} ${JSON.stringify(r.body)}`);
  const { devOutbox } = await import('../src/lib/email.js');
  const token = new URL(devOutbox.find((m) => m.to === email)!.text.match(/https?:\S+/)![0]).searchParams.get('token');
  const c = client();
  const acc = await c.post('/api/auth/invite/accept').send({ token, password: 'password123', name: 'Emp' });
  if (acc.status !== 200) throw new Error(`accept failed ${JSON.stringify(acc.body)}`);
  return { c, id: r.body.id as string, email };
}

export async function setSeats(tenantId: string, seats: number, quota?: number) {
  await q('UPDATE tenants SET employee_limit=$2 WHERE id=$1', [tenantId, seats]);
  if (quota !== undefined) await q('UPDATE tenants SET message_quota=$2 WHERE id=$1', [tenantId, quota]);
}

/** Change some of one employee's visibility settings, keeping the rest. */
export async function setAccess(owner: ReturnType<typeof client>, empId: string, patch: Record<string, unknown>) {
  const list = (await owner.get('/api/team/employees')).body.employees;
  const current = list.find((e: any) => e.id === empId).access;
  const r = await owner.put(`/api/team/employees/${empId}`).send({ access: { ...current, ...patch } });
  if (r.status !== 200) throw new Error(`setAccess failed ${r.status} ${JSON.stringify(r.body)}`);
}
