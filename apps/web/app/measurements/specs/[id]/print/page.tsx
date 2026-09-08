import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { apiFetch, readSession } from '../../../../../lib/proxy';
import { toDisplay, unitLabel } from '../../../../../lib/units';
import { BODY_REGIONS_HEAD_TO_TOE, REGION_LABELS } from '../../../../../lib/api';
import type { MeasurementSpecificationDetail } from '../../../../../lib/api';
import { easeFor, FIT_LABELS, GARMENT_PATTERNS } from '../../../../../lib/garment';
import { bodyByRegion, fitForPom } from '../../../../../lib/fit';
import { PrintButtonClient } from './PrintButtonClient';

export const dynamic = 'force-dynamic';

/**
 * The printable production sheet — a route of its own, not a modal, so
 * Cmd/Ctrl+P (or "Save as PDF" from the browser's own print dialog) is the
 * entire export pipeline. No PDF library was added: this repository had
 * NONE (no jsPDF, no puppeteer, no @react-pdf) before this feature, and a
 * browser's own print-to-PDF already produces a clean, real PDF with zero
 * new dependency — the "don't add a dependency without saying why" rule
 * cuts the other way just as hard when the zero-dependency path already
 * does the job.
 */

/** Same sanitiser the editor's own "Export JSON"/"Export CSV" filenames
 * already use (`spec.name.replace(/[^a-z0-9]+/gi, '-')`) — reused here
 * rather than inventing a second convention for turning a spec name into
 * something safe in a filename. */
function safeFileSegment(text: string): string {
  return text.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '');
}

/**
 * `CostumeAI_<Specification>_<Character>` or `..._SizeChart` for a generic
 * chart — this becomes the page's `<title>`, not a literal downloaded
 * filename: a browser's "Save as PDF" reliably seeds its filename FIELD from
 * `document.title` (Chrome, Edge, Firefox), but nothing in a print dialog
 * lets a page force the actual saved name, so this is a sensible DEFAULT,
 * not a promise of exact control — see this file's other doc comment on why
 * no PDF library was added to try to claim that control artificially.
 */
function buildDocumentTitle(
  spec: Pick<MeasurementSpecificationDetail, 'name' | 'characterId' | 'characterName' | 'sizeLabels'>,
): string {
  const characterTable = spec.characterId !== null && spec.sizeLabels.length === 1;
  const suffix = characterTable ? safeFileSegment(spec.characterName ?? 'Character') : 'SizeChart';
  return `CostumeAI_${safeFileSegment(spec.name)}_${suffix}`;
}

/** One consistent shape regardless of whether a session exists — every
 * field is independently nullable rather than the shape itself varying, so
 * each caller below narrows only the ONE field it actually needs instead of
 * relying on cross-field narrowing through a destructured union. Wrapped in
 * `cache()` so `generateMetadata` and the page component share ONE fetch per
 * request instead of two — `apiFetch` itself always sends `cache: 'no-store'`
 * (this data must never read stale), so without this the title and the body
 * would otherwise hit the API separately. */
const loadPrintData = cache(async (id: string): Promise<{
  session: Awaited<ReturnType<typeof readSession>>;
  detailResult: Awaited<ReturnType<typeof apiFetch<MeasurementSpecificationDetail>>> | null;
  orgResult: Awaited<ReturnType<typeof apiFetch<{ name: string }>>> | null;
}> => {
  const session = await readSession();
  if (session === null) return { session: null, detailResult: null, orgResult: null };
  const [detailResult, orgResult] = await Promise.all([
    apiFetch<MeasurementSpecificationDetail>(session, `/v1/measurement-specifications/${id}`),
    apiFetch<{ name: string }>(session, '/v1/orgs/current'),
  ]);
  return { session, detailResult, orgResult };
});

export async function generateMetadata(
  { params }: { params: Promise<{ id: string }> },
): Promise<Metadata> {
  const { id } = await params;
  const { detailResult } = await loadPrintData(id);
  if (detailResult === null || !detailResult.ok) return { title: 'Costume AI — Production Sheet' };
  return { title: buildDocumentTitle(detailResult.body) };
}

