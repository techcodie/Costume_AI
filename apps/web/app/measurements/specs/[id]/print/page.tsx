import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { utcDate } from '../../../../../lib/format';
import { apiFetch, readSession, unreadable } from '../../../../../lib/proxy';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../../../components/SamplePrintNote';
import { productionHouseOf } from '../../../../../lib/production-house';
import { toDisplay, unitLabel, type MeasurementUnit } from '../../../../../lib/units';
import {
  BODY_REGIONS_HEAD_TO_TOE, MEASUREMENT_TYPE_LABELS, REGION_LABELS,
  TOLERANCE_SOURCE_LABELS, TOLERANCE_SOURCE_UNSTATED, VALUE_SOURCE_LABELS, VALUE_SOURCE_UNRECORDED,
} from '../../../../../lib/api';
import type { BodyRegion, MeasurementSpecificationDetail, SpecificationPom } from '../../../../../lib/api';
import { garmentFit, resolveGarments, FIT_LABELS, GARMENT_PATTERNS } from '../../../../../lib/garment';
import { bodyByRegion, fitForPom, pomBodyCm, regionForPom } from '../../../../../lib/fit';
import {
  BODY_MEASUREMENTS, KIND_LABEL, bindMeasurements, type Binding,
} from '../../../../../lib/body-measurements';
import { PrintButtonClient } from './PrintButtonClient';
import { ApiUnreachable, NoSessionPrint } from '../../../../../components/StatePanels';
import { hrefFor } from '../../../../../lib/entities';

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
 *
 * ── ONE SOURCE OF TRUTH, PRINTED (PHASE 10) ──
 *
 * Every number on this page is read, on every request, from the same
 * specification the fitting workspace edits: the table's measurements, which
 * are also what Body Points, Measure, a body type and an applied reference
 * estimate write to, and what the body model is drawn from. There is no
 * production copy of a measurement anywhere — the Body model section below is
 * `bindMeasurements`, the function the workspace itself calls, over the same
 * rows. What the workspace holds only for the session (custom points, a
 * reference and its marks, height and the other measurements with no stored
 * home) is not on this sheet, and the sheet says so rather than implying it.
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
  orgResult: Awaited<ReturnType<typeof apiFetch<CurrentOrg>>> | null;
  projectHouse: string | null;
}> => {
  const session = await readSession();
  if (session === null) return { session: null, detailResult: null, orgResult: null, projectHouse: null };
  const [detailResult, orgResult] = await Promise.all([
    apiFetch<MeasurementSpecificationDetail>(
      session, `/v1/measurement-specifications/${id}?projectId=${session.projectId}`,
    ),
    apiFetch<CurrentOrg>(session, '/v1/orgs/current'),
  ]);
  const projectHouse = detailResult.ok ? await productionHouseOf(session, detailResult.body.projectId) : null;
  return { session, detailResult, orgResult, projectHouse };
});

export async function generateMetadata(
  { params }: { params: Promise<{ id: string }> },
): Promise<Metadata> {
  const { id } = await params;
  const { detailResult } = await loadPrintData(id);
  if (detailResult === null || !detailResult.ok) return { title: 'Costume AI — Production Sheet' };
  return { title: buildDocumentTitle(detailResult.body) };
}

/** An em dash for a value that is not there. Never a zero, never a blank that
 * could be mistaken for a value somebody forgot to write in. */
function orDash(text: string): string {
  return text === '' ? '—' : text;
}

/**
 * One row of the header. A value that exists carries its own test id; an
 * absent one is a dash under a DIFFERENT id — so "this sheet has no scene" is
 * a fact a reader and a test can both see, and nothing can be counted as a
 * scene that is not one.
 */
function MetaRow({ label, id, value }: { label: string; id: string; value: string | null }): React.ReactElement {
  const shown = value === null ? '' : value.trim();
  return (
    <>
      <dt>{label}</dt>
      {shown === '' ? <dd data-testid={`${id}-none`}>—</dd> : <dd data-testid={id}>{shown}</dd>}
    </>
  );
}

/** What a body measurement's binding means on paper, in one short phrase. */
/**
 * WHERE A MEASUREMENT'S NUMBER CAME FROM (Update 5, Prompt 14g; 0131), printed
 * wherever the number is — every row, every source. Marking only the doubtful
 * ones would teach a reader that an unmarked number was measured.
 */
