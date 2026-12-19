import { Check } from 'lucide-react';

const STEPS = ['Account', 'Profile', 'Website'];

/** "Where am I?" for the three sign-up steps. `current` is 0-based; earlier steps show a tick. */
export default function Stepper({ current }: { current: 1 | 2 }) {
  return (
    <ol className="stepper" aria-label="Sign-up progress">
      {STEPS.map((label, i) => {
        const state = i < current ? 'done' : i === current ? 'now' : 'next';
        return (
          <li key={label} className={`step ${state}`} aria-current={state === 'now' ? 'step' : undefined}>
            <span className="step-dot">{state === 'done' ? <Check size={14} strokeWidth={3} /> : i + 1}</span>
            <span className="step-label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
