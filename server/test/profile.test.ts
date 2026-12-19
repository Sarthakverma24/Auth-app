import { rm } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { get, googleLogin, makeApp, multipartBody, ORIGIN, post, resetDb, testDb } from './helpers.js';

let db: pg.Pool;
let app: FastifyInstance;
let sid: string;

const put = (url: string, payload: unknown) =>
  app.inject({ method: 'PUT', url, payload: payload as object, headers: { origin: ORIGIN }, cookies: { sid } });

beforeAll(async () => {
  db = await testDb();
});
afterAll(async () => {
  await db.end();
  await rm('./data-test', { recursive: true, force: true });
});
beforeEach(async () => {
  await resetDb(db);
  app = await makeApp(db);
  sid = (await googleLogin(app)).sid!;
});
afterEach(async () => {
  await app.close();
});

describe('profile', () => {
  it('saves the name, marks the profile complete and allocates a site address', async () => {
    expect((await put('/api/me/profile', { name: '  Sam Lee ' })).statusCode).toBe(200);
    const me = await get(app, '/api/me', { sid });
    expect(me.json().user).toMatchObject({ name: 'Sam Lee', profileCompleted: true });
    const site = await get(app, '/api/me/site', { sid });
    expect(site.json().site).toMatchObject({ slug: 'sam-lee', theme: 'light', layout: 'classic' });
  });

  it.each([[''], ['   '], ['a'.repeat(81)], ['bad\u0000name'], [42]])('rejects the invalid name %j', async (name) => {
    expect((await put('/api/me/profile', { name })).statusCode).toBe(400);
  });

  it('never hands out a reserved site address', async () => {
    await put('/api/me/profile', { name: 'Admin' });
    const slug = (await get(app, '/api/me/site', { sid })).json().site.slug as string;
    expect(slug).not.toBe('admin');
    expect(slug).toMatch(/^admin-[a-f0-9]{4}$/);
  });

  it('keeps names that collide apart', async () => {
    await db.query("insert into users (email) values ('other@example.com')");
    const other = (await db.query("select id from users where email = 'other@example.com'")).rows[0].id;
    await db.query("insert into creator_sites (user_id, slug) values ($1, 'sam-lee')", [other]);
    await put('/api/me/profile', { name: 'Sam Lee' });
    const slug = (await get(app, '/api/me/site', { sid })).json().site.slug as string;
    expect(slug).toMatch(/^sam-lee-[a-f0-9]{4}$/);
  });

  it('requires a session', async () => {
    const res = await app.inject({ method: 'PUT', url: '/api/me/profile', payload: { name: 'X' }, headers: { origin: ORIGIN } });
    expect(res.statusCode).toBe(401);
  });

  it('ignores any attempt to set role, email or id through the profile call', async () => {
    await put('/api/me/profile', { name: 'Sam', role: 'ADMIN', email: 'evil@example.com', id: 'x' });
    const row = (await db.query('select role, email from users')).rows[0];
    expect(row).toEqual({ role: 'CREATOR', email: 'sam@example.com' });
  });
});

describe('website settings', () => {
  beforeEach(async () => {
    await put('/api/me/profile', { name: 'Sam Lee' });
  });

  it('saves valid settings', async () => {
    expect((await put('/api/me/site', { accent: '#E11D48', theme: 'dark', layout: 'grid' })).statusCode).toBe(200);
    expect((await get(app, '/api/me/site', { sid })).json().site).toMatchObject({
      accent: '#e11d48',
      theme: 'dark',
      layout: 'grid',
    });
  });

  it.each([
    [{ accent: 'red', theme: 'dark', layout: 'grid' }],
    [{ accent: '#fff', theme: 'dark', layout: 'grid' }],
    [{ accent: '#ff0000"onload="x', theme: 'dark', layout: 'grid' }],
    [{ accent: '#ff0000', theme: 'neon', layout: 'grid' }],
    [{ accent: '#ff0000', theme: 'dark', layout: '<script>' }],
  ])('rejects %j', async (body) => {
    expect((await put('/api/me/site', body)).statusCode).toBe(400);
  });

  it("only ever changes the caller's own site", async () => {
    const other = await db.query("insert into users (email) values ('o@example.com') returning id");
    await db.query("insert into creator_sites (user_id, slug) values ($1, 'other-person')", [other.rows[0].id]);
    await put('/api/me/site', { accent: '#000000', theme: 'dark', layout: 'grid' });
    expect((await db.query("select accent from creator_sites where slug = 'other-person'")).rows[0].accent).toBe('#5b3df5');
  });
});

