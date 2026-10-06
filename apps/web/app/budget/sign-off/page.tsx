import type { Metadata } from 'next';

import { apiFetch, readSession } from '../../../lib/proxy';
import { productionHouseOf } from '../../../lib/production-house';
import type { BudgetResponse, CostumeTier } from '../../../lib/api';
import { differenceWords, wardrobeMinor, type WardrobeMinor } from '../../../lib/money';
import { MoneyFigure } from '../../../components/MoneyFigure';
import type { Variance } from '../../../components/BudgetingPage';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../components/SamplePrintNote';
import { ApiUnreachable, NoSessionPrint } from '../../../components/StatePanels';
import { PrintButtonClient } from '../../measurements/specs/[id]/print/PrintButtonClient';
import type { Draft } from '../../../components/DraftPicker';

/**
 * ══ THE WARDROBE SIGN-OFF SHEET — what a producer signs ══
 *
 * One page, printable, carrying every figure a producer initials and every
 * fact a supervisor needs to defend one of them out loud:
 *
 *   - the estimate, EXACT, by tier and by character, with the rate behind
 *     each tier and the buffer applied to it;
 *   - the rate card's version and SOURCE at the top — and when the source is
 *     the seed, the sheet says EXAMPLE RATES on the title line, because a
 *     producer must not be able to sign a page of somebody else's numbers;
 *   - what has been invoiced against each costume, and the difference with
 *     its sign in words — "under estimate", not a minus a reader has to
 *     interpret;
 *   - how many costumes the figures cover, from the derivation, as a count
 *     with its denominator, never a count of stored rows;
 *   - what is EXCLUDED and why: invoices on a span that no longer exists,
 *     invoices in another currency, costumes not costed. Each is a count, and
 *     the counts are printed even when they are zero, with the set they are
 *     zero out of;
 *   - "ESTIMATE — NOT A QUOTATION", in the title, because the total is a
 *     count of costumes multiplied by rates a production typed in as round
 *     numbers; it is reproducible to the paisa and accurate to nothing finer
 *     than the rates were.
 *
 * ── WHAT THIS IS NOT ──
 *
 * Not the breakdown print pages (the parser's own output) and not the
 * costume sheet (one costume, for a fitting). Nothing here comes from a
 * model: the money is the parser's cast structure times the rate card, read
 * from `/v1/scripts/:id/budget` and `/v1/scripts/:id/variance` at print time
 * and NEVER re-derived on this page — two derivations of one total is the
 * failure this codebase keeps meeting.
 *
 * ── THE TWO KINDS OF MONEY ──
 *
 * Only wardrobe money is on this sheet. API spend (USD, org-wide) has no
 * place on a page a producer signs for a production.
 *
 * ── THE SHEET MOUNTS NO PageShell ──
 *
 * So no sidebar prints. Signed out it renders `NoSessionPrint` — a refusal a
 * reader can tell from an empty sheet — and never a password field.
 */
export const dynamic = 'force-dynamic';

type Session = NonNullable<Awaited<ReturnType<typeof readSession>>>;

interface SpendRow { current: boolean; currency: string }

type Loaded =
  | { kind: 'no-session' }
  | { kind: 'unreachable'; what: string }
  | { kind: 'no-script' }
  | {
    kind: 'ok';
    session: Session;
    draft: Draft;
    budget: BudgetResponse;
    variance: Variance;
    /** Every current invoice row on this draft, for the denominators. */
    invoices: SpendRow[];
    house: string | null;
    demoOrg: boolean;
  };

async function load(wanted: string | undefined): Promise<Loaded> {
  const session = await readSession();
  if (session === null) return { kind: 'no-session' };
  const listed = await apiFetch<{ scripts: Draft[] }>(
    session, `/v1/projects/${session.projectId}/scripts`,
  );
  if (!listed.ok) return { kind: 'unreachable', what: 'the draft list' };
  const drafts = listed.body.scripts ?? [];
  const draft = drafts.find((d) => d.id === wanted) ?? drafts[0];
  if (draft === undefined) return { kind: 'no-script' };

  const [budget, variance, spend, org, house] = await Promise.all([
    apiFetch<BudgetResponse>(session, `/v1/scripts/${draft.id}/budget`),
    apiFetch<Variance>(session, `/v1/scripts/${draft.id}/variance`),
    apiFetch<{ entries: SpendRow[] }>(session, `/v1/scripts/${draft.id}/spend`),
    apiFetch<CurrentOrg>(session, '/v1/orgs/current'),
    productionHouseOf(session, session.projectId),
  ]);
  if (!budget.ok) return { kind: 'unreachable', what: 'the wardrobe estimate' };
  if (!variance.ok) return { kind: 'unreachable', what: 'the invoiced figures' };
  if (!spend.ok) return { kind: 'unreachable', what: 'the invoice ledger' };
  return {
    kind: 'ok',
    session,
    draft,
    budget: budget.body,
    variance: variance.body,
    invoices: spend.body.entries.filter((e) => e.current),
    house,
    demoOrg: isDemoOrg(org),
  };
}

