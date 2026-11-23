/**
 * Billing's create forms (preview36 completion, 0134): the words for who an
 * order is for. A plain module, so a printed page on the server and a form in
 * the browser read the same function. No React here.
 */

/** Where each Billing tab's own "＋ New …" toggle renders: up in the page's head, as preview36 places it (components/HeadSlot.tsx). */
export const BILLING_ACTION_SLOT = 'billing-action';

/** The design's "Issued to" kinds; a category the studio names is shown as its own name. */
export const ISSUED_TO_LABEL: Record<string, string> = { tailor: 'Tailor', freelancer: 'Freelancer', vendor: 'Vendor' };

export interface OrderPartyFields {
  vendorName: string | null;
  partyName?: string | null;
  issuedTo?: string | null;
  issuedCategory?: string | null;
}

/** Who an order is for, in words: the workshop, or the named party and what it was issued to. */
export function orderParty(o: OrderPartyFields): { name: string; kind: string | null } {
  const kind = o.issuedTo === undefined || o.issuedTo === null ? null
    : o.issuedTo === 'category' ? o.issuedCategory ?? null : ISSUED_TO_LABEL[o.issuedTo] ?? o.issuedTo;
  return { name: o.vendorName ?? o.partyName ?? 'Nobody named', kind };
}
