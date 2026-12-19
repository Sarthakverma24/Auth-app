import { ChevronDown, LayoutDashboard, LogOut, Palette, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import Avatar from './Avatar';

/** The avatar button in the top bar, with a small menu for the signed-in person. */
export default function UserMenu() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) return null;
  const who = user.email ?? user.phoneHint ?? '';

  return (
    <div className="user-menu" ref={box}>
      <button
        type="button"
        className="user-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Avatar src={user.avatarUrl} name={user.name ?? user.email} size={32} />
        <span className="user-trigger-name">{user.name?.split(' ')[0] ?? 'Account'}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="menu-head">
            <strong>{user.name ?? 'Your account'}</strong>
            {who && <span>{who}</span>}
          </div>
          <Link role="menuitem" to="/dashboard" onClick={() => setOpen(false)}>
            <LayoutDashboard size={16} /> Dashboard
          </Link>
          <Link role="menuitem" to="/site" onClick={() => setOpen(false)}>
            <Palette size={16} /> Edit website
          </Link>
          <Link role="menuitem" to="/profile" onClick={() => setOpen(false)}>
            <UserRound size={16} /> Edit profile
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              setOpen(false);
              await signOut();
              navigate('/', { replace: true });
            }}
          >
            <LogOut size={16} /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}
