/**
 * SIR'S 7 DECEMBER MOU — the drafter (0187). "Describe the deal in your own words. The studio drafts the MOU clause
 * by clause for you to review."
 *
 * DETERMINISTIC, FROM TEMPLATES IN THIS FILE. The same kind and terms give the same five clauses, word for word,
 * every time; no model is asked anything. A term nobody gave is written as the gap it is — "[to be agreed]" — and
 * never filled with a likely figure, date or name: a draft that reads complete when it is not is the dangerous kind.
 *
 * His three agreements name who does the work (party A) and who pays for it (party B):
 *   designer_house   the Designer           for the Production House
 *   tailor_designer  the Tailor             for the Designer
 *   vendor_supply    the Vendor             for the Buyer
 * His five clauses, in his order: Parties, Scope of work, Fee and payment, Timeline and delivery, Confidentiality.
 */

export const MOU_KINDS = ['designer_house', 'tailor_designer', 'vendor_supply'] as const;
export type MouKind = (typeof MOU_KINDS)[number];
export const CLAUSE_KEYS = ['parties', 'scope', 'fee', 'timeline', 'confidentiality'] as const;
export type ClauseKey = (typeof CLAUSE_KEYS)[number];

export const KIND: Readonly<Record<MouKind, { label: string; a: string; b: string; work: string }>> = {
  designer_house: { label: 'Designer ↔ Production house', a: 'the Designer', b: 'the Production House', work: 'design the costumes and see them made' },
  tailor_designer: { label: 'Tailor ↔ Designer', a: 'the Tailor', b: 'the Designer', work: 'make the garments to the Designer’s designs' },
  vendor_supply: { label: 'Vendor supply', a: 'the Vendor', b: 'the Buyer', work: 'supply the goods' },
};
export const HEADING: Readonly<Record<ClauseKey, string>> = {
  parties: 'Parties', scope: 'Scope of work', fee: 'Fee and payment', timeline: 'Timeline and delivery', confidentiality: 'Confidentiality',
};

/** What a person told the studio. Every field may be missing; a missing one is drafted as a gap. */
export interface MouTerms {
  partyA: string | null; partyB: string | null; production: string | null;
  work: string | null; deliverables: string | null;
  feeMinor: number | null; currency: string; advancePct: number | null; paymentDays: number | null;
  startOn: string | null; deliverOn: string | null; deliveryPlace: string | null;
  graceDays: number | null; latePctPerDay: number | null; lateCapPct: number | null;
  confidentialityYears: number | null;
}
export interface DraftedClause { key: ClauseKey; position: number; heading: string; body: string }

/** The words a gap is drafted as. The page counts them, so a reviewer sees what is still open. */
export const GAP = '[to be agreed]';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CURRENCY = /^[A-Z]{3}$/;
const MAX_MINOR = 100_000_000_000_000;

