/**
 * The two controls above a printed voucher: back to the budget, and print.
 * Hidden on paper (`no-print`), so the sheet carries only the voucher.
 */
'use client';

export function VoucherActions({ back }: { back: string }): React.ReactElement {
  return (
    <div className="budget-voucher-actions no-print">
      <a className="link link--back" href={back}>← Back to the budget</a>
      <button type="button" className="button" onClick={() => window.print()} data-testid="voucher-print">
        Print voucher
      </button>
    </div>
  );
}
