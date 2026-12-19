import { UserRound } from 'lucide-react';

function initials(name?: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  // Array.from keeps emoji and non-Latin letters whole, unlike indexing the string.
  const letter = (word: string | undefined) => Array.from(word ?? '')[0] ?? '';
  const last = parts.length > 1 ? letter(parts[parts.length - 1]) : '';
  return (letter(parts[0]) + last).toUpperCase();
}

/** A round profile picture, or the person's initials when they have not added one yet. */
export default function Avatar({
  src,
  name,
  size = 40,
  className = '',
}: {
  src?: string | null;
  name?: string | null;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) };
  if (src) return <img className={`avatar ${className}`} style={style} src={src} alt="" />;
  return (
    <span className={`avatar avatar-fallback ${className}`} style={style} aria-hidden="true">
      {initials(name) || <UserRound size={Math.round(size * 0.5)} />}
    </span>
  );
}