/** "12 March 2027" from 2027-03-12, written out so no locale changes it. */
export function dateWords(iso: string): string {
  const m = DATE.exec(iso);
  if (m === null) throw new Error(`impossible: a date the terms check let through: ${iso}`);
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? ''} ${m[1]}`;
}

/** "₹4,50,000" in rupees, "USD 1,200.50" otherwise, from minor units. */
export function moneyWords(minor: number, currency: string): string {
  const whole = minor / 100;
  const text = whole.toLocaleString('en-IN', { minimumFractionDigits: minor % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 });
  return currency === 'INR' ? `₹${text}` : `${currency} ${text}`;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** A person's sentence, without the full stop the template adds. */
const said = (s: string): string => s.replace(/[\s.]+$/, '');
const days = (n: number): string => `${n} ${n === 1 ? 'day' : 'days'}`;
const years = (n: number): string => `${n} ${n === 1 ? 'year' : 'years'}`;
const pct = (n: number): string => `${n}%`;

/** His five clauses for these terms, in his order. */
export function draftClauses(kind: MouKind, t: MouTerms): DraftedClause[] {
  const k = KIND[kind];
  const A = k.a, B = k.b;
  const nameA = t.partyA ?? GAP, nameB = t.partyB ?? GAP;
  const money = (minor: number): string => moneyWords(minor, t.currency);

  const parties = [
    `This memorandum of understanding is made between ${nameA} (“${cap(A.replace(/^the /, ''))}”) and ${nameB} (“${cap(B.replace(/^the /, ''))}”)`
      + `${t.production === null ? '' : `, for the production ${t.production}`}.`,
    'It records what the parties have agreed, clause by clause.',
  ].join('\n\n');

  const scope = [
    `${cap(A)} will ${k.work}${t.production === null ? '' : ` for ${t.production}`}: ${t.work === null ? GAP : said(t.work)}.`,
    `What ${A} delivers: ${t.deliverables === null ? GAP : said(t.deliverables)}.`,
    'Any change to this work is agreed by both parties in writing before the work changes.',
  ].join('\n\n');

  const fee: string[] = [];
  if (t.feeMinor === null) fee.push(`${cap(B)} will pay ${A} a fee of ${GAP}.`);
  else fee.push(`${cap(B)} will pay ${A} a fee of ${money(t.feeMinor)}.`);
  const within = `within ${t.paymentDays === null ? `${GAP} days` : days(t.paymentDays)} of delivery`;
  if (t.advancePct !== null && t.advancePct > 0) {
    const advance = t.feeMinor === null ? null : Math.round((t.feeMinor * t.advancePct) / 100);
    const balance = t.feeMinor === null || advance === null ? null : t.feeMinor - advance;
    fee.push(t.advancePct === 100
      ? `The whole fee is paid as an advance before work starts.`
      : `${pct(t.advancePct)} of the fee${advance === null ? '' : ` (${money(advance)})`} is paid as an advance before work starts, `
        + `and the balance${balance === null ? '' : ` (${money(balance)})`} ${within}.`);
  } else {
    fee.push(`The fee is paid ${within}.`);
  }
  fee.push(`Each payment is made against an invoice from ${A}.`);

  const timeline: string[] = [
    `Work starts on ${t.startOn === null ? GAP : dateWords(t.startOn)} and is delivered by ${t.deliverOn === null ? GAP : dateWords(t.deliverOn)}`
      + `${t.deliveryPlace === null ? '' : `, at ${said(t.deliveryPlace)}`}.`,
  ];
  // What happens if it slips: only what the person said, and a plain default when they said nothing.
  if (t.latePctPerDay !== null) {
    timeline.push(`If delivery is late for reasons within ${A}’s control, `
      + `${t.graceDays !== null && t.graceDays > 0 ? `after a grace period of ${days(t.graceDays)}, ` : ''}`
      + `the fee is reduced by ${pct(t.latePctPerDay)} for each day of delay`
      + `${t.lateCapPct === null ? '' : `, up to ${pct(t.lateCapPct)} of the fee`}.`);
  } else if (t.graceDays !== null) {
    timeline.push(`If delivery is late, ${A} has a grace period of ${days(t.graceDays)}; after it, the parties agree a new date in writing.`);
  } else {
    timeline.push(`If delivery will be late, ${A} tells ${B} as soon as it is known, and the parties agree a new date in writing.`);
  }
  timeline.push(`A delay caused by ${B} moves the delivery date by the same number of days.`);

  const confidentiality = [
    'Both parties keep the script, the designs and anything else they learn from each other under this memorandum confidential, '
      + 'and use it only for this work.',
    `This lasts for ${t.confidentialityYears === null ? `${GAP} years` : years(t.confidentialityYears)} after the work ends.`,
  ].join('\n\n');

  const bodies: Record<ClauseKey, string> = { parties, scope, fee: fee.join('\n\n'), timeline: timeline.join('\n\n'), confidentiality };
  return CLAUSE_KEYS.map((key, position) => ({ key, position, heading: HEADING[key], body: bodies[key] }));
}

/** How many gaps a text still holds. */
export const gapsIn = (body: string): number => body.split(GAP).length - 1;

const EMPTY: MouTerms = {
  partyA: null, partyB: null, production: null, work: null, deliverables: null, feeMinor: null, currency: 'INR', advancePct: null,
  paymentDays: null, startOn: null, deliverOn: null, deliveryPlace: null, graceDays: null, latePctPerDay: null, lateCapPct: null,
  confidentialityYears: null,
};

/**
 * The terms as sent, checked whole: every problem is named at once, and nothing is drafted until there are none.
 * Empty text is "not given". `base` is the stored terms a change starts from (a PATCH sends only what changed).
 */
export function readTerms(input: unknown, base: MouTerms = EMPTY): { ok: true; terms: MouTerms } | { ok: false; problems: string[] } {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return { ok: false, problems: ['terms must be an object'] };
  const b = input as Record<string, unknown>;
  const problems: string[] = [];
  const t: MouTerms = { ...EMPTY, ...base };
  const has = (k: string): boolean => Object.prototype.hasOwnProperty.call(b, k);

  const text = (k: keyof MouTerms, max: number, what: string): void => {
    if (!has(k)) return;
    const v = b[k];
    if (v === null || (typeof v === 'string' && v.trim() === '')) { (t as unknown as Record<string, unknown>)[k] = null; return; }
    if (typeof v !== 'string') { problems.push(`${what} must be words`); return; }
    if (v.trim().length > max) { problems.push(`${what} is ${max} characters at most`); return; }
    (t as unknown as Record<string, unknown>)[k] = v.trim();
  };
  const whole = (k: keyof MouTerms, min: number, max: number, what: string): void => {
    if (!has(k)) return;
    const v = b[k];
    if (v === null) { (t as unknown as Record<string, unknown>)[k] = null; return; }
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) { problems.push(`${what} must be a whole number from ${min} to ${max}`); return; }
    (t as unknown as Record<string, unknown>)[k] = v;
  };
  const date = (k: 'startOn' | 'deliverOn', what: string): void => {
    if (!has(k)) return;
    const v = b[k];
    if (v === null || v === '') { t[k] = null; return; }
    const m = typeof v === 'string' ? DATE.exec(v) : null;
    const d = m === null ? null : new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    if (typeof v !== 'string' || d === null || d.toISOString().slice(0, 10) !== v) { problems.push(`${what} must be a date, as 2027-03-12`); return; }
    t[k] = v;
  };

  text('partyA', 120, 'The first party'); text('partyB', 120, 'The second party'); text('production', 160, 'The production');
  text('work', 1500, 'The work'); text('deliverables', 1500, 'What is delivered'); text('deliveryPlace', 200, 'Where it is delivered');
  if (has('feeMinor')) {
    const v = b['feeMinor'];
    if (v === null) t.feeMinor = null;
    else if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > MAX_MINOR) problems.push('The fee must be a whole, non-negative number of minor units');
    else t.feeMinor = v;
  }
  if (has('currency')) {
    const v = b['currency'];
    if (typeof v !== 'string' || !CURRENCY.test(v)) problems.push('The currency must be a three-letter code, like INR');
    else t.currency = v;
  }
  whole('advancePct', 0, 100, 'The advance'); whole('paymentDays', 0, 365, 'The days to pay');
  date('startOn', 'The start'); date('deliverOn', 'The delivery date');
  whole('graceDays', 0, 90, 'The grace period'); whole('lateCapPct', 0, 100, 'The most a delay can take off');
  whole('confidentialityYears', 0, 20, 'How long it stays confidential');
  if (has('latePctPerDay')) {
    const v = b['latePctPerDay'];
    if (v === null) t.latePctPerDay = null;
    else if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 10 || Math.round(v * 100) !== v * 100) {
      problems.push('The reduction for each late day must be a percentage from 0 to 10, to two decimal places');
    } else t.latePctPerDay = v;
  }
  if (problems.length === 0 && t.startOn !== null && t.deliverOn !== null && t.deliverOn < t.startOn) problems.push('The delivery date comes before the start');
  return problems.length > 0 ? { ok: false, problems } : { ok: true, terms: t };
}
