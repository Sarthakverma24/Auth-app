import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, messageFor } from '../api';
import CountryPicker from '../components/CountryPicker';
import { COUNTRIES, splitE164, toE164, type Country } from '../countries';
import { confirmCode, firebaseMessage, resetPhone, sendCode, type FirebaseWebConfig } from '../firebasePhone';
import { homeFor, useAuth } from '../auth';
import DemoBanner from '../components/DemoBanner';
import GoogleButton from '../components/GoogleButton';
import { LogoMark } from '../components/Logo';
import OtpInput from '../components/OtpInput';
import PasswordInput from '../components/PasswordInput';
import { LandingBackdrop } from './Landing';

type Step =
  | { name: 'email' }
  | { name: 'password'; email: string }
  | { name: 'create'; email: string }
  | { name: 'otp'; email: string }
  | { name: 'logincode'; email: string }
  | { name: 'phone' }
  | { name: 'phonecode'; phone: string }
  | { name: 'forgot'; email: string }
  | { name: 'sent'; email: string };

const RESEND_SECONDS = 60;

export default function SignIn() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>({ name: 'email' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // null = phone sign-in is off on this server; 'demo' = fake SMS provider (any code works).
  const [phoneMode, setPhoneMode] = useState<'demo' | 'live' | 'firebase' | null>(null);
  // Set when phone sign-in goes through Firebase (test numbers only).
  const [firebaseCfg, setFirebaseCfg] = useState<FirebaseWebConfig | null>(null);

  useEffect(() => {
    if (user) navigate(homeFor(user), { replace: true });
  }, [user, navigate]);

  useEffect(() => {
    api
      .get<{ phone: 'demo' | 'live' | 'firebase' | null; firebase: FirebaseWebConfig | null }>('/api/auth/config')
      .then((c) => {
        setPhoneMode(c.phone);
        setFirebaseCfg(c.firebase);
      })
      .catch(() => setPhoneMode(null));
  }, []);

  const go = (next: Step, message = '') => {
    setError(message);
    setBusy(false);
    setStep(next);
  };

  const finishSignIn = useCallback(async () => {
    const me = await refresh();
    if (me) navigate(homeFor(me), { replace: true });
  }, [refresh, navigate]);

  /** Runs an API action with the shared busy and error handling. */
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(firebaseMessage(e) ?? messageFor(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <LandingBackdrop />
      {/* Firebase draws its invisible security check (reCAPTCHA) here. */}
      <div id="recaptcha-container" />
      <div className="overlay">
        <section className="card" aria-live="polite">
          {step.name === 'email' && (
            <EmailStep
              busy={busy}
              error={error}
              phoneMode={phoneMode}
              onUsePhone={() => go({ name: 'phone' })}
              onSubmit={(email) =>
                run(async () => {
                  const { next } = await api.post<{ next: 'password' | 'signup' }>('/api/auth/identify', { email });
                  go({ name: next === 'password' ? 'password' : 'create', email });
                })
              }
              onGoogleDone={finishSignIn}
              onGoogleError={setError}
            />
          )}
          {step.name === 'password' && (
            <PasswordStep
              email={step.email}
              busy={busy}
              error={error}
              onBack={() => go({ name: 'email' })}
              onForgot={() => go({ name: 'forgot', email: step.email })}
              onEmailCode={() =>
                run(async () => {
                  await api.post('/api/auth/login-code', { email: step.email });
                  go({ name: 'logincode', email: step.email });
                })
              }
              onSubmit={(password) =>
                run(async () => {
                  await api.post('/api/auth/login', { email: step.email, password });
                  await finishSignIn();
                })
              }
            />
          )}
          {step.name === 'create' && (
            <CreateStep
              email={step.email}
              busy={busy}
              error={error}
              onBack={() => go({ name: 'email' })}
              onSubmit={(password) =>
                run(async () => {
                  try {
                    await api.post('/api/auth/register', { email: step.email, password });
                    go({ name: 'otp', email: step.email });
                  } catch (e) {
                    if (e instanceof Error && e.message === 'account_exists') {
                      go({ name: 'password', email: step.email }, messageFor(e));
                      return;
                    }
                    throw e;
                  }
                })
              }
            />
          )}
          {step.name === 'otp' && (
            <OtpStep
              email={step.email}
              busy={busy}
              error={error}
              onBack={() => go({ name: 'create', email: step.email })}
              onSubmit={(code) =>
                run(async () => {
                  await api.post('/api/auth/verify-email', { email: step.email, code });
                  await finishSignIn();
                })
              }
              onResend={() => run(() => api.post('/api/auth/resend-code', { email: step.email }))}
            />
          )}
          {step.name === 'logincode' && (
            <OtpStep
              email={step.email}
              busy={busy}
              error={error}
              heading="Check your email"
              intro={
                <>
                  If there is an account for <strong>{step.email}</strong>, we sent it a 6-digit sign-in code. It works once and
                  expires in 10 minutes.
                </>
              }
              submitLabel="Sign in"
              busyLabel="Signing in…"
              onBack={() => go({ name: 'password', email: step.email })}
              onSubmit={(code) =>
                run(async () => {
                  await api.post('/api/auth/login-code/verify', { email: step.email, code });
                  await finishSignIn();
                })
              }
              onResend={() => run(() => api.post('/api/auth/login-code', { email: step.email }))}
            />
          )}
          {step.name === 'phone' && (
            <PhoneStep
              busy={busy}
              error={error}
              demo={phoneMode === 'demo'}
              firebase={phoneMode === 'firebase' ? firebaseCfg : null}
              onBack={() => {
                resetPhone();
                go({ name: 'email' });
              }}
              onSubmit={(phone) =>
                run(async () => {
                  if (phoneMode === 'firebase' && firebaseCfg) await sendCode(firebaseCfg, phone, 'recaptcha-container');
                  else await api.post('/api/auth/phone/start', { phone });
                  go({ name: 'phonecode', phone });
                })
              }
            />
          )}
          {step.name === 'phonecode' && (
            <OtpStep
              email={step.phone}
              busy={busy}
              error={error}
              heading="Enter the code"
              notice={phoneMode === 'demo' ? <DemoBanner /> : phoneMode === 'firebase' ? <TestNumberNotice cfg={firebaseCfg} /> : undefined}
              intro={
                phoneMode === 'firebase' ? (
                  <>
                    <strong>{step.phone}</strong> is a Firebase test number, so no text message is sent. Enter its fixed test code.
                  </>
                ) : phoneMode === 'demo' ? (
                  <>
                    A real service would text a 6-digit code to <strong>{step.phone}</strong>. Nothing was sent: type any 6 digits.
                  </>
                ) : (
                  <>
                    We sent a 6-digit code to <strong>{step.phone}</strong>.
                  </>
                )
              }
              submitLabel="Sign in"
              busyLabel="Signing in…"
              onBack={() => go({ name: 'phone' })}
              onSubmit={(code) =>
                run(async () => {
                  if (phoneMode === 'firebase') {
                    const idToken = await confirmCode(code);
                    await api.post('/api/auth/phone/firebase', { idToken });
                  } else {
                    await api.post('/api/auth/phone/verify', { phone: step.phone, code });
                  }
                  await finishSignIn();
                })
              }
              onResend={() =>
                run(async () => {
                  if (phoneMode === 'firebase' && firebaseCfg) await sendCode(firebaseCfg, step.phone, 'recaptcha-container');
                  else await api.post('/api/auth/phone/start', { phone: step.phone });
                })
              }
            />
          )}
          {step.name === 'forgot' && (
            <ForgotStep
              email={step.email}
              busy={busy}
              error={error}
              onBack={() => go({ name: 'password', email: step.email })}
              onSubmit={() =>
                run(async () => {
                  await api.post('/api/auth/forgot-password', { email: step.email });
                  go({ name: 'sent', email: step.email });
                })
              }
            />
          )}
          {step.name === 'sent' && (
            <SentStep
              email={step.email}
              onBack={() => go({ name: 'password', email: step.email })}
              onResend={() => run(() => api.post('/api/auth/forgot-password', { email: step.email }))}
              error={error}
            />
          )}
        </section>
      </div>
    </>
  );
}

/* ---------- shared bits ---------- */

function Back({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="back-btn" onClick={onClick} aria-label="Back">
      <ArrowLeft size={18} />
    </button>
  );
}

function EmailChip({ email, onEdit }: { email: string; onEdit?: () => void }) {
  return (
    <div className="email-chip">
      <span>{email}</span>
      {onEdit && (
        <button type="button" className="link-btn" onClick={onEdit}>
          Edit
        </button>
      )}
    </div>
  );
}

function Err({ children }: { children: ReactNode }) {
  return children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null;
}

/** Counts down after a send so people cannot hammer "resend". */
function useCooldown(seconds: number) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return { left, restart: () => setLeft(seconds) };
}

/* ---------- steps ---------- */

function EmailStep({
  busy,
  error,
  phoneMode,
  onUsePhone,
  onSubmit,
  onGoogleDone,
  onGoogleError,
}: {
  busy: boolean;
  error: string;
  phoneMode: 'demo' | 'live' | 'firebase' | null;
  onUsePhone: () => void;
  onSubmit: (email: string) => void;
  onGoogleDone: () => void;
  onGoogleError: (m: string) => void;
}) {
  const [email, setEmail] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(email.trim());
  };
  return (
    <>
      <div className="card-mark">
        <LogoMark size={48} />
      </div>
      <h2>Welcome to Creators.app</h2>
      <p className="muted center">Please sign in or sign up below.</p>
      <form className="stack" onSubmit={submit}>
        <div className="label-row">
          <label htmlFor="email">Email</label>
          {phoneMode ? (
            <button type="button" className="link-btn" onClick={onUsePhone}>
              Use Mobile Number
            </button>
          ) : (
            <span className="muted small" title="Needs an SMS provider, which is a paid service (see README)">
              Use Mobile Number
            </span>
          )}
        </div>
        <input
          id="email"
          className="input"
          type="email"
          placeholder="you@email.com"
          autoComplete="email"
          autoFocus
          maxLength={254}
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button className="btn btn-dark" type="submit" disabled={busy || !email.includes('@')}>
          {busy ? 'Checking…' : 'Continue with Email'}
        </button>
      </form>
      <Err>{error}</Err>
      <div className="divider or">
        <span>or</span>
      </div>
      <GoogleButton onSignedIn={onGoogleDone} onError={onGoogleError} />
      <p className="legal-note">
        By continuing, you agree to our <Link to="/terms">Terms of Service</Link> and <Link to="/privacy">Privacy Policy</Link>.
      </p>
    </>
  );
}

