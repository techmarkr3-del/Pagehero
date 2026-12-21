import { q, one, type Queryable } from '../db.js';
import { z } from './validate.js';
import { ADMIN_ONLY, PRESETS, type Permission } from './permissions.js';

/** What one employee can see and which leads they get. Stored per employee, next to their permissions. */
export interface EmployeeAccess {
  customer_name: 'show' | 'mask';
  customer_photo: 'show' | 'blur' | 'hide';
  show_phone: boolean;
  show_email: boolean;
  show_psid: boolean;
  page_name: 'show' | 'mask' | 'hide';
  show_page_photo: boolean;
  show_page_link: boolean;
  lead_scope: 'all' | 'assigned_pages' | 'assigned_leads';
  campaign_approval: boolean;
}

export const accessSchema = z.object({
  customer_name: z.enum(['show', 'mask']),
  customer_photo: z.enum(['show', 'blur', 'hide']),
  show_phone: z.boolean(),
  show_email: z.boolean(),
  show_psid: z.boolean(),
  page_name: z.enum(['show', 'mask', 'hide']),
  show_page_photo: z.boolean(),
  show_page_link: z.boolean(),
  lead_scope: z.enum(['all', 'assigned_pages', 'assigned_leads']),
  campaign_approval: z.boolean(),
});

export const ACCESS_KEYS = Object.keys(accessSchema.shape) as (keyof EmployeeAccess)[];

/** Used when an employee has no row: sees as little as possible. */
export const LOCKED_ACCESS: EmployeeAccess = {
  customer_name: 'mask', customer_photo: 'hide', show_phone: false, show_email: false, show_psid: false,
  page_name: 'hide', show_page_photo: false, show_page_link: false, lead_scope: 'assigned_pages', campaign_approval: false,
};

export const FULL_ACCESS: EmployeeAccess = {
  customer_name: 'show', customer_photo: 'show', show_phone: true, show_email: true, show_psid: true,
  page_name: 'show', show_page_photo: true, show_page_link: true, lead_scope: 'all', campaign_approval: false,
};

/** The usual inbox setup: names and photos, no contact details. */
export const AGENT_ACCESS: EmployeeAccess = {
  customer_name: 'show', customer_photo: 'show', show_phone: false, show_email: false, show_psid: false,
  page_name: 'show', show_page_photo: true, show_page_link: true, lead_scope: 'assigned_pages', campaign_approval: false,
};

/** Old permission keys that used to control visibility. Not stored anymore; still accepted from older callers. */
export const LEGACY_VISIBILITY: Permission[] = ['view_full_name', 'view_profile_picture', 'view_phone', 'view_email', 'view_psid', 'view_page_identity'];

/** Builds access from the old view_* permissions, for callers (and pending invites) that still send them. */
export function accessFromLegacy(perms: string[]): EmployeeAccess {
  const has = (p: string) => perms.includes(p);
  return {
    customer_name: has('view_full_name') ? 'show' : 'mask',
    customer_photo: has('view_profile_picture') ? 'show' : 'hide',
    show_phone: has('view_phone'), show_email: has('view_email'), show_psid: has('view_psid'),
    page_name: has('view_page_identity') ? 'show' : 'hide',
    show_page_photo: has('view_page_identity'), show_page_link: has('view_page_identity'),
    lead_scope: 'assigned_pages', campaign_approval: false,
  };
}

/** Permissions as stored: no admin-only keys, no retired visibility keys, no duplicates. */
export function cleanPermissions(perms: string[]): Permission[] {
  return [...new Set(perms)].filter((p) => !ADMIN_ONLY.includes(p as Permission) && !LEGACY_VISIBILITY.includes(p as Permission)) as Permission[];
}

export const limitsSchema = z.object({
  max_campaigns_per_day: z.number().int().min(0).nullable(), max_messages_per_campaign: z.number().int().min(0).nullable(),
  max_messages_per_day: z.number().int().min(0).nullable(), max_scheduled_campaigns: z.number().int().min(0).nullable(),
}).partial();
export type Limits = z.infer<typeof limitsSchema>;

/** Role avatars: the web app maps each key to an icon and a color. */
export const ROLE_ICONS = ['tiger', 'cat', 'monkey', 'fox', 'rabbit', 'elephant', 'panda', 'dog', 'koala', 'penguin',
  // Icons from before the animal avatars; roles saved with them keep working.
  'chat', 'megaphone', 'ban', 'bookmark', 'headset', 'star', 'shield', 'user', 'users', 'zap', 'heart', 'moon', 'sun', 'briefcase', 'crown', 'rocket'] as const;
export const ROLE_COLORS = ['gray', 'black', 'white', 'stone', 'blue', 'emerald', 'amber', 'rose', 'violet', 'cyan', 'orange', 'pink'] as const;

/** Starting points every workspace has. Saved templates appear after these. */
export const BUILTIN_TEMPLATES = [
  { id: 'agent', name: 'Inbox agent', description: 'Reads and replies to conversations', builtin: true, icon: 'dog', color: 'blue',
    permissions: cleanPermissions(PRESETS.agent), access: AGENT_ACCESS, limits: {} as Limits },
  { id: 'campaigner', name: 'Campaigner', description: 'Inbox plus campaigns and labels', builtin: true, icon: 'fox', color: 'amber',
    permissions: cleanPermissions(PRESETS.campaigner), access: AGENT_ACCESS, limits: {} as Limits },
  { id: 'none', name: 'No access', description: 'Start empty and choose everything', builtin: true, icon: 'panda', color: 'stone',
    permissions: [] as Permission[], access: LOCKED_ACCESS, limits: {} as Limits },
];

export async function loadAccess(userId: string, db?: Queryable): Promise<EmployeeAccess> {
  const row = await one(`SELECT ${ACCESS_KEYS.join(', ')} FROM employee_access WHERE user_id=$1`, [userId], db);
  return row ?? { ...LOCKED_ACCESS };
}

export async function saveAccess(userId: string, a: EmployeeAccess, db?: Queryable) {
  const vals = ACCESS_KEYS.map((k) => a[k]);
  await q(`INSERT INTO employee_access (user_id, ${ACCESS_KEYS.join(', ')}) VALUES ($1, ${ACCESS_KEYS.map((_, i) => `$${i + 2}`).join(', ')})
           ON CONFLICT (user_id) DO UPDATE SET ${ACCESS_KEYS.map((k) => `${k}=EXCLUDED.${k}`).join(', ')}`, [userId, ...vals], db);
}

export async function saveLimits(userId: string, l: Limits, db?: Queryable) {
  await q(`INSERT INTO employee_limits (user_id, max_campaigns_per_day, max_messages_per_campaign, max_messages_per_day, max_scheduled_campaigns)
           VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id) DO UPDATE SET max_campaigns_per_day=$2, max_messages_per_campaign=$3, max_messages_per_day=$4, max_scheduled_campaigns=$5`,
    [userId, l.max_campaigns_per_day ?? null, l.max_messages_per_campaign ?? null, l.max_messages_per_day ?? null, l.max_scheduled_campaigns ?? null], db);
}
