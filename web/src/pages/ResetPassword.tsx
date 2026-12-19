import { CircleCheck, TriangleAlert } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, messageFor } from '../api';
import AuthPage from '../components/AuthPage';
import PasswordInput from '../components/PasswordInput';

/** The token arrives after "#" in the emailed link, so it never reaches a server log or referrer. */
function readToken(): string {
  return new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
}

export default function ResetPassword() {
  const [token] = useState(readToken);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  // Remove the token from the address bar and history as soon as we have it.
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/api/auth/reset-password', { token, password });
      setDone(true);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  const long = [...password].length >= 10;

  return (
    <AuthPage>
      {done ? (
        <>
          <span className="status-icon ok">
            <CircleCheck size={28} />
          </span>
          <h2>Password updated</h2>
          <p className="muted center">You have been signed out everywhere. Sign in with your new password.</p>
          <Link className="btn btn-dark" to="/signin">
            Go to sign in
          </Link>
        </>
      ) : !token ? (
        <>
          <span className="status-icon bad">
            <TriangleAlert size={28} />
          </span>
          <h2>Link not valid</h2>
          <p className="muted center">This reset link is missing its code. Please request a new one from the sign-in page.</p>
          <Link className="btn btn-dark" to="/signin">
            Go to sign in
          </Link>
        </>
      ) : (
        <form className="stack" onSubmit={submit}>
          <h2>Choose a new password</h2>
          <p className="muted small center">Use at least 10 characters. A few random words work well.</p>
          <label htmlFor="reset-password" className="sr-only">
            New password
          </label>
          <PasswordInput id="reset-password" value={password} onChange={setPassword} placeholder="New password" autoComplete="new-password" autoFocus />
          <p className={long ? 'hint ok' : 'hint'}>{long ? '✓ Long enough' : `${[...password].length} of 10 characters`}</p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn-dark" type="submit" disabled={busy || !long}>
            {busy ? 'Saving…' : 'Set new password'}
          </button>
          {error.includes('invalid or has expired') && (
            <Link className="link center" to="/signin">
              Request a new link
            </Link>
          )}
        </form>
      )}
    </AuthPage>
  );
}