/** Same rule the server uses: a leading + and country code, 8 to 15 digits. */
const cleanPhone = (raw: string) => raw.replace(/[\s().-]/g, '');
const looksLikePhone = (raw: string) => /^\+[1-9]\d{7,14}$/.test(cleanPhone(raw));

/** Tells visitors which test number and code to use, since real numbers are not supported. */
function TestNumberNotice({ cfg }: { cfg: FirebaseWebConfig | null }) {
  if (!cfg?.testNumbers.length) return null;
  return (
    <div className="demo-banner" role="note">
      <strong>Demo sign-in.</strong> No text message is sent. Use the test number{cfg.testNumbers.length > 1 ? 's' : ''}{' '}
      <strong className="nowrap">{cfg.testNumbers.map(prettyPhone).join(', ')}</strong>
      {cfg.testCode && (
        <>
          {' '}
          with code <strong>{cfg.testCode}</strong>
        </>
      )}
      . Only approved numbers work here.
    </div>
  );
}

/** "+918275633853" to "+91 82756 33853" for India; other numbers are shown as they are. */
const prettyPhone = (e164: string) => (/^\+91\d{10}$/.test(e164) ? `+91 ${e164.slice(3, 8)} ${e164.slice(8)}` : e164);

function PhoneStep({
  busy,
  error,
  demo,
  firebase,
  onBack,
  onSubmit,
}: {
  busy: boolean;
  error: string;
  demo: boolean;
  firebase: FirebaseWebConfig | null;
  onBack: () => void;
  onSubmit: (phone: string) => void;
}) {
  // With a published test number there is one obvious thing to type, so start with it filled in.
  const first = firebase?.testNumbers[0] ? splitE164(firebase.testNumbers[0]) : null;
  const [country, setCountry] = useState<Country>(first?.country ?? COUNTRIES[0]!);
  const [national, setNational] = useState(first?.national ?? '');
  const e164 = toE164(country, national);
  const ok = looksLikePhone(e164);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onSubmit(e164);
      }}
    >
      <Back onClick={onBack} />
      <h2 className="left">Enter your mobile number</h2>
      <p className="muted small">Pick your country, then type your number.</p>
      {demo && <DemoBanner />}
      {firebase && <TestNumberNotice cfg={firebase} />}
      <div className="phone-row">
        <CountryPicker value={country} onChange={setCountry} />
        <label htmlFor="phone" className="sr-only">Mobile number</label>
        <input
          id="phone"
          className="input"
          type="tel"
          inputMode="tel"
          placeholder="98765 43210"
          autoComplete="tel-national"
          autoFocus
          maxLength={20}
          value={national}
          onChange={(e) => setNational(e.target.value.replace(/[^\d\s()-]/g, ''))}
        />
      </div>
      <Err>{error}</Err>
      <button className="btn btn-dark" type="submit" disabled={busy || !ok}>
        {busy ? 'Sending…' : 'Send code'}
      </button>
    </form>
  );
}

