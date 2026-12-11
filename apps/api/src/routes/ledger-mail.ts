/**
 * E-MAILING A BILLING DOCUMENT (sir's Billing app, "Save & send"), AND A PAYMENT RECORDED BY HAND (below).
 *
 *   POST /v1/ledger/documents/:id/email
 *
 * Until this, "Save & send" read "Save & mark sent" because nothing was mailed. The document now goes to
 * the party's e-mail as it is saved: every line, the totals the server computes (the same `readDocuments`
 * the printed copy reads), the due date, where to pay and the studio's notes and terms, with the sender
 * as the reply-to. A document is marked sent when its mail is queued, in the same transaction, so a
 * document says "sent" if and only if a mail for it exists. The answer carries the outbox's own label,
 * so the screen says "Queued", never "Sent", until the mail server has taken it.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { enqueueMail, mailLabel } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';
import { readDocuments, readSeller, refuseViewer } from './ledger.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function amount(minor: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: minor % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toFixed(2)}`;
  }
}

export function registerLedgerMail(app: FastifyInstance, orgRoute: OrgRouteWrapper, mailConfigured: boolean): void {
  app.post('/v1/ledger/documents/:id/email', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'document id must be a uuid' });
    const refused = refuseViewer(membership, reply);
    if (refused !== null) return refused;
    const [{ today } = { today: '' }] = await tx<{ today: string }[]>`select current_date::text as today`;
    const [doc] = await readDocuments(tx, today, 'where d.id = $1::uuid', [id]);
    if (doc === undefined) return reply.code(404).send({ error: 'document not found' });
    const to = doc.partyEmail?.trim() ?? '';
    if (to === '' || !EMAIL.test(to)) {
      return reply.code(400).send({ error: `This ${doc.typeName.toLowerCase()} has no e-mail for the party. Add their e-mail in the party details, save, and send again.` });
    }
    if (doc.lines.length === 0) return reply.code(400).send({ error: `This ${doc.typeName.toLowerCase()} has no lines yet, so there is nothing to send.` });
    const seller = await readSeller(tx, membership.orgId);
    const [me] = await tx<{ email: string }[]>`select email from users where id = ${membership.userId}::uuid`;
    const c = doc.currency;
    const t = doc.totals;
    const lines = doc.lines.map((l) => {
      const what = [l.name, l.description].filter((x): x is string => x !== null && x.trim() !== '').join(' — ') || 'Item';
      return `${what}: ${l.quantity}${l.unit === null ? '' : ` ${l.unit}`} × ${amount(l.rateMinor, c)}${l.discountPct > 0 ? ` less ${l.discountPct}%` : ''} = ${amount(l.amountMinor, c)}`;
    });
    const sums = [
      `Subtotal: ${amount(t.subMinor, c)}`,
      ...(t.taxMinor > 0 ? [`Tax: ${amount(t.taxMinor, c)}`] : []),
      ...(t.shipMinor > 0 ? [`${doc.shipLabel ?? 'Shipping'}: ${amount(t.shipMinor, c)}`] : []),
      ...(t.flatMinor !== 0 ? [`Discount: ${amount(Math.abs(t.flatMinor), c)}`] : []),
      ...(t.roundMinor !== 0 ? [`Rounding: ${amount(t.roundMinor, c)}`] : []),
      `Total: ${amount(t.grandMinor, c)}`,
      ...(doc.paidMinor > 0 ? [`Paid: ${amount(doc.paidMinor, c)} · Balance: ${amount(doc.balanceMinor, c)}`] : []),
    ].join('\n');
    const b = doc.bank;
    const bank = [b.accountName === null ? null : `Account name: ${b.accountName}`, b.accountNumber === null ? null : `Account number: ${b.accountNumber}`,
      b.ifsc === null ? null : `IFSC: ${b.ifsc}`, b.branch === null ? null : `Branch: ${b.branch}`, b.upi === null ? null : `UPI: ${b.upi}`]
      .filter((x): x is string => x !== null);
    const from = [seller.name, seller.address, seller.gstin === null ? null : `GSTIN ${seller.gstin}`].filter((x): x is string => x !== null && x !== '').join(' · ');
    const title = `${doc.typeName} ${doc.number}`;
    const paragraphs = [
      `Hello${doc.partyPerson ?? doc.partyName ? ` ${doc.partyPerson ?? doc.partyName}` : ''},`,
      `${seller.name === '' ? 'We have' : `${seller.name} has`} sent you ${title}, issued ${doc.issuedOn}${doc.dueOn === null ? '' : `, due ${doc.dueOn}`}${doc.reference === null ? '' : ` (reference ${doc.reference})`}.`,
      ...(doc.against === null ? [] : [`It corrects ${doc.against.typeName} ${doc.against.number}, issued ${doc.against.issuedOn}.`]),
      lines.join('\n'),
      sums,
      ...(bank.length === 0 ? [] : [`Where to pay:\n${bank.join('\n')}`]),
      ...(doc.notes === null ? [] : [`Notes: ${doc.notes}`]),
      ...(doc.terms === null ? [] : [`Terms: ${doc.terms}`]),
      ...(from === '' ? [] : [from]),
    ];
    const mailId = await enqueueMail(tx, membership, {
      to, replyTo: me?.email ?? null, kind: 'notify',
      ...layout({ subject: `${title} from ${seller.name === '' ? 'your costume department' : seller.name}`, heading: title, paragraphs }),
    });
    await tx`update bill_documents set status = 'sent', updated_at = now() where id = ${id}::uuid and status = 'draft'`;
    const [after] = await readDocuments(tx, today, 'where d.id = $1::uuid', [id]);
    return reply.code(201).send({ document: after, mail: { id: mailId, to, label: mailLabel('queued', null, mailConfigured) } });
  }));
}

const DAY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/**
 * A PAYMENT RECORDED BY HAND — cash, a cheque, a transfer with no statement imported. His Billing app
 * records a payment only by matching a bank statement line; a studio paid in cash had no way to say so,
 * and its invoice stayed "unpaid" for ever. A payment by hand is a `bill_payments` row with no bank line
 * (0176 allows it), on a sent tax invoice or purchase invoice, never more than is still owed, and never
 * dated in the future. Removing one is allowed only for a payment made by hand: a matched one is undone
 * from its statement line.
 *
 *   POST   /v1/ledger/documents/:id/payments   { amountMinor, paidOn }
 *   DELETE /v1/ledger/payments/:id
 */
