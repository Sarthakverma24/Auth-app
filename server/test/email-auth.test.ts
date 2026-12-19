import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/password.js';
import {
  BREACHED,
  cookieOf,
  get,
  googleLogin,
  lastCode,
  lastResetToken,
  makeApp,
  ORIGIN,
  outbox,
  post,
  resetDb,
  testDb,
} from './helpers.js';

const EMAIL = 'zanya@example.com';
const PW = 'correct horse battery staple';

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

const register = (email = EMAIL, password = PW) => post(app, '/api/auth/register', { email, password });
const login = (email = EMAIL, password = PW) => post(app, '/api/auth/login', { email, password });

/** Registers and verifies, returning the session cookie. */
async function signUp(email = EMAIL, password = PW) {
  await register(email, password);
  const res = await post(app, '/api/auth/verify-email', { email, code: lastCode() });
  return cookieOf(res, 'sid')!;
}

async function ageCodes() {
  await db.query("update email_codes set created_at = now() - interval '2 minutes'");
}

describe('identify', () => {
  it('sends new emails to sign-up and verified emails to the password screen', async () => {
    expect((await post(app, '/api/auth/identify', { email: EMAIL })).json()).toEqual({ next: 'signup' });
    await signUp();
    expect((await post(app, '/api/auth/identify', { email: 'ZANYA@Example.com ' })).json()).toEqual({ next: 'password' });
  });

  it('treats a half-finished sign-up as no account', async () => {
    await register();
    expect((await post(app, '/api/auth/identify', { email: EMAIL })).json()).toEqual({ next: 'signup' });
  });

  it('sends a Google-only account to the password screen too', async () => {
    await googleLogin(app, { sub: 'g1', email: EMAIL, email_verified: true, name: 'Z' });
    expect((await post(app, '/api/auth/identify', { email: EMAIL })).json()).toEqual({ next: 'password' });
  });

  it('is rate-limited', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await post(app, '/api/auth/identify', { email: EMAIL })).statusCode);
    expect(codes[11]).toBe(429);
  });

  it('rejects things that are not email addresses', async () => {
    for (const email of ['', 'nope', 'a@', 'x'.repeat(260) + '@example.com', 42, null]) {
      expect((await post(app, '/api/auth/identify', { email })).statusCode, String(email)).toBe(400);
    }
  });
});

