import { ArrowLeft } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CONTACT_EMAIL, POLICY_UPDATED } from '../legal';
import { LogoMark } from './Logo';
import SiteHeader from './SiteHeader';

export interface LegalSection {
  id: string;
  title: string;
  body: ReactNode;
}

/** The email link, or (in development only) a reminder to set it. In production with no address it renders nothing. */
export function ContactLink() {
  if (CONTACT_EMAIL) return <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;
  return import.meta.env.DEV ? <mark>[set VITE_CONTACT_EMAIL in .env]</mark> : null;
}

/** Page frame for long legal text: a sticky contents list on wide screens and numbered sections. */
export default function LegalLayout({
  title,
  intro,
  sections,
}: {
  title: string;
  intro: ReactNode;
  sections: LegalSection[];
}) {
  useEffect(() => {
    const before = document.title;
    document.title = `${title} | Creators.app`;
    window.scrollTo(0, 0);
    return () => {
      document.title = before;
    };
  }, [title]);

  return (
    <div className="legal-page">
      <SiteHeader variant="marketing" />
      <main className="container legal">
        <Link to="/" className="legal-back">
          <ArrowLeft size={16} /> Back to home
        </Link>
        <header className="legal-head">
          <h1>{title}</h1>
          <p className="muted">Last updated {POLICY_UPDATED}</p>
          <p className="lede">{intro}</p>
        </header>

        <div className="legal-grid">
          <nav className="legal-toc" aria-label="On this page">
            <strong>On this page</strong>
            <ol>
              {sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`}>{s.title}</a>
                </li>
              ))}
            </ol>
          </nav>

          <article className="legal-body">
            {sections.map((s, i) => (
              <section key={s.id} id={s.id}>
                <h2>
                  <span>{i + 1}.</span> {s.title}
                </h2>
                {s.body}
              </section>
            ))}
          </article>
        </div>
      </main>

      <footer className="footer">
        <div className="container footer-base legal-foot">
          <span className="logo">
            <LogoMark size={22} />
            <span>
              Creators<span className="logo-dot">.app</span>
            </span>
          </span>
          <span className="legal-links">
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms of Service</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
