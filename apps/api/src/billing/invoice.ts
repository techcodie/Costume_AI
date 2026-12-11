/**
 * GST INVOICES — Update 5, Prompt 11 (D14, D38; Appendix F item 4).
 *
 * One invoice per Razorpay payment (`invoices_payment_once`), issued inside
 * the transaction that records the payment, numbered from the financial
 * year's series (`app.next_invoice_number`), with the parties and the place
 * of supply copied onto it. The PDF is generated once, kept as an `org_files`
 * document and mailed with the receipt; a later edit to the billing profile
 * or the company's details does not touch an invoice already issued.
 *
 * An invoice refuses to issue until the company's legal name, GSTIN, state
 * and address are set (Appendix F). Checkout refuses first, for the same
 * reason, so a payment cannot normally arrive before them; if one does, the
 * webhook fails, Razorpay delivers it again later, and it issues then.
 *
 * The PDF is a printed sheet: the company at the head, "Tax invoice", the
 * facts in a list, one line, the tax and the total. pdfkit's built-in
 * Helvetica cannot draw "₹", so the sheet writes amounts in INR.
 */
import { createHash } from 'node:crypto';

import PDFDocument from 'pdfkit';

import type { OrgTx } from '../org-context.js';
import { enqueueMail } from '../mail/outbox.js';
import { storageKeyFor, type Storage } from '../storage.js';
import { GST_STATES, GSTIN, financialYear, rupees, splitCharge, type GstSplit } from './gst.js';
import type { PaidPlan } from './plans.js';

export interface CompanyDetails { legalName: string; gstin: string; state: string; address: string }

export const COMPANY_KEYS = ['company.legalName', 'company.gstin', 'company.state', 'company.address'] as const;

/** The company's details, or the names of the ones not set yet. */
export async function readCompany(tx: OrgTx): Promise<{ ok: true; value: CompanyDetails } | { ok: false; missing: string[] }> {
  const rows = await tx<{ key: string; value: unknown }[]>`select key, value from platform_settings where key like 'company.%'`;
  const text = (key: string): string | null => {
    const v = rows.find((r) => r.key === key)?.value;
    return typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
  };
  const legalName = text('company.legalName');
  const gstin = text('company.gstin');
  const state = text('company.state');
  const address = text('company.address');
  const missing = [
    legalName === null ? 'legal name' : null,
    gstin === null || !GSTIN.test(gstin) ? 'GSTIN' : null,
    state === null || GST_STATES[state] === undefined ? 'state' : null,
    address === null ? 'address' : null,
  ].filter((m): m is string => m !== null);
  if (missing.length > 0 || legalName === null || gstin === null || state === null || address === null) return { ok: false, missing };
  return { ok: true, value: { legalName, gstin, state, address } };
}

export interface BillingProfile {
  legalName: string;
  gstin: string | null;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  pin: string;
}

export async function readBillingProfile(tx: OrgTx): Promise<BillingProfile | null> {
  const [row] = await tx<{ legal_name: string; gstin: string | null; address_line1: string; address_line2: string | null; city: string; state: string; pin: string }[]>`
    select legal_name, gstin, address_line1, address_line2, city, state, pin from billing_profiles`;
  if (row === undefined) return null;
  return { legalName: row.legal_name, gstin: row.gstin, addressLine1: row.address_line1, addressLine2: row.address_line2, city: row.city, state: row.state, pin: row.pin };
}

export class InvoiceCannotIssue extends Error {
  constructor(message: string) { super(message); this.name = 'InvoiceCannotIssue'; }
}