describe('sign-up', () => {
  it('creates an unverified account, emails a 6-digit code, and does not sign anyone in', async () => {
    const res = await register();
    expect(res.statusCode).toBe(200);
    expect(cookieOf(res, 'sid')).toBeUndefined();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.to).toBe(EMAIL);
    expect(lastCode()).toMatch(/^\d{6}$/);
    const user = (await db.query('select email_verified_at, password_hash from users')).rows[0];
    expect(user.email_verified_at).toBeNull();
    expect(user.password_hash).toMatch(/^\$argon2id\$/);
    expect(user.password_hash).not.toContain(PW);
  });

  it('does not let an unverified account sign in, even with the right password', async () => {
    await register();
    const res = await login();
    expect(res.statusCode).toBe(401);
    expect(cookieOf(res, 'sid')).toBeUndefined();
  });

  it('verifies with the right code, signs in, and the code works only once', async () => {
    await register();
    const code = lastCode()!;
    const ok = await post(app, '/api/auth/verify-email', { email: EMAIL, code });
    expect(ok.statusCode).toBe(200);
    const sid = cookieOf(ok, 'sid')!;
    expect((await get(app, '/api/me', { sid })).json().user.email).toBe(EMAIL);
    expect((await post(app, '/api/auth/verify-email', { email: EMAIL, code })).statusCode).toBe(400);
    expect((await db.query('select email_verified_at from users')).rows[0].email_verified_at).not.toBeNull();
  });

  it('stores only a keyed hash of the code', async () => {
    await register();
    const row = (await db.query('select code_hash from email_codes')).rows[0];
    expect(row.code_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(row.code_hash).not.toContain(lastCode()!);
  });

  it('locks the code after 5 wrong guesses, even if the right one follows', async () => {
    await register();
    const right = lastCode()!;
    const wrong = right === '000000' ? '000001' : '000000';
    const results: string[] = [];
    for (let i = 0; i < 5; i++) {
      results.push((await post(app, '/api/auth/verify-email', { email: EMAIL, code: wrong })).json().error);
    }
    expect(results).toEqual(['invalid_code', 'invalid_code', 'invalid_code', 'invalid_code', 'code_locked']);
    const after = await post(app, '/api/auth/verify-email', { email: EMAIL, code: right });
    expect(after.statusCode).toBe(400);
    expect(cookieOf(after, 'sid')).toBeUndefined();
  });

  it('rejects an expired code', async () => {
    await register();
    await db.query("update email_codes set expires_at = now() - interval '1 second'");
    expect((await post(app, '/api/auth/verify-email', { email: EMAIL, code: lastCode() })).statusCode).toBe(400);
  });

  it("does not accept one address's code for another address", async () => {
    await register('a@example.com');
    const codeA = lastCode()!;
    await register('b@example.com');
    const res = await post(app, '/api/auth/verify-email', { email: 'b@example.com', code: codeA });
    expect(res.statusCode).toBe(400);
  });

  it('refuses malformed codes', async () => {
    await register();
    for (const code of ['12345', '1234567', 'abcdef', '12 456', 123456]) {
      expect((await post(app, '/api/auth/verify-email', { email: EMAIL, code })).statusCode, String(code)).toBe(400);
    }
  });

  it('answers the same for an address that never signed up', async () => {
    const res = await post(app, '/api/auth/verify-email', { email: 'nobody@example.com', code: '123456' });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid_code' });
  });

  it('refuses a verified address without touching its password', async () => {
    await db.query("insert into users (email, email_verified_at, password_hash) values ($1, now(), $2)", [
      EMAIL,
      await hashPassword('original-password-1'),
    ]);
    const res = await register(EMAIL, 'attacker-chosen-password');
    expect(res.statusCode).toBe(409);
    expect(outbox).toHaveLength(0);
    expect((await login(EMAIL, 'original-password-1')).statusCode).toBe(200);
  });

  it.each([
    ['short', 'password_too_short'],
    ['aaaaaaaaaaaa', 'password_weak'],
    ['password123', 'password_weak'],
    ['zanya-is-me-1', 'password_weak'],
    [BREACHED, 'password_breached'],
    ['x'.repeat(129), 'password_too_long'],
  ])('rejects the weak password %j', async (pw, error) => {
    const res = await register(EMAIL, pw);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error });
    expect(outbox).toHaveLength(0);
    expect((await db.query('select count(*)::int as n from users')).rows[0].n).toBe(0);
  });

  it('accepts a long passphrase with spaces and Unicode', async () => {
    expect((await register(EMAIL, 'zażółć gęślą jaźń 🙂 nope')).statusCode).toBe(200);
  });

  it('only sends one code per minute, and at most 5 an hour', async () => {
    await register();
    await register(); // inside the cooldown: no second email
    expect(outbox).toHaveLength(1);
    for (let i = 0; i < 4; i++) {
      await ageCodes();
      await post(app, '/api/auth/resend-code', { email: EMAIL });
    }
    expect(outbox).toHaveLength(5);
    await ageCodes();
    await post(app, '/api/auth/resend-code', { email: EMAIL });
    expect(outbox).toHaveLength(5); // hourly cap reached
  });

  it('cancels the earlier code when a new one is sent', async () => {
    await register();
    const first = lastCode()!;
    await ageCodes();
    await post(app, '/api/auth/resend-code', { email: EMAIL });
    const second = lastCode()!;
    if (first !== second) {
      expect((await post(app, '/api/auth/verify-email', { email: EMAIL, code: first })).statusCode).toBe(400);
    }
    expect((await post(app, '/api/auth/verify-email', { email: EMAIL, code: second })).statusCode).toBe(200);
  });

  it('resend says the same whether or not an account is waiting', async () => {
    const a = await post(app, '/api/auth/resend-code', { email: 'nobody@example.com' });
    await register();
    await ageCodes();
    const b = await post(app, '/api/auth/resend-code', { email: EMAIL });
    expect([a.statusCode, a.json()]).toEqual([b.statusCode, b.json()]);
  });

  it("an attacker's pending sign-up cannot survive the real owner using Google", async () => {
    await register(EMAIL, 'attackers-own-password'); // attacker, no access to the inbox
    await googleLogin(app, { sub: 'owner', email: EMAIL, email_verified: true, name: 'Owner' });
    const res = await login(EMAIL, 'attackers-own-password');
    expect(res.statusCode).toBe(401);
  });

  it("an attacker's pending sign-up is replaced when the real owner signs up", async () => {
    await register(EMAIL, 'attackers-own-password');
    await ageCodes();
    await register(EMAIL, 'the-owners-real-password');
    await post(app, '/api/auth/verify-email', { email: EMAIL, code: lastCode() });
    expect((await login(EMAIL, 'attackers-own-password')).statusCode).toBe(401);
    expect((await login(EMAIL, 'the-owners-real-password')).statusCode).toBe(200);
  });
});

