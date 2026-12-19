import { createHash } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

export const MIN_LENGTH = 10;
export const MAX_LENGTH = 128;

/** Same password typed in different Unicode forms must hash the same. */
const normalise = (password: string) => password.normalize('NFKC');

/** Argon2id with the library defaults (19 MiB memory, 2 passes), the OWASP-recommended baseline. */
export const hashPassword = (password: string) => hash(normalise(password));

export async function verifyPassword(stored: string, password: string): Promise<boolean> {
  try {
    return await verify(stored, normalise(password));
  } catch {
    return false;
  }
}

export type PasswordProblem = 'password_too_short' | 'password_too_long' | 'password_weak' | 'password_breached';

/** True when the password has appeared in a known data breach. */
export type BreachCheck = (password: string) => Promise<boolean>;

const COMMON = new Set([
  'password', 'password1', 'password12', 'password123', 'password1234', 'passw0rd123', 'p@ssw0rd123',
  '1234567890', '12345678910', '0123456789', '0000000000', '1111111111', 'qwertyuiop', 'qwerty1234',
  'qwerty12345', 'qwerty123456', 'iloveyou123', 'letmein1234', 'welcome123', 'welcome1234', 'admin12345',
  'abcdefghij', 'abcd123456', 'abc1234567', 'changeme123', 'trustno1234', 'creators123', 'creators1234',
]);

/**
 * Length matters more than composition rules (NIST 800-63B), so we require length and reject
 * only the obviously guessable and the known-leaked.
 */
export async function checkPassword(
  password: string,
  email: string,
  breached: BreachCheck,
): Promise<PasswordProblem | null> {
  const pw = normalise(password);
  if ([...pw].length < MIN_LENGTH) return 'password_too_short';
  if ([...pw].length > MAX_LENGTH) return 'password_too_long';
  const lower = pw.toLowerCase();
  const local = email.split('@')[0] ?? '';
  if (
    COMMON.has(lower) ||
    new Set(lower).size <= 2 ||
    lower === email ||
    (local.length >= 4 && lower.includes(local))
  ) {
    return 'password_weak';
  }
  return (await breached(pw)) ? 'password_breached' : null;
}

export const noBreachCheck: BreachCheck = async () => false;

/** k-anonymity: only the first 5 hex characters of the SHA-1 leave this machine. */
export const hibpCheck: BreachCheck = async (password) => {
  const sha1 = createHash('sha1').update(password).digest('hex').toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true' },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return false;
    const body = await res.text();
    return body.split('\n').some((line) => {
      const [s, count] = line.trim().split(':');
      return s === suffix && Number(count) > 0; // padded fake rows have a count of 0
    });
  } catch {
    return false; // a slow or unreachable service must not block sign-up
  }
};
