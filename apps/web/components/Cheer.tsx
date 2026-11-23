'use client';

/**
 * A SHORT CELEBRATION (the look, more cinematic and calmer — 23 November
 * 2026): when a look is approved, a burst of gold, ochre and navy bits rises
 * from its status pill for under a second and is gone.
 *
 * Decoration only, and said so: it is hidden from screen readers (the pill's
 * own word, "Approved", and the round's line already say what happened), it
 * moves by `transform` and `opacity` alone, and under reduced motion it is not
 * drawn at all (app/look.css, `cheer`). It removes itself when its own
 * animation ends.
 */
import type { CSSProperties, ReactElement } from 'react';

const BITS = 14;

export function Cheer({ onDone }: { onDone: () => void }): ReactElement {
  return (
    <span
      className="cheer"
      aria-hidden="true"
      data-testid="cheer"
      onAnimationEnd={(e) => { if (e.target === e.currentTarget) onDone(); }}
    >
      {Array.from({ length: BITS }, (_, i) => (
        <span key={i} className="cheer__bit" style={{ '--a': `${(360 / BITS) * i}deg`, '--k': i % 3 } as CSSProperties} />
      ))}
    </span>
  );
}
