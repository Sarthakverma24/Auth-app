import type { FastifyReply } from 'fastify';
import { type Config, isProd } from './config.js';
import { newToken, sha256 } from './crypto.js';
import type { Db } from './db.js';

const DAY = 24 * 60 * 60 * 1000;
/** A session ends after this long without use... */
export const IDLE_DAYS = 7;
/** ...or this long after sign-in, whichever comes first. */
export const ABSOLUTE_DAYS = 30;

export interface SessionUser {
  id: string;
  email: string | null;
  name: string | null;
  avatar_key: string | null;
  role: 'CREATOR' | 'ADMIN';
  profile_completed_at: Date | null;
  is_demo: boolean;
  phone: string | null;
}

/** `__Host-` pins the cookie to this exact host over https (no Domain, Path=/, Secure). */
export const sessionCookieName = (config: Config) => (isProd(config) ? '__Host-sid' : 'sid');

export function setSessionCookie(reply: FastifyReply, config: Config, token: string) {
  reply.setCookie(sessionCookieName(config), token, {
    httpOnly: true,
    secure: isProd(config),
    sameSite: 'lax',
    path: '/',
    maxAge: ABSOLUTE_DAYS * DAY / 1000,
  });
}

export function clearSessionCookie(reply: FastifyReply, config: Config) {
  reply.clearCookie(sessionCookieName(config), { httpOnly: true, secure: isProd(config), sameSite: 'lax', path: '/' });
}

/** Always a fresh token, so a pre-login cookie can never become a logged-in session (no fixation). */
export async function createSession(db: Db, userId: string, ip: string, userAgent: string | undefined) {
  const token = newToken();
  await db.query(
    `insert into sessions (token_hash, user_id, expires_at, ip, user_agent)
     values ($1, $2, now() + make_interval(days => $3), $4, $5)`,
    [sha256(token), userId, ABSOLUTE_DAYS, ip, userAgent?.slice(0, 300) ?? null],
  );
  await db.query('update users set last_login_at = now() where id = $1', [userId]);
  return token;
}

export async function loadSession(db: Db, token: string): Promise<SessionUser | null> {
  const { rows } = await db.query<SessionUser & { session_id: string; last_seen_at: Date }>(
    `select s.id as session_id, s.last_seen_at,
            u.id, u.email, u.name, u.avatar_key, u.role, u.profile_completed_at, u.is_demo, u.phone
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1
        and s.expires_at > now()
        and s.last_seen_at > now() - make_interval(days => $2)
        and u.status = 'active'`,
    [sha256(token), IDLE_DAYS],
  );
  const row = rows[0];
  if (!row) return null;
  // Touch at most every 5 minutes so reads stay cheap.
  if (Date.now() - row.last_seen_at.getTime() > 5 * 60 * 1000) {
    await db.query('update sessions set last_seen_at = now() where id = $1', [row.session_id]);
  }
  const { session_id: _s, last_seen_at: _l, ...user } = row;
  return user;
}

export async function destroySession(db: Db, token: string) {
  await db.query('delete from sessions where token_hash = $1', [sha256(token)]);
}

export async function destroyAllSessions(db: Db, userId: string) {
  await db.query('delete from sessions where user_id = $1', [userId]);
}
