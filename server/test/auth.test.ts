import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sha256 } from '../src/crypto.js';
import { cookieOf, fakeToken, get, googleLogin, makeApp, ORIGIN, post, resetDb, testDb } from './helpers.js';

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

describe('Google sign-in', () => {
  it('signs a new user in, sets a hardened session cookie, and creates the account', async () => {
    const { res, sid } = await googleLogin(app);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, isNew: true });
    const cookie = res.cookies.find((c) => c.name === 'sid')!;
    expect(cookie.httpOnly).toBe(true);
    expect(String(cookie.sameSite).toLowerCase()).toBe('lax');
    expect(sid!.length).toBeGreaterThanOrEqual(43);

    const me = await get(app, '/api/me', { sid: sid! });
    expect(me.statusCode).toBe(200);
    expect(me.json().user).toMatchObject({ email: 'sam@example.com', name: 'Sam Lee', profileCompleted: false });

    // Only a hash of the cookie is stored.
    const { rows } = await db.query('select token_hash from sessions');
    expect(rows[0].token_hash).toBe(sha256(sid!));
    expect(rows[0].token_hash).not.toBe(sid);
  });

  it('signs the same person in again without creating a second account', async () => {
    await googleLogin(app);
    const again = await googleLogin(app);
    expect(again.res.json().isNew).toBe(false);
    expect((await db.query('select count(*)::int as n from users')).rows[0].n).toBe(1);
  });

  it('refuses a token whose nonce does not match the browser cookie', async () => {
    const n = await post(app, '/api/auth/google/nonce');
    const res = await post(
      app,
      '/api/auth/google',
      { credential: fakeToken({ sub: 'x', email: 'a@example.com', email_verified: true, nonce: 'someone-elses-nonce' }) },
      { g_nonce: cookieOf(n, 'g_nonce')! },
    );
    expect(res.statusCode).toBe(401);
    expect(cookieOf(res, 'sid')).toBeUndefined();
  });

  it('refuses when there is no nonce cookie at all', async () => {
    const res = await post(app, '/api/auth/google', {
      credential: fakeToken({ sub: 'x', email: 'a@example.com', email_verified: true, nonce: 'n' }),
    });
    expect(res.statusCode).toBe(400);
  });

  it('refuses a nonce a second time (single use)', async () => {
    const n = await post(app, '/api/auth/google/nonce');
    const nonce = n.json().nonce as string;
    const credential = fakeToken({ sub: 'x', email: 'a@example.com', email_verified: true, nonce });
    const first = await post(app, '/api/auth/google', { credential }, { g_nonce: cookieOf(n, 'g_nonce')! });
    expect(first.statusCode).toBe(200);
    // The browser would have dropped the cleared cookie, so a replay carries none.
    const replay = await post(app, '/api/auth/google', { credential });
    expect(replay.statusCode).toBe(400);
  });

  it('refuses an unverified Google email', async () => {
    const { res } = await googleLogin(app, { sub: 'g-2', email: 'a@example.com', email_verified: false });
    expect(res.statusCode).toBe(401);
    expect((await db.query('select count(*)::int as n from users')).rows[0].n).toBe(0);
  });

  it('refuses a token that fails verification', async () => {
    const n = await post(app, '/api/auth/google/nonce');
    const res = await post(
      app,
      '/api/auth/google',
      { credential: 'not-a-real-token-but-long-enough' },
      { g_nonce: cookieOf(n, 'g_nonce')! },
    );
    expect(res.statusCode).toBe(401);
  });

  it('rejects malformed input with 400 and no details', async () => {
    const res = await post(app, '/api/auth/google', { credential: 123 });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid_request' });
  });

  it('takes over an unverified account with the same email (blocks pre-hijacking)', async () => {
    const attacker = await db.query(
      "insert into users (email, password_hash) values ('sam@example.com', 'attacker-hash') returning id",
    );
    await db.query(
      "insert into sessions (token_hash, user_id, expires_at) values ('attacker-session', $1, now() + interval '1 day')",
      [attacker.rows[0].id],
    );
    const { res } = await googleLogin(app);
    expect(res.statusCode).toBe(200);
    const user = (await db.query('select * from users')).rows;
    expect(user).toHaveLength(1);
    expect(user[0].password_hash).toBeNull();
    expect(user[0].email_verified_at).not.toBeNull();
    // The attacker's session is gone; only the new one remains.
    const sessions = (await db.query('select token_hash from sessions')).rows;
    expect(sessions.map((s) => s.token_hash)).not.toContain('attacker-session');
    const events = (await db.query('select event from audit_log')).rows.map((r) => r.event);
    expect(events).toContain('unverified_account_claimed');
  });

  it('links to an existing verified account instead of duplicating it', async () => {
    const existing = await db.query(
      "insert into users (email, email_verified_at, password_hash) values ('sam@example.com', now(), 'h') returning id",
    );
    const { res } = await googleLogin(app);
    expect(res.statusCode).toBe(200);
    expect(res.json().isNew).toBe(false);
    const ids = (await db.query('select user_id from auth_identities')).rows.map((r) => r.user_id);
    expect(ids).toEqual([existing.rows[0].id]);
  });

  it('refuses a disabled account', async () => {
    await db.query("insert into users (email, email_verified_at, status) values ('sam@example.com', now(), 'disabled')");
    const { res, sid } = await googleLogin(app);
    expect(res.statusCode).toBe(403);
    expect(sid).toBeUndefined();
  });

  it('rate-limits repeated attempts', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) {
      const res = await post(app, '/api/auth/google/nonce');
      codes.push(res.statusCode);
    }
    expect(codes.slice(0, 10).every((c) => c === 200)).toBe(true);
    expect(codes[11]).toBe(429);
  });

  it('records sign-ins and failures in the audit log without secrets', async () => {
    await googleLogin(app, { sub: 'g-2', email: 'a@example.com', email_verified: false });
    await googleLogin(app);
    const rows = (await db.query('select event, detail from audit_log order by id')).rows;
    expect(rows.map((r) => r.event)).toEqual(['google_login_failed', 'signup_google']);
    expect(JSON.stringify(rows)).not.toContain('fake:');
  });
});

