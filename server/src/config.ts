import { z } from 'zod';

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
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const config = schema.parse(env);
  // Origins never have a path or trailing slash; the CSRF check compares them exactly.
  config.WEB_ORIGIN = new URL(config.WEB_ORIGIN).origin;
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
