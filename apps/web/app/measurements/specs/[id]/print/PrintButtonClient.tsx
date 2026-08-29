'use client';

/** The only interactive piece of the printable route — everything else is a
 * plain server-rendered document, so `window.print()` (Cmd/Ctrl+P, or the
 * browser's own "Save as PDF") is the entire export path with no library. */
export function PrintButtonClient(): React.ReactElement {
  return (
    <div className="print-sheet__toolbar no-print">
      <button type="button" className="button" data-testid="print-now" onClick={() => window.print()}>
        Print / Save as PDF
      </button>
    </div>
  );
}
