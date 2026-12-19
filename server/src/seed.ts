import bcrypt from 'bcryptjs';
import { q, one, pool, tx } from './db.js';
import { migrate } from './migrate.js';
import { encryptSecret } from './lib/crypto.js';
import { PRESETS } from './lib/permissions.js';
import { AGENT_ACCESS, cleanPermissions, saveAccess } from './lib/access.js';
import { MOCK_LIBRARY } from './meta/client.js';

export const PLANS = [
  { key: 'starter', name: 'Starter', price_usd: 10, monthly_message_quota: 35000, employee_seat_limit: 1, support_tier: 'standard', sort: 1,
    features: ['35,000 messages / month', '1 employee seat', 'Unlimited Pages', 'Shared inbox'] },
  { key: 'basic', name: 'Basic', price_usd: 20, monthly_message_quota: 270000, employee_seat_limit: 3, support_tier: 'standard', sort: 2,
    features: ['270,000 messages / month', '3 employee seats', 'Unlimited Pages', 'Labels & audience targeting'] },
  { key: 'premium', name: 'Premium', price_usd: 49, monthly_message_quota: 700000, employee_seat_limit: 5, support_tier: 'priority', sort: 3,
    features: ['700,000 messages / month', '5 employee seats', 'Campaign approvals', 'Priority support'] },
  { key: 'business', name: 'Business', price_usd: 99, monthly_message_quota: 1800000, employee_seat_limit: 13, support_tier: 'priority', sort: 4,
    features: ['1,800,000 messages / month', '13 employee seats', 'Advanced privacy controls', 'Priority support'] },
  { key: 'custom', name: 'Custom', price_usd: null, monthly_message_quota: null, employee_seat_limit: null, support_tier: 'dedicated', sort: 5, is_public: false,
    features: ['Volume set for you', 'Seats set for you', 'Dedicated support'] },
];
export const REFERRAL_BONUS = { starter: 10000, basic: 20000, premium: 50000, business: 100000, custom: 200000 };

export async function seedBase() {
  for (const p of PLANS) {
    await q(`INSERT INTO plans (key, name, price_usd, monthly_message_quota, employee_seat_limit, support_tier, is_public, features, sort)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (key) DO NOTHING`,
      [p.key, p.name, p.price_usd, p.monthly_message_quota, p.employee_seat_limit, p.support_tier, p.is_public ?? true, JSON.stringify(p.features), p.sort]);
  }
  for (const [k, v] of Object.entries(REFERRAL_BONUS)) await q(`INSERT INTO referral_bonus_table VALUES ($1,$2) ON CONFLICT DO NOTHING`, [k, v]);
  const settings = {
    bank: { bank_name: process.env.BANK_NAME ?? 'Example Bank', account_name: process.env.BANK_ACCOUNT_NAME ?? 'Page Hero Ltd', account_number: process.env.BANK_ACCOUNT_NUMBER ?? '0000 0000 0000', iban: process.env.BANK_IBAN ?? 'XX00 EXMP 0000 0000 0000 00' },
    crypto: { network: 'USDT (TRC20)', wallet_address: process.env.TRON_WALLET_ADDRESS ?? 'TExampleWalletAddressReplaceMe000000' },
    support: { whatsapp: process.env.WHATSAPP_SUPPORT_NUMBER ?? '', email: process.env.SUPPORT_EMAIL ?? 'support@pagehero.example', sla: 'Payments are usually reviewed within a few hours during business hours.' },
  };
  for (const [k, v] of Object.entries(settings)) await q(`INSERT INTO platform_settings VALUES ($1,$2) ON CONFLICT DO NOTHING`, [k, JSON.stringify(v)]);
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    await q(`INSERT INTO admin_users (email, password_hash, role) VALUES ($1,$2,'super_admin') ON CONFLICT (email) DO NOTHING`,
      [process.env.ADMIN_EMAIL.toLowerCase(), await bcrypt.hash(process.env.ADMIN_PASSWORD, 12)]);
  }
}

