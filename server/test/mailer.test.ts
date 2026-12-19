import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { createHttpMailer, createMailer, parseFrom } from '../src/mailer.js';

const mail = { to: 'ada@example.com', subject: 'Your code', text: 'Code 123456', html: '<p>Code 123456</p>' };
const FROM = 'Creators.app <no-reply@example.com>';

function recorder(status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response('{"echo":"ada@example.com"}', { status });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

describe('parseFrom', () => {
  it('splits a display name from the address', () => {
    expect(parseFrom(FROM)).toEqual({ name: 'Creators.app', email: 'no-reply@example.com' });
    expect(parseFrom('"Creators App" <a@b.co>')).toEqual({ name: 'Creators App', email: 'a@b.co' });
  });
  it('accepts a bare address', () => {
    expect(parseFrom('a@b.co')).toEqual({ name: '', email: 'a@b.co' });
  });
});

describe('HTTPS mailers', () => {
  it('sends through Resend with a bearer key', async () => {
    const { calls, fetchImpl } = recorder();
    await createHttpMailer('resend', 'key_123', FROM, fetchImpl).send(mail);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://api.resend.com/emails');
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer key_123');
    expect(JSON.parse(calls[0]!.init.body as string)).toMatchObject({ from: FROM, to: ['ada@example.com'], subject: 'Your code', text: mail.text, html: mail.html });
  });

  it('sends through Brevo with the api-key header and its own field names', async () => {
    const { calls, fetchImpl } = recorder();
    await createHttpMailer('brevo', 'xkeysib-1', FROM, fetchImpl).send(mail);
    expect(calls[0]!.url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((calls[0]!.init.headers as Record<string, string>)['api-key']).toBe('xkeysib-1');
    expect(JSON.parse(calls[0]!.init.body as string)).toMatchObject({
      sender: { name: 'Creators.app', email: 'no-reply@example.com' },
      to: [{ email: 'ada@example.com' }],
      textContent: mail.text,
      htmlContent: mail.html,
    });
  });

  it('fails on a rejected message without leaking the response body or the key', async () => {
    const { fetchImpl } = recorder(422);
    const err = await createHttpMailer('resend', 'key_secret', FROM, fetchImpl).send(mail).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe('resend rejected the message (HTTP 422)');
    expect((err as Error).message).not.toContain('ada@example.com');
    expect((err as Error).message).not.toContain('key_secret');
  });
});

describe('mail configuration', () => {
  const base = {
    DATABASE_URL: 'postgres://x',
    WEB_ORIGIN: 'https://creators.example.com',
    APP_SECRET: 'a-real-secret-a-real-secret-a-real-secret',
    NODE_ENV: 'production',
  };

  it('refuses production with no way to send email', () => {
    expect(() => loadConfig(base)).toThrow(/SMTP_URL, RESEND_API_KEY or BREVO_API_KEY/);
  });
  it('accepts an HTTPS email key in production', () => {
    expect(() => loadConfig({ ...base, RESEND_API_KEY: 'k' })).not.toThrow();
    expect(() => loadConfig({ ...base, BREVO_API_KEY: 'k' })).not.toThrow();
  });
  it('refuses two providers at once', () => {
    expect(() => loadConfig({ ...base, RESEND_API_KEY: 'a', BREVO_API_KEY: 'b' })).toThrow(/only one/);
  });
  it('picks the sender from the environment', async () => {
    const dev = loadConfig({ DATABASE_URL: 'postgres://x', WEB_ORIGIN: 'http://localhost:5273', APP_SECRET: 'x'.repeat(32) });
    expect(typeof createMailer(dev).send).toBe('function');
    expect(dev.HOST).toBe('127.0.0.1');
  });
});
