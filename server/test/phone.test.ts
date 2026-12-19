import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { createSmsProvider, fakeSmsProvider, normalisePhone, type SmsProvider } from '../src/sms.js';
import { cookieOf, get, googleLogin, makeApp, outbox, post, resetDb, testConfig, testDb } from './helpers.js';

const PHONE = '+919876543210';

let db: pg.Pool;
let app: FastifyInstance;

beforeAll(async () => {
  db = await testDb();
});
afterAll(async () => {
  await db.end();
});
beforeEach(async () => {
  await resetDb(db);
  app = await makeApp(db);
});
afterEach(async () => {
  await app.close();
});

const start = (phone: unknown = PHONE) => post(app, '/api/auth/phone/start', { phone });
const verify = (code: unknown = '123456', phone: unknown = PHONE) => post(app, '/api/auth/phone/verify', { phone, code });

describe('phone sign-in (fake provider)', () => {
  it('says it is a demo, sends no email, and accepts any 6-digit code', async () => {
    const res = await start();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, demo: true });
    expect(outbox).toHaveLength(0);

    for (const code of ['123456', '000000', '999999']) {
      const r = await verify(code, `+4479460958${code[0]}1`);
      expect(r.statusCode, code).toBe(200);
      expect(cookieOf(r, 'sid')).toBeTruthy();
    }
  });

  it('creates a flagged demo account with no email and shows only the last 4 digits', async () => {
    const res = await verify();
    expect(res.json()).toEqual({ ok: true, isNew: true });
    const me = (await get(app, '/api/me', { sid: cookieOf(res, 'sid')! })).json().user;
    expect(me.isDemo).toBe(true);
    expect(me.email).toBeNull();
    expect(me.phoneHint).toBe('•••• 3210');
    expect(JSON.stringify(me)).not.toContain('98765');

    const { rows } = await db.query('select email, phone, is_demo, password_hash, phone_verified_at from users');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: null, phone: `demo:${PHONE}`, is_demo: true, password_hash: null });
    expect(rows[0].phone_verified_at).not.toBeNull();
  });

  it('signs the same number into the same account, however it is written', async () => {
    const first = await verify('111111', '+91 98765-43210');
    expect(first.json().isNew).toBe(true);
    const again = await verify('222222', '+91 (98765) 43210');
    expect(again.json().isNew).toBe(false);
    expect(cookieOf(again, 'sid')).not.toBe(cookieOf(first, 'sid')); // fresh session each time
    expect((await db.query('select 1 from users')).rowCount).toBe(1);
  });

  it('rejects numbers without a country code and other junk', () => {
    for (const bad of ['', '9876543210', '+0123456789', '+91', '+91abc4567890', '+1234567890123456', '00919876543210', '+91 98765 4321 0 0 0 0 0 0']) {
      expect(normalisePhone(bad), bad).toBeNull();
    }
    expect(normalisePhone(' +91 98765-43210 ')).toBe('+919876543210');
    expect(normalisePhone('＋９１９８７６５４３２１０')).toBe('+919876543210'); // full-width digits
  });

  it('rejects bad input over HTTP', async () => {
    for (const phone of ['', 'abc', '9876543210', 42, null, 'x'.repeat(200)]) {
      expect((await start(phone)).statusCode, String(phone)).toBe(400);
      expect((await verify('123456', phone)).statusCode, String(phone)).toBe(400);
    }
    expect((await db.query('select 1 from users')).rowCount).toBe(0);
  });

  it('rejects codes that are not exactly 6 digits', async () => {
    for (const code of ['', '12345', '1234567', 'abcdef', '12 456', 123456, null]) {
      expect((await verify(code)).statusCode, String(code)).toBe(400);
    }
    expect((await db.query('select 1 from users')).rowCount).toBe(0);
  });

  it('refuses requests from another origin', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/phone/verify',
      payload: { phone: PHONE, code: '123456' },
      headers: { origin: 'https://evil.example' },
    });
    expect(res.statusCode).toBe(403);
    expect((await db.query('select 1 from users')).rowCount).toBe(0);
  });

  it('keeps the phone number out of the audit log', async () => {
    await start();
    await verify();
    const { rows } = await db.query('select event, detail from audit_log');
    expect(rows.map((r) => r.event)).toEqual(expect.arrayContaining(['phone_code_requested', 'signup_phone_demo']));
    expect(JSON.stringify(rows)).not.toContain('98765');
  });

  it('refuses a disabled demo account', async () => {
    await verify();
    await db.query("update users set status = 'disabled'");
    const res = await verify();
    expect(res.statusCode).toBe(400);
    expect(cookieOf(res, 'sid')).toBeUndefined();
  });
});

