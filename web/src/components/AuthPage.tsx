import type { ReactNode } from 'react';
import Logo from './Logo';

/** A centred card on a calm background, for stand-alone pages such as "choose a new password". */
export default function AuthPage({ children }: { children: ReactNode }) {
  return (
    <div className="auth-page">
      <header className="auth-top">
        <Logo />
      </header>
      <main className="auth-main">
        <section className="card">{children}</section>
      </main>
    </div>
  );
}
