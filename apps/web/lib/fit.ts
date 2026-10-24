/**
 * ══ ONE POM → ONE BODY → ONE EASE → ONE GARMENT ══
 *
 * ── THE AMBIGUITY THIS FILE CLOSES ──
 *
 * Phase 6 gave the product `garment = body + ease` and then, without meaning
 * to, gave it TWO readings of "the body":
 *
 *   1. the POM table, which shows a value PER MEASUREMENT;
 *   2. the simulation's fit table, which showed a value PER REGION — the
 *      average of every POM tagged to that region, or, for a region nobody
 *      measured at all, the build's baseline.
 *
 * Reading (2) is the one the drawing needs: a croquis has one chest, so two
 * chest measurements have to become one number before anything can be drawn.
 * But it was also being PRINTED, as a column headed "Body", beside a garment
 * figure derived from it — and for an unmeasured region that column was a
 * number no measurement anywhere supports. A supervisor reading it had no way
 * to tell which of the two bodies they were looking at.
 *
 * So the split is made explicit rather than removed, because both questions
 * are real:
 *
 *   `pomBodyCm`     — THE body value. One measurement, one number, the one a
 *                     person typed. This is what a Body/Ease/Garment row means
 *                     and the only one that is ever printed as a measurement.
 *   `bodyByRegion`  — the DRAWING's aggregate. Named as an aggregate, used by
 *                     the figure, and reported back to the table as `shared`
 *                     so a row whose region carries several measurements says
 *                     so instead of quietly disagreeing with the picture.
 *
 * Every surface — the measurement table, the simulation, the garment outline,
 * the fit summary and the production sheet — calls `fitForPom` below. There is
 * no second arithmetic anywhere; that is the whole point of the module.
 *
 * ── AND EASE IS NEVER STORED ON A MEASUREMENT ──
 *
 * A garment value is DERIVED, every time, from a body value that is stored and
 * an allowance that is configured. Nothing writes `body + ease` back into a
 * POM, which is what makes three separate promises free rather than guarded:
 * grading can never grade a garment measurement (it never sees one), a
 * tolerance can never reach one (it is a different column that this file never
 * reads), and the dependency can never run backwards (there is no write).
 */
import {
  CIRCUMFERENCE_BY_CONVENTION, type BodyRegion, type MeasurementType, type SpecificationPom,
} from './api';
import { EASE_AXIS, type EaseSource, type GarmentFit, type RegionEase } from './garment';

/**
 * LEGACY NAME MATCHING — the last resort of `regionForPom`, and nothing else.
 *
 * Lived in BodySimulationPanel until the measurement table needed the same
 * answer. Two copies of a rule that decides which measurement drives which
 * region is exactly the drift this repository keeps re-finding in other
 * clothes, so there is one copy and both surfaces import it.
 */
const REGION_WORDS: Record<BodyRegion, readonly string[]> = {
  neck: ['neck'],
  shoulder: ['shoulder'],
  chest: ['chest', 'bust'],
  waist: ['waist'],
  hip: ['hip'],
  sleeve: ['sleeve', 'arm'],
  inseam: ['inseam', 'leg'],
  thigh: ['thigh'],
  knee: ['knee'],
  ankle: ['ankle'],
  length: ['length', 'torso'],
  /* DELIBERATELY EMPTY. Name inference is the legacy path for rows written
     before 0058 carried a tag, and `chest` already claims the word "bust". A
     legacy row named "under bust" drives the chest today; giving these words
     would silently re-map it, and no person has examined that row and found
     it to be a band. Every row created since 0058 is tagged and never gets
     here. */
  height: [],
  'upper-bust': [],
  'under-bust': [],
};

/**
 * Which region a POM drives, in strict order of authority:
 *
 *   1. the MEASUREMENT's own `bodyRegion`   — chosen at creation (0058)
 *   2. the LIBRARY entry's `pomBodyRegion`  — the default it was created from
 *   3. a word in the POM's name             — LEGACY ONLY
 *
 * Step 3 cannot simply be deleted: rows written before 0058 carry no region of
 * their own and would silently stop driving anything, which is a regression on
 * saved work. It stays, reachable only by a row that has neither explicit tag,
 * and no row created from now on is in that state.
 *
 * The ordering is the point. A measurement named "My Weird Measurement" and
 * tagged `chest` drives the chest; one named "Chest" and tagged `waist` drives
 * the waist. The name is no longer evidence.
 */
