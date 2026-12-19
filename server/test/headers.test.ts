import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { makeApp, resetDb, testDb } from './helpers.js';

let db: pg.Pool;
let app: FastifyInstance;

beforeAll(async () => {
  db = await testDb();
});
afterAll(async () => {
  await db.end();
});
beforeEach(async () => {
  await resetDb(db);
  app = await makeApp(db);
});
afterEach(async () => {
  await app.close();
});

describe('security headers', () => {
  it('lets the Google sign-in popup talk back to the page', async () => {
    // With "same-origin" the popup finishes signing in but cannot hand the result back, and the
    // person is left on a blank page. This is the value Google's button requires.
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.headers['cross-origin-opener-policy']).toBe('same-origin-allow-popups');
  });

  it('keeps the other protections on', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['content-security-policy']).toContain("object-src 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cross-origin-resource-policy']).toBe('same-site');
  });
});
