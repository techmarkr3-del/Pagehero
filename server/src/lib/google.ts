import { config } from '../config.js';

/** Sign in with Google: OpenID Connect, server-side code flow. Off until both GOOGLE_* env vars are set. */
export const googleEnabled = () => !!(config.google.clientId && config.google.clientSecret);

/** Must match an "Authorized redirect URI" of the OAuth client in Google Cloud exactly. */
export const googleRedirectUri = () => `${config.appUrl.replace(/\/$/, '')}/api/auth/google/callback`;

export interface GoogleProfile { sub: string; email: string; name: string }

export function googleAuthUrl(state: string, nonce: string): string {
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: config.google.clientId, redirect_uri: googleRedirectUri(), response_type: 'code',
    scope: 'openid email profile', state, nonce, prompt: 'select_account',
  })}`;
}

/** Trades the one-time code for the person's Google profile. Returns null if Google hasn't verified their email. */
export async function googleProfile(code: string, nonce: string): Promise<GoogleProfile | null> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      code, client_id: config.google.clientId, client_secret: config.google.clientSecret,
      redirect_uri: googleRedirectUri(), grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok || !body.id_token) throw new Error(`token exchange failed (${res.status}): ${body.error ?? 'no id_token'}`);
  // The token comes straight from Google over TLS, so its claims are checked but its signature isn't needed.
  const c = JSON.parse(Buffer.from(String(body.id_token).split('.')[1] ?? '', 'base64url').toString('utf8'));
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(c.iss) || c.aud !== config.google.clientId
    || !(Number(c.exp) * 1000 > Date.now()) || c.nonce !== nonce || !c.sub) throw new Error('id_token has unexpected claims');
  if (!c.email || c.email_verified !== true) return null;
  return { sub: String(c.sub), email: String(c.email).trim().toLowerCase(), name: String(c.name ?? '').trim().slice(0, 100) };
}
