export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: 'same-origin', headers: {} };
  if (body instanceof FormData) {
    init.body = body;
  } else if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  const res = await fetch(path, init);
  if (!res.ok) {
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(res.status, json.error ?? 'request_failed');
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
};

/** Turns a server error code into words a person can act on. */
export function messageFor(e: unknown): string {
  if (e instanceof ApiError) {
    switch (e.code) {
      case 'too_many_requests':
        return 'Too many attempts. Please wait a minute and try again.';
      case 'invalid_credential':
      case 'nonce_missing':
        return 'Sign-in could not be verified. Please try again.';
      case 'email_not_verified':
        return 'Your Google email address is not verified, so we cannot use it.';
      case 'account_disabled':
        return 'This account has been disabled. Please contact support.';
      case 'phone_not_allowed':
        return 'Only the demo number shown on this page works. Real numbers are not supported.';
      case 'phone_disabled':
        return 'Phone sign-in is not available on this server.';
      case 'google_not_configured':
        return 'Google sign-in is not set up on this server yet.';
      case 'bad_image':
        return 'That file is not a usable picture. Please choose a JPG, PNG or WebP image.';
      case 'too_large':
        return 'That picture is too large. Please choose one under 2 MB.';
      case 'invalid_request':
        return 'Please check what you entered and try again.';
      case 'invalid_login':
        return 'Wrong email or password.';
      case 'password_too_short':
        return 'Use at least 10 characters.';
      case 'password_too_long':
        return 'That password is too long. Use 128 characters or fewer.';
      case 'password_weak':
        return 'That password is too easy to guess. Try a few random words instead.';
      case 'password_breached':
        return 'That password has appeared in a known data breach. Please choose a different one.';
      case 'account_exists':
        return 'An account with this email already exists. Please log in instead.';
      case 'invalid_code':
        return 'That code is incorrect or has expired.';
      case 'code_locked':
        return 'Too many wrong codes. Please request a new code.';
      case 'reset_invalid':
        return 'This reset link is invalid or has expired. Please request a new one.';
    }
  }
  return 'Something went wrong. Please try again.';
}

export interface User {
  id: string;
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
  profileCompleted: boolean;
  isDemo: boolean;
  phoneHint: string | null;
}

export interface Site {
  slug: string;
  accent: string;
  theme: 'light' | 'dark';
  layout: 'classic' | 'grid';
}
