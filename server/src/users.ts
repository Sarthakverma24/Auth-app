import { randomBytes } from 'node:crypto';
import type { Db } from './db.js';
import type { GoogleClaims } from './google.js';
import type { SessionUser } from './sessions.js';

export const normaliseEmail = (email: string) => email.normalize('NFKC').trim().toLowerCase();

export type SignInResult =
  | { ok: true; userId: string; created: boolean; claimedUnverified: boolean }
  | { ok: false; reason: 'disabled' };

/**
 * Finds or creates the user for a verified Google identity.
 *
 * Linking rule (blocks "pre-hijacking"): if an account with this email already exists but its
 * email was never verified, someone else may have registered it. We take it over for the real
 * owner: mark the email verified, wipe any password, and end every existing session.
 */
export async function signInWithGoogle(db: Db, claims: GoogleClaims & { email: string }): Promise<SignInResult> {
  const email = normaliseEmail(claims.email);
  const client = await db.connect();
  try {
    await client.query('begin');

    const identity = await client.query<{ user_id: string }>(
      "select user_id from auth_identities where provider = 'google' and subject = $1",
      [claims.sub],
    );
    let userId = identity.rows[0]?.user_id;
    let created = false;
    let claimedUnverified = false;

    if (!userId) {
      const existing = await client.query<{ id: string; email_verified_at: Date | null; is_demo: boolean }>(
        'select id, email_verified_at, is_demo from users where email = $1 for update',
        [email],
      );
      const row = existing.rows[0];
      if (row) {
        userId = row.id;
        if (!row.email_verified_at) {
          claimedUnverified = true;
          await client.query(
            'update users set email_verified_at = now(), password_hash = null where id = $1',
            [userId],
          );
          await client.query('delete from sessions where user_id = $1', [userId]);
        }
      } else {
        const inserted = await client.query<{ id: string }>(
          'insert into users (email, email_verified_at, name) values ($1, now(), $2) returning id',
          [email, claims.name?.trim().slice(0, 80) || null],
        );
        userId = inserted.rows[0]!.id;
        created = true;
      }
      await client.query(
        "insert into auth_identities (provider, subject, user_id, email) values ('google', $1, $2, $3)",
        [claims.sub, userId, email],
      );
    }

    const status = await client.query<{ status: string }>('select status from users where id = $1', [userId]);
    if (status.rows[0]?.status !== 'active') {
      await client.query('rollback');
      return { ok: false, reason: 'disabled' };
    }
    await client.query('commit');
    return { ok: true, userId, created, claimedUnverified };
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export const RESERVED_SLUGS = new Set([
  'admin', 'api', 'app', 'auth', 'login', 'signin', 'signup', 'logout', 'dashboard', 'settings', 'support',
  'help', 'www', 'mail', 'static', 'assets', 'root', 'about', 'terms', 'privacy', 'profile', 'site', 'creator',
  'creators', 'bookings',
]);

export function slugify(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/g, '');
  return base.length >= 3 ? base : 'creator';
}

/** Creates the user's site row if it does not exist yet. The slug is unique and never reserved. */
export async function ensureSite(db: Db, userId: string, name: string): Promise<void> {
  const base = slugify(name);
  for (let attempt = 0; attempt < 6; attempt++) {
    const slug = attempt === 0 && !RESERVED_SLUGS.has(base) ? base : `${base}-${randomBytes(2).toString('hex')}`;
    try {
      await db.query('insert into creator_sites (user_id, slug) values ($1, $2) on conflict (user_id) do nothing', [
        userId,
        slug,
      ]);
      return;
    } catch (e) {
      if ((e as { code?: string }).code !== '23505') throw e; // only retry on a slug collision
    }
  }
  throw new Error('Could not allocate a site address');
}

export function userView(u: SessionUser) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    avatarUrl: u.avatar_key ? `/api/avatars/${u.avatar_key}` : null,
    profileCompleted: u.profile_completed_at !== null,
    isDemo: u.is_demo,
    // Only the last 4 digits ever leave the server.
    phoneHint: u.phone ? `•••• ${u.phone.slice(-4)}` : null,
  };
}
