import { createHmac, randomInt, randomUUID } from 'node:crypto';
import { safeEqual } from './crypto.js';
import type { Db } from './db.js';

export type CodePurpose = 'signup' | 'login';

export const CODE_TTL_MINUTES = 10;
export const MAX_ATTEMPTS = 5;
export const COOLDOWN_SECONDS = 60;
export const MAX_PER_HOUR = 5;

/** Keyed hash: a leaked database alone cannot be used to work out pending codes. */
const mac = (secret: string, id: string, code: string) =>
  createHmac('sha256', secret).update(`${id}:${code}`).digest('hex');

export type IssueResult = { ok: true; code: string } | { ok: false; reason: 'cooldown' | 'limit' };

/** Creates a fresh 6-digit code and cancels any earlier unused one for the same email and purpose. */
export async function issueEmailCode(db: Db, secret: string, email: string, purpose: CodePurpose): Promise<IssueResult> {
  const client = await db.connect();
  try {
    await client.query('begin');
    // Serialise sends for one address so two parallel requests cannot both pass the limits.
    await client.query('select pg_advisory_xact_lock(hashtext($1))', [`code:${email}`]);
    const recent = await client.query<{ created_at: Date }>(
      `select created_at from email_codes
        where email = $1 and purpose = $2 and created_at > now() - interval '1 hour'
        order by created_at desc`,
      [email, purpose],
    );
    if (recent.rows.length >= MAX_PER_HOUR) {
      await client.query('rollback');
      return { ok: false, reason: 'limit' };
    }
    const last = recent.rows[0];
    if (last && Date.now() - last.created_at.getTime() < COOLDOWN_SECONDS * 1000) {
      await client.query('rollback');
      return { ok: false, reason: 'cooldown' };
    }
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const id = randomUUID();
    await client.query('update email_codes set consumed_at = now() where email = $1 and purpose = $2 and consumed_at is null', [
      email,
      purpose,
    ]);
    await client.query(
      `insert into email_codes (id, email, purpose, code_hash, expires_at)
       values ($1, $2, $3, $4, now() + make_interval(mins => $5))`,
      [id, email, purpose, mac(secret, id, code), CODE_TTL_MINUTES],
    );
    await client.query("delete from email_codes where expires_at < now() - interval '1 day'");
    await client.query('commit');
    return { ok: true, code };
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export type CheckResult = 'ok' | 'invalid' | 'locked';

/**
 * Checks a code. Each wrong guess counts; after MAX_ATTEMPTS the code is destroyed, so the
 * 1-in-a-million space cannot be searched. A right code can be used only once.
 */
export async function checkEmailCode(
  db: Db,
  secret: string,
  email: string,
  purpose: CodePurpose,
  code: string,
): Promise<CheckResult> {
  const client = await db.connect();
  try {
    await client.query('begin');
    const found = await client.query<{ id: string; code_hash: string; attempts: number }>(
      `select id, code_hash, attempts from email_codes
        where email = $1 and purpose = $2 and consumed_at is null and expires_at > now()
        order by created_at desc limit 1 for update`,
      [email, purpose],
    );
    const row = found.rows[0];
    if (!row) {
      await client.query('commit');
      return 'invalid';
    }
    if (safeEqual(row.code_hash, mac(secret, row.id, code))) {
      await client.query('update email_codes set consumed_at = now() where id = $1', [row.id]);
      await client.query('commit');
      return 'ok';
    }
    const attempts = row.attempts + 1;
    const locked = attempts >= MAX_ATTEMPTS;
    await client.query(
      'update email_codes set attempts = $2, consumed_at = case when $3 then now() else consumed_at end where id = $1',
      [row.id, attempts, locked],
    );
    await client.query('commit');
    return locked ? 'locked' : 'invalid';
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