export function registerLedgerPayments(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.post('/v1/ledger/documents/:id/payments', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'document id must be a uuid' });
    const refused = refuseViewer(membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = Object.keys(body).filter((k) => k !== 'amountMinor' && k !== 'paidOn');
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const amountMinor = body['amountMinor'];
    if (typeof amountMinor !== 'number' || !Number.isInteger(amountMinor) || amountMinor <= 0) return reply.code(400).send({ error: 'Give an amount above zero.' });
    const paidOn = body['paidOn'];
    const [{ today } = { today: '' }] = await tx<{ today: string }[]>`select current_date::text as today`;
    // A real calendar day: 2026-02-30 parses (to 2 March), so the day must read back as itself.
    const at = typeof paidOn === 'string' && DAY.test(paidOn) ? Date.parse(`${paidOn}T00:00:00Z`) : Number.NaN;
    if (typeof paidOn !== 'string' || Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== paidOn) return reply.code(400).send({ error: 'Give the day it was paid.' });
    if (paidOn > today) return reply.code(400).send({ error: 'A payment cannot be dated after today.' });
    await tx`select id from bill_documents where id = ${id}::uuid for update`;
    const [doc] = await readDocuments(tx, today, 'where d.id = $1::uuid', [id]);
    if (doc === undefined) return reply.code(404).send({ error: 'document not found' });
    if (doc.type !== 'invoice' && doc.type !== 'purchase') return reply.code(409).send({ error: `A ${doc.typeName.toLowerCase()} is not paid; record payments on a tax invoice or a purchase invoice.` });
    if (doc.status === 'draft') return reply.code(409).send({ error: 'A draft is not owed yet; mark it sent first.' });
    if (doc.balanceMinor <= 0) return reply.code(409).send({ error: `${doc.number} is already paid.` });
    if (amountMinor > doc.balanceMinor) return reply.code(409).send({ error: `That is more than the ${amount(doc.balanceMinor, doc.currency)} still owed on ${doc.number}.` });
    if (paidOn < doc.issuedOn) return reply.code(400).send({ error: `${doc.number} was issued on ${doc.issuedOn}; a payment for it comes after.` });
    await tx`insert into bill_payments (org_id, document_id, amount_minor, paid_on, bank_line_id, created_by)
      values (${membership.orgId}::uuid, ${id}::uuid, ${amountMinor}, ${paidOn}, null, ${membership.userId}::uuid)`;
    const [after] = await readDocuments(tx, today, 'where d.id = $1::uuid', [id]);
    return reply.code(201).send({ document: after });
  }));

  app.delete('/v1/ledger/payments/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'payment id must be a uuid' });
    const refused = refuseViewer(membership, reply);
    if (refused !== null) return refused;
    const [p] = await tx<{ document_id: string; bank_line_id: string | null }[]>`select document_id, bank_line_id from bill_payments where id = ${id}::uuid for update`;
    if (p === undefined) return reply.code(404).send({ error: 'payment not found' });
    if (p.bank_line_id !== null) return reply.code(409).send({ error: 'This payment came from a bank statement line; undo it from Cash & Bank.' });
    await tx`delete from bill_payments where id = ${id}::uuid`;
    const [{ today } = { today: '' }] = await tx<{ today: string }[]>`select current_date::text as today`;
    const [after] = await readDocuments(tx, today, 'where d.id = $1::uuid', [p.document_id]);
    return { document: after };
  }));
}

