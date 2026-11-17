/**
 * BILLING'S PREVIEW PARTS (preview36 layer 26): bills kept from paper, and
 * bank statements — kept in this browser, under the organisation, until their
 * tables exist (`lib/preview-store.ts`).
 *
 * A paper bill is a picture or PDF of a bill someone received or issued, with
 * what is on it and what it is for. It is not a purchase bill: those are
 * recorded on a production's budget, where they count. So a paper bill says
 * where to record it, and never adds itself to a total.
 *
 * Tags are by identity: a production by id, a scene by its breakdown key, a
 * character by id. No React here.
 */

export const BILLING_COLLECTIONS = { paper: 'paper-bills', statements: 'bank-statements' } as const;

/** preview36's expense categories (`renderBilling`'s Expense form). */
export const BILL_CATEGORIES = ['Fabric', 'Trims', 'Tailoring', 'Transport', 'Food', 'Rentals', 'Dry-clean', 'Other'] as const;
/** How it was paid: the voucher's modes and the expense form's "Company account". */
export const PAY_MODES = ['Cash', 'UPI', 'Card', 'Bank transfer', 'Company account'] as const;

export interface KeptFile { fileId: string; fileName: string; fileType: string }

export interface PaperBill extends KeptFile {
  id: string;
  /** A bill received (purchase) or one this studio issued (sales). */
  kind: 'purchase' | 'sales';
  party: string;
  /** The bill's number as printed on it. */
  reference: string;
  /** YYYY-MM-DD, or ''. */
  date: string;
  /** Rupees as typed, or ''. */
  amount: string;
  category: string;
  payMode: string;
  paidBy: string;
  note: string;
  projectId: string;
  sceneKey: string;
  characterId: string;
  addedAt: string;
}

export interface BankStatement extends KeptFile {
  id: string;
  bank: string;
  /** The account's last four digits only: the full number is never asked for. */
  last4: string;
  from: string;
  to: string;
  addedAt: string;
}

/** Only an image or a PDF is previewed in place; anything else is named, not drawn. */
export function previewKind(fileType: string): 'image' | 'pdf' | 'none' {
  if (fileType.startsWith('image/')) return 'image';
  if (fileType === 'application/pdf') return 'pdf';
  return 'none';
}