/** Demo workspace: owner + one employee, three Pages, leads, conversations, labels and approved templates. */
export async function seedDemo() {
  if (await one(`SELECT 1 FROM users WHERE email='owner@demo.pagehero.test'`)) return console.log('demo already seeded');
  const pw = await bcrypt.hash('demo12345', 12);
  await tx(async (db) => {
    const plan = await one(`SELECT * FROM plans WHERE key='basic'`, [], db);
    const t = await one(`INSERT INTO tenants (name, plan_id, message_quota, employee_limit) VALUES ('Demo Coffee Group',$1,$2,$3) RETURNING id`, [plan.id, plan.monthly_message_quota, plan.employee_seat_limit], db);
    await q('INSERT INTO security_settings (tenant_id) VALUES ($1)', [t.id], db);
    await q(`INSERT INTO subscriptions (tenant_id, plan_id, status, renews_at) VALUES ($1,$2,'active', now()+interval '30 days')`, [t.id, plan.id], db);
    await q(`INSERT INTO referrals (tenant_id, code) VALUES ($1,'DEMO2026')`, [t.id], db);
    const owner = await one(`INSERT INTO users (tenant_id, email, name, password_hash, role, email_verified_at) VALUES ($1,'owner@demo.pagehero.test','Dana Owner',$2,'customer_admin',now()) RETURNING id`, [t.id, pw], db);
    const emp = await one(`INSERT INTO users (tenant_id, email, name, password_hash, role, email_verified_at) VALUES ($1,'agent@demo.pagehero.test','Sam Agent',$2,'employee',now()) RETURNING id`, [t.id, pw], db);
    for (const p of cleanPermissions(PRESETS.agent)) await q('INSERT INTO employee_permissions VALUES ($1,$2,true)', [emp.id, p], db);
    await saveAccess(emp.id, AGENT_ACCESS, db);
    const pageDefs = [['1000000000001', 'Northwind Coffee Co.', 'Coffee shop'], ['1000000000002', 'Bluebird Fitness Studio', 'Gym'], ['1000000000003', 'Harbor Dental Clinic', 'Dentist']];
    const pageIds: string[] = [];
    for (const [fb, name, cat] of pageDefs) {
      const p = await one(`INSERT INTO pages (tenant_id, connected_by_user_id, fb_page_id, name, category, link, access_token_encrypted) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [t.id, owner.id, fb, name, cat, `https://facebook.com/${fb}`, encryptSecret(`mock-page-token-${fb}`)], db);
      pageIds.push(p.id);
    }
    await q('INSERT INTO employee_pages VALUES ($1,$2)', [emp.id, pageIds[0]], db);
    const labelRows: any[] = [];
    for (const [n, c] of [['VIP', '#f59e0b'], ['New order', '#10b981'], ['Needs follow-up', '#ef4444'], ['Opted out', '#64748b']]) {
      labelRows.push(await one(`INSERT INTO labels (tenant_id, name, color) VALUES ($1,$2,$3) RETURNING id`, [t.id, n, c], db));
    }
    const names = ['Muhammad Ahmed Khan', 'Olivia Martinez', 'Liam Johnson', 'Aisha Rahman', 'Noah Williams', 'Sofia Rossi', 'Ethan Brown', 'Mei Chen',
      'Lucas Silva', 'Fatima Zahra', 'James Wilson', 'Amara Okafor', 'Hiro Tanaka', 'Chloe Dubois', 'Omar Haddad', 'Priya Sharma', 'Daniel Kim', 'Elena Petrova'];
    const msgs = ['Hi, is my order ready for pickup?', 'Can I change my booking to Friday?', 'Thanks, got it!', 'What time do you open tomorrow?', 'I paid the invoice this morning.', 'Do you have availability next week?'];
    for (let i = 0; i < names.length; i++) {
      const page = pageIds[i % 3];
      const psid = String(6000000000000000 + i * 7919) + (i === 4 ? '13' : '');
      const at = new Date(Date.now() - i * 3.3 * 3600 * 1000);
      const l = await one(`INSERT INTO leads (tenant_id, page_id, psid, name, phone, last_message_at, last_inbound_at, last_message_preview, unread_count, created_at)
                           VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8,$6::timestamptz - interval '10 days') RETURNING id`,
        [t.id, page, psid, names[i], i % 4 === 0 ? `+1555010${String(i).padStart(4, '0')}` : null, at, msgs[i % msgs.length], i < 4 ? 1 : 0], db);
      await q(`INSERT INTO messages (tenant_id, lead_id, page_id, direction, body, mid, created_at) VALUES ($1,$2,$3,'in',$4,$5,$6)`, [t.id, l.id, page, msgs[i % msgs.length], `m_seed_${i}`, at], db);
      if (i % 3 === 1) await q(`INSERT INTO messages (tenant_id, lead_id, page_id, direction, body, mid, sent_by_user_id, created_at) VALUES ($1,$2,$3,'out','Happy to help — one moment please.',$4,$5,$6)`, [t.id, l.id, page, `m_seed_out_${i}`, owner.id, new Date(at.getTime() + 60000)], db);
      await q('INSERT INTO lead_labels VALUES ($1,$2)', [l.id, labelRows[i % labelRows.length].id], db);
      if (i < 3 && page === pageIds[0]) await q('INSERT INTO employee_leads VALUES ($1,$2)', [emp.id, l.id], db);
    }
    for (const lib of MOCK_LIBRARY.slice(0, 3)) {
      for (const pid of pageIds) {
        await q(`INSERT INTO templates (tenant_id, page_id, name, language, source, library_template_name, meta_template_id, meta_status, body_text, example_values, variables_count, created_by)
                 VALUES ($1,$2,$3,$4,'general_library',$3,$5,'approved',$6,$7,$8,$9)`,
          [t.id, pid, lib.name, lib.language, `tmpl_seed_${lib.name}_${pid.slice(0, 6)}`, lib.body, JSON.stringify(lib.example), lib.example.length, owner.id], db);
      }
    }
    await q(`INSERT INTO canned_replies (tenant_id, title, body) VALUES ($1,'Opening hours','We are open 8am–6pm Monday to Saturday.'), ($1,'Thanks','Thanks for reaching out! We will get back to you shortly.')`, [t.id], db);
  });
  console.log('demo workspace: owner@demo.pagehero.test / demo12345 (employee: agent@demo.pagehero.test / demo12345)');
}

if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  (async () => {
    await migrate();
    await seedBase();
    if (process.argv.includes('--demo')) await seedDemo();
    await pool.end();
  })().catch((e) => { console.error(e); process.exit(1); });
}
