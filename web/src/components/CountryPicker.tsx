import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { COUNTRIES, type Country } from '../countries';

/** Flags are SVG images (Windows does not draw flag emoji), served from our own site. */
export const Flag = ({ iso }: { iso: string }) => <span className={`fi fi-${iso} flag`} aria-hidden="true" />;

export default function CountryPicker({ value, onChange }: { value: Country; onChange: (c: Country) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  const q = query.trim().toLowerCase().replace(/^\+/, '');
  const shown = q ? COUNTRIES.filter((c) => c.name.toLowerCase().includes(q) || c.dial.startsWith(q) || c.iso === q) : COUNTRIES;

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function pick(c: Country) {
    onChange(c);
    setOpen(false);
    setQuery('');
  }

  return (
    <div className="country" ref={root}>
      <button
        type="button"
        className="country-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`Country: ${value.name}, +${value.dial}. Change`}
        onClick={() => {
          setOpen((o) => !o);
          setActive(Math.max(0, COUNTRIES.indexOf(value)));
        }}
      >
        <Flag iso={value.iso} />
        <span>+{value.dial}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="country-pop">
          <input
            className="input country-search"
            autoFocus
            placeholder="Search country or code"
            aria-label="Search countries"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, shown.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const c = shown[active];
                if (c) pick(c);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setOpen(false);
              }
            }}
          />
          <ul id={id} role="listbox" ref={list} className="country-list">
            {shown.map((c, i) => (
              <li
                key={c.iso}
                role="option"
                aria-selected={c.iso === value.iso}
                className={i === active ? 'on' : ''}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(c)}
              >
                <Flag iso={c.iso} />
                <span className="country-name">{c.name}</span>
                <span className="muted">+{c.dial}</span>
              </li>
            ))}
            {!shown.length && <li className="muted country-none">No match</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
