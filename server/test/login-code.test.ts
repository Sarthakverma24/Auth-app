import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cookieOf, get, googleLogin, lastCode, makeApp, outbox, post, resetDb, testDb } from './helpers.js';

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

const requestCode = (email = EMAIL) => post(app, '/api/auth/login-code', { email });
const verify = (code: string | undefined, email = EMAIL) => post(app, '/api/auth/login-code/verify', { email, code });
const ageCodes = () => db.query("update email_codes set created_at = now() - interval '2 minutes'");

async function signUp(email = EMAIL) {
  await post(app, '/api/auth/register', { email, password: PW });
  await post(app, '/api/auth/verify-email', { email, code: lastCode() });
  outbox.length = 0;
}

describe('sign in with an emailed code', () => {
  it('emails a code to a verified account and signs in with it', async () => {
    await signUp();
    expect((await requestCode()).statusCode).toBe(200);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.to).toBe(EMAIL);
    expect(outbox[0]!.subject).toMatch(/^\d{6} is your Creators\.app sign-in code$/);

    const res = await verify(lastCode());
    expect(res.statusCode).toBe(200);
    const sid = cookieOf(res, 'sid')!;
    expect(sid).toBeTruthy();
    const me = await get(app, '/api/me', { sid });
    expect(me.json().user.email).toBe(EMAIL);
  });

  it('works for an account that only ever used Google, and for any letter case', async () => {
    await googleLogin(app, { sub: 'g1', email: EMAIL, email_verified: true, name: 'Z' });
    await requestCode(' ZANYA@Example.com');
    expect(outbox).toHaveLength(1);
    expect((await verify(lastCode(), 'Zanya@EXAMPLE.com')).statusCode).toBe(200);
  });

  it('works only once', async () => {
    await signUp();
    await requestCode();
    const c = lastCode();
    expect((await verify(c)).statusCode).toBe(200);
    const again = await verify(c);
    expect(again.statusCode).toBe(400);
    expect(cookieOf(again, 'sid')).toBeUndefined();
  });

  it('does not accept a code that has expired', async () => {
    await signUp();
    await requestCode();
    await db.query("update email_codes set expires_at = now() - interval '1 second'");
    expect((await verify(lastCode())).statusCode).toBe(400);
  });

  it('gives a fresh session token on every sign-in', async () => {
    await signUp();
    await requestCode();
    const a = cookieOf(await verify(lastCode()), 'sid');
    await ageCodes();
    await requestCode();
    const b = cookieOf(await verify(lastCode()), 'sid');
    expect(a).not.toBe(b);
  });

  it('replaces an older code when a new one is sent', async () => {
    await signUp();
    await requestCode();
    const first = lastCode();
    await ageCodes();
    await requestCode();
    const second = lastCode();
    expect(first).not.toBe(second);
    expect((await verify(first)).statusCode).toBe(400);
    expect((await verify(second)).statusCode).toBe(200);
  });
});

