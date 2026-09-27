'use client';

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
  { backHref, backLabel = 'Back to the fitting workspace' }: { backHref?: string; backLabel?: string } = {},
): React.ReactElement {
  return (
    <div className="print-sheet__toolbar no-print">
      <button type="button" className="button" data-testid="print-now" onClick={() => window.print()}>
        Print / Save as PDF
      </button>
      {backHref !== undefined ? (
        <Link className="button button--ghost" data-testid="print-back" href={backHref}>
          {backLabel}
        </Link>
      ) : null}
    </div>
  );
}