function PasswordStep({
  email,
  busy,
  error,
  onBack,
  onForgot,
  onEmailCode,
  onSubmit,
}: {
  email: string;
  busy: boolean;
  error: string;
  onBack: () => void;
  onForgot: () => void;
  onEmailCode: () => void;
  onSubmit: (password: string) => void;
}) {
  const [password, setPassword] = useState('');
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(password);
      }}
    >
      <Back onClick={onBack} />
      <EmailChip email={email} onEdit={onBack} />
      <h2 className="left">Enter your password</h2>
      <p className="muted small">Welcome back! Enter your password to continue.</p>
      <label htmlFor="password" className="sr-only">Password</label>
      <PasswordInput id="password" value={password} onChange={setPassword} placeholder="Enter your password" autoComplete="current-password" autoFocus />
      <div className="right">
        <button type="button" className="link-btn" onClick={onForgot}>Forgot password?</button>
      </div>
      <Err>{error}</Err>
      <button className="btn btn-dark" type="submit" disabled={busy || !password}>
        {busy ? 'Logging in…' : 'Log in'}
      </button>
      <div className="divider or">
        <span>or</span>
      </div>
      <button className="btn btn-outline" type="button" disabled={busy} onClick={onEmailCode}>
        Email me a sign-in code instead
      </button>
      <p className="muted small center">Signed up with Google? Go back and use the Google button, or email yourself a code.</p>
    </form>
  );
}