export default async function PrintableSpecPage(
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { session, detailResult, orgResult } = await loadPrintData(id);
  if (session === null || detailResult === null || orgResult === null) {
    return <main className="print-sheet"><p>Not signed in.</p></main>;
  }
  if (detailResult.status === 404) notFound();
  if (!detailResult.ok) return <main className="print-sheet"><p>Could not load this specification.</p></main>;

  const spec = detailResult.body;
  const orgName = orgResult.ok ? orgResult.body.name : 'Production House';
  const unit = spec.preferredUnit;
  const characterTable = spec.characterId !== null && spec.sizeLabels.length === 1;
  /**
   * The allowances this costume actually carries. The SAME function the
   * simulation calls, with the same three inputs off the same specification —
   * so a number a supervisor reads on this sheet and a garment outline they
   * saw on the screen cannot be two calculations that agree by coincidence.
   *
   * `source: 'none'` is a region this garment does not enclose, and those are
   * dropped rather than printed as zero: an allowance of nothing and a region
   * that was never asked about are different facts, and only one of them
   * belongs on a production sheet.
   */
  const ease = easeFor(spec.garmentType, spec.fitProfile, spec.easeOverrides, BODY_REGIONS_HEAD_TO_TOE);
  const easeRows = Object.values(ease).filter((row) => row.source !== 'none');
  /**
   * ── AND THE SAME `fitForPom` THE TABLE AND THE FIGURE CALL ──
   *
   * The sheet does not add a body to an ease. It asks the one function, per
   * measurement, per size, exactly as the editor does — which is what makes
   * "the print output matches the UI" a property of there being one
   * calculation rather than a thing anybody has to keep checking.
   */
  const counts: Partial<Record<string, number>> = {};
  for (const [region, entry] of Object.entries(bodyByRegion(spec.poms, spec.baseSizeLabel))) {
    if (entry !== undefined) counts[region] = entry.count;
  }
  const fitAt = (pom: typeof spec.poms[number], label: string) => fitForPom(pom, label, ease, counts);
  /** A derived figure, or an em dash. Never a zero standing in for a region
   * this costume does not reach — a cutter reads those differently. */
  const derived = (cm: number | null, applied: boolean): string =>
    applied && cm !== null ? toDisplay(cm, unit, 'length') : '—';
  /** An allowance somebody set by hand, marked the same way the editor marks it
   * — an asterisk, because this page prints in black and a colour is not a
   * marker on paper. Explained under the allowance table below. */
  const easeText = (fit: ReturnType<typeof fitAt>): string =>
    fit.status !== 'applied' || fit.easeCm === null
      ? '—'
      : `${toDisplay(fit.easeCm, unit, 'length')}${fit.source === 'override' ? '*' : ''}`;
  /* Only worth three columns when a costume has actually been chosen; with no
     garment type there is nothing to derive and the sheet stays the size chart
     it has always been. */
  const showsFit = spec.garmentType !== null;

  return (
    <main className="print-sheet">
      <PrintButtonClient />

      <header className="print-sheet__header">
        <div className="print-sheet__org">{orgName}</div>
        <h1 className="print-sheet__title">{spec.name}</h1>
        <dl className="print-sheet__meta">
          {spec.sceneSlug !== null ? (
            <>
              <dt>Scene</dt>
              <dd data-testid="print-scene">{spec.sceneSlug}</dd>
            </>
          ) : null}
          {spec.characterName !== null ? (
            <>
              <dt>Character</dt>
              <dd data-testid="print-character">{spec.characterName}</dd>
            </>
          ) : null}
          {spec.locationNote !== null || spec.sceneLocation !== null ? (
            <>
              <dt>Location</dt>
              <dd data-testid="print-location">{spec.locationNote ?? spec.sceneLocation}</dd>
            </>
          ) : null}
          {spec.categoryName !== null ? (
            <>
              <dt>Category</dt>
              <dd>{spec.categoryName}</dd>
            </>
          ) : null}
          {spec.section !== null ? (
            <>
              <dt>Section</dt>
              <dd data-testid="print-section">{spec.section === 'upper' ? 'Upper Body' : 'Bottom'}</dd>
            </>
          ) : null}
          {/* Only when a costume has actually been chosen. A sheet that
              printed "Garment: Not set" on every specification would be a row
              of noise on the ones nobody has classified, which is most of
              them. */}
          {spec.garmentType !== null ? (
            <>
              <dt>Garment</dt>
              <dd data-testid="print-garment">{GARMENT_PATTERNS[spec.garmentType].label}</dd>
              <dt>Fit</dt>
              <dd data-testid="print-fit">{FIT_LABELS[spec.fitProfile]}</dd>
            </>
          ) : null}
          <dt>Status</dt>
          <dd data-testid="print-status">{spec.status === 'final' ? 'FINALIZED' : 'Draft'}</dd>
          <dt>Date</dt>
          <dd>{new Date().toLocaleDateString()}</dd>
        </dl>
      </header>

      <h2 className="print-sheet__section-title">
        {characterTable ? 'Character Measurements' : 'Size Chart'}
      </h2>
      <table className="print-sheet__table" data-testid="print-table">
        <thead>
          {/*
            ── BODY, EASE, GARMENT — THE SAME THREE THE SCREEN SHOWED ──

            Added to the sheet's own measurement table rather than printed as a
            second table beside it: two tables carrying "body" would be two
            spellings of one fact, which is how a production sheet ends up
            disagreeing with itself in a fitting room.

            Only when a costume has been chosen. With no garment type there is
            no allowance to state, and three columns of em dashes on every
            unclassified specification would be noise.
          */}
          <tr>
            <th>Point of Measure</th>
            <th>Points</th>
            {characterTable ? (
              <>
                <th>Body ({unitLabel('length', unit)})</th>
                {showsFit ? <th>Ease</th> : null}
                {showsFit ? <th>Garment</th> : null}
              </>
            ) : (
              <>
                {showsFit ? <th>Ease</th> : null}
                {spec.sizeLabels.map((label) => (
                  <th key={label}>{label}{showsFit ? <div className="print-sheet__sub">body / garment</div> : null}</th>
                ))}
              </>
            )}
            <th>Tolerance</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          {spec.poms.length === 0 ? (
            <tr><td colSpan={5}>No measurements recorded.</td></tr>
          ) : spec.poms.map((pom) => {
            const fit = fitAt(pom, spec.baseSizeLabel);
            return (
            <tr
              key={pom.id}
              data-testid={`print-pom-${pom.startLabel ?? ''}${pom.endLabel ?? ''}`}
              data-body-cm={fit.bodyCm === null ? '' : fit.bodyCm.toFixed(2)}
              data-ease-cm={fit.easeCm === null ? '' : fit.easeCm.toFixed(2)}
              data-garment-cm={fit.garmentCm === null ? '' : fit.garmentCm.toFixed(2)}
              data-fit-status={fit.status}
            >
              <td>{pom.pomName ?? '—'}</td>
              {/* Same en-dash pairing the editor's own table uses for "A–B" — the
                  production sheet and the editor must read as the same points. */}
              <td>{pom.startLabel !== null ? `${pom.startLabel}–${pom.endLabel}` : '—'}</td>
              {characterTable ? (
                <>
                  <td>{toDisplay(fit.bodyCm, unit, 'length')}</td>
                  {showsFit ? <td>{easeText(fit)}</td> : null}
                  {showsFit ? (
                    <td className="print-sheet__garment">{derived(fit.garmentCm, fit.status === 'applied')}</td>
                  ) : null}
                </>
              ) : (
                <>
                  {showsFit ? <td>{easeText(fit)}</td> : null}
                  {spec.sizeLabels.map((label) => {
                    const sized = fitAt(pom, label);
                    return (
                      <td key={label} data-garment-cm={sized.garmentCm === null ? '' : sized.garmentCm.toFixed(2)}>
                        {toDisplay(pom.values[label]?.valueCm ?? null, unit, 'length')}
                        {showsFit ? (
                          <div className="print-sheet__garment">
                            {derived(sized.garmentCm, sized.status === 'applied')}
                          </div>
                        ) : null}
                      </td>
                    );
                  })}
                </>
              )}
              {/*
                TOLERANCE IS NOT PART OF THE SUM. It is a manufacturing
                allowance a tailor works to, printed in its own column and never
                added to anything — `fitForPom` does not read this field at all,
                which is why the promise costs nothing to keep.
              */}
              <td>{pom.toleranceCm === null ? '—' : `±${toDisplay(pom.toleranceCm, unit, 'length')}${unit}`}</td>
              <td>{pom.notes ?? ''}</td>
            </tr>
            );
          })}
        </tbody>
      </table>

      {/*
        ── WHERE THE ALLOWANCES CAME FROM (§31, §49) ──

        NOT a second copy of the calculation. The measurement table above is
        this sheet's one detailed source: body, ease and garment, per
        measurement. This block answers the other question — what this COSTUME
        is configured to carry, and which of those figures somebody set by hand
        — and it covers regions no measurement on this sheet uses, which the
        table above has no row for.

        Only for a specification whose costume has been chosen, and only the
        regions THAT costume encloses: a skirt's sheet has no chest allowance
        on it, because a skirt has no chest.

        The heading says "configured", not "standard". These are product
        defaults a department is expected to adjust, and an override is marked
        as one so a reader can tell a chosen number from an inherited one.
      */}
      {spec.garmentType !== null && easeRows.length > 0 ? (
        <>
          <h2 className="print-sheet__section-title">Fit Allowance</h2>
          <p className="print-sheet__note">
            Configured defaults for this garment and fit. An allowance marked
            <strong> *</strong> above was set by hand for this specification.
          </p>
          <table className="print-sheet__table" data-testid="print-ease-table">
            <thead>
              <tr>
                <th>Region</th>
                <th>Ease ({unitLabel('length', unit)})</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {easeRows.map((row) => (
                <tr key={row.region} data-testid={`print-ease-${row.region}`}>
                  <td>{REGION_LABELS[row.region]}</td>
                  <td>{toDisplay(row.cm, unit, 'length')}</td>
                  <td>
                    {row.source === 'override'
                      ? `Override (configured ${toDisplay(row.profileCm, unit, 'length')})`
                      : 'Configured default'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}

      <footer className="print-sheet__footer">
        Generated by Costume AI — not a substitute for a fitting. Values in {unit === 'cm' ? 'centimetres' : 'inches'}.
      </footer>
    </main>
  );
}
