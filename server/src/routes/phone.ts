import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { audit } from '../audit.js';
import type { Config } from '../config.js';
import type { Db } from '../db.js';
import { AttemptLimiter } from '../limiter.js';
import { createSession, setSessionCookie } from '../sessions.js';
import { demoPhoneKey, normalisePhone, type SmsProvider } from '../sms.js';

interface Deps {
  config: Config;
  db: Db;
  sms: SmsProvider | null;
}

const phone = z
  .string()
  .max(40)
  .transform((raw, ctx) => {
    const e164 = normalisePhone(raw);
    if (!e164) ctx.addIssue({ code: 'custom', message: 'invalid_phone' });
    return e164 ?? '';
  });
const code = z.string().regex(/^\d{6}$/);
const strict = { rateLimit: { max: 10, timeWindow: '1 minute' } };

/**
 * Phone sign-in. Only a FAKE provider exists (any code works), so every account made here is a
 * demo account: no email, no password, a 'demo:' phone key, and `is_demo = true`. The database
 * forbids mixing them with real accounts. The real provider is a paid service (see README).
 */
export const phoneRoutes: FastifyPluginAsync<Deps> = async (app, { config, db, sms }) => {
  const startByPhone = new AttemptLimiter(5, 60 * 60_000);
  const startByAddress = new AttemptLimiter(30, 60 * 60_000);
  const verifyByAccount = new AttemptLimiter(10, 15 * 60_000);
  const verifyByAddress = new AttemptLimiter(50, 15 * 60_000);
  const newAccountsByAddress = new AttemptLimiter(5, 60 * 60_000); // demo accounts are free to make, so cap them per address

  app.post('/api/auth/phone/start', { config: strict }, async (req, reply) => {
    if (!sms) return reply.code(404).send({ error: 'phone_disabled' });
    const body = z.object({ phone }).parse(req.body);
    if (!startByAddress.hit(req.ip) || !startByPhone.hit(body.phone)) {
      return reply.code(429).send({ error: 'too_many_requests' });
    }
    await sms.start(body.phone);
    await audit(db, req, 'phone_code_requested', null, { demo: sms.demo });
    return { ok: true, demo: sms.demo };
  });

  app.post('/api/auth/phone/verify', { config: strict }, async (req, reply) => {
    if (!sms) return reply.code(404).send({ error: 'phone_disabled' });
    const body = z.object({ phone, code }).parse(req.body);
    const accountKey = `${req.ip}|${body.phone}`;
    // Counted before the code is checked, so parallel guesses cannot slip past the limit.
    if (!verifyByAddress.hit(req.ip) || !verifyByAccount.hit(accountKey)) {
      await audit(db, req, 'phone_code_throttled', null);
      return reply.code(429).send({ error: 'too_many_requests' });
    }
    if (!(await sms.check(body.phone, body.code))) {
      await audit(db, req, 'phone_code_failed', null);
      return reply.code(400).send({ error: 'invalid_code' });
    }

    // Only the fake provider exists, so only demo accounts exist. A future real provider would
    // look up real (non-demo) accounts here and must never fall back to a demo one.
    if (!sms.demo) throw new Error('Real SMS sign-in is not implemented');
    const key = demoPhoneKey(body.phone);
    const existing = await db.query<{ id: string; status: string }>('select id, status from users where phone = $1 and is_demo', [key]);
    let user = existing.rows[0];
    let created = false;
    if (!user) {
      if (!newAccountsByAddress.hit(req.ip)) {
        await audit(db, req, 'phone_signup_throttled', null);
        return reply.code(429).send({ error: 'too_many_requests' });
      }
      // Two requests for a new number at once: the unique phone key lets one win, the other reads it.
      const inserted = await db.query<{ id: string; status: string; created: boolean }>(
        `insert into users (phone, phone_verified_at, is_demo) values ($1, now(), true)
         on conflict (phone) do update set phone = excluded.phone
         returning id, status, (xmax = 0) as created`,
        [key],
      );
      user = inserted.rows[0]!;
      created = inserted.rows[0]!.created;
    }
    if (user.status !== 'active') {
      await audit(db, req, 'login_blocked_disabled', user.id);
      return reply.code(400).send({ error: 'invalid_code' });
    }

    verifyByAccount.reset(accountKey);
    const token = await createSession(db, user.id, req.ip, req.headers['user-agent']);
    setSessionCookie(reply, config, token);
    await audit(db, req, created ? 'signup_phone_demo' : 'login_phone_demo', user.id);
    return { ok: true, isNew: created };
  });
};
