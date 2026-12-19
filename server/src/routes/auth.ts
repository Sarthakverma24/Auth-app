import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { audit } from '../audit.js';
import { type Config, firebaseEnabled, isProd } from '../config.js';
import { newToken, safeEqual } from '../crypto.js';
import type { Db } from '../db.js';
import type { GoogleVerifier } from '../google.js';
import type { SmsProvider } from '../sms.js';
import {
  clearSessionCookie,
  createSession,
  destroySession,
  sessionCookieName,
  setSessionCookie,
} from '../sessions.js';
import { signInWithGoogle } from '../users.js';

export interface Deps {
  config: Config;
  db: Db;
  google: GoogleVerifier;
  sms: SmsProvider | null;
}

const NONCE_COOKIE = 'g_nonce';
const NONCE_PATH = '/api/auth';
const authLimit = { rateLimit: { max: 10, timeWindow: '1 minute' } };

export const authRoutes: FastifyPluginAsync<Deps> = async (app, { config, db, google, sms }) => {
  /** What the web app needs to know before it can draw the sign-in screen. */
  app.get('/api/auth/config', async () => ({
    googleClientId: config.GOOGLE_CLIENT_ID || null,
    // 'firebase' = real code step by Firebase, but only for the listed test numbers.
    phone: firebaseEnabled(config) ? 'firebase' : sms ? (sms.demo ? 'demo' : 'live') : null,
    // Firebase web settings are public by design (they ship in every Firebase web app).
    firebase: firebaseEnabled(config)
      ? {
          apiKey: config.FIREBASE_API_KEY,
          authDomain: config.FIREBASE_AUTH_DOMAIN,
          projectId: config.FIREBASE_PROJECT_ID,
          appId: config.FIREBASE_APP_ID,
          testNumbers: config.FIREBASE_TEST_NUMBERS,
          testCode: config.FIREBASE_TEST_CODE || null,
        }
      : null,
  }));

  /**
   * Step 1 of Google sign-in. The nonce goes to Google (via the page) and into an HttpOnly cookie.
   * Step 2 only accepts an ID token carrying the same nonce, so a token captured or minted
   * elsewhere cannot be replayed into this browser.
   */
  app.post('/api/auth/google/nonce', { config: authLimit }, async (_req, reply) => {
    const nonce = newToken();
    reply.setCookie(NONCE_COOKIE, nonce, {
      httpOnly: true,
      secure: isProd(config),
      sameSite: 'lax',
      path: NONCE_PATH,
      maxAge: 300,
    });
    return { nonce };
  });

  app.post('/api/auth/google', { config: authLimit }, async (req, reply) => {
    const body = z.object({ credential: z.string().min(20).max(4096) }).parse(req.body);
    if (!config.GOOGLE_CLIENT_ID) return reply.code(503).send({ error: 'google_not_configured' });

    const nonce = req.cookies[NONCE_COOKIE];
    reply.clearCookie(NONCE_COOKIE, { httpOnly: true, secure: isProd(config), sameSite: 'lax', path: NONCE_PATH });
    if (!nonce) return reply.code(400).send({ error: 'nonce_missing' });

    let claims;
    try {
      claims = await google.verify(body.credential);
    } catch {
      await audit(db, req, 'google_login_failed', null, { reason: 'token_invalid' });
      return reply.code(401).send({ error: 'invalid_credential' });
    }
    if (!claims.nonce || !safeEqual(claims.nonce, nonce)) {
      await audit(db, req, 'google_login_failed', null, { reason: 'nonce_mismatch' });
      return reply.code(401).send({ error: 'invalid_credential' });
    }
    if (!claims.email || claims.email_verified !== true) {
      await audit(db, req, 'google_login_failed', null, { reason: 'email_unverified' });
      return reply.code(401).send({ error: 'email_not_verified' });
    }

    const result = await signInWithGoogle(db, { ...claims, email: claims.email });
    if (!result.ok) {
      await audit(db, req, 'login_blocked_disabled');
      return reply.code(403).send({ error: 'account_disabled' });
    }
    const token = await createSession(db, result.userId, req.ip, req.headers['user-agent']);
    setSessionCookie(reply, config, token);
    await audit(db, req, result.created ? 'signup_google' : 'login_google', result.userId);
    if (result.claimedUnverified) {
      await audit(db, req, 'unverified_account_claimed', result.userId);
    }
    return { ok: true, isNew: result.created };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const token = req.cookies[sessionCookieName(config)];
    if (token) await destroySession(db, token);
    clearSessionCookie(reply, config);
    if (req.user) await audit(db, req, 'logout', req.user.id);
    return reply.code(204).send();
  });
};
