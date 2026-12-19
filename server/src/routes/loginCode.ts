import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { audit } from '../audit.js';
import type { Config } from '../config.js';
import type { Db } from '../db.js';
import { checkEmailCode, CODE_TTL_MINUTES, issueEmailCode } from '../emailCodes.js';
import { loginCodeEmail } from '../emails.js';
import { AttemptLimiter } from '../limiter.js';
import type { Mailer } from '../mailer.js';
import { createSession, setSessionCookie } from '../sessions.js';
import { normaliseEmail } from '../users.js';

interface Deps {
  config: Config;
  db: Db;
  mailer: Mailer;
}

const email = z.string().trim().max(254).pipe(z.email());
const code = z.string().regex(/^\d{6}$/);
const strict = { rateLimit: { max: 10, timeWindow: '1 minute' } };

/**
 * Passwordless sign-in: a 6-digit code sent to the inbox.
 * Only for accounts whose email is verified and active, so a half-finished sign-up
 * (which could belong to an attacker's password) can never be entered this way.
 */
export const loginCodeRoutes: FastifyPluginAsync<Deps> = async (app, { config, db, mailer }) => {
  // The code itself allows 5 guesses, so these only slow down someone who keeps asking for new codes.
  const verifyByAccount = new AttemptLimiter(10, 15 * 60_000);
  const verifyByAddress = new AttemptLimiter(50, 15 * 60_000);

  /** Always answers the same, so it cannot be used to find out who has an account. */
  app.post('/api/auth/login-code', { config: strict }, async (req) => {
    const body = z.object({ email }).parse(req.body);
    const addr = normaliseEmail(body.email);
    const { rows } = await db.query<{ id: string }>(
      "select id from users where email = $1 and email_verified_at is not null and status = 'active'",
      [addr],
    );
    const user = rows[0];
    if (user) {
      const issued = await issueEmailCode(db, config.APP_SECRET, addr, 'login');
      if (issued.ok) {
        // In the background, so a slow mail server does not show up as a timing difference.
        mailer
          .send({ to: addr, ...loginCodeEmail(issued.code, CODE_TTL_MINUTES) })
          .catch((err) => req.log.error({ err }, 'email send failed'));
      }
      await audit(db, req, 'login_code_requested', user.id, issued.ok ? {} : { not_sent: issued.reason });
    }
    return { ok: true };
  });

  app.post('/api/auth/login-code/verify', { config: strict }, async (req, reply) => {
    const body = z.object({ email, code }).parse(req.body);
    const addr = normaliseEmail(body.email);
    const accountKey = `${req.ip}|${addr}`;
    // Counted before the code is checked, so parallel guesses cannot slip past the limit.
    if (!verifyByAddress.hit(req.ip) || !verifyByAccount.hit(accountKey)) {
      await audit(db, req, 'login_code_throttled', null);
      return reply.code(429).send({ error: 'too_many_requests' });
    }
    const result = await checkEmailCode(db, config.APP_SECRET, addr, 'login', body.code);
    // Wrong, expired, used up and "no such account" all look the same from outside.
    const fail = async (userId: string | null) => {
      await audit(db, req, 'login_code_failed', userId, { result });
      return reply.code(400).send({ error: 'invalid_code' });
    };
    if (result !== 'ok') return fail(null);

    const { rows } = await db.query<{ id: string }>(
      "select id from users where email = $1 and email_verified_at is not null and status = 'active'",
      [addr],
    );
    const user = rows[0];
    if (!user) return fail(null);

    verifyByAccount.reset(accountKey);
    const token = await createSession(db, user.id, req.ip, req.headers['user-agent']);
    setSessionCookie(reply, config, token);
    await audit(db, req, 'login_code', user.id);
    return { ok: true };
  });
};