/**
 * A CREDIT OR DEBIT NOTE NAMES THE INVOICE IT CORRECTS (0198). Under GST a note carries the number and date
 * of the invoice it corrects. A credit note names a sent tax invoice, a debit note a sent purchase invoice,
 * issued on or before the note; `documentId: null` clears it. Kept out of the document's own PUT so that
 * route's shape is unchanged.
 *
 *   PUT /v1/ledger/documents/:id/against   { documentId: uuid | null }
 */
export function registerLedgerNotes(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.put('/v1/ledger/documents/:id/against', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'document id must be a uuid' });
    const refused = refuseViewer(membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = Object.keys(body).filter((k) => k !== 'documentId');
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const target = body['documentId'] ?? null;
    if (target !== null && (typeof target !== 'string' || !UUID.test(target))) return reply.code(400).send({ error: 'documentId must be a uuid or null' });
    const [note] = await tx<{ doc_type: string; issued: string; number: string }[]>`
      select doc_type, issued_on::text as issued, number from bill_documents where id = ${id}::uuid for update`;
    if (note === undefined) return reply.code(404).send({ error: 'document not found' });
    if (note.doc_type !== 'credit' && note.doc_type !== 'debit') return reply.code(409).send({ error: 'Only a credit note or a debit note names the invoice it corrects.' });
    if (target !== null) {
      const wants = note.doc_type === 'credit' ? 'invoice' : 'purchase';
      const [t] = await tx<{ doc_type: string; status: string; issued: string; number: string }[]>`
        select doc_type, status, issued_on::text as issued, number from bill_documents where id = ${target}::uuid`;
      if (t === undefined) return reply.code(404).send({ error: 'That invoice was not found.' });
      if (t.doc_type !== wants) return reply.code(409).send({ error: note.doc_type === 'credit' ? 'A credit note corrects a tax invoice.' : 'A debit note corrects a purchase invoice.' });
      if (t.status === 'draft') return reply.code(409).send({ error: `${t.number} is still a draft; a note corrects an invoice that was sent.` });
      if (t.issued > note.issued) return reply.code(409).send({ error: `${t.number} is dated ${t.issued}, after this note (${note.issued}); a note comes after the invoice it corrects.` });
    }
    await tx`update bill_documents set corrects_id = ${target as string | null}, updated_at = now() where id = ${id}::uuid`;
    const [{ today } = { today: '' }] = await tx<{ today: string }[]>`select current_date::text as today`;
    const [document] = await readDocuments(tx, today, 'where d.id = $1::uuid', [id]);
    return { document };
  }));
}
