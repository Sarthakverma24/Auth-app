import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import Logo from './Logo';
import UserMenu from './UserMenu';

const NAV = [
  { href: '/#features', label: 'Features' },
  { href: '/#how', label: 'How it works' },
  { href: '/#security', label: 'Security' },
  { href: '/#faq', label: 'FAQ' },
];

/** The top bar. `marketing` has the page links; `app` is the slimmer bar used after sign-in. */
export default function SiteHeader({ variant }: { variant: 'marketing' | 'app' }) {
  const { user } = useAuth();
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Logo to={variant === 'app' ? '/dashboard' : '/'} />
        {variant === 'marketing' && (
          <nav className="site-nav" aria-label="Main">
            {NAV.map((n) => (
              <a key={n.href} href={n.href}>
                {n.label}
              </a>
            ))}
          </nav>
        )}
        <div className="site-actions">
          {user ? (
            variant === 'marketing' ? (
              <Link to="/dashboard" className="btn btn-dark btn-sm">
                Open dashboard
              </Link>
            ) : (
              <UserMenu />
            )
          ) : (
            <>
              <Link to="/signin" className="nav-link">
                Sign in
              </Link>
              <Link to="/signin" className="btn btn-dark btn-sm">
                Join as a Creator
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