function valueSourceText(pom: SpecificationPom): string {
  return pom.valueSource === undefined || pom.valueSource === null
    ? VALUE_SOURCE_UNRECORDED
    : VALUE_SOURCE_LABELS[pom.valueSource];
}

/** "±1cm · house standard", or "· source not stated" where none was recorded. */
function toleranceText(pom: SpecificationPom, unit: MeasurementUnit): string {
  if (pom.toleranceCm === null) return '—';
  const source = pom.toleranceSource === undefined || pom.toleranceSource === null
    ? TOLERANCE_SOURCE_UNSTATED
    : TOLERANCE_SOURCE_LABELS[pom.toleranceSource];
  return `±${toDisplay(pom.toleranceCm, unit, 'length')}${unit} · ${source}`;
}

function bindingText(b: Binding): string {
  if (b.state === 'bound') return `From “${b.pomName}” in the table above`;
  if (b.state === 'several') return `Mean of ${String(b.count)} measurements in the table above`;
  if (b.state === 'unmeasured') return `Not measured — nothing in the table is tagged ${REGION_LABELS[b.region]}`;
  return 'Not stored — the fitting workspace holds it for the session only';
}

export default async function PrintableSpecPage(
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { session, detailResult, orgResult, projectHouse } = await loadPrintData(id);
  if (session === null || detailResult === null || orgResult === null) {
    return <NoSessionPrint what="this measurement sheet" />;
  }
  if (detailResult.status === 404) notFound();
  /*
   * EVERY OTHER FAILURE IS A PANEL, LIKE EVERY OTHER STATE ON THIS SURFACE.
   * It used to be one bare sentence (docs/body-production-2026-10-07.md §8.5).
   * A server that is down gets the same panel the workspace shows; any other
   * refusal says what the server answered and gives the way back.
   */
  if (!detailResult.ok) {
    return (
      <main className="print-sheet" data-testid="spec-print-unavailable">
        {unreadable(detailResult) ? (
          <ApiUnreachable what="a blank sheet here would look exactly like a specification with nothing measured." />
        ) : (
          <section className="panel panel--error">
            <div className="panel__eyebrow">SHEET NOT AVAILABLE</div>
            <h2 className="panel__headline">This measurement sheet could not be loaded</h2>
            <p className="panel__detail" data-testid="spec-print-unavailable-reason">
              The server answered {detailResult.status} for this specification. Open the sheet again from
              its fitting workspace.
            </p>
            <a className="link link--back" href="/measurements/specs" data-testid="spec-print-unavailable-back">
              ← Specifications
            </a>
          </section>
        )}
      </main>
    );
  }

  const spec = detailResult.body;
  /*
   * THE PRODUCTION HOUSE: the project's own field where it is filled in, the
   * account's name where it is not, and a dash where neither can be read —
   * never a placeholder name printed as if it were one.
   */
  const orgName = orgResult.ok && orgResult.body.name.trim() !== '' ? orgResult.body.name : null;
  const house = projectHouse ?? orgName;
  const houseSource = projectHouse !== null ? 'project' : orgName !== null ? 'org' : 'none';
  // orgs.source (0077): the printed sheet says when the whole org is sample data.
  // A missing session or a failed fetch is not a demo.
  const demoOrg = orgResult !== null && isDemoOrg(orgResult);
  const unit = spec.preferredUnit;
  const characterTable = spec.characterId !== null && spec.sizeLabels.length === 1;
  const who = spec.characterName ?? 'this character';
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
  const EASE_MARK: Record<string, string> = { override: '*', garment: '†' };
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
  /**
   * ── THE BODY MODEL, READ THE WAY THE WORKSPACE READS IT ──
   *
   * `bindMeasurements` over the same rows at the same size, with nothing held
   * locally — because a printed page has no session. So each body measurement
   * is either a value that IS a row of the table above, or an honest statement
   * of why it is not on paper.
   */
  const bound = bindMeasurements(spec.poms, spec.baseSizeLabel, {});
  /* The body model repeats the table's numbers, so it repeats where they came
     from too — every source behind a region, a mean's included. */
  const bodySources = (region: BodyRegion): string => [...new Set(
    spec.poms.filter((p) => regionForPom(p) === region).map(valueSourceText),
  )].join('; ');
  const unitName = unit === 'cm' ? 'centimetres' : 'inches';

  return (
    <main
      className="print-sheet"
      data-testid="print-sheet"
      data-sheet-kind={characterTable ? 'character' : 'size-chart'}
    >
      <PrintButtonClient backHref={hrefFor('specification', spec.id)} />

      <header className="print-sheet__header">
        <div className="print-sheet__org" data-testid="print-production-house" data-source={houseSource}>
          {house ?? '—'}
        </div>
        <SamplePrintNote demo={demoOrg} />
        <h1 className="print-sheet__title">{spec.name}</h1>
        {/*
          ── WHOSE NUMBERS THESE ARE, SAID FIRST ──

          A size chart and a person's measurements are laid out alike, and a
          tailor handed the wrong one cuts the wrong garment. So the sheet says
          which it is before any number: an actor's own measurements, or a chart
          of generic sizes — never an XS column that could be read as somebody.
        */}
        <p
          className="print-sheet__kind"
          data-testid="print-sheet-kind"
          data-kind={characterTable ? 'character' : 'size-chart'}
        >
          {characterTable
            ? `Production measurement sheet — the measurements of ${who}.`
            : spec.characterName !== null
              ? `Size chart — generic sizes, not the measurements of ${spec.characterName}.`
              : 'Size chart — generic sizes, not the measurements of a person.'}
        </p>
        <dl className="print-sheet__meta">
          <MetaRow label="Character" id="print-character" value={spec.characterName} />
          {/* Only a costume somebody has actually chosen. "Garment: Not set"
              on every specification would be a line of noise on the ones
              nobody has classified — so it is a dash, like any absent field. */}
          {showsFit ? (
            <>
              <dt>Costume</dt>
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
          ) : (
            <MetaRow label="Costume" id="print-garment" value={null} />
          )}
          <MetaRow label="Scene" id="print-scene" value={spec.sceneSlug} />
          <MetaRow label="Location" id="print-location" value={spec.locationNote ?? spec.sceneLocation} />
          <MetaRow
            label="Section"
            id="print-section"
            value={spec.section === null ? null : spec.section === 'upper' ? 'Upper Body' : 'Bottom'}
          />
          <MetaRow label="Category" id="print-category" value={spec.categoryName} />
          {characterTable ? null : (
            <MetaRow label="Base size" id="print-base-size" value={spec.baseSizeLabel} />
          )}
          <dt>Units</dt>
          <dd data-testid="print-unit">{unitName}</dd>
          <dt>Status</dt>
          <dd data-testid="print-status">{spec.status === 'final' ? 'FINALIZED' : 'Draft'}</dd>
          {/*
            `new Date()` here is the moment the SHEET WAS RENDERED, which is
            what "Date" on a printed spec means. Formatted in UTC like every
            other record so the printed page cannot be read as 7 September in
            one office and 9 July in another.
          */}
          {/* The moment this SHEET WAS RENDERED — not a fitting date, which is
              the pencil line at the bottom. Two dates with one label is how
              a sheet printed on Tuesday reads as a fitting that happened on
              Tuesday. */}
          <dt>Printed</dt>
          <dd className="print-sheet__figure" data-testid="print-printed">{utcDate(new Date().toISOString())}</dd>
        </dl>
      </header>

      <h2 className="print-sheet__section-title">
        {characterTable ? 'Character Measurements' : 'Size Chart'}
      </h2>
      <p className="print-sheet__note" data-testid="print-table-note">
        {characterTable
          ? `One value per measurement: ${who}'s own, in ${unitName}.`
          : `Values in ${unitName}. Each size is graded from the base size, ${spec.baseSizeLabel}; `
            + 'a value set by hand in one size is printed as it was set.'}
      </p>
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

            TYPE says what kind of quantity each value is — a girth goes round
            the body, a point-to-point is a straight span — because a tailor
            reading one as the other puts the wrong number on the pattern.
            GRADE and the base marker appear on a size chart only: an actor has
            one set of measurements, and nothing on their sheet is graded.
          */}
          <tr>
            <th>Point of Measure</th>
            <th>Points</th>
            <th>Type</th>
            {characterTable ? (
              <th>Body ({unitLabel('length', unit)})</th>
            ) : (
              spec.sizeLabels.map((label) => (
                <th key={label} data-base={label === spec.baseSizeLabel}>
                  {label === spec.baseSizeLabel ? `${label} (base)` : label}
                </th>
              ))
            )}
            <th>Value source</th>
            {characterTable ? null : <th>Grade</th>}
            <th>Tolerance (±, as set)</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          {spec.poms.length === 0 ? (
            <tr>
              <td colSpan={characterTable ? 7 : 7 + spec.sizeLabels.length}>No measurements recorded.</td>
            </tr>
          ) : spec.poms.map((pom) => (
            <tr
              key={pom.id}
              data-testid={`print-pom-${pom.startLabel ?? ''}${pom.endLabel ?? ''}`}
              /* The row's IDENTITY, so a check can pair a printed row with its
                 stored measurement by id — never by where it sits in the table. */
              data-pom-id={pom.id}
              data-body-cm={(pomBodyCm(pom, spec.baseSizeLabel) ?? Number.NaN).toFixed(2)}
            >
              <td>{pom.pomName ?? '—'}</td>
              {/* Same en-dash pairing the editor's own table uses for "A–B" — the
                  production sheet and the editor must read as the same points. */}
              <td>{pom.startLabel !== null ? `${pom.startLabel}–${pom.endLabel}` : '—'}</td>
              <td>{MEASUREMENT_TYPE_LABELS[pom.measurementType]}</td>
              {characterTable ? (
                <td className="print-sheet__value">{orDash(toDisplay(pomBodyCm(pom, spec.baseSizeLabel), unit, 'length'))}</td>
              ) : (
                spec.sizeLabels.map((label) => (
                  <td
                    key={label}
                    className={label === spec.baseSizeLabel ? 'print-sheet__value print-sheet__base' : 'print-sheet__value'}
                  >
                    {orDash(toDisplay(pom.values[label]?.valueCm ?? null, unit, 'length'))}
                  </td>
                ))
              )}
              <td
                className="print-sheet__source"
                data-testid={`print-value-source-${pom.startLabel ?? ''}${pom.endLabel ?? ''}`}
                data-source={pom.valueSource ?? 'unrecorded'}
              >
                {valueSourceText(pom)}
              </td>
              {characterTable ? null : (
                <td className="print-sheet__figure" data-testid={`print-grade-${pom.startLabel ?? ''}${pom.endLabel ?? ''}`}>
                  {pom.gradeIncrementCm === null
                    ? '—'
                    : `${toDisplay(pom.gradeIncrementCm, unit, 'length')}${unit} per size`}
                </td>
              )}
              {/*
                TOLERANCE IS NOT PART OF THE SUM. It is a manufacturing
                allowance a tailor works to, printed in its own column and never
                added to anything — `fitForPom` does not read this field at all,
                which is why the promise costs nothing to keep.
              */}
              <td
                className="print-sheet__figure"
                data-testid={`print-tolerance-${pom.startLabel ?? ''}${pom.endLabel ?? ''}`}
                data-source={pom.toleranceCm === null ? 'unset' : 'person'}
                data-tolerance-source={pom.toleranceCm === null ? '' : pom.toleranceSource ?? 'unstated'}
              >
                {toleranceText(pom, unit)}
              </td>
              <td>{pom.notes ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/*
        ── WHERE EVERY FIGURE COMES FROM, ON THE PAPER ──

        A cutter works to the tolerance and cuts to the garment figure. A
        number with no stated origin is the EXAMPLE RATES situation in
        centimetres: plausible, printed, and nobody's. So the sheet says, per
        column, whether a figure was entered by a person, is a configured
        default, or was derived — and what a dash means in each. Nothing on
        this sheet is a product default presented as a measurement: tolerance
        and grade have NO default (an unset one prints as a dash, never ±0),
        and an ease is a configured default for a garment type and fit that
        the garment block names as such.
      */}
      <dl className="print-sheet__provenance" data-testid="print-provenance">
        <dt>Body values</dt>
        <dd>
          Entered per measurement by whoever built this specification, and each row says how: typed, from points
          placed on the grid or a photo, from a body-type preset, from a projection, or copied from a person’s
          measurements. A preset or a projection was not measured. “Source not recorded” is a value entered before
          the sheet kept sources — not a guess at one.
          {characterTable
            ? ' One value per measurement: this person’s own.'
            : ` A size other than the base is the base plus the grade per step; a value set by hand in one size is printed as it was set.`}
        </dd>
        {characterTable ? null : (
          <>
            <dt>Grade</dt>
            <dd>Set per measurement by a person. A dash is ungraded: every size reads the base value. No default is applied.</dd>
          </>
        )}
        <dt>Tolerance</dt>
        <dd>
          Set per measurement by a person, in the unit of this sheet, with where it came from: the house standard, the
          pattern block, the fabric’s behaviour, a fitting, or typed with no reason given — “source not stated” where
          none was recorded. A dash means none was set — never ±0, and never a product default: this product has no
          default tolerance to apply.
        </dd>
        <dt>Ease</dt>
        <dd>
          A configured default for the garment’s type and fit — stated as a default, not as a standard — unless marked
          <strong> †</strong> (set on the garment itself) or <strong>*</strong> (set for this costume only).
        </dd>
        <dt>Garment</dt>
        <dd>Derived: body + ease, exact, rounded only where it is printed. Never typed.</dd>
      </dl>

      {/*
        ── THE BODY MODEL THE NUMBERS DRIVE ──

        The connection from this sheet back to the digital body: which of the
        body's measurements are on paper, from which row, and which are not —
        in words, because a value that is not stored must not look like one
        that was measured as nothing.
      */}
      <section className="print-sheet__block" data-testid="print-body-model">
        <h2 className="print-sheet__section-title">Body model</h2>
        <p className="print-sheet__note">
          {characterTable
            ? `What the digital body in the fitting workspace is drawn from for ${who} — the same stored measurements as the table above, not a second copy of them.`
            : `The digital body in the fitting workspace is drawn from the base size (${spec.baseSizeLabel}) of this chart — a size, not a person.`}
        </p>
        <table className="print-sheet__table">
          <thead>
            <tr>
              <th>Body measurement</th>
              <th>Kind</th>
              <th>Value ({unitLabel('length', unit)})</th>
              <th>Where it comes from</th>
            </tr>
          </thead>
          <tbody>
            {BODY_MEASUREMENTS.map((def) => {
              const b = bound[def.id];
              const onPaper = b.state === 'bound' || b.state === 'several';
              return (
                <tr
                  key={def.id}
                  data-testid={`print-body-${def.id}`}
                  data-state={b.state}
                  data-body-cm={onPaper && b.valueCm !== null ? b.valueCm.toFixed(2) : ''}
                >
                  <td>{def.displayName}</td>
                  <td>{KIND_LABEL[def.kind]}</td>
                  <td className="print-sheet__value print-sheet__figure">
                    {onPaper ? orDash(toDisplay(b.valueCm, unit, 'length')) : '—'}
                  </td>
                  <td>{bindingText(b)}{onPaper && def.region !== null ? ` · ${bodySources(def.region)}` : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {/*
          THIS USED TO SAY NONE OF IT WAS STORED, and it was true. Custom body
          points (0066) and the reference image with its marks (0069) are
          stored now; they stay off the sheet because they are authoring
          marks, not measurements — a different reason, and the one printed.
        */}
        <p className="print-sheet__note" data-testid="print-body-not-stored">
          Not on this sheet: custom body points and the reference image with its marks — kept with
          the specification, but authoring marks rather than measurements — and any measurement the
          fitting workspace holds for the session only, which is not stored.
        </p>
      </section>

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
              {garment.config.fitSource === 'garment' ? ' (the garment’s own default)' : null}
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
                    <th>Body from</th>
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
                      <td className="print-sheet__figure">{toDisplay(fit.bodyCm, unit, 'length')}</td>
                      <td
                        className="print-sheet__source"
                        data-testid={`print-fit-source-${garment.config.id}-${pom.startLabel ?? ''}${pom.endLabel ?? ''}`}
                      >
                        {valueSourceText(pom)}
                      </td>
                      <td className="print-sheet__figure">{easeText(fit)}</td>
                      <td className="print-sheet__garment print-sheet__figure">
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

      {/*
        ── ROOM TO WRITE ──

        A production sheet goes into a fitting room and comes back with pencil
        on it. The lines are empty on purpose: nothing is printed into them.
      */}
      <section className="print-sheet__block print-sheet__fitting" data-testid="print-fitting-notes">
        <h2 className="print-sheet__section-title">Fitting notes</h2>
        <div className="print-sheet__lines" aria-hidden="true">
          {['n1', 'n2', 'n3', 'n4', 'n5'].map((k) => <span key={k} />)}
        </div>
        <dl className="print-sheet__sign">
          <dt>Fitted by</dt>
          <dd />
          <dt>Date</dt>
          <dd />
        </dl>
      </section>

      <footer className="print-sheet__footer">
        Generated by Costume AI — not a substitute for a fitting. Values in {unitName}.
      </footer>
    </main>
  );
}
