import 'node:process';

function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`Missing required env var ${name}`);
  return v;
}

const isProd = process.env.NODE_ENV === 'production';

export const config = {
  isProd,
  isTest: process.env.NODE_ENV === 'test',
  port: Number(process.env.PORT ?? 4000),
  // Falls back to the public URL that Render or Railway gives the service.
  appUrl: env('APP_URL', process.env.RENDER_EXTERNAL_URL
    ?? (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : 'http://localhost:5173')),
  databaseUrl: env('DATABASE_URL', 'postgres://pagehero:pagehero@localhost:5432/pagehero'),
  sessionSecret: env('SESSION_SECRET', isProd ? undefined : 'dev-session-secret-change-me'),
  // 32-byte key, base64. Used for AES-256-GCM encryption of Page access tokens.
  tokenEncryptionKey: env('TOKEN_ENCRYPTION_KEY', isProd ? undefined : 'ZGV2LWtleS1kZXYta2V5LWRldi1rZXktZGV2LWtleSE='),
  sessionTtlHours: Number(process.env.SESSION_TTL_HOURS ?? 24 * 7),
  adminSessionTtlHours: Number(process.env.ADMIN_SESSION_TTL_HOURS ?? 8),
  meta: {
    // "mock" runs a local simulated Graph API so the product works without Meta App Review.
    mode: (process.env.META_MODE ?? (isProd ? 'graph' : 'mock')) as 'graph' | 'mock',
    appId: process.env.FB_APP_ID ?? '',
    appSecret: process.env.FB_APP_SECRET ?? '',
    webhookVerifyToken: process.env.FB_WEBHOOK_VERIFY_TOKEN ?? 'dev-verify-token',
    graphVersion: process.env.FB_GRAPH_API_VERSION ?? 'v26.0',
    // Scopes must be re-checked against Meta's Messenger Platform docs before launch.
    scopes: (process.env.FB_SCOPES ??
      'pages_show_list,pages_manage_metadata,pages_messaging,pages_read_engagement,pages_utility_messaging,business_management').split(','),
    // Facebook Login for Business configuration ID. When set, it is sent instead of FB_SCOPES.
    loginConfigId: process.env.FB_LOGIN_CONFIG_ID ?? '',
  },
  // Sign in with Google. The button shows only when both are set (docs/google-sign-in.md).
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID ?? '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
  },
  storage: {
    driver: (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 's3',
    localDir: process.env.STORAGE_DIR ?? './storage',
    maxReceiptBytes: 5 * 1024 * 1024,
    /** Messenger accepts attachments up to 25 MB; photos and PDFs stay at 5 MB. */
    maxChatVideoBytes: 25 * 1024 * 1024,
  },
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.SMTP_FROM ?? 'Page Hero <no-reply@pagehero.local>',
  },
  // Campaign pacing: messages per second per workspace. Keep conservative.
  sendRatePerSecond: Number(process.env.SEND_RATE_PER_SECOND ?? 5),
  // How many workspaces send at the same time. Each uses a database connection while it sends.
  sendLanes: Math.max(1, Number(process.env.SEND_LANES ?? 4)),
  workerPollMs: Number(process.env.WORKER_POLL_MS ?? 500),
  campaignScheduleMaxDays: 3,
  trial: { days: 7, messages: 1000, employees: 1 },
};
