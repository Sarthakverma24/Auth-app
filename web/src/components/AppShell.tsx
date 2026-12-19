import type { ReactNode } from 'react';
import SiteHeader from './SiteHeader';

/** Page frame for everything after sign-in: top bar plus a centred content column. */
export default function AppShell({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  return (
    <div className="shell">
      <SiteHeader variant="app" />
      <main className={narrow ? 'shell-main narrow' : 'shell-main'}>{children}</main>
    </div>
  );
}