describe('demo accounts stay apart from real accounts', () => {
  it('cannot be given an email, a password or the real flag, even by direct SQL', async () => {
    await verify();
    await expect(db.query("update users set email = 'a@example.com'")).rejects.toThrow(/users_demo_isolated/);
    await expect(db.query("update users set password_hash = 'x'")).rejects.toThrow(/users_demo_isolated/);
    await expect(db.query("update users set email_verified_at = now()")).rejects.toThrow(/users_demo_isolated/);
    await expect(db.query('update users set is_demo = false')).rejects.toThrow(/users_demo_isolated/);
  });

  it('cannot be created by a real account using the demo phone prefix', async () => {
    await expect(
      db.query("insert into users (email, phone, is_demo) values ('x@example.com', 'demo:+15550001111', false)"),
    ).rejects.toThrow(/users_demo_isolated/);
  });

  it('is never reached by Google or email sign-in, whatever the number', async () => {
    const demo = await verify();
    const demoId = (await get(app, '/api/me', { sid: cookieOf(demo, 'sid')! })).json().user.id;

    const { sid } = await googleLogin(app, { sub: 'g9', email: 'real@example.com', email_verified: true, name: 'Real' });
    const realId = (await get(app, '/api/me', { sid: sid! })).json().user.id;
    expect(realId).not.toBe(demoId);

    expect((await post(app, '/api/auth/identify', { email: 'real@example.com' })).json()).toEqual({ next: 'password' });
    const { rows } = await db.query('select id, email, is_demo from users order by created_at');
    expect(rows.find((r) => r.id === demoId)).toMatchObject({ email: null, is_demo: true });
    expect(rows.find((r) => r.id === realId)).toMatchObject({ email: 'real@example.com', is_demo: false });
  });

  it('cannot gain an email through the profile call', async () => {
    const res = await verify();
    const sid = cookieOf(res, 'sid')!;
    await app.inject({
      method: 'PUT',
      url: '/api/me/profile',
      headers: { origin: 'http://localhost:5273' },
      cookies: { sid },
      payload: { firstName: 'Demo', lastName: 'Person', email: 'real@example.com', isDemo: false, is_demo: false },
    });
    const { rows } = await db.query('select email, is_demo from users');
    expect(rows[0]).toMatchObject({ email: null, is_demo: true });
  });
});

describe('phone sign-in is off unless a provider is set', () => {
  it('answers 404 and creates nothing when there is no provider', async () => {
    await app.close();
    app = await makeApp(db, {}, null);
    expect((await start()).statusCode).toBe(404);
    expect((await verify()).statusCode).toBe(404);
    expect((await db.query('select 1 from users')).rowCount).toBe(0);
    expect((await get(app, '/api/auth/config')).json().phone).toBeNull();
  });

  it('tells the web app when it is a demo', async () => {
    expect((await get(app, '/api/auth/config')).json().phone).toBe('demo');
  });

  it('defaults to off in config', () => {
    expect(testConfig().SMS_PROVIDER).toBe('none');
    expect(createSmsProvider(testConfig())).toBeNull();
    expect(createSmsProvider(testConfig({ SMS_PROVIDER: 'fake' }))).toBe(fakeSmsProvider);
  });
});

describe('the fake provider can never run in production', () => {
  const prod = {
    NODE_ENV: 'production',
    WEB_ORIGIN: 'https://creators.example.com',
    APP_SECRET: 'a-real-looking-secret-for-production-use-0123',
    SMTP_URL: 'smtps://user:pw@smtp.example.com:465',
    DATABASE_URL: 'postgres://x',
  };

  it('is refused by the config loader', () => {
    expect(() => loadConfig({ ...prod, SMS_PROVIDER: 'fake' })).toThrow(/not allowed in production/);
    expect(() => loadConfig({ ...prod, SMS_PROVIDER: 'none' })).not.toThrow();
  });

  it('is refused when the provider is created', () => {
    const cfg = { ...loadConfig({ ...prod, SMS_PROVIDER: 'none' }), SMS_PROVIDER: 'fake' as const };
    expect(() => createSmsProvider(cfg)).toThrow(/not allowed in production/);
  });

  it('is refused when the app is built, even if the earlier checks were skipped', async () => {
    await expect(
      makeApp(db, { ...prod, DATA_DIR: './data-test' }, fakeSmsProvider),
    ).rejects.toThrow(/not allowed in production/);
  });
});

describe('abuse limits', () => {
  it('stops texting one number after 5 requests an hour', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await start()).statusCode);
    expect(codes).toEqual([200, 200, 200, 200, 200, 429, 429]);
  });

  it('slows down guessing against a real provider and never makes an account from wrong codes', async () => {
    const rejecting: SmsProvider = { demo: true, start: async () => {}, check: async () => false };
    await app.close();
    app = await makeApp(db, {}, rejecting);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await verify('000000')).statusCode);
    expect(statuses.slice(0, 10).every((s) => s === 400)).toBe(true);
    expect(statuses[10]).toBe(429);
    expect((await db.query('select 1 from users')).rowCount).toBe(0);
  });

  it('caps how many new demo accounts one address can make in an hour', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await verify('123456', `+1555000100${i}`)).statusCode);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429, 429]);
    expect((await db.query('select 1 from users')).rowCount).toBe(5);
    // Signing back into an existing demo account is not capped by this.
    expect((await verify('123456', '+15550001000')).statusCode).toBe(200);
  });
});