const day = (d: Date): string => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const inr = (minor: number): string => (minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const stateWords = (code: string): string => `${GST_STATES[code] ?? 'Unknown state'} (${code})`;

/**
 * What an invoice is for: a plan, by its key and the name it had when paid for; or an item (0192) — an
 * add-on for a period, or credits, which have none and print the day they were supplied instead.
 */
export type InvoiceSubject =
  | { kind: 'plan'; plan: PaidPlan; name: string }
  | { kind: 'item'; item: string; periodic: boolean };

/** The words on the invoice's one line, and in the receipt. */
export function subjectWords(subject: InvoiceSubject): string {
  return subject.kind === 'plan' ? `Costume AI ${subject.name} plan` : `Costume AI ${subject.item}`;
}

export interface InvoiceFacts {
  number: string;
  issuedAt: Date;
  subject: InvoiceSubject;
  periodStart: Date;
  periodEnd: Date;
  split: GstSplit;
  billTo: BillingProfile;
  company: CompanyDetails;
}

/** The invoice as a printed sheet, in PDF. */
export async function invoicePdf(facts: InvoiceFacts): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: `Tax invoice ${facts.number}`, Author: facts.company.legalName } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const ink = '#14233b';
  const muted = '#5b6475';
  const left = 56;
  const right = 539;

  doc.fillColor(ink).font('Helvetica-Bold').fontSize(16).text(facts.company.legalName, left, 56, { width: 300 });
  doc.font('Helvetica').fontSize(9).fillColor(muted)
    .text(facts.company.address, { width: 300 })
    .text(`GSTIN ${facts.company.gstin} · ${stateWords(facts.company.state)}`, { width: 300 });
  doc.font('Helvetica-Bold').fontSize(20).fillColor(ink).text('Tax invoice', 340, 56, { width: right - 340, align: 'right' });

  let y = 150;
  doc.moveTo(left, y).lineTo(right, y).lineWidth(1.5).strokeColor(ink).stroke();
  y += 14;
  const fact = (label: string, value: string, x: number, at: number): void => {
    doc.font('Helvetica').fontSize(8).fillColor(muted).text(label.toUpperCase(), x, at, { width: 230 });
    doc.font('Helvetica-Bold').fontSize(10).fillColor(ink).text(value, x, at + 11, { width: 230 });
  };
  fact('Invoice number', facts.number, left, y);
  fact('Date', day(facts.issuedAt), 310, y);
  y += 36;
  fact('Place of supply', stateWords(facts.billTo.state), left, y);
  const periodic = facts.subject.kind === 'plan' || facts.subject.periodic;
  if (periodic) fact('Billing period', `${day(facts.periodStart)} – ${day(facts.periodEnd)}`, 310, y);
  else fact('Supplied on', day(facts.periodStart), 310, y);
  y += 46;

  doc.font('Helvetica').fontSize(8).fillColor(muted).text('BILL TO', left, y);
  y += 12;
  const lines = [
    facts.billTo.legalName,
    facts.billTo.gstin === null ? null : `GSTIN ${facts.billTo.gstin}`,
    facts.billTo.addressLine1,
    facts.billTo.addressLine2,
    `${facts.billTo.city}, ${GST_STATES[facts.billTo.state] ?? ''} ${facts.billTo.pin}`,
  ].filter((l): l is string => l !== null);
  doc.font('Helvetica-Bold').fontSize(10).fillColor(ink).text(lines[0] ?? '', left, y, { width: 300 });
  doc.font('Helvetica').fontSize(10).text(lines.slice(1).join('\n'), { width: 300 });
  y = Math.max(y + 70, doc.y + 18);

  doc.moveTo(left, y).lineTo(right, y).lineWidth(0.75).strokeColor(muted).stroke();
  y += 8;
  doc.font('Helvetica').fontSize(8).fillColor(muted).text('DESCRIPTION', left, y).text('AMOUNT (INR)', 400, y, { width: right - 400, align: 'right' });
  y += 16;
  doc.font('Helvetica').fontSize(10).fillColor(ink)
    .text(periodic ? `${subjectWords(facts.subject)}, ${day(facts.periodStart)} – ${day(facts.periodEnd)}` : subjectWords(facts.subject), left, y, { width: 330 })
    .text(inr(facts.split.subtotalMinor), 400, y, { width: right - 400, align: 'right' });
  y += 28;
  doc.moveTo(left, y).lineTo(right, y).lineWidth(0.75).strokeColor(muted).stroke();
  y += 10;
  const row = (label: string, minor: number, bold = false): void => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 11 : 10).fillColor(ink)
      .text(label, 300, y, { width: 100 }).text(inr(minor), 400, y, { width: right - 400, align: 'right' });
    y += bold ? 20 : 16;
  };
  row('Taxable value', facts.split.subtotalMinor);
  // The place of supply decides the kind of tax (0128 invoices_gst_follows_place).
  if (facts.billTo.state !== facts.company.state) {
    row('IGST 18%', facts.split.igstMinor);
  } else {
    row('CGST 9%', facts.split.cgstMinor);
    row('SGST 9%', facts.split.sgstMinor);
  }
  y += 4;
  doc.moveTo(300, y).lineTo(right, y).lineWidth(1.5).strokeColor(ink).stroke();
  y += 8;
  row('Total', facts.split.totalMinor, true);

  doc.font('Helvetica').fontSize(8).fillColor(muted)
    .text(`Amounts in Indian rupees (INR). Paid through Razorpay. ${facts.company.legalName} · GSTIN ${facts.company.gstin}.`, left, 760, { width: right - left, align: 'center' });
  doc.end();
  return done;
}

