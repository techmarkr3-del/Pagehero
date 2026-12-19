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

export const maskPhone = (p?: string | null) => (p ? p.replace(/\d(?=\d{2})/g, '•') : p);
export const maskEmail = (e?: string | null) => (e ? e.replace(/^(.).*(@.*)$/, '$1•••$2') : e);
export const maskPsid = (p: string) => (p.length > 4 ? '•'.repeat(p.length - 4) + p.slice(-4) : '••••');

export interface Visibility {
  fullName: boolean; photo: 'show' | 'blur' | 'hide'; phone: boolean; email: boolean; psid: boolean;
  notes: boolean; labels: boolean; history: boolean; pageIdentity: { name: 'show' | 'mask' | 'hide'; photo: boolean; link: boolean };
  hideProfile: boolean;
}

/** Combines workspace privacy settings with the employee's own permissions. Both must allow. */
export function visibilityFor(actor: Actor): Visibility {
  if (actor.role === 'customer_admin') {
    return { fullName: true, photo: 'show', phone: true, email: true, psid: true, notes: true, labels: true, history: true,
      pageIdentity: { name: 'show', photo: true, link: true }, hideProfile: false };
  }
  const s = actor.settings, can = (p: Parameters<Actor['can']>[0]) => actor.can(p);
  const pageId = can('view_page_identity');
  return {
    hideProfile: s.hide_customer_profiles,
    fullName: can('view_full_name') && !s.mask_customer_names && !s.hide_customer_profiles,
    photo: s.hide_customer_profiles || !can('view_profile_picture') ? 'hide' : s.customer_photo_mode,
    phone: can('view_phone') && !s.hide_phone && !s.hide_customer_profiles,
    email: can('view_email') && !s.hide_email && !s.hide_customer_profiles,
    psid: can('view_psid') && !s.hide_psid,
    notes: can('view_notes'),
    labels: can('view_labels'),
    history: can('view_conversation_history'),
    pageIdentity: { name: !pageId || s.hide_page_names ? 'hide' : s.mask_page_names ? 'mask' : 'show', photo: pageId && !s.hide_page_photos, link: pageId && !s.hide_page_links },
  };
}

/** Lead → API shape. Restricted fields are replaced before they leave the server. */
export function presentLead(lead: any, v: Visibility) {
  const out: any = { ...lead };
  out.name = v.fullName ? lead.name : maskName(lead.name);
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
