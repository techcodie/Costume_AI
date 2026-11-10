/**
 * A DESTRUCTIVE ACTION THAT ASKS FIRST, AND SAYS WHAT WILL BE LOST.
 *
 * Six deletes ran on one click: a costume, a moodboard image, an annotation,
 * a production house, a tailor assignment, a garment state. Each now asks, in
 * the page, naming what goes — "the costume and its garment choices", not
 * "are you sure?". Inline rather than a browser `confirm()`: a native dialog
 * blocks the whole page and cannot say anything specific in the product's own
 * words. The first button keeps its test id; the confirming one is
 * `<testid>-confirm`. Escape or "Keep it" backs out with nothing changed.
 */
'use client';

import { useEffect, useRef, useState } from 'react';

export function ConfirmAction({
  label, confirmLabel, consequence, onConfirm, testid, className = 'button button--danger button--small', disabled = false,
}: {
  /** The button's visible label, which is also its accessible name. */
  label: React.ReactNode;
  /** The confirming button: a verb, e.g. "Delete costume". */
  confirmLabel: string;
  /** What will be lost, in one plain sentence. */
  consequence: string;
  onConfirm: () => void;
  testid: string;
  className?: string;
  disabled?: boolean;
}): React.ReactElement {
  const [asking, setAsking] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { if (asking) confirmRef.current?.focus(); }, [asking]);

  if (!asking) {
    return (
      <button
        ref={triggerRef}
        type="button"
        className={className}
        data-testid={testid}
        disabled={disabled}
        onClick={(e) => { e.stopPropagation(); setAsking(true); }}
      >
        {label}
      </button>
    );
  }

  const back = (): void => { setAsking(false); requestAnimationFrame(() => triggerRef.current?.focus()); };

  return (
    <span
      className="confirm"
      role="group"
      aria-label={confirmLabel}
      data-testid={`${testid}-asking`}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); back(); } }}
      onClick={(e) => e.stopPropagation()}
    >
      <span className="confirm__text">{consequence}</span>
      <button
        ref={confirmRef}
        type="button"
        className="button button--danger button--small"
        data-testid={`${testid}-confirm`}
        disabled={disabled}
        onClick={() => { setAsking(false); onConfirm(); }}
      >
        {confirmLabel}
      </button>
      <button type="button" className="button button--ghost button--small" onClick={back}>
        Keep it
      </button>
    </span>
  );
}
