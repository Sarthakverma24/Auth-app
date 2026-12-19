import nodemailer from 'nodemailer';
import type { Config } from './config.js';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

export function createSmtpMailer(smtpUrl: string, from: string): Mailer {
  const transport = nodemailer.createTransport(smtpUrl);
  return {
    async send(mail) {
      await transport.sendMail({ from, ...mail });
    },
  };
}

/** Splits `Creators.app <no-reply@example.com>` into a display name and an address. */
export function parseFrom(from: string): { name: string; email: string } {
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(from);
  return m ? { name: (m[1] ?? '').trim(), email: (m[2] ?? '').trim() } : { name: '', email: from.trim() };
}

export type HttpMailProvider = 'resend' | 'brevo';

/**
 * Sends mail through a provider's HTTPS API instead of SMTP. Several hosts (Railway on its
 * Free, Trial and Hobby plans, for one) block outbound SMTP ports, but HTTPS always works.
 * Errors carry only the status code: never the response body, which can echo the recipient.
 */
export function createHttpMailer(provider: HttpMailProvider, apiKey: string, from: string, fetchImpl: typeof fetch = fetch): Mailer {
  const sender = parseFrom(from);
  return {
    async send(mail) {
      const request: { url: string; headers: Record<string, string>; body: unknown } =
        provider === 'resend'
          ? {
              url: 'https://api.resend.com/emails',
              headers: { Authorization: `Bearer ${apiKey}` },
              body: { from, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html },
            }
          : {
              url: 'https://api.brevo.com/v3/smtp/email',
              headers: { 'api-key': apiKey },
              body: {
                sender: sender.name ? sender : { email: sender.email },
                to: [{ email: mail.to }],
                subject: mail.subject,
                textContent: mail.text,
                htmlContent: mail.html,
              },
            };
      const res = await fetchImpl(request.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...request.headers },
        body: JSON.stringify(request.body),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`${provider} rejected the message (HTTP ${res.status})`);
    },
  };
}

/** Picks the mail sender from the environment: an HTTPS API key wins over SMTP. */
export function createMailer(config: Config): Mailer {
  if (config.RESEND_API_KEY) return createHttpMailer('resend', config.RESEND_API_KEY, config.MAIL_FROM);
  if (config.BREVO_API_KEY) return createHttpMailer('brevo', config.BREVO_API_KEY, config.MAIL_FROM);
  return createSmtpMailer(config.SMTP_URL, config.MAIL_FROM);
}
