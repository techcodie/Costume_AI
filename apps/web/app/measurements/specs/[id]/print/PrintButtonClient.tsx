'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';

/** The only interactive piece of the printable route — everything else is a
 * plain server-rendered document, so `window.print()` (Cmd/Ctrl+P, or the
 * browser's own "Save as PDF") is the entire export path with no library.
 *
 * And, where the caller gives one, the way back: the measurement sheet is
 * printed FROM the fitting workspace, where the measurements and the body they
 * drive are edited, and a number that looks wrong on paper is corrected there
 * — not here. On screen only. OPTIONAL, because the breakdown's print routes
 * render this button too and have no fitting workspace to go back to; they
 * are unchanged by it. */
export function PrintButtonClient(
  {
    backHref,
    backLabel = 'Back to the fitting workspace',
    pendingSelector,
  }: { backHref?: string; backLabel?: string; pendingSelector?: string } = {},
): React.ReactElement {
  const [waiting, setWaiting] = useState(false);

  /**
   * PRINT ONLY ONCE THE PAGE HAS FINISHED DRAWING ITSELF.
   *
   * A browser waits for `<img>` before printing. It does NOT wait for a
   * `<canvas>` — nothing tells it one is still being painted — so a sheet whose
   * design is rendered client-side prints an EMPTY FRAME if somebody hits the
   * button while it is still working. On a page whose entire purpose is being
   * printed and handed over, that is the worst possible moment to be blank, and
   * it is invisible on screen because by the time you look the picture is there.
   *
   * OPTIONAL, and off unless a caller names something to wait for: the
   * breakdown routes and the measurement sheet are plain server-rendered
   * documents with nothing asynchronous on them, and they are unchanged.
   */
  const print = useCallback(() => {
    if (pendingSelector === undefined) { window.print(); return; }
    if (document.querySelector(pendingSelector) === null) { window.print(); return; }

    setWaiting(true);
    const started = Date.now();
    const tick = window.setInterval(() => {
      /* A ceiling, because a frame that never settles must not take the print
         with it — a sheet missing one picture still beats no sheet at all. */
      const settled = document.querySelector(pendingSelector) === null;
      if (!settled && Date.now() - started < 15_000) return;
      window.clearInterval(tick);
      setWaiting(false);
      window.print();
    }, 100);
  }, [pendingSelector]);

  return (
    <div className="print-sheet__toolbar no-print">
      <button
        type="button"
        className="button"
        data-testid="print-now"
        data-waiting={waiting ? 'true' : 'false'}
        disabled={waiting}
        onClick={print}
      >
        {waiting ? 'Preparing the design…' : 'Print / Save as PDF'}
      </button>
      {backHref !== undefined ? (
        <Link className="button button--ghost" data-testid="print-back" href={backHref}>
          {backLabel}
        </Link>
      ) : null}
    </div>
  );
}
