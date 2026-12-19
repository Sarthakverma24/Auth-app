import type { Config } from './config.js';

/**
 * Sends and checks phone verification codes.
 *
 * A real implementation (Twilio Verify, MSG91, ...) is a PAID service and is not wired in.
 * It would implement this interface: `start` texts a code, `check` asks the provider whether
 * the code is right, and `demo` is false.
 */
export interface SmsProvider {
  /** True for the fake provider. Demo providers must never run in production. */
  readonly demo: boolean;
  start(phone: string): Promise<void>;
  check(phone: string, code: string): Promise<boolean>;
}

/** Sends nothing and accepts any 6-digit code. For showing the screens, never for real use. */
export const fakeSmsProvider: SmsProvider = {
  demo: true,
  async start() {},
  async check(_phone, code) {
    return /^\d{6}$/.test(code);
  },
};

export function createSmsProvider(config: Config): SmsProvider | null {
  if (config.SMS_PROVIDER === 'fake') {
    if (config.NODE_ENV === 'production') throw new Error('SMS_PROVIDER=fake is not allowed in production');
    return fakeSmsProvider;
  }
  return null;
}

/**
 * Turns what a person typed into E.164 ("+919876543210"), or null. A country code is required:
 * guessing one would text, or sign in, the wrong person.
 */
export function normalisePhone(raw: string): string | null {
  const cleaned = raw.normalize('NFKC').replace(/[\s().-]/g, '');
  return /^\+[1-9]\d{7,14}$/.test(cleaned) ? cleaned : null;
}

/** Demo accounts store their number with this prefix, which no real account may use. */
export const demoPhoneKey = (e164: string) => `demo:${e164}`;
