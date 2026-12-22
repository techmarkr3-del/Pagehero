import crypto from 'node:crypto';
import { config } from '../config.js';

export interface FbPage { id: string; name: string; category?: string; access_token: string; picture_url?: string; link?: string }
export interface SendResult { ok: true; message_id: string } 
export class MetaApiError extends Error {
  constructor(message: string, public code?: number, public subcode?: number, public fbtraceId?: string) { super(message); }
}
/**
 * Meta's text for errors a person can act on, in plain words. "Cannot call API for app X on behalf of user Y" (code 200)
 * means Meta has cut the app off from the Facebook account that connected the Page: no retry or message change helps.
 */
export function metaErrorHint(e: MetaApiError, tag?: string): string {
  // A HUMAN_AGENT reply needs Meta's Human Agent feature approved for the app (App Review). Without it Meta refuses
  // the tagged send with a permission error, often this same "Cannot call API" text, while normal replies still work.
  if (tag === 'HUMAN_AGENT' && (e.code === 200 || e.code === 10 || /cannot call api for app|permission|human_agent/i.test(e.message)))
    return 'This chat is past the 24-hour window, and Meta hasn’t approved the Human Agent feature for this app yet, so late replies are refused. Reply within 24 hours of the customer’s last message, or send an approved Utility template.';
  if (/cannot call api for app .* on behalf of user/i.test(e.message))
    return 'Meta has cut Page Hero off from the Facebook account that connected this Page. Reconnect the Page on the Pages screen with an account that manages it. If it still fails, check the app’s alerts on developers.facebook.com.';
  return e.message;
}

/**
 * A saved message_logs error in plain words. Failures are stored as "[TAG] Meta's text (code 200/123) trace ABC", so this
 * takes that apart again. `reconnect` is true when connecting the Page again is what fixes it.
 */
