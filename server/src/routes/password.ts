import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { audit } from '../audit.js';
import type { Config } from '../config.js';
import { newToken, sha256 } from '../crypto.js';
import type { Db } from '../db.js';
import { checkEmailCode, CODE_TTL_MINUTES, issueEmailCode } from '../emailCodes.js';
import { passwordChangedEmail, resetEmail, verificationEmail } from '../emails.js';
import { AttemptLimiter } from '../limiter.js';
import type { Mailer } from '../mailer.js';
import { type BreachCheck, checkPassword, hashPassword, MAX_LENGTH, verifyPassword } from '../password.js';
import { createSession, setSessionCookie } from '../sessions.js';
import { normaliseEmail } from '../users.js';

export interface Deps {
  config: Config;
  db: Db;
  mailer: Mailer;
  breach: BreachCheck;
}

const RESET_TTL_MINUTES = 30;

const email = z.string().trim().max(254).pipe(z.email());
const password = z.string().min(1).max(MAX_LENGTH * 4); // real length rules run in checkPassword
const code = z.string().regex(/^\d{6}$/);

const strict = { rateLimit: { max: 10, timeWindow: '1 minute' } };

export const passwordRoutes: FastifyPluginAsync<Deps> = async (app, { config, db, mailer, breach }) => {
  const loginByAccount = new AttemptLimiter(5, 15 * 60_000); // 5 tries per email and address
  const loginByAddress = new AttemptLimiter(50, 15 * 60_000); // a whole office can share an address
  const forgotByEmail = new AttemptLimiter(3, 60 * 60_000);

  // Used when the email is unknown, so a miss costs the same time as a real check.
  const dummyHash = await hashPassword('dummy-password-for-timing-only');

  const sendInBackground = (req: FastifyRequest, mail: Parameters<Mailer['send']>[0]) => {
    mailer.send(mail).catch((err) => req.log.error({ err }, 'email send failed'));
  };

  async function signIn(req: FastifyRequest, reply: FastifyReply, userId: string, event: string) {
    const token = await createSession(db, userId, req.ip, req.headers['user-agent']);
    setSessionCookie(reply, config, token);
    await audit(db, req, event, userId);
  }

  /**
   * Which screen comes next. This does reveal whether an email has an account (the design needs it),
   * so it is rate-limited, and a half-finished sign-up counts as "no account".
   */
  app.post('/api/auth/identify', { config: strict }, async (req) => {
    const body = z.object({ email }).parse(req.body);
    const { rows } = await db.query(
      'select 1 from users where email = $1 and email_verified_at is not null',
      [normaliseEmail(body.email)],
    );
    return { next: rows.length ? 'password' : 'signup' };
  });

  app.post('/api/auth/register', { config: strict }, async (req, reply) => {
    const body = z.object({ email, password }).parse(req.body);
    const addr = normaliseEmail(body.email);
    const problem = await checkPassword(body.password, addr, breach);
    if (problem) return reply.code(400).send({ error: problem });
    const passwordHash = await hashPassword(body.password);

    // Creates the account, or refreshes the password of one that was never verified.
    // An account whose email is verified is never touched.
    const { rows } = await db.query<{ id: string }>(
      `insert into users (email, password_hash) values ($1, $2)
       on conflict (email) do update set password_hash = excluded.password_hash
         where users.email_verified_at is null
       returning id`,
      [addr, passwordHash],
    );
    if (!rows[0]) return reply.code(409).send({ error: 'account_exists' });

    const issued = await issueEmailCode(db, config.APP_SECRET, addr, 'signup');
    if (issued.ok) await mailer.send({ to: addr, ...verificationEmail(issued.code, CODE_TTL_MINUTES) });
    await audit(db, req, 'signup_started', rows[0].id, issued.ok ? {} : { not_sent: issued.reason });
    return { ok: true };
  });

  app.post('/api/auth/resend-code', { config: strict }, async (req) => {
    const body = z.object({ email }).parse(req.body);
    const addr = normaliseEmail(body.email);
    const { rows } = await db.query('select 1 from users where email = $1 and email_verified_at is null', [addr]);
    if (rows.length) {
      const issued = await issueEmailCode(db, config.APP_SECRET, addr, 'signup');
      if (issued.ok) await mailer.send({ to: addr, ...verificationEmail(issued.code, CODE_TTL_MINUTES) });
    }
    return { ok: true }; // same answer whether or not anything was sent
  });

  app.post('/api/auth/verify-email', { config: strict }, async (req, reply) => {
    const body = z.object({ email, code }).parse(req.body);
    const addr = normaliseEmail(body.email);
    const result = await checkEmailCode(db, config.APP_SECRET, addr, 'signup', body.code);
    if (result !== 'ok') {
      await audit(db, req, 'email_code_failed', null, { result });
      return reply.code(400).send({ error: result === 'locked' ? 'code_locked' : 'invalid_code' });
    }
    const { rows } = await db.query<{ id: string }>(
      `update users set email_verified_at = coalesce(email_verified_at, now())
        where email = $1 and status = 'active' returning id`,
      [addr],
    );
    if (!rows[0]) return reply.code(400).send({ error: 'invalid_code' });
    await signIn(req, reply, rows[0].id, 'signup_verified');
    return { ok: true };
  });

  app.post('/api/auth/login', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = z.object({ email, password }).parse(req.body);
    const addr = normaliseEmail(body.email);
    const accountKey = `${req.ip}|${addr}`;
    // Counted before the password is checked, so parallel guesses cannot slip past the limit.
    if (!loginByAddress.hit(req.ip) || !loginByAccount.hit(accountKey)) {
      await audit(db, req, 'login_throttled', null);
      return reply.code(429).send({ error: 'too_many_requests' });
    }
    const { rows } = await db.query<{
      id: string;
      password_hash: string | null;
      email_verified_at: Date | null;
      status: string;
    }>('select id, password_hash, email_verified_at, status from users where email = $1', [addr]);
    const user = rows[0];
    // Always run one full hash comparison, whatever the account looks like.
    const matches = await verifyPassword(user?.password_hash ?? dummyHash, body.password);
    const allowed = matches && !!user?.password_hash && !!user.email_verified_at && user.status === 'active';
    if (!allowed || !user) {
      await audit(db, req, 'login_failed', user?.id ?? null);
      return reply.code(401).send({ error: 'invalid_login' });
    }
    loginByAccount.reset(accountKey);
    await signIn(req, reply, user.id, 'login_password');
    return { ok: true };
  });

  /** Always answers the same, so it cannot be used to find out who has an account. */
  app.post('/api/auth/forgot-password', { config: strict }, async (req) => {
    const body = z.object({ email }).parse(req.body);
    const addr = normaliseEmail(body.email);
    if (forgotByEmail.hit(addr)) {
      const { rows } = await db.query<{ id: string }>(
        "select id from users where email = $1 and email_verified_at is not null and status = 'active'",
        [addr],
      );
      const user = rows[0];
      if (user) {
        const token = newToken();
        await db.query('update password_resets set used_at = now() where user_id = $1 and used_at is null', [user.id]);
        await db.query(
          `insert into password_resets (user_id, token_hash, expires_at)
           values ($1, $2, now() + make_interval(mins => $3))`,
          [user.id, sha256(token), RESET_TTL_MINUTES],
        );
        // The token sits after "#", so browsers never send it to any server, referrer or log.
        // The base address comes from our config, never from the request's Host header.
        const link = `${config.WEB_ORIGIN}/reset-password#token=${token}`;
        sendInBackground(req, { to: addr, ...resetEmail(link, RESET_TTL_MINUTES) });
        await audit(db, req, 'password_reset_requested', user.id);
      }
    }
    return { ok: true };
  });

  app.post('/api/auth/reset-password', { config: strict }, async (req, reply) => {
    const body = z.object({ token: z.string().min(20).max(200), password }).parse(req.body);
    const client = await db.connect();
    try {
      await client.query('begin');
      const found = await client.query<{ id: string; user_id: string; email: string }>(
        `select r.id, r.user_id, u.email
           from password_resets r join users u on u.id = r.user_id
          where r.token_hash = $1 and r.used_at is null and r.expires_at > now() and u.status = 'active'
          for update of r`,
        [sha256(body.token)],
      );
      const reset = found.rows[0];
      if (!reset) {
        await client.query('rollback');
        await audit(db, req, 'password_reset_invalid');
        return reply.code(400).send({ error: 'reset_invalid' });
      }
      const problem = await checkPassword(body.password, reset.email, breach);
      if (problem) {
        await client.query('rollback'); // the link stays usable, so a typo does not burn it
        return reply.code(400).send({ error: problem });
      }
      const passwordHash = await hashPassword(body.password);
      // Reaching this inbox proves the email is theirs, which also lets a Google-only account add a password.
      await client.query(
        'update users set password_hash = $2, email_verified_at = coalesce(email_verified_at, now()) where id = $1',
        [reset.user_id, passwordHash],
      );
      await client.query('update password_resets set used_at = now() where user_id = $1 and used_at is null', [reset.user_id]);
      await client.query('delete from sessions where user_id = $1', [reset.user_id]);
      await client.query('commit');
      await audit(db, req, 'password_reset_done', reset.user_id);
      sendInBackground(req, { to: reset.email, ...passwordChangedEmail() });
      return { ok: true };
    } catch (e) {
      await client.query('rollback').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  });
};