export function regionForPom(pom: SpecificationPom): BodyRegion | null {
  if (pom.bodyRegion !== null) return pom.bodyRegion;
  if (pom.pomBodyRegion !== null) return pom.pomBodyRegion;
  const name = (pom.pomName ?? '').toLowerCase();
  if (name === '') return null;
  for (const [region, words] of Object.entries(REGION_WORDS) as [BodyRegion, readonly string[]][]) {
    if (words.some((w) => name.includes(w))) return region;
  }
  return null;
}

/**
 * THE BODY VALUE OF ONE MEASUREMENT, at one size.
 *
 * `values[size]` is the graded (or hand-overridden) cell; `baseValueCm` is the
 * fallback for a size that has no cell yet. In a character specification there
 * is exactly one size label, so this is simply "the actor's measurement".
 *
 * Null means the cell is genuinely empty. It is returned rather than
 * substituted, because a missing measurement must print as "—" everywhere
 * rather than borrow a number from somewhere else.
 */
export function pomBodyCm(pom: SpecificationPom, sizeLabel: string): number | null {
  const cell = pom.values[sizeLabel];
  if (cell !== undefined) return cell.valueCm;
  return Number.isFinite(pom.baseValueCm) ? pom.baseValueCm : null;
}

export interface RegionBody {
  /** The average of every measurement tagged to this region, in centimetres. */
  cm: number;
  /** How many measurements went into it. */
  count: number;
  /** The first one, in table order — what a callout on this region selects. */
  firstPomId: string;
}

/**
 * THE DRAWING'S BODY, per region — an AGGREGATE, and named as one.
 *
 * The croquis has one chest. Two chest measurements therefore have to become
 * one number before a figure can exist, and the mean is that number. This is
 * the only place that rule is written, so the figure and the table can never
 * average differently.
 *
 * Regions with no measurement are ABSENT from the result rather than filled in
 * with a baseline. Falling back is the caller's decision and it is a different
 * decision in each caller: the drawing needs a shape for every region and uses
 * the build's baseline; the table refuses to invent a body and prints "—".
 */
export function bodyByRegion(
  poms: readonly SpecificationPom[], sizeLabel: string,
): Partial<Record<BodyRegion, RegionBody>> {
  const sums: Partial<Record<BodyRegion, { total: number; count: number; firstPomId: string }>> = {};
  for (const pom of poms) {
    const region = regionForPom(pom);
    if (region === null) continue;
    const valueCm = pomBodyCm(pom, sizeLabel);
    if (valueCm === null) continue;
    const entry = sums[region] ?? { total: 0, count: 0, firstPomId: pom.id };
    entry.total += valueCm;
    entry.count += 1;
    sums[region] = entry;
  }
  const out: Partial<Record<BodyRegion, RegionBody>> = {};
  for (const [region, entry] of Object.entries(sums) as [BodyRegion, { total: number; count: number; firstPomId: string }][]) {
    out[region] = { cm: entry.total / entry.count, count: entry.count, firstPomId: entry.firstPomId };
  }
  return out;
}

/**
 * WHY A ROW HAS NO GARMENT NUMBER — and the four reasons are not the same
 * fact, so they do not render the same way.
 *
 *   applied     — the garment encloses this region; ease applies. An ease of
 *                 zero is `applied`, not a refusal: "covered, with nothing
 *                 added" and "not covered" are different things to tell a
 *                 costume department, and only one of them means don't cut it
 *                 any bigger.
 *   uncovered   — this costume has no such part. A skirt has no chest.
 *   unregioned  — nobody has said where on a body this measurement is, so
 *                 there is no allowance to look up. The table already warns
 *                 about these; this is the same fact reaching the fit columns.
 *   axis        — the region's allowance is expressed against a different KIND
 *                 of measurement than this POM. See `EASE_AXIS`.
 *   no_body     — the cell is empty. Nothing to add to.
 */
export type FitStatus = 'applied' | 'uncovered' | 'unregioned' | 'axis' | 'no_body';

export interface PomFit {
  region: BodyRegion | null;
  /** The stored measurement. Null only when the cell is empty. */
  bodyCm: number | null;
  /** The allowance actually applied, or null when `status !== 'applied'`. */
  easeCm: number | null;
  /** `bodyCm + easeCm`, EXACT — rounded only where it is formatted. */
  garmentCm: number | null;
  source: EaseSource;
  /** What the fit profile would give, kept even when overridden. */
  profileCm: number | null;
  status: FitStatus;
  /**
   * How many measurements share this region. Greater than one means the FIGURE
   * draws their average while this row shows its own value — the two are
   * different questions and the row says so rather than looking wrong.
   */
  shared: number;
}

