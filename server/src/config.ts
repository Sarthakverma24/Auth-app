import { z } from 'zod';
import { normalisePhone } from './sms.js';

/** A comma-separated list of numbers with country codes, normalised to E.164 and de-duplicated. */
const numberList = (name: string) =>
  z
    .string()
    .default('')
    .transform((raw, ctx) => {
      const out: string[] = [];
      for (const part of raw.split(',').map((s) => s.trim()).filter(Boolean)) {
        const e164 = normalisePhone(part);
        if (!e164) {
          ctx.addIssue({ code: 'custom', message: `${name}: "${part}" is not a number with a country code` });
          continue;
        }
        if (!out.includes(e164)) out.push(e164);
      }
      return out;
    });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  WEB_ORIGIN: z.url('WEB_ORIGIN must be a full URL such as http://localhost:5273'),
  GOOGLE_CLIENT_ID: z.string().default(''),
  DATA_DIR: z.string().default('./data'),
  TRUST_PROXY: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  // Keys the HMAC that protects stored email codes.
  APP_SECRET: z.string().min(32, 'APP_SECRET must be at least 32 characters'),
  // 127.0.0.1 keeps the dev server private to this machine. Hosts such as Railway need 0.0.0.0.
  HOST: z.string().default('127.0.0.1'),
  SMTP_URL: z.string().default('smtp://127.0.0.1:1025'),
  // Email over HTTPS, for hosts that block SMTP. If set, these win over SMTP_URL.
  RESEND_API_KEY: z.string().default(''),
  BREVO_API_KEY: z.string().default(''),
  MAIL_FROM: z.string().default('Creators.app <no-reply@creators.local>'),
  // Asks haveibeenpwned.com whether a new password has leaked. Only the first 5 characters of the
  // password's SHA-1 are sent, never the password. If the service is unreachable the check is skipped.
  PWNED_CHECK: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  // 'none' turns phone sign-in off. 'fake' accepts ANY code and makes demo accounts: for showing the
  // design only. A real SMS provider is a paid service and is not wired in. Refused in production.
  SMS_PROVIDER: z.enum(['none', 'fake']).default('none'),
  // Phone sign-in through Firebase Authentication, limited to the fictional TEST numbers you add in
  // the Firebase console (Authentication > Sign-in method > Phone > Phone numbers for testing).
  // No text message is ever sent. The web config values are public by design, not secrets.
  FIREBASE_PROJECT_ID: z.string().default(''),
  FIREBASE_API_KEY: z.string().default(''),
  FIREBASE_AUTH_DOMAIN: z.string().default(''),
  FIREBASE_APP_ID: z.string().default(''),
  // Shown on the phone sign-in page so a visitor knows what to type. It is only a hint: Firebase,
  // not this server, decides whether a code is right. Test codes are not secrets.
  FIREBASE_TEST_CODE: z.string().regex(/^\d{6}$/, 'FIREBASE_TEST_CODE must be 6 digits').or(z.literal('')).default(''),
  // Comma-separated, each with a country code, e.g. "+91 98765 43210, +1 650 555 3434".
  FIREBASE_TEST_NUMBERS: numberList('FIREBASE_TEST_NUMBERS'),
  // Real numbers (yours and your reviewers') that may get a REAL text message through Firebase, which
  // is limited on the free plan (about 10 a day). Kept private: never sent to the browser.
  FIREBASE_ALLOWED_NUMBERS: numberList('FIREBASE_ALLOWED_NUMBERS'),
});

export type Config = z.infer<typeof schema>;

/** Firebase phone sign-in is on only when the project, key and at least one allowed number are set. */
export const firebaseNumbers = (c: Config) => [...new Set([...c.FIREBASE_TEST_NUMBERS, ...c.FIREBASE_ALLOWED_NUMBERS])];
export const firebaseEnabled = (c: Config) => !!(c.FIREBASE_PROJECT_ID && c.FIREBASE_API_KEY && firebaseNumbers(c).length);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const config = schema.parse(env);
  // Origins never have a path or trailing slash; the CSRF check compares them exactly.
  config.WEB_ORIGIN = new URL(config.WEB_ORIGIN).origin;
  const fb = [config.FIREBASE_PROJECT_ID, config.FIREBASE_API_KEY, firebaseNumbers(config).length ? 'x' : ''];
  if (fb.some(Boolean) && !fb.every(Boolean)) {
    throw new Error('Firebase phone sign-in needs FIREBASE_PROJECT_ID, FIREBASE_API_KEY and FIREBASE_TEST_NUMBERS (or FIREBASE_ALLOWED_NUMBERS) together');
  }
  if (firebaseEnabled(config) && !config.FIREBASE_AUTH_DOMAIN) config.FIREBASE_AUTH_DOMAIN = `${config.FIREBASE_PROJECT_ID}.firebaseapp.com`;
  if (config.NODE_ENV === 'production' && !config.WEB_ORIGIN.startsWith('https://')) {
    throw new Error('WEB_ORIGIN must use https in production');
  }
  if (config.NODE_ENV === 'production') {
    if (config.APP_SECRET.includes('dev-only')) throw new Error('Set a real APP_SECRET for production');
    if (!env.SMTP_URL && !config.RESEND_API_KEY && !config.BREVO_API_KEY) {
      throw new Error('Set SMTP_URL, RESEND_API_KEY or BREVO_API_KEY so emails can be sent in production');
    }
    if (config.RESEND_API_KEY && config.BREVO_API_KEY) throw new Error('Set only one of RESEND_API_KEY and BREVO_API_KEY');
    if (config.SMS_PROVIDER === 'fake') throw new Error('SMS_PROVIDER=fake accepts any code and is not allowed in production');
  }
  return config;
}

export const isProd = (config: Config) => config.NODE_ENV === 'production';
