'use client';

/** The report's "Save as PDF": the browser's own print dialog, where saving to a PDF is one of the destinations. */
export function PrintButton(): React.ReactElement {
  return <button type="button" className="hb-btn hb-p" onClick={() => window.print()} data-testid="hb-report-print">Save as PDF / Print</button>;
}
