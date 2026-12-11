'use client';

/**
 * His invoice editor (`editor()`, `pvHTML()`, `paint()`): the five documents,
 * one form, and the live preview in his three designs, which "Download PDF"
 * prints. The preview's sums are lib/ledger-math.ts's, the same as the
 * server's; what is saved is the form, and every total shown after a save is
 * the server's.
 *
 * Lines are keyed by an id the page mints, never by their text or their place
 * (a line's name is what a person types into).
 */
import { useEffect, useRef, useState } from 'react';

import type { Product } from '../../../lib/catalogue';
import type { Doc, Footer, LedgerRead, Party, PartyKind } from '../../../lib/ledger';
import { addDays, mintKey } from '../../../lib/ledger';
import { TYPES, fd, money, toMinor, toNumber, totals, words, type DocType, type GstMode, type Totals } from '../../../lib/ledger-math';
import { Ico, b } from './parts';

export interface EditLine { key: string; name: string; hsn: string; description: string; quantity: string; unit: string; rate: string; discount: string; tax: string }
export interface EditDoc {
  id: string | null; type: DocType; number: string; issuedOn: string; dueOn: string; reference: string;
  party: { kind: PartyKind; id: string } | null;
  partyName: string; partyPerson: string; partyEmail: string; partyPhone: string; partyAddress: string; partyGstin: string;
  gstMode: GstMode; roundOff: boolean; shipLabel: string; ship: string; discount: string; notes: string; terms: string;
  bankAccountName: string; bankBranch: string; bankAccountNumber: string; bankIfsc: string; bankUpi: string;
  template: 'reg' | 'red' | 'min'; status: 'draft' | 'sent';
  /** A credit or debit note's invoice, by id ('' = none). Saved by its own route after the document (0198). */
  against: string;
}

const s = (v: string | null | undefined): string => v ?? '';
const rupees = (minor: number): string => String(Math.round(minor) / 100);
const blankLine = (): EditLine => ({ key: mintKey(), name: '', hsn: '', description: '', quantity: '1', unit: 'pcs', rate: '0', discount: '0', tax: '' });

/** His newDoc(): the next number in his series, today, due in 30 days (a quotation valid 15), the last document's notes, terms and bank. */
export function newDoc(type: DocType, data: LedgerRead): { doc: EditDoc; lines: EditLine[] } {
  const side = TYPES[type].side;
  const last: Footer | null = data.lastFooter[side];
  return {
    doc: {
      id: null, type, number: data.nextNumbers[type], issuedOn: data.today, dueOn: addDays(data.today, type === 'quote' ? 15 : 30), reference: '',
      party: null, partyName: '', partyPerson: '', partyEmail: '', partyPhone: '', partyAddress: '', partyGstin: '',
      gstMode: 'intra', roundOff: true, shipLabel: last?.shipLabel ?? 'Shipping & handling', ship: '0', discount: '0',
      notes: s(last?.notes), terms: s(last?.terms), bankAccountName: s(last?.bank.accountName), bankBranch: s(last?.bank.branch),
      bankAccountNumber: s(last?.bank.accountNumber), bankIfsc: s(last?.bank.ifsc), bankUpi: s(last?.bank.upi),
      template: last?.template ?? 'reg', status: 'draft', against: '',
    },
    lines: [blankLine()],
  };
}

export function editOf(d: Doc): { doc: EditDoc; lines: EditLine[] } {
  return {
    doc: {
      id: d.id, type: d.type, number: d.number, issuedOn: d.issuedOn, dueOn: s(d.dueOn), reference: s(d.reference), party: d.party,
      partyName: s(d.partyName), partyPerson: s(d.partyPerson), partyEmail: s(d.partyEmail), partyPhone: s(d.partyPhone),
      partyAddress: s(d.partyAddress), partyGstin: s(d.partyGstin), gstMode: d.gstMode, roundOff: d.roundOff, shipLabel: s(d.shipLabel),
      ship: rupees(d.shipMinor), discount: rupees(d.discountMinor), notes: s(d.notes), terms: s(d.terms),
      bankAccountName: s(d.bank.accountName), bankBranch: s(d.bank.branch), bankAccountNumber: s(d.bank.accountNumber),
      bankIfsc: s(d.bank.ifsc), bankUpi: s(d.bank.upi), template: d.template, status: d.status, against: d.against?.id ?? '',
    },
    lines: d.lines.length === 0 ? [blankLine()] : d.lines.map((l) => ({
      key: mintKey(), name: s(l.name), hsn: s(l.hsn), description: s(l.description), quantity: String(l.quantity), unit: s(l.unit),
      rate: rupees(l.rateMinor), discount: String(l.discountPct), tax: l.taxPct === null ? '' : String(l.taxPct),
    })),
  };
}

