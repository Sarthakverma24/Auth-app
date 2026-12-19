import type { FastifyRequest } from 'fastify';
import type { Db } from './db.js';

/**
 * Records a security event. Never put passwords, codes, tokens or full ID tokens in `detail`.
 * A failure to write the log must not break the request.
 */
export async function audit(
  db: Db,
  req: FastifyRequest,
  event: string,
  userId: string | null = null,
  detail: Record<string, unknown> = {},
): Promise<void> {
  try {
    await db.query('insert into audit_log (user_id, event, ip, user_agent, detail) values ($1, $2, $3, $4, $5)', [
      userId,
      event,
      req.ip,
      req.headers['user-agent']?.slice(0, 300) ?? null,
      JSON.stringify(detail),
    ]);
  } catch (e) {
    req.log.error({ err: e }, 'audit write failed');
  }
}