describe('avatar upload', () => {
  const upload = (filename: string, type: string, data: Buffer) => {
    const { payload, contentType } = multipartBody(filename, type, data);
    return app.inject({
      method: 'POST',
      url: '/api/me/avatar',
      payload,
      headers: { origin: ORIGIN, 'content-type': contentType },
      cookies: { sid },
    });
  };
  const png = (w = 800, h = 600) =>
    sharp({ create: { width: w, height: h, channels: 3, background: '#cc3366' } }).png().toBuffer();

  it('stores a 512x512 WebP and serves it back with safe headers', async () => {
    const res = await upload('me.png', 'image/png', await png());
    expect(res.statusCode).toBe(200);
    const url = res.json().avatarUrl as string;
    expect(url).toMatch(/^\/api\/avatars\/[a-f0-9]{32}\.webp$/);

    const img = await get(app, url);
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/webp');
    expect(img.headers['x-content-type-options']).toBe('nosniff');
    const meta = await sharp(img.rawPayload).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 512, 512]);
  });

  it('removes the previous photo when a new one is uploaded', async () => {
    const first = (await upload('a.png', 'image/png', await png())).json().avatarUrl as string;
    await upload('b.png', 'image/png', await png());
    expect((await get(app, first)).statusCode).toBe(404);
  });

  it('strips EXIF metadata such as GPS location', async () => {
    const withExif = await sharp(await png()).withExif({ IFD0: { Copyright: 'secret-marker' } }).jpeg().toBuffer();
    expect(withExif.includes(Buffer.from('secret-marker'))).toBe(true);
    const url = (await upload('x.jpg', 'image/jpeg', withExif)).json().avatarUrl as string;
    const stored = (await get(app, url)).rawPayload;
    expect(stored.includes(Buffer.from('secret-marker'))).toBe(false);
  });

  it('rejects files that are not images, whatever they claim to be', async () => {
    for (const [name, type, data] of [
      ['evil.png', 'image/png', Buffer.from('<script>alert(1)</script>')],
      ['evil.svg', 'image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
      ['shell.php', 'image/jpeg', Buffer.from('<?php system($_GET["c"]); ?>')],
      ['empty.png', 'image/png', Buffer.alloc(0)],
    ] as const) {
      expect((await upload(name, type, data)).statusCode, name).toBe(400);
    }
  });

  it('rejects uploads over 2 MB', async () => {
    const res = await upload('big.png', 'image/png', Buffer.alloc(2 * 1024 * 1024 + 10, 1));
    expect(res.statusCode).toBe(413);
  });

  it('requires a session and never serves path-like names', async () => {
    const { payload, contentType } = multipartBody('a.png', 'image/png', await png());
    const anon = await app.inject({
      method: 'POST',
      url: '/api/me/avatar',
      payload,
      headers: { origin: ORIGIN, 'content-type': contentType },
    });
    expect(anon.statusCode).toBe(401);
    for (const bad of ['..%2F..%2F.env', '%2e%2e%2fpackage.json', 'a.webp', 'x'.repeat(32) + '.png']) {
      expect((await get(app, `/api/avatars/${bad}`)).statusCode, bad).toBe(404);
    }
  });
});

describe('POST helper sanity', () => {
  it('post() sends the allowed origin', async () => {
    expect((await post(app, '/api/auth/logout')).statusCode).toBe(204);
  });
});