const NOTHING = {
  easeCm: null, garmentCm: null, source: 'none' as EaseSource, profileCm: null,
};

/**
 * ══ THE ONE CALCULATION ══
 *
 * Given a measurement, a size and the specification's allowances, this returns
 * the three numbers and the reason when there are fewer than three. The
 * measurement table, the simulation's fit summary, the garment outline's own
 * reported metrics and the production sheet all call it; none of them adds a
 * body to an ease itself.
 *
 * PURE. No fetch, no DOM, no clock, no module-level state — the same five
 * inputs always produce the same answer, which is what lets a test assert the
 * arithmetic without a browser having to cooperate.
 */
export function fitForPom(
  pom: SpecificationPom,
  sizeLabel: string,
  /**
   * THE GARMENT, not a loose table of allowances.
   *
   * A `GarmentFit` holds one garment's configuration and the ease it produces,
   * built together from one config. Taking the pair rather than the table is
   * what makes it impossible to ask "what does the jacket measure" and be
   * answered with the shirt's allowances — with three garments on one body that
   * is no longer a hypothetical mistake, it is the obvious one.
   */
  garment: GarmentFit,
  regionCounts: Readonly<Partial<Record<BodyRegion, number>>> = {},
): PomFit {
  const region = regionForPom(pom);
  const bodyCm = pomBodyCm(pom, sizeLabel);
  const shared = region === null ? 0 : regionCounts[region] ?? 0;
  const base = { region, bodyCm, shared };

  if (region === null) return { ...base, ...NOTHING, status: 'unregioned' };
  const row = garment.ease[region];
  if (row === undefined || row.source === 'none') {
    return { ...base, ...NOTHING, profileCm: row?.profileCm ?? null, status: 'uncovered' };
  }
  /*
   * §8: an allowance is expressed against ONE kind of measurement, and adding
   * it to the other kind is wrong by roughly a factor of π. A chest's 8cm is
   * 8cm of GIRTH; adding it to a 42cm chest WIDTH would claim a garment nobody
   * could cut. So the row keeps its body value, loses its garment value, and
   * says which mismatch it hit.
   *
   * ── AND ONLY WHEN BOTH SIDES WERE ACTUALLY CHOSEN ──
   *
   * `pom.bodyRegion` is the region a person set on this measurement.
   * `pomBodyRegion` and the name fallback are INHERITED — a suggestion from
   * the library entry, or a word in a label — and a row reaching its region
   * that way has a `measurementType` nobody chose either: it is the column's
   * creation default sitting next to an inherited region.
   *
   * Refusing those would void a garment figure over two defaults disagreeing,
   * on exactly the untagged rows this product already warns about for a
   * different reason. So the check runs when the region is EXPLICIT, where it
   * compares two statements somebody actually made, and stays quiet otherwise.
   */
  if (pom.bodyRegion !== null && EASE_AXIS[region] !== pom.measurementType) {
    return { ...base, ...NOTHING, profileCm: row.profileCm, status: 'axis' };
  }
  if (bodyCm === null) {
    return { ...base, ...NOTHING, profileCm: row.profileCm, status: 'no_body' };
  }
  return {
    ...base,
    easeCm: row.cm,
    // EXACT. Rounding each side and adding the results is how 103.75 becomes
    // 104, which is a different garment. Formatting happens at the <td>.
    garmentCm: bodyCm + row.cm,
    source: row.source,
    profileCm: row.profileCm,
    status: 'applied',
  };
}

/**
 * A guard, not a feature: every region a tape conventionally goes AROUND must
 * have an allowance expressed as a girth. The two lists answer different
 * questions — one proposes a measurement type to a user, the other states what
 * `FIT_EASE_CM`'s numbers are added to — but they cannot contradict each
 * other, and a region added to `CIRCUMFERENCE_BY_CONVENTION` without a girth
 * allowance would silently start rendering "N/A" on rows that used to work.
 *
 * Exported so a test can call it. Returns the offending regions, so a failure
 * names them rather than just going red.
 */
export function axisDisagreements(): BodyRegion[] {
  const out: BodyRegion[] = [];
  for (const region of CIRCUMFERENCE_BY_CONVENTION) {
    if (EASE_AXIS[region] !== ('circumference' satisfies MeasurementType)) out.push(region);
  }
  return out;
}
