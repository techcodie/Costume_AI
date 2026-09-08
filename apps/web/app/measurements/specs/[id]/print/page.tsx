import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { apiFetch, readSession } from '../../../../../lib/proxy';
import { toDisplay, unitLabel } from '../../../../../lib/units';
import { BODY_REGIONS_HEAD_TO_TOE, REGION_LABELS } from '../../../../../lib/api';
import type { MeasurementSpecificationDetail } from '../../../../../lib/api';
import { easeFor, FIT_LABELS, GARMENT_PATTERNS } from '../../../../../lib/garment';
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
  const easeRows = Object.values(
    easeFor(spec.garmentType, spec.fitProfile, spec.easeOverrides, BODY_REGIONS_HEAD_TO_TOE),
  ).filter((row) => row.source !== 'none');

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
          <tr>
            <th>Point of Measure</th>
            <th>Points</th>
            {characterTable ? (
              <th>Value ({unitLabel('length', unit)})</th>
            ) : (
              spec.sizeLabels.map((label) => <th key={label}>{label}</th>)
            )}
            <th>Tolerance</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          {spec.poms.length === 0 ? (
            <tr><td colSpan={5}>No measurements recorded.</td></tr>
          ) : spec.poms.map((pom) => (
            <tr key={pom.id}>
              <td>{pom.pomName ?? '—'}</td>
              {/* Same en-dash pairing the editor's own table uses for "A–B" — the
                  production sheet and the editor must read as the same points. */}
              <td>{pom.startLabel !== null ? `${pom.startLabel}–${pom.endLabel}` : '—'}</td>
              {characterTable ? (
                <td>{toDisplay(pom.values[spec.baseSizeLabel]?.valueCm ?? pom.baseValueCm, unit, 'length')}</td>
              ) : (
                spec.sizeLabels.map((label) => (
                  <td key={label}>{toDisplay(pom.values[label]?.valueCm ?? null, unit, 'length')}</td>
                ))
              )}
              <td>{pom.toleranceCm === null ? '—' : `±${toDisplay(pom.toleranceCm, unit, 'length')}${unit}`}</td>
              <td>{pom.notes ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/*
        ── FIT ALLOWANCES (§31) ──
        
        Only for a specification whose costume has been chosen, and only the
        regions THAT costume encloses: a skirt's sheet has no chest allowance
        on it, because a skirt has no chest.

        Deliberately NOT a body/garment pair of columns. The table above is
        already this sheet's measurements, and a second differently-derived
        "body" column beside it would be two spellings of one fact — which is
        how a production sheet ends up disagreeing with itself in a fitting
        room. This says what was added and where; the numbers themselves stay
        in one place.

        The heading says "configured", not "standard". These are product
        defaults a department is expected to adjust, and an override is marked
        as one so a reader can tell a chosen number from an inherited one.
      */}
      {spec.garmentType !== null && easeRows.length > 0 ? (
        <>
          <h2 className="print-sheet__section-title">Fit Allowance</h2>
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