const num = (t: string): number => { const n = toNumber(t); return n === null || Number.isNaN(n) ? 0 : n; };
const minor = (t: string): number => { const n = toMinor(t); return Number.isNaN(n) ? 0 : n; };
/** The form's lines as the sums read them; a line with neither name nor rate is the form's empty row. */
export function figures(doc: EditDoc, lines: readonly EditLine[]): { totals: Totals; shown: EditLine[] } {
  const shown = lines.filter((l) => l.name.trim() !== '' || minor(l.rate) > 0);
  return {
    shown,
    totals: totals({
      gstMode: doc.gstMode, roundOff: doc.roundOff, shipMinor: minor(doc.ship), discountMinor: minor(doc.discount),
      lines: shown.map((l) => ({ quantity: num(l.quantity), rateMinor: minor(l.rate), discountPct: num(l.discount), taxPct: l.tax.trim() === '' ? null : num(l.tax) })),
    }),
  };
}

/** The request body, or the sentence saying which figure is not a number. */
export function bodyOf(doc: EditDoc, lines: readonly EditLine[]): Record<string, unknown> | { error: string } {
  const out: Record<string, unknown>[] = [];
  for (const [i, l] of lines.entries()) {
    if (l.name.trim() === '' && minor(l.rate) === 0 && l.description.trim() === '' && l.hsn.trim() === '') continue;
    const q = toNumber(l.quantity);
    const r = toMinor(l.rate);
    const dc = toNumber(l.discount);
    const tx = toNumber(l.tax);
    if (q === null || Number.isNaN(q) || Number.isNaN(r) || (dc !== null && Number.isNaN(dc)) || (tx !== null && Number.isNaN(tx))) {
      return { error: `Item ${i + 1}: quantity, rate, discount and tax must be numbers` };
    }
    out.push({ name: l.name, hsn: l.hsn, description: l.description, quantity: q, unit: l.unit, rateMinor: r, discountPct: dc ?? 0, taxPct: tx });
  }
  const ship = toMinor(doc.ship);
  const disc = toMinor(doc.discount);
  if (Number.isNaN(ship) || Number.isNaN(disc)) return { error: 'The charge and the flat discount must be amounts' };
  return {
    type: doc.type, number: doc.number, issuedOn: doc.issuedOn, dueOn: doc.dueOn === '' ? null : doc.dueOn, reference: doc.reference,
    party: doc.party, partyName: doc.partyName, partyPerson: doc.partyPerson, partyEmail: doc.partyEmail, partyPhone: doc.partyPhone,
    partyAddress: doc.partyAddress, partyGstin: doc.partyGstin, gstMode: doc.gstMode, roundOff: doc.roundOff, shipLabel: doc.shipLabel,
    shipMinor: ship, discountMinor: disc, notes: doc.notes, terms: doc.terms, bankAccountName: doc.bankAccountName, bankBranch: doc.bankBranch,
    bankAccountNumber: doc.bankAccountNumber, bankIfsc: doc.bankIfsc, bankUpi: doc.bankUpi, template: doc.template, status: doc.status, lines: out,
  };
}

/* ── his live preview ─────────────────────────────────────────────────────── */

