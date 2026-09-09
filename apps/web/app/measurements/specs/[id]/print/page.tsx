import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { apiFetch, readSession } from '../../../../../lib/proxy';
import { toDisplay, unitLabel } from '../../../../../lib/units';
import { BODY_REGIONS_HEAD_TO_TOE } from '../../../../../lib/api';
import type { MeasurementSpecificationDetail } from '../../../../../lib/api';
import { garmentFit, resolveGarments, FIT_LABELS, GARMENT_PATTERNS } from '../../../../../lib/garment';
import { bodyByRegion, fitForPom, pomBodyCm } from '../../../../../lib/fit';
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
  /**
   * ── EVERY GARMENT OF THIS COSTUME, AND THE SAME `fitForPom` THE SCREEN CALLS ──
   *
   * `resolveGarments` is the one place a specification becomes a list of
   * garments, whether it has explicit rows or only its own two columns — so
   * this route has no idea which kind it is printing, exactly like the editor.
   *
   * The sheet does not add a body to an ease. It asks the one function, per
   * garment, per measurement, per size, which is what makes "the print output
   * matches the UI" a property of there being one calculation rather than a
   * thing anybody has to keep checking.
   */
  const garments = resolveGarments(spec).map((config) => garmentFit(config, BODY_REGIONS_HEAD_TO_TOE));
  const counts: Partial<Record<string, number>> = {};
  for (const [region, entry] of Object.entries(bodyByRegion(spec.poms, spec.baseSizeLabel))) {
    if (entry !== undefined) counts[region] = entry.count;
  }
  const fitAt = (
    garment: typeof garments[number], pom: typeof spec.poms[number], label: string,
  ) => fitForPom(pom, label, garment, counts);
  /** A derived figure, or an em dash. Never a zero standing in for a region
   * this costume does not reach — a cutter reads those differently. */
  const derived = (cm: number | null, applied: boolean): string =>
    applied && cm !== null ? toDisplay(cm, unit, 'length') : '—';
  /**
   * ── AN ALLOWANCE, AND WHERE IT WAS DECIDED ──
   *
   * TWO markers, not one, and the second is not decoration. Once an allowance
   * can be set on the recurring garment as well as on this costume, a single
   * "set by hand" asterisk would mark one of them and leave the other bare —
   * and a bare cell would then read as a product default when it is nothing of
   * the kind. A partially applied marker does not leave the unmarked case
   * neutral; it teaches the reader that unmarked means something, and here that
   * something would be false.
   *
   *   *  set for THIS costume
   *   †  set on the garment itself, so it applies wherever the garment is worn
   *
   * Printed rather than coloured because this page prints in black.
   */
  const EASE_MARK: Record<string, string> = { override: '*', garment: '\u2020' };
  const easeText = (fit: ReturnType<typeof fitAt>): string =>
    fit.status !== 'applied' || fit.easeCm === null
      ? '—'
      : `${toDisplay(fit.easeCm, unit, 'length')}${EASE_MARK[fit.source] ?? ''}`;
  /**
   * A garment is worth its own section when there is something to derive.
   *
   * A specification nobody has classified resolves to one garment with no type
   * — a default, not a decision — and a section for it would be a page of em
   * dashes under a heading saying "Not set". The sheet stays the size chart it
   * has always been for those, which is most of them.
   */
  const printed = garments.filter((g) => g.config.type !== null);
  const showsFit = printed.length > 0;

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
          {showsFit ? (
            <>
              <dt>{printed.length === 1 ? 'Garment' : 'Garments'}</dt>
              <dd data-testid="print-garment">
                {printed.map((g) => g.config.name).join(', ')}
              </dd>
              <dt>Fit</dt>
              <dd data-testid="print-fit">
                {printed.length === 1
                  ? FIT_LABELS[printed[0]?.config.fit ?? 'regular']
                  : printed.map((g) => `${g.config.name}: ${FIT_LABELS[g.config.fit]}`).join(' · ')}
              </dd>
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
              <th>Body ({unitLabel('length', unit)})</th>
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
            <tr
              key={pom.id}
              data-testid={`print-pom-${pom.startLabel ?? ''}${pom.endLabel ?? ''}`}
              data-body-cm={(pomBodyCm(pom, spec.baseSizeLabel) ?? Number.NaN).toFixed(2)}
            >
              <td>{pom.pomName ?? '—'}</td>
              {/* Same en-dash pairing the editor's own table uses for "A–B" — the
                  production sheet and the editor must read as the same points. */}
              <td>{pom.startLabel !== null ? `${pom.startLabel}–${pom.endLabel}` : '—'}</td>
              {characterTable ? (
                <td>{toDisplay(pomBodyCm(pom, spec.baseSizeLabel), unit, 'length')}</td>
              ) : (
                spec.sizeLabels.map((label) => (
                  <td key={label}>{toDisplay(pom.values[label]?.valueCm ?? null, unit, 'length')}</td>
                ))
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
          ))}
        </tbody>
      </table>

      {/*
        ── ONE SECTION PER GARMENT (§36) ──

        The table above is the ACTOR: measured once, printed once, belonging to
        no garment. Each block below is one piece of the costume and repeats the
        body value it starts from, because a cutter working on the jacket should
        not have to hold the shirt's page open to see what 100 was.

        That repetition is a rendering choice and nothing else — there is one
        stored body, and every figure on this page comes from the same
        `fitForPom` the screen calls. The proof is arithmetic a reader can do:
        the Body column is identical in every block.

        Only the regions a garment encloses appear in its block. A skirt's
        section has no chest row, because a skirt has no chest.
      */}
      {printed.map((garment) => {
        const rows = spec.poms
          .map((pom) => ({ pom, fit: fitAt(garment, pom, spec.baseSizeLabel) }))
          .filter((row) => row.fit.status === 'applied');
        const hasOverride = rows.some((row) => row.fit.source === 'override');
        const hasPieceEase = rows.some((row) => row.fit.source === 'garment');
        const identity = garment.config.identity;
        /* Every OTHER costume this piece is worn in. The current one is
           excluded by id, never by position — two costumes of one production
           can share a name, and a scene is not identified by where it sits in
           a list. */
        const elsewhere = (identity?.usage ?? [])
          .filter((usage) => usage.specificationId !== spec.id);
        return (
          <section key={garment.config.id} data-testid={`print-garment-${garment.config.id}`}>
            <h2 className="print-sheet__section-title">{garment.config.name}</h2>
            <p className="print-sheet__note">
              {garment.config.type === null ? 'No type' : GARMENT_PATTERNS[garment.config.type].label}
              {' · '}
              {FIT_LABELS[garment.config.fit]} fit
              {/* WHOSE decision that fit was. "Relaxed" alone does not say
                  whether this costume chose it or inherited it, and those send
                  a supervisor to two different places to change it. */}
              {garment.config.fitSource === 'scene' ? ' (set for this costume)' : null}
              {garment.config.fitSource === 'garment' ? ' (the garment\u2019s own default)' : null}
              {' · '}
              allowances are configured defaults for this garment and fit
              {hasPieceEase ? <>, those marked <strong>†</strong> were set on the garment</> : null}
              {hasOverride ? <>, and those marked <strong>*</strong> were set for this costume</> : null}.
            </p>
            {/*
              ── THE SAME PIECE, IN OTHER SCENES ──

              Printed as a line and not a table, because the production
              information on this sheet is THIS scene's fitting. What the line
              adds is the one thing a scene-specific sheet cannot say on its
              own: that the jacket in the fitting room is the jacket from two
              other days, so nobody orders a second one.
            */}
            {elsewhere.length > 0 ? (
              <p
                className="print-sheet__note"
                data-testid={`print-garment-elsewhere-${garment.config.id}`}
              >
                Also worn in: {elsewhere.map((usage) => (
                  usage.sceneDisplayNumber !== null
                    ? `Scene ${usage.sceneDisplayNumber}`
                    : usage.sceneSlug ?? usage.specificationName
                )).join(' · ')}
              </p>
            ) : null}
            {rows.length === 0 ? (
              <p className="print-sheet__note" data-testid={`print-garment-empty-${garment.config.id}`}>
                No measurement on this sheet is in a region this garment covers.
              </p>
            ) : (
              <table className="print-sheet__table" data-testid={`print-fit-table-${garment.config.id}`}>
                <thead>
                  <tr>
                    <th>Point of Measure</th>
                    <th>Body ({unitLabel('length', unit)})</th>
                    <th>Ease</th>
                    <th>Garment</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ pom, fit }) => (
                    <tr
                      key={pom.id}
                      data-testid={`print-fit-${garment.config.id}-${pom.startLabel ?? ''}${pom.endLabel ?? ''}`}
                      data-body-cm={fit.bodyCm === null ? '' : fit.bodyCm.toFixed(2)}
                      data-ease-cm={fit.easeCm === null ? '' : fit.easeCm.toFixed(2)}
                      data-garment-cm={fit.garmentCm === null ? '' : fit.garmentCm.toFixed(2)}
                      data-fit-status={fit.status}
                    >
                      <td>{pom.pomName ?? '—'}</td>
                      <td>{toDisplay(fit.bodyCm, unit, 'length')}</td>
                      <td>{easeText(fit)}</td>
                      <td className="print-sheet__garment">
                        {derived(fit.garmentCm, fit.status === 'applied')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        );
      })}

      <footer className="print-sheet__footer">
        Generated by Costume AI — not a substitute for a fitting. Values in {unit === 'cm' ? 'centimetres' : 'inches'}.
      </footer>
    </main>
  );
}
