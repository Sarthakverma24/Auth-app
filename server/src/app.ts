import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { ZodError } from 'zod';
import { type Config, firebaseEnabled, isProd } from './config.js';
import type { FirebaseVerifier } from './firebase.js';
import { phoneFirebaseRoutes } from './routes/phoneFirebase.js';
import type { Db } from './db.js';
import type { GoogleVerifier } from './google.js';
import type { Mailer } from './mailer.js';
import type { BreachCheck } from './password.js';
import { authRoutes } from './routes/auth.js';
import { meRoutes } from './routes/me.js';
import { loginCodeRoutes } from './routes/loginCode.js';
import { passwordRoutes } from './routes/password.js';
import { phoneRoutes } from './routes/phone.js';
import type { SmsProvider } from './sms.js';
import { loadSession, sessionCookieName, type SessionUser } from './sessions.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: SessionUser | null;
  }
}

export interface AppDeps {
  config: Config;
  db: Db;
  google: GoogleVerifier;
  mailer: Mailer;
  breach: BreachCheck;
  /** Null turns phone sign-in off. */
  sms?: SmsProvider | null;
  /** Needed when Firebase phone sign-in is configured. */
  firebase?: FirebaseVerifier | null;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export async function buildApp({ config, db, google, mailer, breach, sms = null, firebase = null }: AppDeps) {
  const prod = isProd(config);
  const fb = firebaseEnabled(config);
  // Last line of defence: even if config checks are bypassed, a provider that accepts any code never runs in production.
  if (prod && sms?.demo) throw new Error('A demo SMS provider is not allowed in production');
  const app = Fastify({
    logger:
      config.NODE_ENV === 'test'
        ? false
        : { level: 'info', redact: ['req.headers.cookie', 'req.headers.authorization'] },
    bodyLimit: 100 * 1024,
    trustProxy: config.TRUST_PROXY,
  });

  await app.register(helmet, {
    hsts: prod ? { maxAge: 63072000, includeSubDomains: true } : false,
    crossOriginResourcePolicy: { policy: 'same-site' },
    // Google's sign-in popup must be able to hand the result back to this page. The default,
    // "same-origin", severs that link and the popup hangs on a blank page. This value still isolates
    // the page from any window that opens it.
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // Firebase phone sign-in loads Google's reCAPTCHA and talks to the Identity Toolkit API.
        // These are added only when that feature is switched on.
        scriptSrc: ["'self'", 'https://accounts.google.com/gsi/client', ...(fb ? ['https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/'] : [])],
        connectSrc: [
          "'self'",
          'https://accounts.google.com/gsi/',
          ...(fb ? ['https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com', 'https://www.google.com/recaptcha/'] : []),
        ],
        frameSrc: ['https://accounts.google.com/gsi/', ...(fb ? ['https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/'] : [])],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://*.googleusercontent.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: prod ? [] : null,
      },
    },
  });
  await app.register(cookie);
  // In memory: counts reset on restart and are per server. Move to Redis or Postgres before scaling out.
  await app.register(rateLimit, { global: true, max: 300, timeWindow: '1 minute' });
  await app.register(multipart, { limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 0, parts: 1 } });

  app.decorateRequest('user', null);

  // CSRF defence in depth (the cookie is also SameSite=Lax): changes must come from our own origin.
  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/') || SAFE_METHODS.has(req.method)) return;
    if (req.headers.origin !== config.WEB_ORIGIN) {
      return reply.code(403).send({ error: 'bad_origin' });
    }
  });

  app.addHook('onRequest', async (req) => {
    if (!req.url.startsWith('/api/')) return;
    const token = req.cookies[sessionCookieName(config)];
    if (token) req.user = await loadSession(db, token);
  });

  // Nothing sign-in related may be stored by a browser or a shared cache.
  app.addHook('onSend', async (req, reply) => {
    if (req.url.startsWith('/api/') && !req.url.startsWith('/api/avatars/')) reply.header('Cache-Control', 'no-store');
  });

  // Never echo internal details. Responses are short codes the web app maps to messages.
  app.setErrorHandler((error: Error & { statusCode?: number; code?: string }, req, reply) => {
    if (error instanceof ZodError) return reply.code(400).send({ error: 'invalid_request' });
    const status = error.statusCode ?? 500;
    if (status === 429) return reply.code(429).send({ error: 'too_many_requests' });
    if (status === 413 || error.code === 'FST_REQ_FILE_TOO_LARGE') return reply.code(413).send({ error: 'too_large' });
    if (status >= 400 && status < 500) return reply.code(status).send({ error: 'bad_request' });
    req.log.error({ err: error }, 'unhandled error');
    return reply.code(500).send({ error: 'server_error' });
  });

  await app.register(authRoutes, { config, db, google, sms });
  await app.register(passwordRoutes, { config, db, mailer, breach });
  await app.register(loginCodeRoutes, { config, db, mailer });
  await app.register(phoneRoutes, { config, db, sms });
  if (firebaseEnabled(config)) {
    if (!firebase) throw new Error('Firebase phone sign-in is configured but no verifier was provided');
    await app.register(phoneFirebaseRoutes, { config, db, firebase });
  }
  await app.register(meRoutes, { config, db });

  app.get('/api/health', async () => ({ ok: true }));

  // In production the API also serves the built web app, so everything shares one origin.
  const webDist = fileURLToPath(new URL('../../web/dist/', import.meta.url));
  if (existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'not_found' });
    });
  }

  return app;
}
