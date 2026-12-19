import { useRef } from 'react';

const LENGTH = 6;

/** Six single-digit boxes that behave like one field: typing, backspace and paste all work. */
export default function OtpInput({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  // Always the newest value, even when keystrokes arrive faster than React re-renders.
  const latest = useRef(value);
  latest.current = value;

  const set = (next: string) => {
    latest.current = next;
    onChange(next);
  };
  const focus = (i: number) => boxes.current[Math.max(0, Math.min(LENGTH - 1, i))]?.focus();

  return (
    <div className="otp" role="group" aria-label="6-digit verification code">
      {Array.from({ length: LENGTH }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el;
          }}
          className="otp-box"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${i + 1}`}
          disabled={disabled}
          value={value[i] ?? ''}
          autoFocus={i === 0}
          onChange={(e) => {
            const entered = e.target.value.replace(/\D/g, '');
            if (!entered) return;
            // Autofill (SMS or email code suggestions) puts the whole code into one box: spread it out.
            if (entered.length > 2) {
              set(entered.slice(0, LENGTH));
              focus(entered.length);
              return;
            }
            const digit = entered.slice(-1); // one typed digit, possibly next to the one it replaces
            const cur = latest.current;
            set((cur.slice(0, i) + digit + cur.slice(i + 1)).slice(0, LENGTH));
            focus(i + 1);
          }}
          onKeyDown={(e) => {
            const cur = latest.current;
            if (e.key === 'Backspace') {
              e.preventDefault();
              if (cur[i]) set(cur.slice(0, i) + cur.slice(i + 1));
              else {
                set(cur.slice(0, Math.max(0, i - 1)) + cur.slice(i));
                focus(i - 1);
              }
            } else if (e.key === 'ArrowLeft') focus(i - 1);
            else if (e.key === 'ArrowRight') focus(i + 1);
          }}
          onPaste={(e) => {
            e.preventDefault();
            const digits = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, LENGTH);
            if (!digits) return;
            set(digits);
            focus(digits.length);
          }}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  );
}
