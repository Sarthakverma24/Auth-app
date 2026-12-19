import type { Db } from './db.js';
import { demoPhoneKey } from './sms.js';

export interface DemoUser {
  id: string;
  status: string;
}

/**
 * Finds or makes the demo account for a phone number. Demo accounts never share a row with real
 * ones: the database requires `is_demo`, no email and no password, and a 'demo:' phone key.
 * `allowCreate` is asked only when a NEW account would be made, so callers can rate-limit that.
 * Returns null when creation was refused.
 */
export async function findOrCreateDemoUser(
  db: Db,
  e164: string,
  allowCreate: () => boolean,
): Promise<{ user: DemoUser; created: boolean } | null> {
  const key = demoPhoneKey(e164);
  const existing = await db.query<DemoUser>('select id, status from users where phone = $1 and is_demo', [key]);
  if (existing.rows[0]) return { user: existing.rows[0], created: false };
  if (!allowCreate()) return null;
  // Two requests for a new number at once: the unique phone key lets one win, the other reads it.
  const inserted = await db.query<DemoUser & { created: boolean }>(
    `insert into users (phone, phone_verified_at, is_demo) values ($1, now(), true)
     on conflict (phone) do update set phone = excluded.phone
     returning id, status, (xmax = 0) as created`,
    [key],
  );
  const row = inserted.rows[0]!;
  return { user: { id: row.id, status: row.status }, created: row.created };
}