export interface IssueInput {
  subject: InvoiceSubject;
  periodStart: Date;
  periodEnd: Date;
  /** What Razorpay charged, in paise, GST included. */
  chargedMinor: number;
  paymentId: string;
}

/**
 * The invoice for one payment: issued now, or the one already issued for it.
 * Throws InvoiceCannotIssue when the company's details or the organisation's
 * billing profile are missing.
 */
export async function issueInvoice(tx: OrgTx, storage: Storage, who: { orgId: string; userId: string }, input: IssueInput, now: Date = new Date()): Promise<{ id: string; number: string; issued: boolean; totalMinor: number; fileId: string }> {
  const [existing] = await tx<{ id: string; number: string; total_minor: string; pdf_file_id: string | null }[]>`
    select id, number, total_minor::text, pdf_file_id from invoices where razorpay_payment_id = ${input.paymentId}`;
  if (existing !== undefined && existing.pdf_file_id !== null) {
    return { id: existing.id, number: existing.number, issued: false, totalMinor: Number(existing.total_minor), fileId: existing.pdf_file_id };
  }
  const company = await readCompany(tx);
  if (!company.ok) throw new InvoiceCannotIssue(`The company's ${company.missing.join(', ')} ${company.missing.length === 1 ? 'is' : 'are'} not set, so no invoice can be issued yet.`);
  const billTo = await readBillingProfile(tx);
  if (billTo === null) throw new InvoiceCannotIssue('This organisation has no billing profile, so no invoice can be issued yet.');
  const split = splitCharge(input.chargedMinor, billTo.state === company.value.state);
  const [numbered] = await tx<{ number: string }[]>`select app.next_invoice_number(${financialYear(now)}) as number`;
  if (numbered === undefined) throw new Error('impossible: app.next_invoice_number returned no row');
  const facts: InvoiceFacts = { number: numbered.number, issuedAt: now, subject: input.subject, periodStart: input.periodStart, periodEnd: input.periodEnd, split, billTo, company: company.value };
  const pdf = await invoicePdf(facts);
  const sha = createHash('sha256').update(pdf).digest('hex');
  const key = storageKeyFor(who.orgId, 'org', sha);
  await storage.put(key, pdf, 'application/pdf');
  const name = `invoice-${numbered.number.replace(/\//g, '-')}.pdf`;
  const [file] = await tx<{ id: string }[]>`
    insert into org_files (org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${who.orgId}, null, 'document', ${key}, ${sha}, ${pdf.length}, 'application/pdf', ${name}, ${who.userId})
    returning id`;
  if (file === undefined) throw new Error('org_files insert returned no row');
  const [invoice] = await tx<{ id: string }[]>`
    insert into invoices (org_id, number, plan, item, period_start, period_end, subtotal_minor, cgst_minor, sgst_minor, igst_minor, total_minor,
                          bill_to_name, bill_to_gstin, place_of_supply, supplier_name, supplier_gstin, supplier_state,
                          razorpay_payment_id, pdf_file_id, issued_at)
    values (${who.orgId}, ${numbered.number},
            ${input.subject.kind === 'plan' ? input.subject.plan : null}, ${input.subject.kind === 'item' ? input.subject.item : null}, ${input.periodStart}, ${input.periodEnd},
            ${split.subtotalMinor}, ${split.cgstMinor}, ${split.sgstMinor}, ${split.igstMinor}, ${split.totalMinor},
            ${billTo.legalName}, ${billTo.gstin}, ${billTo.state}, ${company.value.legalName}, ${company.value.gstin}, ${company.value.state},
            ${input.paymentId}, ${file.id}, ${now})
    returning id`;
  if (invoice === undefined) throw new Error('invoices insert returned no row');
  return { id: invoice.id, number: numbered.number, issued: true, totalMinor: split.totalMinor, fileId: file.id };
}

/** The receipt, with the invoice attached, to the organisation's owner. */
export async function mailReceipt(tx: OrgTx, who: { orgId: string; userId: string }, to: string, invoice: { number: string; totalMinor: number; fileId: string }, subject: InvoiceSubject): Promise<string> {
  return enqueueMail(tx, who, {
    to,
    subject: `Your Costume AI receipt — ${invoice.number}`,
    text: [
      `Thank you. We received ${rupees(invoice.totalMinor)} for ${subjectWords(subject)}.`,
      '',
      `Your tax invoice, ${invoice.number}, is attached. It is also kept in Costume AI under Account › Billing.`,
    ].join('\n'),
    kind: 'receipt',
    attachments: [{ fileId: invoice.fileId, filename: `invoice-${invoice.number.replace(/\//g, '-')}.pdf` }],
  });
}
