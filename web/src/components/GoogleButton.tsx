import { useCallback, useEffect, useRef, useState } from 'react';
import { api, messageFor } from '../api';

interface GoogleId {
  initialize(options: {
    client_id: string;
    nonce: string;
    callback: (response: { credential?: string }) => void;
    ux_mode?: 'popup';
  }): void;
  renderButton(el: HTMLElement, options: Record<string, unknown>): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let scriptPromise: Promise<void> | null = null;
function loadGoogleScript(): Promise<void> {
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error('Could not load Google sign-in'));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

type Status = 'loading' | 'ready' | 'unconfigured' | 'unavailable';

export default function GoogleButton({
  onSignedIn,
  onError,
}: {
  onSignedIn: (isNew: boolean) => void;
  onError: (message: string) => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<Status>('loading');

  const setup = useCallback(async () => {
    try {
      const { googleClientId } = await api.get<{ googleClientId: string | null }>('/api/auth/config');
      if (!googleClientId) return setStatus('unconfigured');
      await loadGoogleScript();
      // A fresh single-use nonce each time the button is (re)drawn. It lives 5 minutes.
      const { nonce } = await api.post<{ nonce: string }>('/api/auth/google/nonce');
      const google = window.google?.accounts.id;
      if (!google || !holder.current) return;
      google.initialize({
        client_id: googleClientId,
        nonce,
        ux_mode: 'popup',
        callback: async ({ credential }) => {
          if (!credential) return onError('Google did not return a sign-in. Please try again.');
          try {
            const { isNew } = await api.post<{ isNew: boolean }>('/api/auth/google', { credential });
            onSignedIn(isNew);
          } catch (e) {
            onError(messageFor(e));
            void setup(); // the nonce was used up; get a new one for the next try
          }
        },
      });
      holder.current.replaceChildren();
      // Google wants a pixel width. Fit the card so the button never spills out on a narrow phone.
      const room = holder.current.parentElement?.clientWidth ?? 320;
      const width = Math.min(400, Math.max(200, Math.floor(room)));
      google.renderButton(holder.current, { type: 'standard', theme: 'outline', size: 'large', text: 'signin_with', width });
      setStatus('ready');
    } catch {
      setStatus('unavailable');
    }
  }, [onError, onSignedIn]);

  useEffect(() => {
    void setup();
  }, [setup]);

  return (
    <div className="google-wrap">
      <div ref={holder} className="google-btn" />
      {status === 'loading' && <p className="muted small">Loading Google sign-in…</p>}
      {status === 'unconfigured' && (
        <p className="notice">
          Google sign-in is not configured. Add <code>GOOGLE_CLIENT_ID</code> to <code>.env</code> (see README).
        </p>
      )}
      {status === 'unavailable' && (
        <p className="notice">Could not reach Google sign-in. Check your connection and reload.</p>
      )}
    </div>
  );
}