export function explainLogError(error: string): { reason: string; reconnect: boolean } {
  const [, tag, message, code, subcode] = /^(?:\[(\w+)\] )?([\s\S]*?)(?: \(code (\d+)(?:\/(\d+))?\))?(?: trace \S+)?$/.exec(error)!;
  const hint = metaErrorHint(new MetaApiError(message, code ? Number(code) : undefined, subcode ? Number(subcode) : undefined), tag);
  const reason = hint.replace(/^\(#\d+\)\s*/, '');
  return { reason, reconnect: Number(code) === 190 || /reconnect the page|page disconnected/i.test(reason) };
}
export interface LibraryTemplate { name: string; language: string; category: 'UTILITY'; topic: string; body: string; example: string[]; buttons?: { type: 'URL' | 'POSTBACK'; text: string }[] }

/** The boundary to Meta's Graph API. Swap implementations via META_MODE. */
export interface MetaClient {
  oauthUrl(state: string, redirectUri: string): string;
  /** Exchange OAuth code → long-lived user token → long-lived Page tokens. */
  pagesFromCode(code: string, redirectUri: string): Promise<FbPage[]>;
  subscribePage(fbPageId: string, pageToken: string): Promise<void>;
  getUserProfile(psid: string, pageToken: string): Promise<{ name: string; profile_pic?: string }>;
  /** Fresh links for a received message's photos, videos and files, looked up by its message id (mid). */
  getMessageAttachments(mid: string, pageToken: string): Promise<{ type: string; url: string }[]>;
  sendText(fbPageId: string, pageToken: string, psid: string, text: string, tag?: 'HUMAN_AGENT', replyToMid?: string): Promise<SendResult>;
  /** A photo or file uploaded with the message (multipart filedata), so no public URL is needed. */
  sendAttachment(fbPageId: string, pageToken: string, psid: string, file: { type: 'image' | 'video' | 'audio' | 'file'; data: Buffer; mime: string; name: string }, tag?: 'HUMAN_AGENT', replyToMid?: string): Promise<SendResult>;
  /** Add (emoji) or remove (null) the Page's reaction on a message, by its message id. */
  react(fbPageId: string, pageToken: string, psid: string, mid: string, emoji: string | null): Promise<void>;
  /** typing_on / typing_off / mark_seen. Best effort: the customer only sees it when they're signed in. */
  senderAction(fbPageId: string, pageToken: string, psid: string, action: 'typing_on' | 'typing_off' | 'mark_seen'): Promise<void>;
  sendUtilityTemplate(fbPageId: string, pageToken: string, psid: string, t: { name: string; language: string; values: string[] }): Promise<SendResult>;
  createTemplate(fbPageId: string, pageToken: string, t: { name: string; language: string; body: string; examples: string[]; header?: string | null; buttons?: any[]; libraryTemplateName?: string }): Promise<{ id: string; status: 'PENDING' | 'APPROVED' | 'REJECTED' }>;
  /** pageToken: a Page token from the workspace, which Meta's docs list as the prerequisite. Falls back to the app token. */
  searchLibrary(query: string, language?: string, pageToken?: string): Promise<LibraryTemplate[]>;
  listPageTemplates(fbPageId: string, pageToken: string): Promise<{ id: string; name: string; language: string; status: string; body: string }[]>;
}

/** Page webhook fields Page Hero needs. message_echoes keeps replies sent from Meta Business Suite in the Inbox. */
export const PAGE_WEBHOOK_FIELDS = ['messages', 'messaging_postbacks', 'message_reads', 'message_deliveries', 'message_echoes', 'message_reactions', 'message_template_status_update'];

/** Fields a Page may lack: the app's webhook settings need them ticked too, and older setups may not have them yet. */
const OPTIONAL_WEBHOOK_FIELDS = ['message_reactions'];

// ───────────────────────── Real Graph API ─────────────────────────
class GraphMetaClient implements MetaClient {
  private base = `https://graph.facebook.com/${config.meta.graphVersion}`;

  private async call(path: string, init: { method?: string; params?: Record<string, string>; body?: unknown; form?: FormData; token?: string } = {}) {
    const url = new URL(this.base + path);
    for (const [k, v] of Object.entries(init.params ?? {})) url.searchParams.set(k, v);
    const headers: Record<string, string> = init.form ? {} : { 'content-type': 'application/json' };
    // Token goes in the Authorization header so it never appears in URLs or access logs.
    if (init.token) {
      headers.authorization = `Bearer ${init.token}`;
      // Sent on every user/Page-token call so the app works with "Require App Secret" turned on.
      if (config.meta.appSecret && !init.token.includes('|')) url.searchParams.set('appsecret_proof', this.appSecretProof(init.token));
    }
    const r = await fetch(url, { method: init.method ?? 'GET', headers, body: init.form ?? (init.body ? JSON.stringify(init.body) : undefined) });
    const json: any = await r.json().catch(() => ({}));
    if (!r.ok || json.error) {
      const e = json.error ?? {};
      throw new MetaApiError(e.message ?? `Graph API ${r.status}`, e.code, e.error_subcode, e.fbtrace_id);
    }
    return json;
  }

  private appSecretProof(token: string) {
    return crypto.createHmac('sha256', config.meta.appSecret).update(token).digest('hex');
  }

  oauthUrl(state: string, redirectUri: string) {
    const u = new URL(`https://www.facebook.com/${config.meta.graphVersion}/dialog/oauth`);
    u.searchParams.set('client_id', config.meta.appId);
    u.searchParams.set('redirect_uri', redirectUri);
    u.searchParams.set('state', state);
    // Facebook Login for Business: a configuration (FB_LOGIN_CONFIG_ID) replaces the scope list.
    if (config.meta.loginConfigId) u.searchParams.set('config_id', config.meta.loginConfigId);
    else u.searchParams.set('scope', config.meta.scopes.join(','));
    u.searchParams.set('response_type', 'code');
    return u.toString();
  }

  async pagesFromCode(code: string, redirectUri: string) {
    const short = await this.call('/oauth/access_token', { params: { client_id: config.meta.appId, client_secret: config.meta.appSecret, redirect_uri: redirectUri, code } });
    const long = await this.call('/oauth/access_token', { params: { grant_type: 'fb_exchange_token', client_id: config.meta.appId, client_secret: config.meta.appSecret, fb_exchange_token: short.access_token } });
    // Page tokens fetched with a long-lived user token are themselves long-lived.
    const accounts = await this.call('/me/accounts', { token: long.access_token, params: { fields: 'id,name,category,access_token,link,picture{url}', limit: '100' } });
    return (accounts.data ?? []).map((p: any) => ({ id: p.id, name: p.name, category: p.category, access_token: p.access_token, link: p.link, picture_url: p.picture?.data?.url }));
  }

  async subscribePage(fbPageId: string, token: string) {
    // Meta's docs send subscribed_fields as a comma-separated parameter; a JSON array in the body was not applied.
    await this.call(`/${fbPageId}/subscribed_apps`, { method: 'POST', token, params: { subscribed_fields: PAGE_WEBHOOK_FIELDS.join(',') } });
    // Confirm Meta actually stored the fields, so a silent failure shows up in the logs.
    const r = await this.call(`/${fbPageId}/subscribed_apps`, { token });
    const mine = (r.data ?? []).find((a: any) => String(a.id) === config.meta.appId);
    const missing = PAGE_WEBHOOK_FIELDS.filter((f) => !(mine?.subscribed_fields ?? []).includes(f));
    // Reactions only add to the Inbox; a Page without them still works, so they don't fail the connection.
    const required = missing.filter((f) => !OPTIONAL_WEBHOOK_FIELDS.includes(f));
    if (required.length) throw new MetaApiError(`Page ${fbPageId} is missing webhook fields: ${required.join(', ')}`);
    if (missing.length) console.warn(`[meta] page ${fbPageId} has no ${missing.join(', ')}: add it to the app's Page webhook fields to see customer reactions`);
    console.log(`[meta] page ${fbPageId} subscribed to ${PAGE_WEBHOOK_FIELDS.join(',')}`);
  }

  async getUserProfile(psid: string, token: string) {
    const r = await this.call(`/${psid}`, { token, params: { fields: 'name,profile_pic' } });
    return { name: r.name ?? '', profile_pic: r.profile_pic };
  }

  async getMessageAttachments(mid: string, token: string) {
    const r = await this.call(`/${encodeURIComponent(mid)}`, { token, params: { fields: 'attachments{mime_type,image_data,video_data,file_url}' } });
    const out: { type: string; url: string }[] = [];
    for (const a of r.attachments?.data ?? []) {
      const mime = String(a.mime_type ?? '');
      if (a.image_data?.url) out.push({ type: a.image_data.render_as_sticker ? 'sticker' : 'image', url: a.image_data.url });
      else if (a.video_data?.url) out.push({ type: 'video', url: a.video_data.url });
      else if (a.file_url) out.push({ type: mime.startsWith('audio/') ? 'audio' : mime.startsWith('video/') ? 'video' : mime.startsWith('image/') ? 'image' : 'file', url: a.file_url });
    }
    return out;
  }

  async sendText(fbPageId: string, token: string, psid: string, text: string, tag?: 'HUMAN_AGENT', replyToMid?: string) {
    const body: any = { recipient: { id: psid }, message: { text }, messaging_type: tag ? 'MESSAGE_TAG' : 'RESPONSE' };
    if (tag) body.tag = tag;
    // Meta's docs put reply_to next to message, not inside it.
    if (replyToMid) body.reply_to = { mid: replyToMid };
    const r = await this.call(`/${fbPageId}/messages`, { method: 'POST', token, body });
    return { ok: true as const, message_id: r.message_id };
  }

  async sendAttachment(fbPageId: string, token: string, psid: string, file: { type: 'image' | 'video' | 'audio' | 'file'; data: Buffer; mime: string; name: string }, tag?: 'HUMAN_AGENT', replyToMid?: string) {
    const form = new FormData();
    form.set('recipient', JSON.stringify({ id: psid }));
    form.set('messaging_type', tag ? 'MESSAGE_TAG' : 'RESPONSE');
    if (tag) form.set('tag', tag);
    if (replyToMid) form.set('reply_to', JSON.stringify({ mid: replyToMid }));
    form.set('message', JSON.stringify({ attachment: { type: file.type, payload: { is_reusable: false } } }));
    form.set('filedata', new Blob([new Uint8Array(file.data)], { type: file.mime }), file.name);
    const r = await this.call(`/${fbPageId}/messages`, { method: 'POST', token, form });
    return { ok: true as const, message_id: r.message_id };
  }

  async react(fbPageId: string, token: string, psid: string, mid: string, emoji: string | null) {
    const body = emoji
      ? { recipient: { id: psid }, sender_action: 'react', payload: { message_id: mid, reaction: emoji } }
      : { recipient: { id: psid }, sender_action: 'unreact', payload: { message_id: mid } };
    await this.call(`/${fbPageId}/messages`, { method: 'POST', token, body });
  }

  async senderAction(fbPageId: string, token: string, psid: string, action: 'typing_on' | 'typing_off' | 'mark_seen') {
    await this.call(`/${fbPageId}/messages`, { method: 'POST', token, body: { recipient: { id: psid }, sender_action: action } });
  }

  async sendUtilityTemplate(fbPageId: string, token: string, psid: string, t: { name: string; language: string; values: string[] }) {
    const r = await this.call(`/${fbPageId}/messages`, {
      method: 'POST', token,
      body: {
        recipient: { id: psid }, messaging_type: 'UTILITY',
        message: { template: { name: t.name, language: { code: t.language },
          components: t.values.length ? [{ type: 'body', parameters: t.values.map((text) => ({ type: 'text', text })) }] : [] } },
      },
    });
    return { ok: true as const, message_id: r.message_id };
  }

  async createTemplate(fbPageId: string, token: string, t: Parameters<MetaClient['createTemplate']>[2]) {
    const body: any = { name: t.name, language: t.language, category: 'UTILITY' };
    if (t.libraryTemplateName) {
      body.library_template_name = t.libraryTemplateName;
      // Meta's docs: an array of { type: 'body', text } holding the library body text.
      if (t.body) body.library_template_body_inputs = [{ type: 'body', text: t.body }];
    } else {
      body.components = [
        ...(t.header ? [{ type: 'HEADER', format: 'TEXT', text: t.header }] : []),
        { type: 'BODY', text: t.body, ...(t.examples.length ? { example: { body_text: [t.examples] } } : {}) },
        ...(t.buttons?.length ? [{ type: 'BUTTONS', buttons: t.buttons }] : []),
      ];
    }
    const r = await this.call(`/${fbPageId}/message_templates`, { method: 'POST', token, body });
    return { id: r.id, status: r.status };
  }

  async searchLibrary(query: string, language?: string, pageToken?: string) {
    const token = pageToken ?? `${config.meta.appId}|${config.meta.appSecret}`;
    const r = await this.call('/message_template_library', { token, params: { name_or_content: query, ...(language ? { language } : {}) } });
    // Documented fields: name, language, category, topic, usecase, industry, body, body_params, body_param_types, buttons, id.
    return (r.data ?? []).map((t: any) => ({ name: t.name, language: t.language, category: 'UTILITY', topic: t.topic ?? t.usecase ?? 'General', body: t.body ?? '', example: t.body_params ?? [], buttons: t.buttons }));
  }

  async listPageTemplates(fbPageId: string, token: string) {
    const r = await this.call(`/${fbPageId}/message_templates`, { token, params: { limit: '100' } });
    return (r.data ?? []).filter((t: any) => t.category === 'UTILITY').map((t: any) => ({
      id: t.id, name: t.name, language: t.language, status: t.status,
      body: (t.components ?? []).find((c: any) => c.type === 'BODY')?.text ?? '' }));
  }
}

// ───────────────────────── Local simulator ─────────────────────────
/**
 * Simulates Graph API behaviour for development and demos (no App Review needed).
 * PSIDs ending in "13" fail with a realistic Meta error so failure reporting can be exercised.
 */
export const MOCK_LIBRARY: LibraryTemplate[] = [
  { name: 'order_confirmation', language: 'en_US', category: 'UTILITY', topic: 'Orders', body: 'Hi {{1}}, thanks for your order {{2}}. We will let you know as soon as it ships.', example: ['Alex', '#10482'] },
  { name: 'shipping_update', language: 'en_US', category: 'UTILITY', topic: 'Shipping', body: 'Good news {{1}}: order {{2}} has shipped and should arrive by {{3}}.', example: ['Alex', '#10482', 'Friday'] },
  { name: 'delivery_confirmation', language: 'en_US', category: 'UTILITY', topic: 'Shipping', body: 'Hi {{1}}, your order {{2}} was delivered today. Reply here if anything is missing.', example: ['Alex', '#10482'] },
  { name: 'appointment_reminder', language: 'en_US', category: 'UTILITY', topic: 'Appointments', body: 'Reminder: {{1}}, your appointment is on {{2}} at {{3}}. Reply here to reschedule.', example: ['Alex', 'June 3', '2:30 PM'] },
  { name: 'payment_received', language: 'en_US', category: 'UTILITY', topic: 'Payments', body: 'Hi {{1}}, we received your payment of {{2}} for invoice {{3}}. Thank you.', example: ['Alex', '$45.00', 'INV-2093'] },
  { name: 'payment_reminder', language: 'en_US', category: 'UTILITY', topic: 'Payments', body: 'Hi {{1}}, invoice {{2}} for {{3}} is due on {{4}}. Reply here with any questions.', example: ['Alex', 'INV-2093', '$45.00', 'June 10'] },
  { name: 'account_update', language: 'en_US', category: 'UTILITY', topic: 'Account', body: 'Hi {{1}}, the email on your account was changed on {{2}}. Reply here if this was not you.', example: ['Alex', 'June 1'] },
  { name: 'booking_confirmed', language: 'en_US', category: 'UTILITY', topic: 'Reservations', body: 'Your reservation for {{1}} guests on {{2}} is confirmed, {{3}}. See you soon.', example: ['2', 'June 4', 'Alex'] },
  { name: 'event_update', language: 'en_US', category: 'UTILITY', topic: 'Events', body: 'Update for {{1}}: the event you registered for now starts at {{2}}. Your ticket stays valid.', example: ['Alex', '7:00 PM'] },
  { name: 'support_ticket_update', language: 'en_US', category: 'UTILITY', topic: 'Support', body: 'Hi {{1}}, your support request {{2}} was updated. Status is now: {{3}}. Reply for help.', example: ['Alex', '#5531', 'Resolved'] },
  { name: 'pedido_confirmado', language: 'es_ES', category: 'UTILITY', topic: 'Orders', body: 'Hola {{1}}, recibimos tu pedido {{2}}. Te avisaremos cuando sea enviado.', example: ['Alex', '#10482'] },
];

class MockMetaClient implements MetaClient {
  oauthUrl(state: string, redirectUri: string) {
    const u = new URL(redirectUri);
    u.searchParams.set('code', 'mock-code');
    u.searchParams.set('state', state);
    return u.toString();
  }
  async pagesFromCode(): Promise<FbPage[]> {
    return [
      { id: '1000000000001', name: 'Northwind Coffee Co.', category: 'Coffee shop', access_token: 'mock-page-token-1', link: 'https://facebook.com/northwind', picture_url: undefined },
      { id: '1000000000002', name: 'Bluebird Fitness Studio', category: 'Gym', access_token: 'mock-page-token-2', link: 'https://facebook.com/bluebird', picture_url: undefined },
      { id: '1000000000003', name: 'Harbor Dental Clinic', category: 'Dentist', access_token: 'mock-page-token-3', link: 'https://facebook.com/harbordental', picture_url: undefined },
    ];
  }
  async subscribePage() {}
  async getUserProfile(psid: string) { return { name: `Messenger user ${psid.slice(-4)}` }; }
  async getMessageAttachments() { return []; }
  private result(psid: string): SendResult {
    if (psid.endsWith('13')) throw new MetaApiError('(#551) This person isn\'t available right now.', 551, 1545041);
    return { ok: true, message_id: `m_mock_${crypto.randomBytes(9).toString('base64url')}` };
  }
  async sendText(_p: string, _t: string, psid: string) { return this.result(psid); }
  async sendAttachment(_p: string, _t: string, psid: string) { return this.result(psid); }
  async react(_p: string, _t: string, psid: string) { this.result(psid); }
  async senderAction() {}
  async sendUtilityTemplate(_p: string, _t: string, psid: string) { return this.result(psid); }
  async createTemplate(_p: string, _t: string, t: Parameters<MetaClient['createTemplate']>[2]) {
    // Library clones are pre-vetted and approve instantly; custom templates go to review.
    return { id: `tmpl_mock_${crypto.randomBytes(6).toString('hex')}`, status: (t.libraryTemplateName ? 'APPROVED' : 'PENDING') as 'APPROVED' | 'PENDING' };
  }
  async searchLibrary(query: string, language?: string) {
    const ql = query.toLowerCase();
    return MOCK_LIBRARY.filter((t) => (!language || t.language === language) && (!ql || t.name.includes(ql) || t.body.toLowerCase().includes(ql) || t.topic.toLowerCase().includes(ql)));
  }
  async listPageTemplates(fbPageId: string) {
    return [{ id: `tmpl_imp_${fbPageId.slice(-4)}`, name: 'refund_processed', language: 'en_US', status: 'APPROVED',
      body: 'Hi {{1}}, your refund of {{2}} was processed today and should appear within 5 business days.' }];
  }
}

export const meta: MetaClient = config.meta.mode === 'graph' ? new GraphMetaClient() : new MockMetaClient();