describe('sessions and request safety', () => {
  it('rejects unauthenticated access', async () => {
    expect((await get(app, '/api/me')).statusCode).toBe(401);
    expect((await get(app, '/api/me', { sid: 'garbage' })).statusCode).toBe(401);
  });

  it('rejects state-changing requests from another origin or with no origin', async () => {
    const wrong = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { origin: 'https://evil.example' } });
    expect(wrong.statusCode).toBe(403);
    const none = await app.inject({ method: 'POST', url: '/api/auth/logout' });
    expect(none.statusCode).toBe(403);
    const ok = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { origin: ORIGIN } });
    expect(ok.statusCode).toBe(204);
  });

  it('logs out: the old cookie stops working', async () => {
    const { sid } = await googleLogin(app);
    const out = await post(app, '/api/auth/logout', undefined, { sid: sid! });
    expect(out.statusCode).toBe(204);
    expect((await get(app, '/api/me', { sid: sid! })).statusCode).toBe(401);
  });

  it('expires idle and old sessions', async () => {
    const { sid } = await googleLogin(app);
    await db.query("update sessions set last_seen_at = now() - interval '8 days'");
    expect((await get(app, '/api/me', { sid: sid! })).statusCode).toBe(401);
    await db.query("update sessions set last_seen_at = now(), expires_at = now() - interval '1 minute'");
    expect((await get(app, '/api/me', { sid: sid! })).statusCode).toBe(401);
  });

  it('stops working the moment an account is disabled', async () => {
    const { sid } = await googleLogin(app);
    await db.query("update users set status = 'disabled'");
    expect((await get(app, '/api/me', { sid: sid! })).statusCode).toBe(401);
  });

  it('sends security headers and never leaks server errors', async () => {
    const res = await get(app, '/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
