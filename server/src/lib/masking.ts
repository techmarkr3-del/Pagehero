import type { Actor } from './actor.js';

/** Masks roughly 75% of a name server-side: "Muhammad Ahmed Khan" → "Muhamm** ***** ****". */
export function maskName(name: string): string {
  if (!name) return name;
  const letters = name.replace(/\s/g, '').length;
  let keep = Math.max(1, Math.ceil(letters * 0.25));
  let out = '';
  for (const ch of name) {
    if (/\s/.test(ch)) { out += ch; continue; }
    if (keep > 0) { out += ch; keep--; } else out += '*';
  }
  return out;
}

const escapeRe = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Hides a customer's name inside message text, e.g. a campaign that filled in {name}.
 * The whole name is masked the same way as everywhere else; then any single part of it left over
 * (such as just the first name) is masked too. Matching ignores case.
 */
export function hideNameIn(text: string | null | undefined, name: string | null | undefined): string | null | undefined {
  if (!text || !name?.trim()) return text;
  const full = name.trim();
  let out = text.replace(new RegExp(escapeRe(full), 'gi'), maskName(full));
  for (const part of new Set(full.split(/\s+/).filter((w) => w.length >= 3))) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(part)}(?![\\p{L}\\p{N}])`, 'giu'), maskName(part));
  }
  return out;
}

export const maskPhone = (p?: string | null) => (p ? p.replace(/\d(?=\d{2})/g, '•') : p);
export const maskEmail = (e?: string | null) => (e ? e.replace(/^(.).*(@.*)$/, '$1•••$2') : e);
export const maskPsid = (p: string) => (p.length > 4 ? '•'.repeat(p.length - 4) + p.slice(-4) : '••••');

export interface Visibility {
  fullName: boolean; photo: 'show' | 'blur' | 'hide'; phone: boolean; email: boolean; psid: boolean;
  notes: boolean; labels: boolean; history: boolean; pageIdentity: { name: 'show' | 'mask' | 'hide'; photo: boolean; link: boolean };
}

/** What this viewer may see, from their own access settings and permissions. */
export function visibilityFor(actor: Actor): Visibility {
  if (actor.role === 'customer_admin') {
    return { fullName: true, photo: 'show', phone: true, email: true, psid: true, notes: true, labels: true, history: true,
      pageIdentity: { name: 'show', photo: true, link: true } };
  }
  const x = actor.access, can = (p: Parameters<Actor['can']>[0]) => actor.can(p);
  return {
    fullName: x.customer_name === 'show',
    photo: x.customer_photo,
    phone: x.show_phone,
    email: x.show_email,
    psid: x.show_psid,
    notes: can('view_notes'),
    labels: can('view_labels'),
    history: can('view_conversation_history'),
    pageIdentity: { name: x.page_name, photo: x.show_page_photo, link: x.show_page_link },
  };
}

/** Lead → API shape. Restricted fields are replaced before they leave the server. */
export function presentLead(lead: any, v: Visibility) {
  const out: any = { ...lead };
  out.name = v.fullName ? lead.name : maskName(lead.name);
  if (!v.fullName && 'last_message_preview' in lead) out.last_message_preview = hideNameIn(lead.last_message_preview, lead.name);
  out.name_masked = !v.fullName;
  if (v.photo === 'hide') out.profile_pic_url = null;
  out.photo_mode = v.photo === 'show' ? 'show' : v.photo;
  // A "blurred" photo is served as a placeholder: the original URL never reaches the browser.
  if (v.photo === 'blur') out.profile_pic_url = null;
  if (!v.phone) out.phone = lead.phone ? maskPhone(lead.phone) : null;
  if (!v.email) out.email = lead.email ? maskEmail(lead.email) : null;
  if (!v.psid) out.psid = maskPsid(lead.psid);
  if (!v.notes) delete out.notes;
  if (!v.labels) out.labels = [];
  if ('page_name' in lead || 'page_picture_url' in lead) Object.assign(out, presentPageFields(lead, v, 'page_'));
  return out;
}

/** A Page's name as this viewer may see it: in full, partly masked, or replaced by a short code from its id. */
export function pageName(name: string | null | undefined, pageId: unknown, v: Visibility): string {
  if (v.pageIdentity.name === 'show') return name ?? '';
  if (v.pageIdentity.name === 'mask' && name) return maskName(name);
  return `Page ${String(pageId ?? '').replace(/-/g, '').slice(0, 4).toUpperCase()}`;
}

export function presentPageFields(row: any, v: Visibility, prefix = '') {
  const o: any = {};
  const nameKey = prefix ? `${prefix}name` : 'name';
  o[nameKey] = pageName(row[nameKey], row[prefix ? 'page_id' : 'id'], v);
  o[`${prefix}picture_url`] = v.pageIdentity.photo ? row[`${prefix}picture_url`] ?? null : null;
  o[`${prefix}link`] = v.pageIdentity.link ? row[`${prefix}link`] ?? null : null;
  if (!prefix) o.fb_page_id = v.pageIdentity.link ? row.fb_page_id : null;
  return o;
}

export function presentPage(page: any, v: Visibility) {
  const { access_token_encrypted, ...rest } = page; // never leaves the server
  return { ...rest, ...presentPageFields(page, v) };
}