function CreateStep({
  email,
  busy,
  error,
  onBack,
  onSubmit,
}: {
  email: string;
  busy: boolean;
  error: string;
  onBack: () => void;
  onSubmit: (password: string) => void;
}) {
  const [password, setPassword] = useState('');
  const long = [...password].length >= 10;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(password);
      }}
    >
      <Back onClick={onBack} />
      <EmailChip email={email} onEdit={onBack} />
      <h2 className="left">Create a password</h2>
      <p className="muted small">
        Use at least 10 characters. A few random words make a strong password that is easy to remember.
      </p>
      <label htmlFor="new-password" className="sr-only">New password</label>
      <PasswordInput id="new-password" value={password} onChange={setPassword} placeholder="Create a password" autoComplete="new-password" autoFocus />
      <p className={long ? 'hint ok' : 'hint'}>{long ? '✓ Long enough' : `${[...password].length} of 10 characters`}</p>
      <Err>{error}</Err>
      <button className="btn btn-dark" type="submit" disabled={busy || !long}>
        {busy ? 'Creating…' : 'Create account'}
      </button>
    </form>
  );
}

function OtpStep({
  email,
  busy,
  error,
  heading = 'Enter verification code',
  intro,
  notice,
  submitLabel = 'Verify',
  busyLabel = 'Verifying…',
  onBack,
  onSubmit,
  onResend,
}: {
  email: string;
  busy: boolean;
  error: string;
  heading?: string;
  intro?: ReactNode;
  notice?: ReactNode;
  submitLabel?: string;
  busyLabel?: string;
  onBack: () => void;
  onSubmit: (code: string) => void;
  onResend: () => void;
}) {
  const [code, setCode] = useState('');
  const cooldown = useCooldown(RESEND_SECONDS);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length === 6) onSubmit(code);
      }}
    >
      <Back onClick={onBack} />
      <h2 className="left">{heading}</h2>
      <p className="muted small">
        {intro ?? (
          <>
            We sent a 6-digit code to <strong>{email}</strong>. It expires in 10 minutes.
          </>
        )}
      </p>
      {notice}
      <OtpInput value={code} onChange={setCode} disabled={busy} />
      <Err>{error}</Err>
      <button className="btn btn-dark" type="submit" disabled={busy || code.length !== 6}>
        {busy ? busyLabel : submitLabel}
      </button>
      <p className="muted small center">
        Didn't get it?{' '}
        {cooldown.left > 0 ? (
          <span>Resend in {cooldown.left}s</span>
        ) : (
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setCode('');
              cooldown.restart();
              onResend();
            }}
          >
            Send a new code
          </button>
        )}
      </p>
    </form>
  );
}