export function Preview({ doc, lines, seller, against = null }: {
  doc: EditDoc; lines: readonly EditLine[]; seller: LedgerRead['seller'];
  /** The invoice a note corrects, as GST asks the note to print it. */
  against?: { typeName: string; number: string; issuedOn: string } | null;
}): React.ReactElement {
  const T = TYPES[doc.type];
  const { totals: t, shown } = figures(doc, lines);
  const sales = T.side === 'sales';
  const party = { name: doc.partyName.trim() === '' ? '—' : doc.partyName, person: doc.partyPerson, address: doc.partyAddress, gstin: doc.partyGstin };
  const lineMinor = shown.map((_, i) => t.lineMinor[i] ?? 0);
  const head = (
    <tr><th>#</th><th>Description</th><th>HSN/SAC</th><th className={b('num')}>Qty</th><th className={b('num')}>Rate</th>
      {doc.gstMode !== 'none' ? <th className={b('num')}>Tax</th> : null}<th className={b('num')}>Amount</th></tr>
  );
  const body = shown.length === 0
    ? <tr><td colSpan={7} style={{ color: '#999', padding: '16px 8px' }}>Add items to see them here</td></tr>
    : shown.map((l, k) => (
      <tr key={l.key}>
        <td>{k + 1}</td>
        <td><b>{l.name.trim() === '' ? 'Untitled item' : l.name}</b>{l.description.trim() === '' ? null : <div style={{ color: '#777', fontSize: 10 }}>{l.description}</div>}</td>
        <td>{l.hsn.trim() === '' ? '—' : l.hsn}</td>
        <td className={b('num')}>{num(l.quantity)} {l.unit}</td>
        <td className={b('num')}>{money(minor(l.rate))}</td>
        {doc.gstMode !== 'none' ? <td className={b('num')}>{l.tax.trim() === '' ? '—' : `${num(l.tax)}%`}</td> : null}
        <td className={b('num')}><b>{money(lineMinor[k] ?? 0)}</b></td>
      </tr>
    ));
  const table = <table><thead>{head}</thead><tbody>{body}</tbody></table>;
  const row = (label: string, value: string): React.ReactElement => <div><span>{label}</span><span>{value}</span></div>;
  const sellerLines = (
    <div>{seller.address === null ? null : <>{seller.address}<br /></>}{seller.gstin === null ? null : <>GSTIN {seller.gstin}</>}</div>
  );
  return (
    <div className={b('page', `t-${doc.template}`)} data-testid="s7-bill-preview" data-template={doc.template}>
      <div className={b('hd')}>
        <div><div className={b('ttl')}>{T.title}</div></div>
        <div style={{ textAlign: 'right', fontSize: 10.5 }}>
          <div><b>No.</b> {doc.number}</div>
          <div><b>Date</b> {fd(doc.issuedOn)}</div>
          {doc.type !== 'credit' && doc.type !== 'debit' ? <div><b>{doc.type === 'quote' ? 'Valid till' : 'Due'}</b> {fd(doc.dueOn === '' ? null : doc.dueOn)}</div> : null}
          {doc.reference.trim() === '' ? null : <div><b>Ref</b> {doc.reference}</div>}
          {against === null ? null : <div data-testid="s7-bill-preview-against"><b>Against</b> {against.typeName} {against.number} of {fd(against.issuedOn)}</div>}
        </div>
      </div>
      <div className={b('bill')}>
        <div>
          <h6>{sales ? 'From' : 'Bill from'}</h6>
          <b>{sales ? seller.name : party.name}</b>
          {sales ? sellerLines : <div>{party.address}{party.gstin.trim() === '' ? null : <><br />GSTIN {party.gstin}</>}</div>}
        </div>
        <div>
          <h6>Bill to</h6>
          <b>{sales ? party.name : seller.name}</b>
          {sales ? (
            <div>{party.person}{party.person.trim() === '' ? null : <br />}{party.address}{party.gstin.trim() === '' ? null : <><br />GSTIN {party.gstin}</>}</div>
          ) : sellerLines}
        </div>
      </div>
      {doc.template === 'red' ? <div className={b('tbw')}>{table}</div> : table}
      <div className={b('tt')}>
        {row('Subtotal', money(t.subMinor))}
        {t.flatMinor ? row('Discount', `− ${money(t.flatMinor)}`) : null}
        {doc.gstMode === 'intra' ? <>{row('CGST', money(t.cgstMinor))}{row('SGST', money(t.sgstMinor))}</> : doc.gstMode === 'inter' ? row('IGST', money(t.igstMinor)) : null}
        {t.shipMinor ? row(doc.shipLabel.trim() === '' ? 'Charges' : doc.shipLabel, money(t.shipMinor)) : null}
        {t.roundMinor ? row('Round off', `${t.roundMinor < 0 ? '− ' : ''}${money(Math.abs(t.roundMinor))}`) : null}
        <div className={b('gtt')}><span>Grand total</span><span data-testid="s7-bill-preview-grand">{money(t.grandMinor)}</span></div>
      </div>
      <div className={b('words')}>{words(t.grandMinor)}</div>
      <div className={b('foot')}>
        <div><h6>Terms &amp; conditions</h6>{doc.terms}<div style={{ marginTop: 8 }}>{doc.notes}</div></div>
        <div>
          <h6>Payment details</h6>
          {doc.bankAccountNumber.trim() === '' ? '—' : (
            <>{doc.bankAccountName}<br />{doc.bankBranch}<br />A/C {doc.bankAccountNumber} · IFSC {doc.bankIfsc}{doc.bankUpi.trim() === '' ? null : <><br />UPI {doc.bankUpi}</>}</>
          )}
          <div style={{ marginTop: 14, borderTop: '1px solid #bbb', paddingTop: 4, textAlign: 'right' }}>Authorised signatory</div>
        </div>
      </div>
    </div>
  );
}

/* ── his template cards ───────────────────────────────────────────────────── */

