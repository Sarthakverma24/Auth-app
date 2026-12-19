import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { audit } from '../audit.js';
import type { Config } from '../config.js';
import type { Db } from '../db.js';
import { BadImageError, processAvatar } from '../images.js';
import { ensureSite, userView } from '../users.js';

interface Deps {
  config: Config;
  db: Db;
}

const requireUser = async (req: FastifyRequest, reply: FastifyReply) => {
  if (!req.user) return reply.code(401).send({ error: 'unauthenticated' });
};

const AVATAR_KEY = /^[a-f0-9]{32}\.webp$/;
const writeLimit = { rateLimit: { max: 20, timeWindow: '1 minute' } };

// Letters, numbers, spaces and punctuation, no control characters. Rendered as text only.
const name = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine((v) => !/\p{C}/u.test(v), 'No control characters');

const siteInput = z.object({
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).transform((v) => v.toLowerCase()),
  theme: z.enum(['light', 'dark']),
  layout: z.enum(['classic', 'grid']),
});

export const meRoutes: FastifyPluginAsync<Deps> = async (app, { config, db }) => {
  const avatarDir = path.resolve(config.DATA_DIR, 'avatars');

  // Every query below uses the user id from the session, never one sent by the client.
  app.get('/api/me', { preHandler: requireUser }, async (req) => ({ user: userView(req.user!) }));

  app.put('/api/me/profile', { preHandler: requireUser, config: writeLimit }, async (req) => {
    const body = z.object({ name }).parse(req.body);
    const user = req.user!;
    await db.query(
      'update users set name = $1, profile_completed_at = coalesce(profile_completed_at, now()) where id = $2',
      [body.name, user.id],
    );
    await ensureSite(db, user.id, body.name);
    await audit(db, req, 'profile_updated', user.id);
    return { ok: true };
  });

  app.post('/api/me/avatar', { preHandler: requireUser, config: writeLimit }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: 'file_missing' });
    const buffer = await file.toBuffer(); // throws 413 past the multipart size limit
    let webp: Buffer;
    try {
      webp = await processAvatar(buffer);
    } catch (e) {
      if (e instanceof BadImageError) return reply.code(400).send({ error: 'bad_image' });
      throw e;
    }
    const key = `${randomBytes(16).toString('hex')}.webp`;
    await mkdir(avatarDir, { recursive: true });
    await writeFile(path.join(avatarDir, key), webp);
    const user = req.user!;
    const old = user.avatar_key;
    await db.query('update users set avatar_key = $1 where id = $2', [key, user.id]);
    if (old && AVATAR_KEY.test(old)) await rm(path.join(avatarDir, old), { force: true });
    await audit(db, req, 'avatar_updated', user.id);
    return { avatarUrl: `/api/avatars/${key}` };
  });

  // Public on purpose (the creator's website shows it). Names are random, so they cannot be guessed.
  app.get<{ Params: { key: string } }>('/api/avatars/:key', async (req, reply) => {
    const { key } = req.params;
    if (!AVATAR_KEY.test(key)) return reply.code(404).send({ error: 'not_found' });
    const file = path.join(avatarDir, key);
    try {
      await stat(file);
    } catch {
      return reply.code(404).send({ error: 'not_found' });
    }
    return reply
      .header('Content-Type', 'image/webp')
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .send(createReadStream(file));
  });

  app.get('/api/me/site', { preHandler: requireUser }, async (req, reply) => {
    const { rows } = await db.query('select slug, accent, theme, layout from creator_sites where user_id = $1', [
      req.user!.id,
    ]);
    if (!rows[0]) return reply.code(404).send({ error: 'no_site_yet' });
    return { site: rows[0] };
  });

  app.put('/api/me/site', { preHandler: requireUser, config: writeLimit }, async (req, reply) => {
    const body = siteInput.parse(req.body);
    const { rowCount } = await db.query(
      `update creator_sites set accent = $1, theme = $2, layout = $3, updated_at = now() where user_id = $4`,
      [body.accent, body.theme, body.layout, req.user!.id],
    );
    if (!rowCount) return reply.code(404).send({ error: 'no_site_yet' });
    return { ok: true };
  });
};
