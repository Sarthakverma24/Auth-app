import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { buildApp } from '../src/app.js';
import { type Config, loadConfig } from '../src/config.js';
import { migrate } from '../src/db.js';
import type { FirebasePhoneClaims, FirebaseVerifier } from '../src/firebase.js';
import type { GoogleClaims, GoogleVerifier } from '../src/google.js';
import type { Mail, Mailer } from '../src/mailer.js';
import { fakeSmsProvider, type SmsProvider } from '../src/sms.js';

export const ORIGIN = 'http://localhost:5273';

export function testDbUrl() {
  return process.env.TEST_DATABASE_URL ?? 'postgres://creators:creators_dev_only@localhost:5433/creators_test';
}

export async function testDb() {
  const db = new pg.Pool({ connectionString: testDbUrl(), max: 5 });
  await migrate(db);
  return db;
}

export async function resetDb(db: pg.Pool) {
  await db.query(
    'truncate users, auth_identities, sessions, creator_sites, audit_log, email_codes, password_resets restart identity cascade',
  );
}

export function testConfig(overrides: Record<string, string> = {}): Config {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: testDbUrl(),
    WEB_ORIGIN: ORIGIN,
    GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com',
    DATA_DIR: `./data-test`,
    APP_SECRET: 'test-secret-test-secret-test-secret-123',
    PWNED_CHECK: 'false',
    ...overrides,
  });
}

/** A stand-in for Google: the "ID token" is `fake:` followed by JSON claims, or `bad` to fail. */
export const fakeGoogle: GoogleVerifier = {
  async verify(idToken) {
    if (!idToken.startsWith('fake:')) throw new Error('bad token');
    return JSON.parse(idToken.slice(5)) as GoogleClaims;
  },
};

export const fakeToken = (claims: GoogleClaims) => `fake:${JSON.stringify(claims)}`;

/** A stand-in for Firebase: the "ID token" is `fbfake:` followed by JSON claims, or anything else to fail. */
export const fakeFirebase: FirebaseVerifier = {
  async verify(idToken) {
    if (!idToken.startsWith('fbfake:')) throw new Error('bad token');
    return JSON.parse(idToken.slice(7)) as FirebasePhoneClaims;
  },
};
export const fbToken = (phone: string, authTime = Math.floor(Date.now() / 1000)) =>
  `fbfake:${JSON.stringify({ phone, authTime })}`;

/** Every email "sent" during a test, newest last. Cleared each time an app is built. */
export const outbox: Mail[] = [];
const fakeMailer: Mailer = {
  async send(mail) {
    outbox.push(mail);
  },
};

/** Passwords the fake breach list knows about. */
export const BREACHED = 'Breached-Pa55word!';

export async function makeApp(
  db: pg.Pool,
  overrides: Record<string, string> = {},
  sms: SmsProvider | null = fakeSmsProvider,
  firebase: FirebaseVerifier | null = null,
) {
  outbox.length = 0;
  return buildApp({
    config: testConfig(overrides),
    db,
    google: fakeGoogle,
    mailer: fakeMailer,
    breach: async (pw) => pw === BREACHED,
    sms,
    firebase,
  });
}

/** The 6-digit code in the newest email. */
export const lastCode = () => /\b(\d{6})\b/.exec(outbox.at(-1)?.text ?? '')?.[1];

/** The reset token in the newest email's link. */
export const lastResetToken = () => /#token=([\w-]+)/.exec(outbox.at(-1)?.text ?? '')?.[1];

export const post = (app: FastifyInstance, url: string, payload?: unknown, cookies: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url, payload: payload as object, headers: { origin: ORIGIN }, cookies });

export const get = (app: FastifyInstance, url: string, cookies: Record<string, string> = {}) =>
  app.inject({ method: 'GET', url, cookies });

export function cookieOf(res: { cookies: { name: string; value: string }[] }, name: string) {
  return res.cookies.find((c) => c.name === name)?.value;
}

/** Runs the full two-step Google sign-in and returns the session cookie. */
export async function googleLogin(
  app: FastifyInstance,
  claims: Omit<GoogleClaims, 'nonce'> = { sub: 'g-1', email: 'sam@example.com', email_verified: true, name: 'Sam Lee' },
) {
  const n = await post(app, '/api/auth/google/nonce');
  const nonce = n.json().nonce as string;
  const res = await post(
    app,
    '/api/auth/google',
    { credential: fakeToken({ ...claims, nonce }) },
    { g_nonce: cookieOf(n, 'g_nonce')! },
  );
  return { res, sid: cookieOf(res, 'sid') };
}

export function multipartBody(filename: string, contentType: string, data: Buffer) {
  const boundary = '----testboundary7MA4YWxkTrZu0gW';
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return { payload: Buffer.concat([head, data, tail]), contentType: `multipart/form-data; boundary=${boundary}` };
}
