import { api } from './api';
import type { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';

/** Firebase web settings from the server. They are public by design, like in any Firebase web app. */
export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  testNumbers: string[];
  testCode: string | null;
}

/**
 * The phone code step, done by Firebase in the browser. The SDK is loaded only when someone opens
 * phone sign-in, so it adds nothing to every other page. Nothing is persisted in the browser: we
 * use memory-only auth state and sign out as soon as we have handed the token to our own server.
 */
let pending: ConfirmationResult | null = null;
let verifier: RecaptchaVerifier | null = null;
let current: Awaited<ReturnType<typeof boot>> | null = null;

async function boot(cfg: FirebaseWebConfig) {
  const [{ initializeApp, getApps }, auth] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
  const app = getApps()[0] ?? initializeApp({ apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId, appId: cfg.appId });
  let instance;
  try {
    instance = auth.initializeAuth(app, { persistence: auth.inMemoryPersistence });
  } catch {
    instance = auth.getAuth(app); // already initialised (hot reload)
  }
  return { auth, instance };
}

/** Sends the code. For a Firebase TEST number nothing is texted; for an approved real number Firebase texts it. */
export async function sendCode(cfg: FirebaseWebConfig, e164: string, containerId: string): Promise<void> {
  // Firebase texts any real number it is given, which costs money and bothers strangers. So the
  // server decides first: only its approved numbers (test numbers and a private real list) go on.
  const { allowed } = await api.post<{ allowed: boolean }>('/api/auth/phone/firebase/check', { phone: e164 });
  if (!allowed) throw Object.assign(new Error('number_not_allowed'), { code: 'app/number-not-allowed' });
  current ??= await boot(cfg);
  const { auth, instance } = current;
  resetPhone();
  // reCAPTCHA refuses to render twice into the same element ("already been rendered"), which broke
  // every attempt after the first. So each attempt gets a brand-new element.
  const host = document.getElementById(containerId);
  const el = document.createElement('div');
  host?.replaceChildren(el);
  try {
    verifier = new auth.RecaptchaVerifier(instance, el, { size: 'invisible' });
    pending = await auth.signInWithPhoneNumber(instance, e164, verifier);
  } catch (e) {
    resetPhone();
    throw e;
  }
}

/** Checks the code with Firebase and returns an ID token for our server to verify. */
export async function confirmCode(code: string): Promise<string> {
  if (!pending) throw Object.assign(new Error('no_pending_code'), { code: 'auth/code-expired' });
  const credential = await pending.confirm(code);
  const idToken = await credential.user.getIdToken();
  await current?.auth.signOut(current.instance).catch(() => {});
  pending = null;
  return idToken;
}

export function resetPhone() {
  verifier?.clear();
  verifier = null;
  pending = null;
}

/** Turns a Firebase or app error into words a person (or whoever is setting this up) can act on. */
export function firebaseMessage(e: unknown): string | null {
  const code = (e as { code?: string } | null)?.code;
  if (typeof code !== 'string') return null;
  switch (code) {
    case 'app/number-not-allowed':
      return 'This number is not approved for this demo. Use the demo number shown above.';
    case 'auth/invalid-verification-code':
    case 'auth/code-expired':
      return 'That code is incorrect or has expired.';
    case 'auth/invalid-phone-number':
      return 'That phone number does not look right. Include the country code.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a while and try again.';
    case 'auth/captcha-check-failed':
    case 'auth/missing-app-credential':
      return 'The security check failed. Please reload the page and try again.';
    case 'auth/operation-not-allowed':
      return 'Phone sign-in is not turned on in the Firebase project (Authentication, Sign-in method, Phone).';
    case 'auth/unauthorized-domain':
      return 'This website address is not authorised in Firebase (Authentication, Settings, Authorized domains).';
    case 'auth/network-request-failed':
      return 'Could not reach Firebase. Check your connection and try again.';
    case 'auth/billing-not-enabled':
      return 'Real text messages are not available in this demo (they need a paid plan). Use the demo number shown above.';
    case 'auth/quota-exceeded':
      return 'Firebase has hit its daily text-message limit for this project. Please try again later.';
    case 'auth/invalid-app-credential':
    case 'auth/web-storage-unsupported':
      return `The browser security check failed (${code}). Reload the page and try again.`;
    default:
      // The code is shown so a failure can be reported precisely.
      return code.startsWith('auth/') ? `Phone sign-in failed (${code}). Please try again.` : null;
  }
}