const abs = (style: React.CSSProperties): React.CSSProperties => ({ position: 'absolute', ...style });
function Thumb({ id }: { id: 'reg' | 'red' | 'min' }): React.ReactElement {
  if (id === 'reg') {
    return (
      <div className={b('th')} style={{ background: '#fff' }}>
        <i style={abs({ left: 10, top: 10, width: 38, height: 6, background: '#4d6bd6', borderRadius: 2 })} />
        <i style={abs({ left: 10, right: 10, top: 22, height: 3, background: '#4d6bd6' })} />
        <i style={abs({ left: 10, right: 10, top: 42, height: 12, background: '#e9eefc' })} />
        <i style={abs({ left: 10, right: 10, top: 60, height: 3, background: '#e6e9f2' })} />
        <i style={abs({ left: 10, right: 10, top: 70, height: 3, background: '#e6e9f2' })} />
        <i style={abs({ right: 10, bottom: 12, width: 44, height: 10, background: '#e9eefc' })} />
      </div>
    );
  }
  if (id === 'red') {
    return (
      <div className={b('th')} style={{ background: '#fcf3e6' }}>
        <i style={abs({ left: 10, top: 9, width: 70, height: 12, background: '#b3231a', borderRadius: 2 })} />
        <i style={abs({ left: 10, right: 10, top: 27, height: 2, background: '#b3231a' })} />
        <i style={abs({ left: 10, right: 10, top: 44, height: 36, border: '2px solid #1d1512', borderRadius: 5, background: 'linear-gradient(#1d1512 0 8px,transparent 8px)' })} />
        <i style={abs({ right: 10, bottom: 12, width: 44, height: 6, background: '#b3231a' })} />
      </div>
    );
  }
  return (
    <div className={b('th')} style={{ background: '#fff' }}>
      <i style={abs({ left: 10, top: 10, width: 60, height: 8, background: '#000' })} />
      <i style={abs({ left: 10, right: 10, top: 28, height: 1, background: '#000' })} />
      <i style={abs({ left: 10, right: 10, top: 48, height: 1, background: '#bbb' })} />
      <i style={abs({ left: 10, right: 10, top: 62, height: 1, background: '#ddd' })} />
      <i style={abs({ left: 10, right: 10, top: 76, height: 1, background: '#ddd' })} />
      <i style={abs({ right: 10, bottom: 12, width: 44, height: 6, background: '#000' })} />
    </div>
  );
}

/* ── the editor ───────────────────────────────────────────────────────────── */

function Acc({ title, children, id }: { title: string; children: React.ReactNode; id: string }): React.ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <div className={b('acc', open && 'open')} data-acc={id}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}>{title}<span>⌄</span></button>
      <div className={b('bd')}>{children}</div>
    </div>
  );
}

/**
 * Payments on a saved tax invoice or purchase invoice: the ones matched from a bank statement line and the
 * ones recorded by hand (cash, a cheque, a transfer with no statement imported). It reads the SAVED document,
 * so what it shows is the server's paid and balance, never the form's unsaved figures.
 */
function Payments({ saved, ro, today, onPay, onUnpay }: {
  saved: Doc; ro: boolean; today: string;
  onPay: (id: string, amountMinor: number, paidOn: string) => Promise<boolean>;
  onUnpay: (paymentId: string) => Promise<void>;
}): React.ReactElement {
  const [amount, setAmount] = useState(rupees(saved.balanceMinor));
  const [paidOn, setPaidOn] = useState(today);
  const [busy, setBusy] = useState(false);
  const owed = saved.balanceMinor > 0;
  const minorIn = toMinor(amount);
  const why = saved.status === 'draft' ? 'A draft is not owed yet; save it as sent first.'
    : !owed ? 'Paid in full.'
    : Number.isNaN(minorIn) || minorIn <= 0 ? 'Give an amount above zero.'
    : minorIn > saved.balanceMinor ? `That is more than the ${money(saved.balanceMinor)} still owed.`
    : paidOn === '' ? 'Give the day it was paid.' : null;
  return (
    <div className={b('bx', 'card')} data-testid="s7-bill-payments">
      <h4>Payments<small>Matched from a bank statement, or recorded by hand for cash, a cheque or a transfer</small></h4>
      <div className={b('fg', 'c2')}>
        <div><small style={{ color: 'var(--obl-mut)' }}>Paid</small><div><b data-testid="s7-bill-paid">{money(saved.paidMinor)}</b></div></div>
        <div><small style={{ color: 'var(--obl-mut)' }}>Still owed</small><div><b data-testid="s7-bill-balance">{money(saved.balanceMinor)}</b></div></div>
      </div>
      {saved.payments.length === 0 ? <p style={{ color: 'var(--obl-mut)', margin: '8px 0' }} data-testid="s7-bill-nopay">No payment recorded yet.</p> : (
        <div style={{ marginTop: 8 }}>
          {saved.payments.map((p) => (
            <div key={p.id} data-testid="s7-bill-payment" data-payment={p.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '4px 0', borderTop: '1px solid var(--obl-bx2)' }}>
              <span className={b('mono')}>{fd(p.paidOn)}</span>
              <b>{money(p.amountMinor)}</b>
              <span style={{ color: 'var(--obl-mut)', flex: 1 }}>{p.bankLineId === null ? 'Recorded by hand' : 'From a bank statement line'}</span>
              {p.bankLineId === null ? (
                <button type="button" className={b('btn', 'sec2')} disabled={ro || busy} data-testid="s7-bill-unpay"
                  onClick={() => { setBusy(true); void onUnpay(p.id).finally(() => setBusy(false)); }}>Remove</button>
              ) : null}
            </div>
          ))}
        </div>
      )}
      {saved.status === 'sent' && owed ? (
        <div className={b('fg', 'c2')} style={{ marginTop: 8 }}>
          <label className={b('f')}>Amount received (₹)<input className={b('in')} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} data-testid="s7-bill-payamount" /></label>
          <label className={b('f')}>Paid on<input className={b('in')} type="date" value={paidOn} max={today} onChange={(e) => setPaidOn(e.target.value)} data-testid="s7-bill-payon" /></label>
        </div>
      ) : null}
      {why === null ? null : <p style={{ color: 'var(--obl-mut)', margin: '6px 0 0' }} data-testid="s7-bill-paywhy">{why}</p>}
      {saved.status === 'sent' && owed ? (
        <button type="button" className={b('btn')} style={{ marginTop: 8 }} disabled={ro || busy || why !== null} data-testid="s7-bill-pay"
          onClick={() => {
            setBusy(true);
            void onPay(saved.id, minorIn, paidOn).then((ok) => { if (ok) setAmount('0'); }).finally(() => setBusy(false));
          }}>Record payment</button>
      ) : null}
    </div>
  );
}

