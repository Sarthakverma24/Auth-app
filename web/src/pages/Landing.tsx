import {
  ArrowRight,
  Camera,
  ChevronDown,
  CircleCheck,
  Fingerprint,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Palette,
  ShieldCheck,
  Smartphone,
  Timer,
  UserRound,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { LogoMark } from '../components/Logo';
import SiteCanvas from '../components/SiteCanvas';
import SiteHeader from '../components/SiteHeader';

const METHODS = [
  { icon: GoogleG, title: 'Google', text: 'One tap. Verified by Google, nothing to remember.' },
  { icon: Mail, title: 'Email and password', text: 'Confirmed with a 6-digit code before your account opens.' },
  { icon: KeyRound, title: 'Email code', text: 'Forgot your password? Get a one-time code instead.' },
  { icon: Smartphone, title: 'Mobile number', text: 'Sign in with your phone. Runs in demo mode for now.' },
];

const FEATURES = [
  { icon: Globe, title: 'Your own page', text: 'Get a clean address like creators.app/your-name to share anywhere your audience finds you.' },
  { icon: Palette, title: 'Make it yours', text: 'Pick an accent colour, light or dark, and a classic or grid layout. See changes as you make them.' },
  { icon: Camera, title: 'Photo with a crop tool', text: 'Upload a picture, drag and zoom it into a perfect circle, and it is saved ready to use.' },
  { icon: Fingerprint, title: 'Sign in without a password', text: 'Use Google, or ask for a one-time code by email. No password to forget or reuse.' },
  { icon: Timer, title: 'Ready in minutes', text: 'Three short steps from sign-up to a finished page. No design skills needed.' },
  { icon: ShieldCheck, title: 'Built to be secure', text: 'Hashed passwords, expiring codes and limits on guessing protect every account.' },
];

const STEPS = [
  { icon: Lock, title: 'Sign in or sign up', text: 'Choose Google, email or your mobile number. New here? We create your account on the spot.' },
  { icon: UserRound, title: 'Add your details', text: 'Tell us your name and add a photo. Crop it until it looks right.' },
  { icon: Palette, title: 'Shape your website', text: 'Pick colours, theme and layout. Your page is set up and waiting on your dashboard.' },
];

const SECURITY = [
  { title: 'Passwords are never stored', text: 'Only a salted Argon2id hash is kept, so even we cannot read your password.' },
  { title: 'Breach check', text: 'New passwords can be compared against known data breaches without sending the password itself.' },
  { title: 'Short-lived codes', text: 'Email codes work once, expire after 10 minutes and are cancelled after 5 wrong tries.' },
  { title: 'Safe sessions', text: 'Your login lives in an HttpOnly cookie that scripts cannot read, and it is replaced on every sign-in.' },
  { title: 'One-use reset links', text: 'Password reset links expire in 30 minutes, and using one signs you out everywhere.' },
  { title: 'Guessing is slowed down', text: 'Repeated attempts from one address or against one account are rate-limited.' },
];

const FAQ = [
  {
    q: 'Do I need a password?',
    a: 'No. You can sign in with Google, or have a one-time code sent to your email each time. If you prefer a password, you can create one during sign-up.',
  },
  {
    q: 'Is mobile number sign-in live?',
    a: 'It runs in demo mode in this version. It works only for a fixed test number (shown on the sign-in page) with its fixed code, and no text message is sent, so it only demonstrates the flow. Real text messages need a paid SMS provider, which is not connected yet.',
  },
  {
    q: 'Can I sign in with Apple?',
    a: 'Not yet. Sign in with Apple needs a paid Apple Developer membership, so it is left out of this version.',
  },
  {
    q: 'What can I change on my website?',
    a: 'Today you can set your name, photo, accent colour, light or dark theme and the layout. Adding your own links and publishing come next.',
  },
  {
    q: 'Which details do you keep?',
    a: 'Your name, your email or phone number, your photo and your website settings. Passwords are stored only as a one-way hash.',
  },
];

function GoogleG({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.7-2 5-4.3 6.5v5.4h7c4.1-3.8 6.6-9.4 6.6-15.9z" />
      <path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-7-5.4c-2 1.3-4.5 2.1-7.5 2.1-5.8 0-10.7-3.9-12.4-9.2H4.4v5.6C8 41.4 15.4 46 24 46z" />
      <path fill="#FBBC05" d="M11.6 28.2c-.4-1.3-.7-2.7-.7-4.2s.3-2.9.7-4.2v-5.6H4.4C2.9 17.2 2 20.5 2 24s.9 6.8 2.4 9.8l7.2-5.6z" />
      <path fill="#EA4335" d="M24 10.6c3.2 0 6.1 1.1 8.4 3.3l6.2-6.2C34.9 4.1 29.9 2 24 2 15.4 2 8 6.6 4.4 14.2l7.2 5.6c1.7-5.3 6.6-9.2 12.4-9.2z" />
    </svg>
  );
}

function Section({ id, eyebrow, title, intro, children, tone }: { id?: string; eyebrow: string; title: string; intro?: string; children: ReactNode; tone?: 'dark' }) {
  return (
    <section id={id} className={tone === 'dark' ? 'section dark' : 'section'}>
      <div className="container">
        <div className="section-head">
          <p className="eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
          {intro && <p className="lede">{intro}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}

export function LandingPage() {
  const { user } = useAuth();
  const cta = user ? { to: '/dashboard', label: 'Open your dashboard' } : { to: '/signin', label: 'Get started' };
  return (
    <div className="landing">
      <SiteHeader variant="marketing" />

      <main>
        <section className="hero">
          <div className="container hero-grid">
            <div className="hero-copy">
              <p className="pill">
                <span className="pill-dot" /> For creators, coaches and makers
              </p>
              <h1>
                Your creator website, up and running <span className="grad">in minutes.</span>
              </h1>
              <p className="lede">
                Sign in, add a photo and pick a look. Creators.app sets up a clean personal website that is ready to make your own.
              </p>
              <div className="hero-cta">
                <Link to={cta.to} className="btn btn-dark btn-lg">
                  {cta.label} <ArrowRight size={18} />
                </Link>
                <a href="/#how" className="btn btn-outline btn-lg">
                  See how it works
                </a>
              </div>
              <p className="hero-note">
                <CircleCheck size={16} /> Sign in with Google, email or your phone number
              </p>
            </div>

            <div className="mock" aria-hidden="true">
              <div className="mock-browser">
                <div className="mock-bar">
                  <i />
                  <i />
                  <i />
                  <span className="mock-url">
                    <Lock size={11} /> creators.app/maya
                  </span>
                </div>
                <SiteCanvas
                  name="Maya Rao"
                  handle="maya"
                  accent="#5b3df5"
                  theme="light"
                  layout="grid"
                  bio="Illustrator and teacher. New prints every month."
                />
              </div>
              <div className="mock-float f1">
                <span className="mock-float-icon ok">
                  <ShieldCheck size={16} />
                </span>
                <span>
                  <strong>Signed in with Google</strong>
                  <small>Email verified</small>
                </span>
              </div>
              <div className="mock-float f2">
                <span className="mock-float-icon">
                  <Camera size={16} />
                </span>
                <span>
                  <strong>Profile photo added</strong>
                  <small>Cropped and saved</small>
                </span>
              </div>
              <p className="mock-caption">Example site. Yours starts like this.</p>
            </div>
          </div>
        </section>

        <section className="methods" aria-labelledby="methods-title">
          <div className="container">
            <h2 id="methods-title" className="methods-title">
              Sign in the way you like
            </h2>
            <ul className="methods-grid">
              {METHODS.map(({ icon: Icon, title, text }) => (
                <li key={title}>
                  <span className="icon-tile">
                    <Icon size={20} />
                  </span>
                  <div>
                    <strong>{title}</strong>
                    <p>{text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <Section id="features" eyebrow="Features" title="Everything you need to get your page live" intro="Start simple and make it yours. The basics are done for you.">
          <ul className="feature-grid">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="feature">
                <span className="icon-tile">
                  <Icon size={20} />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="how" eyebrow="How it works" title="From sign-up to your own website in three steps">
          <ol className="steps">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="step-card">
                <span className="step-num">{i + 1}</span>
                <span className="icon-tile">
                  <Icon size={20} />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="security" tone="dark" eyebrow="Security" title="Your account is protected from the start" intro="Sign-in is where most attacks begin, so this is where the most care went.">
          <ul className="security-grid">
            {SECURITY.map((s) => (
              <li key={s.title}>
                <CircleCheck size={20} aria-hidden="true" />
                <div>
                  <strong>{s.title}</strong>
                  <p>{s.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="faq" eyebrow="FAQ" title="Questions, answered">
          <div className="faq">
            {FAQ.map((f) => (
              <details key={f.q}>
                <summary>
                  {f.q}
                  <ChevronDown size={18} aria-hidden="true" />
                </summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </Section>

        <section className="cta-band">
          <div className="container cta-inner">
            <h2>Ready to build your page?</h2>
            <p>It takes a couple of minutes, and you can change everything later.</p>
            <Link to={cta.to} className="btn btn-light btn-lg">
              {cta.label} <ArrowRight size={18} />
            </Link>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="container footer-grid">
          <div className="footer-brand">
            <span className="logo">
              <LogoMark size={28} />
              <span>
                Creators<span className="logo-dot">.app</span>
              </span>
            </span>
            <p>A personal website for every creator.</p>
          </div>
          <nav aria-label="Product">
            <strong>Product</strong>
            <a href="/#features">Features</a>
            <a href="/#how">How it works</a>
            <a href="/#security">Security</a>
          </nav>
          <nav aria-label="Account">
            <strong>Account</strong>
            <Link to="/signin">Sign in</Link>
            <Link to="/signin">Join as a Creator</Link>
            <a href="/#faq">FAQ</a>
          </nav>
          <nav aria-label="Legal">
            <strong>Legal</strong>
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms of Service</Link>
          </nav>
        </div>
        <div className="container footer-base">
          <span>
            © {new Date().getFullYear()} Creators.app. A demo project. <Link to="/privacy">Privacy</Link> · <Link to="/terms">Terms</Link>
          </span>
          <span>Mobile sign-in runs in demo mode. Sign in with Apple is not included.</span>
        </div>
      </footer>
    </div>
  );
}

/** The landing page, frozen behind the sign-in card. `inert` keeps keyboard focus inside the card. */
export function LandingBackdrop() {
  return (
    <div className="landing-frozen" inert>
      <LandingPage />
    </div>
  );
}

export default function Landing() {
  return <LandingPage />;
}
