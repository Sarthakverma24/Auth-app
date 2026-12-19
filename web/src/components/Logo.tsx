import { Link } from 'react-router-dom';

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="logo-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7457ff" />
          <stop offset="1" stopColor="#3a21c9" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#logo-grad)" />
      <path d="M20.95 11.05A7 7 0 1 0 20.95 20.95" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <circle cx="23" cy="16" r="2.2" fill="#fff" />
    </svg>
  );
}

export default function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link className="logo" to={to} aria-label="Creators.app home">
      <LogoMark />
      <span>
        Creators<span className="logo-dot">.app</span>
      </span>
    </Link>
  );
}
