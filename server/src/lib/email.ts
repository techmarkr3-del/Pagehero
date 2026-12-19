import nodemailer from 'nodemailer';
import { config } from '../config.js';

const transport = config.smtp.host
  ? nodemailer.createTransport({ host: config.smtp.host, port: config.smtp.port, auth: { user: config.smtp.user, pass: config.smtp.pass } })
  : null;

/** True when real email goes out. Without SMTP, invites and resets are only logged, so the UI offers the link instead. */
export function emailConfigured() { return !!transport; }

/** Outbox kept in memory in dev/test so links can be surfaced without SMTP. */
export const devOutbox: { to: string; subject: string; text: string; at: Date }[] = [];

export async function sendEmail(to: string, subject: string, text: string) {
  if (transport) {
    await transport.sendMail({ from: config.smtp.from, to, subject, text });
    return;
  }
  devOutbox.unshift({ to, subject, text, at: new Date() });
  devOutbox.splice(50);
  if (!config.isTest) console.log(`[email:dev] to=${to} subject="${subject}"\n${text}\n`);
}
