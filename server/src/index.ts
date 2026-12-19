import { buildApp } from './app.js';
import { firebaseEnabled, loadConfig } from './config.js';
import { createFirebaseVerifier } from './firebase.js';
import { createPool, migrate } from './db.js';
import { createGoogleVerifier } from './google.js';
import { createMailer } from './mailer.js';
import { hibpCheck, noBreachCheck } from './password.js';
import { createSmsProvider } from './sms.js';

const config = loadConfig();
const db = createPool(config.DATABASE_URL);

const applied = await migrate(db);
if (applied.length) console.log(`Applied migrations: ${applied.join(', ')}`);

if (!config.GOOGLE_CLIENT_ID) {
  console.warn('GOOGLE_CLIENT_ID is not set: Google sign-in is disabled until you add it to .env');
}

const sms = createSmsProvider(config);
if (sms?.demo) {
  console.warn('DEMO MODE: SMS_PROVIDER=fake accepts ANY code for phone sign-in. Demo accounts only. Never use in production.');
}

const app = await buildApp({
  config,
  db,
  sms,
  firebase: firebaseEnabled(config) ? createFirebaseVerifier(config.FIREBASE_PROJECT_ID) : null,
  google: createGoogleVerifier(config.GOOGLE_CLIENT_ID),
  mailer: createMailer(config),
  breach: config.PWNED_CHECK ? hibpCheck : noBreachCheck,
});
await app.listen({ port: config.PORT, host: config.HOST });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await app.close();
    await db.end();
    process.exit(0);
  });
}