describe('attacks on the emailed code', () => {
  it('answers the same for unknown, half-finished and real accounts, and sends nothing for the first two', async () => {
    await post(app, '/api/auth/register', { email: 'pending@example.com', password: PW });
    outbox.length = 0;
    await signUp();

    const unknown = await requestCode('nobody@example.com');
    const pending = await requestCode('pending@example.com');
    expect(outbox).toHaveLength(0);
    const real = await requestCode();
    expect(outbox).toHaveLength(1);
    for (const r of [unknown, pending, real]) {
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual({ ok: true });
    }
  });

  it('cannot sign into a half-finished sign-up, even by guessing its sign-up code', async () => {
    await post(app, '/api/auth/register', { email: 'pending@example.com', password: PW });
    const signupCode = lastCode();
    const res = await verify(signupCode, 'pending@example.com');
    expect(res.statusCode).toBe(400);
    expect(cookieOf(res, 'sid')).toBeUndefined();
  });

  it('does not accept a sign-up code as a sign-in code, or the other way round', async () => {
    await signUp();
    await post(app, '/api/auth/register', { email: 'other@example.com', password: PW });
    const signupCode = lastCode();
    expect((await verify(signupCode)).statusCode).toBe(400);

    await requestCode();
    const loginCode = lastCode();
    const res = await post(app, '/api/auth/verify-email', { email: EMAIL, code: loginCode });
    expect(res.statusCode).toBe(400);
  });

  it('does not accept a code that was sent to somebody else', async () => {
    await signUp();
    await signUp('other@example.com');
    await requestCode('other@example.com');
    const theirs = lastCode();
    expect((await verify(theirs)).statusCode).toBe(400);
  });

  it('destroys a code after 5 wrong guesses, even if the right one comes next', async () => {
    await signUp();
    await requestCode();
    const good = lastCode()!;
    const wrong = good === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const r = await verify(wrong);
      expect(r.statusCode).toBe(400);
      expect(r.json()).toEqual({ error: 'invalid_code' });
    }
    const late = await verify(good);
    expect(late.statusCode).toBe(400);
    expect(cookieOf(late, 'sid')).toBeUndefined();
  });

  it('shows no difference between a wrong code and a locked one', async () => {
    await signUp();
    await requestCode();
    const bodies = new Set<string>();
    for (let i = 0; i < 6; i++) bodies.add(JSON.stringify((await verify('000000')).json()));
    bodies.add(JSON.stringify((await verify('000000', 'nobody@example.com')).json()));
    expect(bodies.size).toBe(1);
  });

  it('only sends one email per minute and five per hour, however often it is asked', async () => {
    await signUp();
    for (let i = 0; i < 4; i++) await requestCode();
    expect(outbox).toHaveLength(1); // the cooldown swallowed the rest

    for (let i = 0; i < 6; i++) {
      await ageCodes();
      await requestCode();
    }
    expect(outbox).toHaveLength(5);
    expect(outbox.every((m) => m.to === EMAIL)).toBe(true);
  });

  it('slows down someone who keeps asking for new codes and guessing', async () => {
    await signUp();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await verify('000000')).statusCode);
    expect(statuses.slice(0, 10).every((s) => s === 400)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it('refuses a disabled account, even with a valid code', async () => {
    await signUp();
    await requestCode();
    const c = lastCode();
    await db.query("update users set status = 'disabled' where email = $1", [EMAIL]);
    const res = await verify(c);
    expect(res.statusCode).toBe(400);
    expect(cookieOf(res, 'sid')).toBeUndefined();
  });

  it('sends nothing to a disabled account', async () => {
    await signUp();
    await db.query("update users set status = 'disabled' where email = $1", [EMAIL]);
    await requestCode();
    expect(outbox).toHaveLength(0);
  });

  it('rejects malformed codes and addresses', async () => {
    await signUp();
    for (const code of ['', '12345', '1234567', 'abcdef', '12 456', '１２３４５６', 123456, null, ['123456']]) {
      const res = await post(app, '/api/auth/login-code/verify', { email: EMAIL, code });
      expect(res.statusCode, String(code)).toBe(400);
    }
    for (const email of ['', 'nope', 42, null]) {
      expect((await post(app, '/api/auth/login-code', { email })).statusCode, String(email)).toBe(400);
    }
  });

  it('refuses requests from another origin', async () => {
    await signUp();
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login-code',
      payload: { email: EMAIL },
      headers: { origin: 'https://evil.example' },
    });
    expect(res.statusCode).toBe(403);
    expect(outbox).toHaveLength(0);
  });

  it('keeps no code or secret in the audit log', async () => {
    await signUp();
    await requestCode();
    const c = lastCode()!;
    await verify(c);
    const { rows } = await db.query('select event, detail from audit_log order by id');
    const events = rows.map((r) => r.event);
    expect(events).toContain('login_code_requested');
    expect(events).toContain('login_code');
    expect(JSON.stringify(rows)).not.toContain(c);
  });
});
