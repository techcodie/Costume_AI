'use client';

/** The browser's own print dialog, where saving to a PDF is one of the destinations. */
export function PrintSheetButton(): React.ReactElement {
  return <button type="button" className="pc-btn pc-pri cs-noprint" onClick={() => window.print()} data-testid="call-sheet-print-button">Save as PDF / Print</button>;
}
