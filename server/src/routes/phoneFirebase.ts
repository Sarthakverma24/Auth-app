import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { audit } from '../audit.js';
import { type Config, firebaseNumbers } from '../config.js';
import type { Db } from '../db.js';
import { findOrCreateDemoUser } from '../demoUsers.js';
import type { FirebaseVerifier } from '../firebase.js';
import { AttemptLimiter } from '../limiter.js';
import { createSession, setSessionCookie } from '../sessions.js';
import { normalisePhone } from '../sms.js';

interface Deps {
  config: Config;
  db: Db;
  firebase: FirebaseVerifier;
}

const strict = { rateLimit: { max: 10, timeWindow: '1 minute' } };
/** How recently the person must have typed the code. Firebase tokens live an hour; we do not take old ones. */
const MAX_AGE_SECONDS = 5 * 60;

/**
 * Phone sign-in through Firebase Authentication, restricted to the numbers listed in
 * FIREBASE_TEST_NUMBERS (fictional, no text sent) and FIREBASE_ALLOWED_NUMBERS (real, texted by Firebase). The browser does the code step with Firebase and sends us the ID token;
 * we check it, then require the number to be on the list. Anything else is refused, so a number that is not listed can never sign in. Accounts are demo accounts, exactly like the fake provider.
 */
export const phoneFirebaseRoutes: FastifyPluginAsync<Deps> = async (app, { config, db, firebase }) => {
  const byAddress = new AttemptLimiter(30, 15 * 60_000);
  const newAccountsByAddress = new AttemptLimiter(5, 60 * 60_000);
  const allowed = new Set(firebaseNumbers(config));
  const checks = new AttemptLimiter(20, 15 * 60_000);

  // Lets the browser ask, before it calls Firebase, whether a number may be used. Firebase would
  // otherwise send a real text to anyone typed in. The list itself is never returned.
  app.post('/api/auth/phone/firebase/check', { config: strict }, async (req, reply) => {
    const { phone } = z.object({ phone: z.string().min(1).max(40) }).parse(req.body);
    if (!checks.hit(req.ip)) return reply.code(429).send({ error: 'too_many_requests' });
    const e164 = normalisePhone(phone);
    return { allowed: !!e164 && allowed.has(e164) };
  });

  app.post('/api/auth/phone/firebase', { config: strict }, async (req, reply) => {
    const { idToken } = z.object({ idToken: z.string().min(20).max(4096) }).parse(req.body);
    // Counted before the token is checked, so a flood of junk tokens is cut off too.
    if (!byAddress.hit(req.ip)) {
      await audit(db, req, 'phone_firebase_throttled', null);
      return reply.code(429).send({ error: 'too_many_requests' });
    }

    let claims;
    try {
      claims = await firebase.verify(idToken);
    } catch {
      await audit(db, req, 'phone_firebase_failed', null, { reason: 'token_invalid' });
      return reply.code(400).send({ error: 'invalid_credential' });
    }
    if (Math.floor(Date.now() / 1000) - claims.authTime > MAX_AGE_SECONDS) {
      await audit(db, req, 'phone_firebase_failed', null, { reason: 'token_stale' });
      return reply.code(400).send({ error: 'invalid_credential' });
    }
    const phone = normalisePhone(claims.phone);
    if (!phone || !allowed.has(phone)) {
      // The number itself is deliberately not written to the log.
      await audit(db, req, 'phone_firebase_failed', null, { reason: 'number_not_allowed' });
      return reply.code(400).send({ error: 'phone_not_allowed' });
    }

    const found = await findOrCreateDemoUser(db, phone, () => newAccountsByAddress.hit(req.ip));
    if (!found) {
      await audit(db, req, 'phone_signup_throttled', null);
      return reply.code(429).send({ error: 'too_many_requests' });
    }
    if (found.user.status !== 'active') {
      await audit(db, req, 'login_blocked_disabled', found.user.id);
      return reply.code(400).send({ error: 'invalid_credential' });
    }

    const token = await createSession(db, found.user.id, req.ip, req.headers['user-agent']);
    setSessionCookie(reply, config, token);
    await audit(db, req, found.created ? 'signup_phone_firebase' : 'login_phone_firebase', found.user.id);
    return { ok: true, isNew: found.created };
  });
};
