import nodemailer from 'nodemailer';
import { config } from '../config.js';

const transport = config.smtp.host
  ? nodemailer.createTransport({ host: config.smtp.host, port: config.smtp.port, auth: { user: config.smtp.user, pass: config.smtp.pass } })
  : null;

/** True when real email goes out. Without SMTP, invites and resets are only logged, so the UI offers the link instead. */
export function emailConfigured() { return !!transport; }

/** Outbox kept in memory in dev/test so links can be surfaced without SMTP. */
export const devOutbox: { to: string; subject: string; text: string; at: Date }[] = [];

/**
 * Sends one email. Never throws: a mail-server problem must not fail the sign-up or invite that triggered it.
 * Returns true only when the mail server accepted the message, so the UI can offer the link when it didn't.
 */
export async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  if (transport) {
    try {
      await transport.sendMail({ from: config.smtp.from, to, subject, text });
      return true;
    } catch (e) {
      console.error(`[email] could not send "${subject}" to ${to}: ${(e as Error).message}`);
      return false;
    }
  }
  devOutbox.unshift({ to, subject, text, at: new Date() });
  devOutbox.splice(50);
  if (!config.isTest) console.log(`[email:dev] to=${to} subject="${subject}"\n${text}\n`);
  return false;
}