export function Editor({ data, start, ro, onBack, onSave, onDelete, onPay, onUnpay }: {
  data: LedgerRead; start: { doc: EditDoc; lines: EditLine[] }; ro: boolean;
  onBack: () => void;
  /** 'email' saves, then mails the document to the party's e-mail (which marks it sent). */
  onSave: (doc: EditDoc, lines: EditLine[], mode: 'draft' | 'sent' | 'email') => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  /** A payment recorded by hand on the saved document; true when it was recorded. */
  onPay: (id: string, amountMinor: number, paidOn: string) => Promise<boolean>;
  onUnpay: (paymentId: string) => Promise<void>;
}): React.ReactElement {
  const [doc, setDoc] = useState<EditDoc>(start.doc);
  const [lines, setLines] = useState<EditLine[]>(start.lines);
  const [saving, setSaving] = useState(false);
  const T = TYPES[doc.type];
  const sales = T.side === 'sales';
  const directory: Party[] = sales ? data.parties.customers : data.parties.suppliers;
  const products: Product[] = data.products.filter((p) => p.name !== null);
  const { totals: t } = figures(doc, lines);
  const againstDoc = doc.against === '' ? undefined : data.documents.find((x) => x.id === doc.against);
  const set = <K extends keyof EditDoc>(k: K, v: EditDoc[K]): void => setDoc((d) => ({ ...d, [k]: v }));
  const setLine = (key: string, field: keyof EditLine, v: string): void => setLines((ls) => ls.map((l) => {
    if (l.key !== key) return l;
    const next = { ...l, [field]: v };
    // His autofill: a product's name brings its HSN, rate, tax and unit.
    if (field === 'name') {
      const p = products.find((x) => x.name === v);
      if (p !== undefined) {
        if (p.hsn !== null) next.hsn = p.hsn;
        if (p.rateMinor !== null) next.rate = rupees(p.rateMinor);
        next.tax = p.gstRate === null ? '' : String(p.gstRate);
        if (p.unit !== null) next.unit = p.unit;
      }
    }
    return next;
  }));
  const pick = (value: string): void => {
    const p = directory.find((x) => `${x.kind}:${x.id}` === value);
    if (p === undefined) { setDoc((d) => ({ ...d, party: null })); return; }
    setDoc((d) => ({ ...d, party: { kind: p.kind, id: p.id }, partyName: p.name, partyPerson: s(p.person), partyEmail: s(p.email),
      partyPhone: s(p.phone), partyAddress: s(p.address), partyGstin: '' }));
  };

  /* His paint(): the A4 page scaled to the box. */
  const boxRef = useRef<HTMLDivElement | null>(null);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.6);
  const [boxH, setBoxH] = useState<number | null>(null);
  useEffect(() => {
    const box = boxRef.current;
    if (box === null) return undefined;
    const fit = (): void => {
      const k = Math.max(0.2, (box.clientWidth - 28) / 794);
      setScale(k);
      const h = pageRef.current?.offsetHeight ?? 1000;
      setBoxH(h * k + 28);
    };
    fit();
    const ro2 = new ResizeObserver(fit);
    ro2.observe(box);
    return () => ro2.disconnect();
  }, []);
  useEffect(() => {
    const h = pageRef.current?.offsetHeight;
    if (h !== undefined) setBoxH(h * scale + 28);
  }, [doc, lines, scale]);

  const save = async (mode: 'draft' | 'sent' | 'email'): Promise<void> => {
    setSaving(true);
    await onSave({ ...doc, status: mode === 'sent' ? 'sent' : doc.status }, lines, mode);
    setSaving(false);
  };
  const party = (field: 'partyName' | 'partyPerson' | 'partyEmail' | 'partyPhone' | 'partyGstin', label: string, ph?: string): React.ReactElement => (
    <label className={b('f')}>{label}<input className={b('in')} value={doc[field]} placeholder={ph} onChange={(e) => set(field, e.target.value)} data-p={field} /></label>
  );
  const bank = (field: 'bankAccountName' | 'bankBranch' | 'bankAccountNumber' | 'bankIfsc' | 'bankUpi', label: string, ph: string): React.ReactElement => (
    <label className={b('f')}>{label}<input className={b('in')} value={doc[field]} placeholder={ph} onChange={(e) => set(field, e.target.value)} data-b={field} /></label>
  );

  return (
    <div data-testid="s7-bill-editor" data-doc={doc.id ?? 'new'} data-type={doc.type}>
      <div className={b('bar')}>
        <button type="button" className={b('btn', 'sec2')} onClick={onBack}>← Back</button>
        <b style={{ font: '600 17px var(--obl-fb)' }}>{doc.id === null ? 'Create ' : 'Edit '}{T.name}</b>
        <span className={b('mono')} style={{ color: 'var(--obl-mut)' }}>{doc.number}</span>
        <span style={{ flex: 1 }} />
        {doc.id === null ? null : (
          <button type="button" className={b('btn', 'sec2')} disabled={ro || saving} data-testid="s7-bill-delete" onClick={() => { if (doc.id !== null) void onDelete(doc.id); }}>Delete</button>
        )}
        <button type="button" className={b('btn', 'sec2')} disabled={ro || saving} data-testid="s7-bill-savedraft" onClick={() => { void save('draft'); }}>Save draft</button>
        <button type="button" className={b('btn', 'sec2')} disabled={ro || saving} data-testid="s7-bill-savesent" onClick={() => { void save('sent'); }}>Save &amp; mark sent</button>
        <button type="button" className={b('btn')} disabled={ro || saving || doc.partyEmail.trim() === ''} data-testid="s7-bill-saveemail"
          title={doc.partyEmail.trim() === '' ? 'Add the party’s e-mail to send it' : `Save, then e-mail it to ${doc.partyEmail.trim()}`}
          onClick={() => { void save('email'); }}>Save &amp; e-mail</button>
      </div>
      <div className={b('ed')}>
        <div>
          <div className={b('bx', 'card')}>
            <h4>Document</h4>
            <div className={b('fg', 'c4')}>
              <label className={b('f')}>Number<input className={b('in')} value={doc.number} onChange={(e) => set('number', e.target.value)} data-testid="s7-bill-number" /></label>
              <label className={b('f')}>Date<input className={b('in')} type="date" value={doc.issuedOn} onChange={(e) => set('issuedOn', e.target.value)} data-testid="s7-bill-date" /></label>
              <label className={b('f')}>Due date<input className={b('in')} type="date" value={doc.dueOn} onChange={(e) => set('dueOn', e.target.value)} data-testid="s7-bill-due" /></label>
              <label className={b('f')}>Reference / PO<input className={b('in')} value={doc.reference} placeholder="Optional" onChange={(e) => set('reference', e.target.value)} /></label>
            </div>
            {doc.type === 'credit' || doc.type === 'debit' ? (
              <label className={b('f')} style={{ marginTop: 8 }}>{doc.type === 'credit' ? 'Against tax invoice' : 'Against purchase invoice'}
                <select className={b('in')} value={doc.against} onChange={(e) => set('against', e.target.value)} data-testid="s7-bill-against">
                  <option value="">Not named yet</option>
                  {/* A sent invoice of the matching kind, dated on or before this note; the one already named stays listed. */}
                  {data.documents.filter((x) => x.id === doc.against || (x.type === (doc.type === 'credit' ? 'invoice' : 'purchase') && x.status === 'sent' && x.issuedOn <= doc.issuedOn && x.id !== doc.id))
                    .map((x) => <option key={x.id} value={x.id}>{x.number} · {fd(x.issuedOn)} · {x.partyName ?? '—'} · {money(x.totals.grandMinor)}</option>)}
                </select>
                <small style={{ color: 'var(--obl-mut)' }}>Under GST a note carries the number and date of the invoice it corrects.</small>
              </label>
            ) : null}
          </div>
          <div className={b('bx', 'card')}>
            <h4>Seller / Company<small>Filled from your workspace profile · editable for this document only</small></h4>
            <div className={b('fg', 'c2')}>
              <label className={b('f')}>Business name<input className={b('in')} value={data.seller.name} disabled /></label>
              <label className={b('f')}>GSTIN<input className={b('in')} value={data.seller.gstin ?? ''} placeholder={data.seller.fromProfile ? 'Not registered' : 'Add it under Account › Billing'} disabled /></label>
            </div>
          </div>
          <div className={b('bx', 'card')}>
            <h4>{sales ? 'Customer' : 'Supplier / Vendor'}<small>Pick from your directory to autofill, or type manually</small></h4>
            <label className={b('f')}>Select
              <select className={b('in')} value={doc.party === null ? '' : `${doc.party.kind}:${doc.party.id}`} onChange={(e) => pick(e.target.value)} data-testid="s7-bill-party">
                <option value="">Select a {sales ? 'customer' : 'supplier'}…</option>
                {directory.map((p) => <option key={`${p.kind}:${p.id}`} value={`${p.kind}:${p.id}`}>{p.name}</option>)}
              </select>
            </label>
            <div className={b('fg', 'c2')} style={{ marginTop: 8 }}>
              {party('partyName', 'Company name')}{party('partyPerson', 'Contact person')}{party('partyEmail', 'Email')}{party('partyPhone', 'Phone')}
            </div>
            <div className={b('fg', 'c2')} style={{ marginTop: 8 }}>
              <label className={b('f')}>Address<textarea className={b('in')} value={doc.partyAddress} onChange={(e) => set('partyAddress', e.target.value)} data-p="partyAddress" /></label>
              {party('partyGstin', 'GSTIN', 'Optional')}
            </div>
          </div>
          <div className={b('bx', 'card')}>
            <h4>Items<small>Type a product name to autofill HSN, rate and tax</small></h4>
            <div>
              {lines.map((l, k) => (
                <div className={b('item')} key={l.key} data-line={l.key}>
                  <div className={b('l1')}>
                    <input className={b('in')} list="obl-prl" placeholder="Item / Product name" value={l.name} onChange={(e) => setLine(l.key, 'name', e.target.value)} aria-label={`Item ${k + 1} name`} data-it="name" />
                    <input className={b('in')} placeholder="HSN/SAC" value={l.hsn} onChange={(e) => setLine(l.key, 'hsn', e.target.value)} aria-label={`Item ${k + 1} HSN/SAC`} data-it="hsn" />
                    <button type="button" className={b('x')} title="Remove" aria-label={`Remove item ${k + 1}`}
                      onClick={() => setLines((ls) => { const left = ls.filter((x) => x.key !== l.key); return left.length === 0 ? [blankLine()] : left; })}>✕</button>
                  </div>
                  <input className={b('in')} placeholder="Description (optional)" value={l.description} onChange={(e) => setLine(l.key, 'description', e.target.value)} aria-label={`Item ${k + 1} description`} />
                  <div className={b('l3')}>
                    <label className={b('f')}><small>QTY</small><input className={b('in')} inputMode="decimal" value={l.quantity} onChange={(e) => setLine(l.key, 'quantity', e.target.value)} data-it="qty" /></label>
                    <label className={b('f')}><small>UNIT</small><input className={b('in')} value={l.unit} onChange={(e) => setLine(l.key, 'unit', e.target.value)} /></label>
                    <label className={b('f')}><small>RATE</small><input className={b('in')} inputMode="decimal" value={l.rate} onChange={(e) => setLine(l.key, 'rate', e.target.value)} data-it="rate" /></label>
                    <label className={b('f')}><small>DISC %</small><input className={b('in')} inputMode="decimal" value={l.discount} onChange={(e) => setLine(l.key, 'discount', e.target.value)} /></label>
                    <label className={b('f')}><small>TAX %</small><input className={b('in')} inputMode="decimal" value={l.tax} placeholder="—" onChange={(e) => setLine(l.key, 'tax', e.target.value)} data-it="tax" /></label>
                    <label className={b('f')}><small>LINE TOTAL</small><input className={b('in')} value={money(figures(doc, [l]).totals.lineMinor[0] ?? 0)} disabled /></label>
                  </div>
                </div>
              ))}
              <datalist id="obl-prl">{products.map((p) => <option key={p.id} value={p.name ?? ''} />)}</datalist>
            </div>
            <button type="button" className={b('btn', 'sec2')} onClick={() => setLines((ls) => [...ls, blankLine()])} data-testid="s7-bill-additem"><Ico n="plus" /> Add item</button>
          </div>
          <Acc id="tax" title="Tax configuration">
            <div className={b('fg', 'c2')}>
              <label className={b('f')}>GST type
                <select className={b('in')} value={doc.gstMode} onChange={(e) => set('gstMode', e.target.value as GstMode)} data-testid="s7-bill-gst">
                  <option value="intra">CGST + SGST (same state)</option><option value="inter">IGST (other state)</option><option value="none">No tax</option>
                </select>
              </label>
              <label className={b('f')}>Flat discount on total (₹)<input className={b('in')} inputMode="decimal" value={doc.discount} onChange={(e) => set('discount', e.target.value)} /></label>
            </div>
            <label className={b('f')} style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={doc.roundOff} onChange={(e) => set('roundOff', e.target.checked)} /> Round off the total to the nearest rupee
            </label>
          </Acc>
          <Acc id="ship" title="Shipping & additional charges">
            <div className={b('fg', 'c2')}>
              <label className={b('f')}>Label<input className={b('in')} value={doc.shipLabel} onChange={(e) => set('shipLabel', e.target.value)} /></label>
              <label className={b('f')}>Amount (₹)<input className={b('in')} inputMode="decimal" value={doc.ship} onChange={(e) => set('ship', e.target.value)} /></label>
            </div>
          </Acc>
          <Acc id="nt" title="Notes & terms">
            <label className={b('f')}>Notes<textarea className={b('in')} value={doc.notes} placeholder="e.g. Thank you for your business." onChange={(e) => set('notes', e.target.value)} /></label>
            <label className={b('f')} style={{ marginTop: 8 }}>Terms &amp; conditions<textarea className={b('in')} value={doc.terms} placeholder="e.g. Payment due within the stated period." onChange={(e) => set('terms', e.target.value)} /></label>
          </Acc>
          <Acc id="bk" title="Banking details (optional)">
            <div className={b('fg', 'c2')}>
              {bank('bankAccountName', 'Account name', 'Optional')}{bank('bankBranch', 'Bank & branch', 'Optional')}
              {bank('bankAccountNumber', 'Account number', 'Optional')}{bank('bankIfsc', 'IFSC', 'e.g. HDFC0000123')}{bank('bankUpi', 'UPI ID', 'e.g. studio@bank')}
            </div>
          </Acc>
          <div className={b('bx', 'card')}>
            <h4>Invoice design<small>Choose how this document looks. Switching never changes any value.</small></h4>
            <div className={b('tpls')}>
              {([['reg', 'Regular', 'Our standard invoice layout'], ['red', 'Classic Red', 'Editorial, warm background'], ['min', 'Minimal Studio', 'Monochrome, spacious, typographic']] as const).map(([id, name, line]) => (
                <button key={id} type="button" className={b('tpl', doc.template === id && 'on')} data-tpl={id} onClick={() => set('template', id)} aria-pressed={doc.template === id}>
                  <Thumb id={id} /><b>{name}</b><small>{line}</small>
                </button>
              ))}
            </div>
          </div>
          {(() => {
            const saved = doc.id === null ? undefined : data.documents.find((x) => x.id === doc.id);
            return saved !== undefined && (saved.type === 'invoice' || saved.type === 'purchase')
              ? <Payments key={`${saved.id}:${saved.balanceMinor}`} saved={saved} ro={ro} today={data.today} onPay={onPay} onUnpay={onUnpay} />
              : null;
          })()}
          <div className={b('tot')}>
            <div><small>Subtotal</small><b data-testid="s7-bill-sub">{money(t.subMinor)}</b></div>
            <div><small>Tax</small><b data-testid="s7-bill-tax">{money(t.taxMinor)}</b></div>
            <div className={b('gt')}><small>Grand total</small><b data-testid="s7-bill-grand">{money(t.grandMinor)}</b></div>
          </div>
        </div>
        <div className={b('sticky')}>
          <div className={b('pvh')}>
            <b>Live preview</b><span className={b('mono')} style={{ color: 'var(--obl-mut)', fontSize: 10.5 }}>updates as you type</span>
            <span className={b('sp')} />
            <button type="button" className={b('btn', 'sec2')} onClick={() => window.print()} data-testid="s7-bill-pdf">Download PDF</button>
          </div>
          <div className={b('pvbox')} ref={boxRef} style={boxH === null ? undefined : { height: boxH }}>
            <div className={b('pvs')} ref={pageRef} style={{ transform: `scale(${scale})` }}>
              <Preview doc={doc} lines={lines} seller={data.seller} against={againstDoc === undefined ? null : againstDoc} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