function safeFileSegment(text: string): string {
  return text.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '');
}

export async function generateMetadata(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<Metadata> {
  const params = await searchParams;
  const wanted = typeof params['script'] === 'string' ? params['script'] : undefined;
  const loaded = await load(wanted);
  if (loaded.kind !== 'ok') return { title: 'Costume AI — Wardrobe Sign-off' };
  return { title: `CostumeAI_WardrobeSignOff_${safeFileSegment(loaded.draft.filename ?? loaded.draft.id)}` };
}

const TIER_LABEL: Record<CostumeTier, string> = {
  principal: 'Principal', supporting: 'Supporting', incidental: 'Incidental (one scene)',
};

export default async function SignOffSheet(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<React.ReactElement> {
  const params = await searchParams;
  const wanted = typeof params['script'] === 'string' ? params['script'] : undefined;
  const loaded = await load(wanted);

  if (loaded.kind === 'no-session') return <NoSessionPrint what="the wardrobe sign-off sheet" />;
  if (loaded.kind === 'unreachable') {
    return (
      <main className="print-sheet" data-testid="signoff-unreachable">
        <ApiUnreachable what={loaded.what} />
      </main>
    );
  }
  if (loaded.kind === 'no-script') {
    return (
      <main className="print-sheet" data-testid="signoff-no-script">
        <p>
          <b>No script in this project,</b> so there is no wardrobe to cost and nothing to
          sign. Upload a draft in Scene Studio; the sheet reads the current one.
        </p>
      </main>
    );
  }

  const { draft, budget, variance, invoices, house, demoOrg } = loaded;
  const W = wardrobeMinor;
  const printed = new Date();
  const rateCard = budget.rateCard;
  const currency = rateCard?.currency ?? variance.currency;
  const derived = budget.costumes.length;
  const seeded = rateCard?.source === 'seed';
  const bufferPct = rateCard === null ? null : rateCard.bufferBps / 100;
  const backHref = `/budget?script=${draft.id}`;

  /* Invoice denominators, from the ledger itself. */
  const orphaned = variance.orphanedRows;
  const wrongCurrency = variance.wrongCurrencyRows;
  const attachedInvoices = invoices.length - orphaned - wrongCurrency;

  const header = (
    <header className="print-sheet__header">
      <div className="print-sheet__org" data-testid="signoff-house">{house ?? '—'}</div>
      <SamplePrintNote demo={demoOrg} />
      <h1 className="print-sheet__title">Wardrobe budget — sign-off sheet</h1>
      <p
        className={`signoff__kind${seeded || rateCard === null ? '' : ' signoff__kind--own'}`}
        data-testid="signoff-kind"
        data-rate-source={rateCard?.source ?? 'none'}
      >
        {rateCard === null
          ? 'NO RATE CARD — nothing on this sheet is costed.'
          : seeded
            ? 'ESTIMATE AGAINST EXAMPLE RATES — not this production’s, and not a quotation.'
            : 'ESTIMATE — this production’s own rates, and not a quotation.'}
      </p>
      <dl className="print-sheet__meta">
        <dt>Script</dt>
        <dd data-testid="signoff-script">
          {draft.filename ?? draft.id}
          {draft.sceneCount === null ? '' : ` · ${draft.sceneCount} scene${draft.sceneCount === 1 ? '' : 's'}`}
        </dd>
        <dt>Printed</dt>
        <dd data-testid="signoff-printed">
          {/* UTC, and labelled: the server's clock, not the producer's. A bare
              date here printed 2026-10-06 at 03:00 IST on the 7th. */}
          <span className="budgeting__num">
            {printed.toISOString().slice(0, 16).replace('T', ' ')} UTC
          </span>
          {' '}— the figures as stored at this moment, not a decision date
        </dd>
        <dt>Rate card</dt>
        <dd data-testid="signoff-rate-card">
          {rateCard === null
            ? 'none entered'
            : `version ${rateCard.version} · ${seeded ? 'EXAMPLE RATES (seeded)' : 'entered by this production'} · ${rateCard.currency}`}
        </dd>
        {rateCard === null ? null : (
          <>
            <dt>Per costume</dt>
            <dd data-testid="signoff-rates">
              principal <MoneyFigure minor={W(rateCard.costume.principal)} currency={currency} kind="estimate" />
              {' · '}supporting <MoneyFigure minor={W(rateCard.costume.supporting)} currency={currency} kind="estimate" />
              {' · '}incidental <MoneyFigure minor={W(rateCard.costume.incidental)} currency={currency} kind="estimate" />
            </dd>
            <dt>Principals counted</dt>
            <dd data-testid="signoff-principals">
              {rateCard.principalCount} — entered on the rate card; the top {rateCard.principalCount} by
              scenes spoken in. A character who speaks in one scene is incidental.
            </dd>
            <dt>Buffer</dt>
            <dd data-testid="signoff-buffer-rate">{bufferPct}% of each costume, floored to the minor unit</dd>
            {rateCard.totalBudget !== null ? (
              <>
                <dt>Ceiling (entered)</dt>
                <dd data-testid="signoff-ceiling">
                  <MoneyFigure minor={W(rateCard.totalBudget)} currency={currency} kind="ceiling" />
                </dd>
              </>
            ) : null}
          </>
        )}
      </dl>
    </header>
  );

  /* ── CANNOT ESTIMATE: a sheet that refuses, so the refusal is what prints ── */
  if (budget.budget.status !== 'ok') {
    return (
      <main className="print-sheet" data-testid="signoff-sheet" data-state="cannot-estimate">
        <PrintButtonClient backHref={backHref} backLabel="Back to Budget vs Actual" />
        {header}
        <section className="signoff__refusal" data-testid="signoff-cannot-estimate">
          <b>CANNOT ESTIMATE.</b> {budget.budget.detail} {derived} costume
          {derived === 1 ? '' : 's'} from the parse {derived === 1 ? 'is' : 'are'} waiting on
          rates. There is no figure on this sheet to sign.
        </section>
        <p className="signoff__counts" data-testid="signoff-invoice-counts">
          Invoices recorded on this draft: {invoices.length} · attached to a current costume:{' '}
          {attachedInvoices} · naming a costume that no longer exists: {orphaned} · in another
          currency: {wrongCurrency}. None is compared, because there is nothing to compare it to.
        </p>
        <Signatures />
        <Footer />
      </main>
    );
  }

  const est = budget.budget;
  const v = variance;
  const invoicedByCostume = new Map(
    v.status === 'ok'
      ? v.perChange.map((c) => [c.costumeId, c.invoicedMinor] as const)
      : [],
  );

  /* ── BY TIER: the whole of the total, decomposed once, with the rate shown ── */
  const tierRows = est.byTier.map((t) => {
    const rate = rateCard === null ? null : rateCard.costume[t.tier];
    const bufferEach = rate === null || rateCard === null
      ? null
      : Math.floor((rate * rateCard.bufferBps) / 10000);
    return { ...t, rate, bufferEach };
  });
  const tierSum = tierRows.reduce((n, t) => n + t.total, 0);
  const tierCostumes = tierRows.reduce((n, t) => n + t.costumes, 0);

  /* ── BY CHARACTER: grouped from the costumes the API costed, nothing re-derived ── */
  const byCharacter = new Map<string, {
    tier: CostumeTier; costumes: number; scenes: number;
    estimate: WardrobeMinor; invoiced: WardrobeMinor | null;
  }>();
  for (const c of est.costumes) {
    const row = byCharacter.get(c.character) ?? {
      tier: c.tier, costumes: 0, scenes: 0, estimate: W(0), invoiced: null,
    };
    row.costumes += 1;
    row.scenes += c.sceneCount;
    row.estimate = W(row.estimate + c.total);
    const inv = invoicedByCostume.get(c.costumeId) ?? null;
    if (inv !== null) row.invoiced = W((row.invoiced ?? W(0)) + inv);
    byCharacter.set(c.character, row);
  }
  const characterRows = [...byCharacter.entries()]
    .sort((a, b) => b[1].estimate - a[1].estimate || a[0].localeCompare(b[0]));
  const characterSum = characterRows.reduce((n, [, r]) => n + r.estimate, 0);

  return (
    <main className="print-sheet" data-testid="signoff-sheet" data-state="ok" data-currency={currency}>
      <PrintButtonClient backHref={backHref} backLabel="Back to Budget vs Actual" />
      {header}

      {/* ── THE FIGURES A PRODUCER INITIALS ── */}
      <dl className="signoff__figures">
        <div>
          <dt>Estimated wardrobe</dt>
          <dd>
            <MoneyFigure minor={W(est.total)} currency={currency} kind="estimate" testid="signoff-total" />
            <span className="signoff__sub" data-testid="signoff-total-basis">
              {est.costumesCosted} of {derived} costumes costed · subtotal{' '}
              <MoneyFigure minor={W(est.subtotal)} currency={currency} kind="estimate" />
              {' '}+ buffer <MoneyFigure minor={W(est.buffer)} currency={currency} kind="estimate" />
            </span>
          </dd>
        </div>
        <div>
          <dt>Invoiced to date</dt>
          <dd>
            <MoneyFigure minor={W(v.invoicedMinor)} currency={currency} kind="invoiced" fractionDigits={2} testid="signoff-invoiced" />
            <span className="signoff__sub" data-testid="signoff-coverage">
              {v.costumesInvoiced} of {v.costumesTotal} costumes carry an invoice
            </span>
          </dd>
        </div>
        {v.status === 'ok' ? (
          <div>
            <dt>Invoiced − estimated</dt>
            <dd>
              <MoneyFigure
                minor={W(v.invoicedMinor - v.estimateMinor)} currency={currency}
                kind="difference" fractionDigits={2} testid="signoff-difference"
              />
              <span
                className="signoff__sub"
                data-testid="signoff-difference-sign"
                data-sign={differenceWords(v.invoicedMinor - v.estimateMinor).sign}
              >
                {differenceWords(v.invoicedMinor - v.estimateMinor).word}
                {v.costumesInvoiced < v.costumesTotal
                  ? ` — ${v.costumesTotal - v.costumesInvoiced} costumes have no invoice yet, so this is not a variance`
                  : ''}
              </span>
            </dd>
          </div>
        ) : null}
        {est.remaining !== null ? (
          <div>
            <dt>Ceiling − estimate</dt>
            <dd>
              <MoneyFigure minor={W(est.remaining)} currency={currency} kind="difference" testid="signoff-remaining" />
              <span className="signoff__sub">against the entered ceiling, not against spend</span>
            </dd>
          </div>
        ) : null}
      </dl>

      {/* ── BY TIER ── */}
      <section className="print-sheet__block" data-testid="signoff-by-tier">
        <h2 className="print-sheet__section-title">By tier — the whole total, once</h2>
        <table className="print-sheet__table signoff__table">
          <thead>
            <tr>
              <th>Tier</th><th className="is-num">Costumes</th><th className="is-num">Rate each</th>
              <th className="is-num">Buffer each</th><th className="is-num">Tier total</th>
            </tr>
          </thead>
          <tbody>
            {tierRows.map((t) => (
              <tr key={t.tier} data-testid="signoff-tier-row" data-tier={t.tier} data-costumes={t.costumes} data-total={t.total}>
                <td>{TIER_LABEL[t.tier]}</td>
                <td className="is-num">{t.costumes}</td>
                <td className="is-num">
                  {t.rate === null ? '—' : <MoneyFigure minor={W(t.rate)} currency={currency} kind="estimate" />}
                </td>
                <td className="is-num">
                  {t.bufferEach === null ? '—' : <MoneyFigure minor={W(t.bufferEach)} currency={currency} kind="estimate" />}
                </td>
                <td className="is-num"><MoneyFigure minor={W(t.total)} currency={currency} kind="estimate" /></td>
              </tr>
            ))}
            <tr className="is-sum" data-testid="signoff-tier-sum" data-costumes={tierCostumes} data-total={tierSum}>
              <td>Total</td>
              <td className="is-num">{tierCostumes}</td>
              <td /><td />
              <td className="is-num"><MoneyFigure minor={W(tierSum)} currency={currency} kind="estimate" /></td>
            </tr>
          </tbody>
        </table>
      </section>

      {/* ── BY CHARACTER ── */}
      <section className="print-sheet__block" data-testid="signoff-by-character">
        <h2 className="print-sheet__section-title">By character — tier, costumes, estimate, invoiced</h2>
        <table className="print-sheet__table signoff__table">
          <thead>
            <tr>
              <th>Character</th><th>Tier</th><th className="is-num">Costumes</th>
              <th className="is-num">Scenes</th><th className="is-num">Estimated</th>
              <th className="is-num">Invoiced</th><th>Difference</th>
            </tr>
          </thead>
          <tbody>
            {characterRows.map(([character, r]) => (
              <tr key={character} data-testid="signoff-character-row" data-character={character} data-estimate={r.estimate}>
                <td>{character}</td>
                <td>{r.tier}</td>
                <td className="is-num">{r.costumes}</td>
                <td className="is-num">{r.scenes}</td>
                <td className="is-num"><MoneyFigure minor={r.estimate} currency={currency} kind="estimate" /></td>
                <td className="is-num">
                  {r.invoiced === null
                    ? <span className="print-sheet__unset" data-testid="signoff-uninvoiced">not invoiced</span>
                    : <MoneyFigure minor={r.invoiced} currency={currency} kind="invoiced" fractionDigits={2} />}
                </td>
                <td>
                  {r.invoiced === null
                    ? '—'
                    : (
                      <span data-sign={differenceWords(r.invoiced - r.estimate).sign}>
                        <MoneyFigure minor={W(r.invoiced - r.estimate)} currency={currency} kind="difference" fractionDigits={2} />
                        {' '}{differenceWords(r.invoiced - r.estimate).word}
                      </span>
                    )}
                </td>
              </tr>
            ))}
            <tr className="is-sum" data-testid="signoff-character-sum" data-estimate={characterSum}>
              <td>Total</td><td />
              <td className="is-num">{est.costumesCosted}</td>
              <td />
              <td className="is-num"><MoneyFigure minor={W(characterSum)} currency={currency} kind="estimate" /></td>
              <td className="is-num"><MoneyFigure minor={W(v.invoicedMinor)} currency={currency} kind="invoiced" fractionDigits={2} /></td>
              <td />
            </tr>
          </tbody>
        </table>
      </section>

      {/* ── WHAT IS NOT IN THE FIGURES ABOVE, counted with its denominator ── */}
      <section className="print-sheet__block" data-testid="signoff-exclusions">
        <h2 className="print-sheet__section-title">Not in the figures above</h2>
        <p className="signoff__counts" data-testid="signoff-invoice-counts">
          Invoices recorded on this draft: {invoices.length} · attached to a current costume:{' '}
          {attachedInvoices} · naming a costume that no longer exists: {orphaned}
          {v.status === 'ok' && orphaned > 0 ? (
            <> (worth <MoneyFigure minor={W(v.orphanedMinor)} currency={currency} kind="invoiced" fractionDigits={2} />, excluded)</>
          ) : ''}
          {' '}· in another currency: {wrongCurrency} (not converted — this system holds no exchange rate).
        </p>
        <p className="signoff__counts" data-testid="signoff-not-costed">
          Costumes not costed: {est.notCosted.length} of {derived}
          {est.notCosted.length > 0
            ? ` — ${est.notCosted.map((n) => `${n.character} (${n.reason.replace(/_/g, ' ')})`).join(', ')}`
            : ''}.
          {' '}Garments described by the model: a description only, never a cost input.
        </p>
      </section>

      <Signatures />
      <Footer />
    </main>
  );
}

/** Pencil lines. No name is printed that nobody signed. */
function Signatures(): React.ReactElement {
  return (
    <section className="print-sheet__block signoff__sign" data-testid="signoff-signatures">
      <dl className="print-sheet__sign">
        <dt>Producer</dt>
        <dd />
        <dt>Date</dt>
        <dd />
        <dt>Costume supervisor</dt>
        <dd />
        <dt>Date</dt>
        <dd />
      </dl>
    </section>
  );
}

function Footer(): React.ReactElement {
  return (
    <footer className="signoff__footer" data-testid="signoff-footer">
      Printed from Costume AI. Every estimate on this sheet is the parser&rsquo;s cast structure
      (which characters speak in which scenes) multiplied by the rate card named above; no model
      produced any figure. An estimate, not a quotation: the rates are the production&rsquo;s
      round numbers and the total is exactly as accurate as they are. API spend in dollars
      is not on this sheet.
    </footer>
  );
}
