import { CalendarDays, Mail, Play, ShoppingBag } from 'lucide-react';
import Avatar from './Avatar';

const LINKS = [
  { icon: Play, label: 'Latest video', sub: 'Watch now' },
  { icon: Mail, label: 'Newsletter', sub: 'Join the list' },
  { icon: ShoppingBag, label: 'Shop', sub: 'Digital products' },
  { icon: CalendarDays, label: 'Book a call', sub: '30 minutes' },
];

export interface CanvasProps {
  name: string;
  handle: string;
  avatarUrl?: string | null;
  accent: string;
  theme: 'light' | 'dark';
  layout: 'classic' | 'grid';
  bio?: string;
}

/** A creator's website as it will look. Used for the live preview, the dashboard and the landing page. */
export default function SiteCanvas({ name, handle, avatarUrl, accent, theme, layout, bio }: CanvasProps) {
  return (
    <div className={`canvas theme-${theme}`} style={{ ['--accent' as string]: accent }}>
      <div className="canvas-cover" />
      <div className="canvas-body">
        <Avatar className="canvas-avatar" src={avatarUrl} name={name} size={84} />
        <h3>{name}</h3>
        <p className="canvas-handle">@{handle}</p>
        <p className="canvas-bio">{bio ?? 'Your short bio will appear here.'}</p>
        <div className="canvas-cta">
          <span className="canvas-btn">Book a session</span>
          <span className="canvas-btn ghost">Follow</span>
        </div>
        <div className={`canvas-links layout-${layout}`}>
          {LINKS.map(({ icon: Icon, label, sub }) => (
            <div key={label} className="canvas-link">
              <span className="canvas-link-icon">
                <Icon size={16} />
              </span>
              <span className="canvas-link-text">
                <strong>{label}</strong>
                <small>{sub}</small>
              </span>
            </div>
          ))}
        </div>
        <p className="canvas-foot">Made with Creators.app</p>
      </div>
    </div>
  );
}