function ForgotStep({
  email,
  busy,
  error,
  onBack,
  onSubmit,
}: {
  email: string;
  busy: boolean;
  error: string;
  onBack: () => void;
  onSubmit: () => void;
}) {
  return (
    <div className="stack">
      <Back onClick={onBack} />
      <EmailChip email={email} />
      <h2 className="left">Reset your password?</h2>
      <p className="muted small">We'll email a link to this address so you can choose a new password.</p>
      <Err>{error}</Err>
      <button className="btn btn-dark" type="button" disabled={busy} onClick={onSubmit}>
        {busy ? 'Sending…' : 'Send reset link'}
      </button>
    </div>
  );
}

function SentStep({
  email,
  error,
  onBack,
  onResend,
}: {
  email: string;
  error: string;
  onBack: () => void;
  onResend: () => void;
}) {
  const cooldown = useCooldown(RESEND_SECONDS);
  return (
    <div className="stack">
      <EmailChip email={email} />
      <h2 className="left">Check your inbox</h2>
      <p className="muted small">
        If there is an account for this address, we've sent a link to reset the password. It works once and expires in 30 minutes.
      </p>
      <Err>{error}</Err>
      <button className="btn btn-dark" type="button" onClick={onBack}>Back to log in</button>
      <p className="muted small center">
        Nothing arrived? Check spam, or{' '}
        {cooldown.left > 0 ? (
          <span>resend in {cooldown.left}s</span>
        ) : (
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              cooldown.restart();
              onResend();
            }}
          >
            send it again
          </button>
        )}
      </p>
    </div>
  );
}
