import { exportJWK, generateKeyPair, createLocalJWKSet, SignJWT, type JWK } from 'jose';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { createFirebaseVerifier } from '../src/firebase.js';
import { cookieOf, fakeFirebase, fbToken, get, makeApp, post, resetDb, testConfig, testDb } from './helpers.js';

const NUMBER = '+919876543210';
const FB = {
  FIREBASE_PROJECT_ID: 'creators-test',
  FIREBASE_API_KEY: 'AIza-public-web-key',
  FIREBASE_TEST_NUMBERS: '+91 98765 43210, +1 650 555 3434',
};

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
  app = await makeApp(db, FB, null, fakeFirebase);
});
afterEach(async () => {
  await app.close();
});

const signIn = (token: string) => post(app, '/api/auth/phone/firebase', { idToken: token });
const audits = async () => (await db.query<{ event: string; detail: unknown }>('select event, detail from audit_log order by id')).rows;

describe('Firebase phone sign-in (test numbers only)', () => {
  it('signs a listed test number in, makes a demo account, and sets the session cookie', async () => {
    const res = await signIn(fbToken(NUMBER));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, isNew: true });
    const sid = cookieOf(res, 'sid')!;
    expect(sid).toBeTruthy();

    const me = await get(app, '/api/me', { sid });
    expect(me.json().user).toMatchObject({ isDemo: true, email: null, phoneHint: '•••• 3210' });

    const row = (await db.query('select email, password_hash, phone, is_demo from users')).rows[0];
    expect(row).toEqual({ email: null, password_hash: null, phone: `demo:${NUMBER}`, is_demo: true });
  });

  it('signs the same number into the same account next time', async () => {
    await signIn(fbToken(NUMBER));
    const again = await signIn(fbToken(NUMBER));
    expect(again.json()).toEqual({ ok: true, isNew: false });
    expect((await db.query('select count(*)::int as n from users')).rows[0].n).toBe(1);
  });

  it('refuses a real, verified number that is not on the test list, and does not log it', async () => {
    const res = await signIn(fbToken('+14155550100'));
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'phone_not_allowed' });
    expect(res.cookies.find((c) => c.name === 'sid')).toBeUndefined();
    expect((await db.query('select count(*)::int as n from users')).rows[0].n).toBe(0);
    expect(JSON.stringify(await audits())).not.toContain('4155550100');
  });

  it('refuses a token that does not verify', async () => {
    const res = await signIn('not-a-real-token-not-a-real-token');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid_credential' });
  });

  it('refuses a token from an old sign-in', async () => {
    const tenMinutesAgo = Math.floor(Date.now() / 1000) - 10 * 60;
    const res = await signIn(fbToken(NUMBER, tenMinutesAgo));
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid_credential' });
  });

  it('turns away a disabled account without a session', async () => {
    await signIn(fbToken(NUMBER));
    await db.query("update users set status = 'disabled'");
    const res = await signIn(fbToken(NUMBER));
    expect(res.statusCode).toBe(400);
    expect(res.cookies.find((c) => c.name === 'sid')).toBeUndefined();
  });

  it('caps new demo accounts per address', async () => {
    const many = await makeApp(db, { ...FB, FIREBASE_TEST_NUMBERS: Array.from({ length: 8 }, (_, i) => `+1650555000${i}`).join(',') }, null, fakeFirebase);
    const results = [];
    for (let i = 0; i < 6; i++) results.push((await post(many, '/api/auth/phone/firebase', { idToken: fbToken(`+1650555000${i}`) })).statusCode);
    await many.close();
    expect(results).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it('rejects malformed requests', async () => {
    expect((await post(app, '/api/auth/phone/firebase', {})).statusCode).toBe(400);
    expect((await post(app, '/api/auth/phone/firebase', { idToken: 'x'.repeat(5000) })).statusCode).toBe(400);
  });

  it('records sign-ins without the phone number', async () => {
    await signIn(fbToken(NUMBER));
    await signIn(fbToken(NUMBER));
    const events = await audits();
    expect(events.map((e) => e.event)).toEqual(['signup_phone_firebase', 'login_phone_firebase']);
    expect(JSON.stringify(events)).not.toContain('9876543210');
  });

  it('is requires a CSRF-safe origin like every other write', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/auth/phone/firebase', payload: { idToken: fbToken(NUMBER) }, headers: { origin: 'https://evil.example' } });
    expect(res.statusCode).toBe(403);
  });
});

describe('real numbers on the private allowlist', () => {
  const MINE = '+919000011122';
  let withReal: FastifyInstance;
  beforeEach(async () => {
    withReal = await makeApp(db, { ...FB, FIREBASE_ALLOWED_NUMBERS: '+91 90000 11122' }, null, fakeFirebase);
  });
  afterEach(async () => {
    await withReal.close();
  });

  it('signs a listed real number in, and the check endpoint says yes only to listed numbers', async () => {
    const ask = async (phone: string) => (await post(withReal, '/api/auth/phone/firebase/check', { phone })).json();
    expect(await ask('+91 90000 11122')).toEqual({ allowed: true });
    expect(await ask(NUMBER)).toEqual({ allowed: true });
    expect(await ask('+14155550100')).toEqual({ allowed: false });
    expect(await ask('not a number')).toEqual({ allowed: false });
    const res = await post(withReal, '/api/auth/phone/firebase', { idToken: fbToken(MINE) });
    expect(res.statusCode).toBe(200);
    expect((await db.query('select phone from users')).rows[0].phone).toBe(`demo:${MINE}`);
  });

  it('never shows a real number in the public config', async () => {
    const body = JSON.stringify((await get(withReal, '/api/auth/config')).json());
    expect(body).not.toContain('9000011122');
    expect(body).toContain('9876543210');
  });

  it('refuses it when it is not on the list', async () => {
    const res = await signIn(fbToken(MINE));
    expect(res.json()).toEqual({ error: 'phone_not_allowed' });
  });

  it('can be the only list, and limits how fast numbers can be probed', async () => {
    const only = await makeApp(db, { FIREBASE_PROJECT_ID: 'p', FIREBASE_API_KEY: 'k', FIREBASE_ALLOWED_NUMBERS: MINE }, null, fakeFirebase);
    expect((await get(only, '/api/auth/config')).json().phone).toBe('firebase');
    const codes = [];
    for (let i = 0; i < 21; i++) codes.push((await post(only, '/api/auth/phone/firebase/check', { phone: '+14155550100' })).statusCode);
    await only.close();
    expect(codes.at(-1)).toBe(429);
  });
});

