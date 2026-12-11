/**
 * E-MAILING A BILLING DOCUMENT (sir's Billing app, "Save & send").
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
