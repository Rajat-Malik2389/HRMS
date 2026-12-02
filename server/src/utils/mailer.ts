import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

/**
 * Real SMTP when SMTP_HOST is set (e.g. Gmail, Brevo, SES).
 * Otherwise the "jsonTransport" builds the email without sending it and we
 * log it, so the app works in development without any email account.
 */
const transporter = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : nodemailer.createTransport({ jsonTransport: true });

export const emailEnabled = !!env.SMTP_HOST;

interface MailOptions {
  to: string;
  subject: string;
  text: string;
  attachments?: { filename: string; content: Buffer }[];
}

export const sendMail = async (options: MailOptions): Promise<void> => {
  await transporter.sendMail({ from: env.MAIL_FROM, ...options });
  if (!emailEnabled) {
    console.log(`📧 [email not sent — SMTP not configured] to=${options.to} subject="${options.subject}"`);
  }
};