describe('Firebase configuration', () => {
  it('reports the public web settings and test numbers, and nothing secret', async () => {
    const cfg = (await get(app, '/api/auth/config')).json();
    expect(cfg.phone).toBe('firebase');
    expect(cfg.firebase).toEqual({
      apiKey: FB.FIREBASE_API_KEY,
      authDomain: 'creators-test.firebaseapp.com',
      projectId: 'creators-test',
      appId: '',
      testNumbers: [NUMBER, '+16505553434'],
      testCode: null,
    });
  });

  it('has no route and reports nothing when it is not configured', async () => {
    const plain = await makeApp(db);
    expect((await get(plain, '/api/auth/config')).json().firebase).toBeNull();
    expect((await post(plain, '/api/auth/phone/firebase', { idToken: fbToken(NUMBER) })).statusCode).toBe(404);
    await plain.close();
  });

  it('refuses a half-finished setup, a bad number, and a missing verifier', async () => {
    const base = { DATABASE_URL: 'postgres://x', WEB_ORIGIN: 'http://localhost:5273', APP_SECRET: 'x'.repeat(32) };
    expect(() => loadConfig({ ...base, FIREBASE_PROJECT_ID: 'p' })).toThrow(/together/);
    expect(() => loadConfig({ ...base, ...FB, FIREBASE_TEST_NUMBERS: '12345' })).toThrow(/country code/);
    await expect(makeApp(db, FB, null, null)).rejects.toThrow(/no verifier/);
  });

  it('adds the reCAPTCHA and Firebase hosts to the security policy only when switched on', async () => {
    const on = (await app.inject({ method: 'GET', url: '/api/health' })).headers['content-security-policy'] as string;
    expect(on).toContain('https://identitytoolkit.googleapis.com');
    expect(on).toContain('https://www.google.com/recaptcha/');
    const plain = await makeApp(db);
    const off = (await plain.inject({ method: 'GET', url: '/api/health' })).headers['content-security-policy'] as string;
    await plain.close();
    expect(off).not.toContain('identitytoolkit');
    expect(off).not.toContain('recaptcha');
    void testConfig;
  });
});

describe('Firebase token verifier', () => {
  const PROJECT = 'creators-test';
  let sign: (claims: Record<string, unknown>, opts?: { iss?: string; aud?: string; exp?: string | number }) => Promise<string>;
  let verifier: ReturnType<typeof createFirebaseVerifier>;

  beforeAll(async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk: JWK = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
    verifier = createFirebaseVerifier(PROJECT, createLocalJWKSet({ keys: [jwk] }));
    sign = (claims, opts = {}) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
        .setIssuer(opts.iss ?? `https://securetoken.google.com/${PROJECT}`)
        .setAudience(opts.aud ?? PROJECT)
        .setSubject('uid-1')
        .setIssuedAt()
        .setExpirationTime(opts.exp ?? '1h')
        .sign(privateKey);
  });

  const good = { phone_number: NUMBER, auth_time: Math.floor(Date.now() / 1000), firebase: { sign_in_provider: 'phone' } };

  it('accepts a genuine phone token', async () => {
    expect(await verifier.verify(await sign(good))).toEqual({ phone: NUMBER, authTime: good.auth_time });
  });

  it('rejects the wrong project, issuer, or an expired token', async () => {
    await expect(verifier.verify(await sign(good, { aud: 'someone-else' }))).rejects.toThrow();
    await expect(verifier.verify(await sign(good, { iss: 'https://securetoken.google.com/someone-else' }))).rejects.toThrow();
    await expect(verifier.verify(await sign(good, { exp: Math.floor(Date.now() / 1000) - 60 }))).rejects.toThrow();
  });

  it('rejects a token signed by a different key', async () => {
    const other = await generateKeyPair('RS256');
    const forged = await new SignJWT(good)
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(`https://securetoken.google.com/${PROJECT}`)
      .setAudience(PROJECT)
      .setSubject('uid-1')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(other.privateKey);
    await expect(verifier.verify(forged)).rejects.toThrow();
  });

  it('rejects tokens that are not a phone sign-in or have no number', async () => {
    await expect(verifier.verify(await sign({ ...good, firebase: { sign_in_provider: 'google.com' } }))).rejects.toThrow(/phone/i);
    await expect(verifier.verify(await sign({ auth_time: good.auth_time, firebase: { sign_in_provider: 'phone' } }))).rejects.toThrow(/number/i);
    await expect(verifier.verify(await sign({ phone_number: NUMBER, firebase: { sign_in_provider: 'phone' } }))).rejects.toThrow(/auth_time/);
  });

  it('rejects a token that claims no signature at all', async () => {
    const unsigned = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ ...good, iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: 'u', exp: 9999999999 })).toString('base64url')}.`;
    await expect(verifier.verify(unsigned)).rejects.toThrow();
  });
});