describe('login', () => {
  beforeEach(async () => {
    await signUp();
  });

  it('signs in with the right password and sets a hardened cookie', async () => {
    const res = await login();
    expect(res.statusCode).toBe(200);
    const cookie = res.cookies.find((c) => c.name === 'sid')!;
    expect(cookie.httpOnly).toBe(true);
    expect(String(cookie.sameSite).toLowerCase()).toBe('lax');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('accepts the email in any case and with stray spaces', async () => {
    expect((await login(' Zanya@EXAMPLE.com ')).statusCode).toBe(200);
  });

  it('gives the same answer for a wrong password and an unknown address', async () => {
    const wrong = await login(EMAIL, 'not the password at all');
    const unknown = await login('ghost@example.com', 'not the password at all');
    expect([wrong.statusCode, wrong.json()]).toEqual([401, { error: 'invalid_login' }]);
    expect([unknown.statusCode, unknown.json()]).toEqual([wrong.statusCode, wrong.json()]);
    expect(cookieOf(wrong, 'sid')).toBeUndefined();
  });

  it('never lets a Google-only account in with any password', async () => {
    await googleLogin(app, { sub: 'g9', email: 'guser@example.com', email_verified: true, name: 'G' });
    for (const pw of ['', 'anything at all here', 'dummy-password-for-timing-only']) {
      expect((await login('guser@example.com', pw)).statusCode).toBe(pw === '' ? 400 : 401);
    }
  });

  it('blocks a disabled account', async () => {
    await db.query("update users set status = 'disabled'");
    expect((await login()).statusCode).toBe(401);
  });

  it('slows guessing: 5 wrong tries, then even the right password waits', async () => {
    for (let i = 0; i < 5; i++) expect((await login(EMAIL, `wrong password ${i}`)).statusCode).toBe(401);
    const blocked = await login();
    expect(blocked.statusCode).toBe(429);
    expect(cookieOf(blocked, 'sid')).toBeUndefined();
  });

  it('a successful sign-in clears the failure count', async () => {
    for (let i = 0; i < 3; i++) await login(EMAIL, `wrong password ${i}`);
    expect((await login()).statusCode).toBe(200);
    for (let i = 0; i < 4; i++) expect((await login(EMAIL, `wrong again ${i}`)).statusCode).toBe(401);
  });

  it('counts failures per account, so one victim does not lock out everyone', async () => {
    await signUp('sam@example.com', 'a different long phrase 1');
    for (let i = 0; i < 6; i++) await login(EMAIL, `wrong ${i}`);
    expect((await login('sam@example.com', 'a different long phrase 1')).statusCode).toBe(200);
  });

  it('records failures in the audit log without the password', async () => {
    await login(EMAIL, 'a-secret-guess-123');
    const log = JSON.stringify((await db.query('select * from audit_log')).rows);
    expect(log).toContain('login_failed');
    expect(log).not.toContain('a-secret-guess-123');
    expect(log).not.toContain(PW);
  });
});

describe('forgot and reset password', () => {
  beforeEach(async () => {
    await signUp();
    outbox.length = 0;
  });

  const forgot = (email = EMAIL, headers: Record<string, string> = {}) =>
    app.inject({ method: 'POST', url: '/api/auth/forgot-password', payload: { email }, headers: { origin: ORIGIN, ...headers } });
  const reset = (token: string | undefined, password: string) =>
    post(app, '/api/auth/reset-password', { token, password });

  it('answers the same for known and unknown addresses, and only emails the known one', async () => {
    const known = await forgot();
    const unknown = await forgot('ghost@example.com');
    expect([known.statusCode, known.json()]).toEqual([unknown.statusCode, unknown.json()]);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.to).toBe(EMAIL);
  });

  it('puts the token after # in a link built from our own address, never the Host header', async () => {
    await forgot(EMAIL, { host: 'evil.example' });
    const text = outbox[0]!.text;
    expect(text).toContain(`${ORIGIN}/reset-password#token=`);
    expect(text).not.toContain('evil.example');
    expect(outbox[0]!.html).not.toContain('evil.example');
  });

  it('stores only a hash of the token', async () => {
    await forgot();
    const token = lastResetToken()!;
    const row = (await db.query('select token_hash from password_resets')).rows[0];
    expect(row.token_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(row.token_hash).not.toContain(token);
  });

  it('sets a new password, retires the old one, signs out every session, and warns by email', async () => {
    const sid = cookieOf(await login(), 'sid')!;
    await forgot();
    const res = await reset(lastResetToken(), 'a brand new passphrase');
    expect(res.statusCode).toBe(200);
    expect(cookieOf(res, 'sid')).toBeUndefined(); // the person signs in again; nothing is automatic
    expect((await get(app, '/api/me', { sid })).statusCode).toBe(401);
    expect((await login(EMAIL, PW)).statusCode).toBe(401);
    expect((await login(EMAIL, 'a brand new passphrase')).statusCode).toBe(200);
    expect(outbox.at(-1)!.subject).toMatch(/password was changed/i);
  });

  it('works only once', async () => {
    await forgot();
    const token = lastResetToken()!;
    expect((await reset(token, 'a brand new passphrase')).statusCode).toBe(200);
    expect((await reset(token, 'yet another passphrase!')).statusCode).toBe(400);
    expect((await login(EMAIL, 'a brand new passphrase')).statusCode).toBe(200);
  });

  it('is cancelled by a newer request', async () => {
    await forgot();
    const first = lastResetToken()!;
    await forgot();
    const second = lastResetToken()!;
    expect(first).not.toBe(second);
    expect((await reset(first, 'a brand new passphrase')).statusCode).toBe(400);
    expect((await reset(second, 'a brand new passphrase')).statusCode).toBe(200);
  });

  it('expires', async () => {
    await forgot();
    await db.query("update password_resets set expires_at = now() - interval '1 second'");
    const res = await reset(lastResetToken(), 'a brand new passphrase');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'reset_invalid' });
  });

  it('rejects guesses, empty tokens and junk', async () => {
    await forgot();
    for (const token of ['x'.repeat(43), '', 'short', undefined]) {
      expect((await reset(token, 'a brand new passphrase')).statusCode, String(token)).toBe(400);
    }
  });

  it('enforces the password rules but keeps the link usable after a typo', async () => {
    await forgot();
    const token = lastResetToken()!;
    expect((await reset(token, 'short')).json()).toEqual({ error: 'password_too_short' });
    expect((await reset(token, BREACHED)).json()).toEqual({ error: 'password_breached' });
    expect((await reset(token, 'a brand new passphrase')).statusCode).toBe(200);
  });

  it('lets a Google-only account add a password by proving it owns the inbox', async () => {
    await googleLogin(app, { sub: 'g5', email: 'guser@example.com', email_verified: true, name: 'G' });
    outbox.length = 0;
    await forgot('guser@example.com');
    expect((await reset(lastResetToken(), 'a brand new passphrase')).statusCode).toBe(200);
    expect((await login('guser@example.com', 'a brand new passphrase')).statusCode).toBe(200);
  });

  it('sends nothing for unverified or disabled accounts', async () => {
    await register('pending@example.com', 'a pending passphrase');
    await db.query("insert into users (email, email_verified_at, status) values ('off@example.com', now(), 'disabled')");
    outbox.length = 0;
    await forgot('pending@example.com');
    await forgot('off@example.com');
    expect(outbox).toHaveLength(0);
  });

  it('sends at most 3 reset emails an hour per address, but still answers normally', async () => {
    for (let i = 0; i < 5; i++) expect((await forgot()).statusCode).toBe(200);
    expect(outbox).toHaveLength(3);
  });

  it('keeps tokens, codes and passwords out of the audit log', async () => {
    await forgot();
    const token = lastResetToken()!;
    await reset(token, 'a brand new passphrase');
    const log = JSON.stringify((await db.query('select * from audit_log')).rows);
    expect(log).not.toContain(token);
    expect(log).not.toContain('a brand new passphrase');
    expect(log).toContain('password_reset_done');
  });
});
