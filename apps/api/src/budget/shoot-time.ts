/**
 * SHOOT TIME PER SCENE. Eighths times a rate the production sets.
 *
 * Same architecture as the wardrobe rates and for the same reason: the parser
 * measures the script, the production supplies the rate, and arithmetic joins
 * them. Nothing here asks a model anything.
 *
 * ── THE RATE IS PAGES PER DAY ──
 *
 * Stored as eighths per day; the UI asks for pages. See migration 0024 for why
 * this rather than minutes-per-eighth — briefly, pages per day is what a 1st AD
 * actually says, and minutes per eighth is a screen-time rule of thumb that no
 * production sets and that differs from shooting time by more than an order of
 * magnitude.
 *
 * ── NO RATE MEANS CANNOT ESTIMATE ──
 *
 * Not a default, not an industry average, not zero. `days` is null and `reason`
 * says why. A guessed pace reads as authoritative to the person reading the
 * schedule, and it is the one number they would plan a crew around.
 *
 * ── AND THE EIGHTHS FINDING TRAVELS WITH IT ──
 *
 * §9/§10: eighths measure PAGE, not TIME. The two come apart hardest on a
 * musical number — one line of script, two to three minutes of screen time, and
 * a shoot day with playback, choreography and coverage that no page count
 * predicts. Any eighths-derived estimate is therefore wrong in one direction on
 * exactly the scenes a schedule treats separately.
 *
 * So a scene tagged Music is FLAGGED rather than silently costed. Its estimate
 * is still computed — withholding it would leave a hole where a person needs a
 * starting point — but it is marked unreliable, the direction of the error is
 * named, and the flagged total is reported apart from the rest so nobody adds
 * them up by accident.
 */
import type { BreakdownScene, HeadingCorrection } from '../breakdown/types.js';
import type { SceneDto } from '../scene-dto.js';

export interface SceneShootTime {
  key: string;
  /** The heading as the script prints it. */
  slug: string;
  /** A person's correction beside it (✎ Edit scene); null when none. */
  headingCorrection: HeadingCorrection | null;
  /** Eighths from the parser. Null on an ADDED scene, which is not in the document. */
  eighths: number | null;
  /** `measured` | `estimated` — carried through, never flattened away. */
  eighthsSource: string | null;
  /**
   * Shooting days. Null whenever it cannot be computed, with `reason` saying
   * which of the two causes it was.
   */
  days: number | null;
  /**
   * True when the estimate exists but should not be trusted at face value —
   * today, only a scene tagged Music.
   */
  unreliable: boolean;
  /** Why there is no number, or why the number is flagged. Null when neither. */
  reason: string | null;
}

export interface ShootTimeReport {
  /** Eighths per day the production set. Null means nobody has. */
  eighthsPerDay: number | null;
  /** Pages per day, the same figure in the unit a person entered it in. */
  pagesPerDay: number | null;
  scenes: SceneShootTime[];
  totals: {
    /** Days across scenes with a reliable estimate. Null when there is no rate. */
    days: number | null;
    /** Days across FLAGGED scenes, kept apart so nothing sums them by accident. */
    flaggedDays: number | null;
    /** Scenes with no eighths at all. NOT zero days — no estimate exists. */
    unestimated: number;
    /** Scenes flagged as unreliable. */
    flagged: number;
  };
  /**
   * WHERE, aggregated by the premises the parser found.
   *
   * The founder's example is "15 minutes in London": a duration paired with a
   * place. The duration is ours to compute. The PLACE is not — a slugline says
   * `INT. FLAT - NIGHT`, and which real location that flat is shot at is a
   * production decision recorded nowhere in the script. So each premises
   * carries `shootingLocation: null` and the reason, and the field waits for
   * somebody to fill it. Inventing one would put a city on a schedule because
   * a parser guessed.
   */
  byPremises: {
    premises: string;
    scenes: number;
    days: number | null;
    flagged: number;
    /** ALWAYS null today. Production data, and there is nowhere to derive it. */
    shootingLocation: string | null;
    shootingLocationReason: string;
  }[];
  /** Null-safe statement of what is missing, for a renderer to show verbatim. */
  cannotEstimate: string | null;
}

const NO_RATE =
  'No shooting pace has been set for this production. Enter pages per day on the '
  + 'rate card. Nothing is assumed — a guessed pace is the one number a crew would '
  + 'be planned around.';

const NO_EIGHTHS =
  'This scene has no length in the document — it was added to the breakdown rather '
  + 'than parsed from the script, so there is nothing to multiply. Not zero.';

const MUSIC =
  'Tagged as a musical number. Eighths measure PAGE, not time: a song is often one '
  + 'line of script and two to three minutes of screen time, with playback, '
  + 'choreography and coverage that no page count predicts. This estimate is '
  + 'therefore too LOW, and by an amount the script cannot tell you.';

const LOCATION_UNKNOWN =
  'The script names a set, not a location. Which real place this is shot at is a '
  + 'production decision and appears nowhere in the screenplay.';

/** Round to two decimals. Days are read by people, not summed to the paise. */
const round = (n: number): number => Math.round(n * 100) / 100;

export function shootTimeFor(input: {
  scenes: readonly BreakdownScene<SceneDto>[];
  /** Eighths per day, or null when the production has not set one. */
  eighthsPerDay: number | null;
  /**
   * Scene key -> the tags a PERSON applied. Only the category is read here; the
   * whole tag is taken so this cannot drift from what the log actually holds.
   */
  tagsByScene: Map<string, { category: string }[]>;
}): ShootTimeReport {
  const { eighthsPerDay } = input;
  // OMITTED slots are not shot. They are not scenes with zero time; they are
  // not scenes. Same treatment as everywhere else.
  const live = input.scenes.filter((s) => !s.omitted);

  const scenes: SceneShootTime[] = live.map((scene) => {
    const music = (input.tagsByScene.get(scene.id) ?? []).some((t) => t.category === 'music');

    if (scene.eighths === null) {
      return {
        key: scene.id,
        slug: scene.slug,
        headingCorrection: scene.headingCorrection ?? null,
        eighths: null,
        eighthsSource: scene.eighthsSource,
        days: null,
        unreliable: false,
        reason: NO_EIGHTHS,
      };
    }
    if (eighthsPerDay === null) {
      return {
        key: scene.id,
        slug: scene.slug,
        headingCorrection: scene.headingCorrection ?? null,
        eighths: scene.eighths,
        eighthsSource: scene.eighthsSource,
        days: null,
        unreliable: false,
        reason: NO_RATE,
      };
    }
    return {
      key: scene.id,
      slug: scene.slug,
      headingCorrection: scene.headingCorrection ?? null,
      eighths: scene.eighths,
      eighthsSource: scene.eighthsSource,
      days: round(scene.eighths / eighthsPerDay),
      unreliable: music,
      reason: music ? MUSIC : null,
    };
  });

  const estimable = scenes.filter((s) => s.days !== null);
  const reliable = estimable.filter((s) => !s.unreliable);
  const flagged = estimable.filter((s) => s.unreliable);

  const sum = (rows: SceneShootTime[]): number =>
    round(rows.reduce((total, s) => total + (s.days ?? 0), 0));

  const premises = new Map<string, { scenes: number; days: number; flagged: number; any: boolean }>();
  for (const [i, scene] of live.entries()) {
    const parts = (scene.locationParts ?? []).filter((p) => p.trim() !== '');
    // Same normalisation the summary uses, so two pages cannot disagree about
    // how many places a script has.
    const head = (parts[0] ?? '').replace(/[‘’]/g, "'").trim().toUpperCase()
      .replace(/^THE\s+/, '').replace(/\s+/g, ' ');
    if (head === '') continue;
    const row = premises.get(head) ?? { scenes: 0, days: 0, flagged: 0, any: false };
    const computed = scenes[i];
    row.scenes += 1;
    if (computed?.days !== null && computed !== undefined) {
      row.days += computed.days;
      row.any = true;
      if (computed.unreliable) row.flagged += 1;
    }
    premises.set(head, row);
  }

  return {
    eighthsPerDay,
    // Reported in the unit it was entered in as well as the unit it is stored
    // in. A person who typed "4" should see 4 somewhere on the page.
    pagesPerDay: eighthsPerDay === null ? null : round(eighthsPerDay / 8),
    scenes,
    totals: {
      days: eighthsPerDay === null ? null : sum(reliable),
      flaggedDays: eighthsPerDay === null ? null : sum(flagged),
      unestimated: scenes.filter((s) => s.eighths === null).length,
      flagged: flagged.length,
    },
    byPremises: [...premises.entries()]
      .map(([name, row]) => ({
        premises: name,
        scenes: row.scenes,
        days: row.any ? round(row.days) : null,
        flagged: row.flagged,
        shootingLocation: null,
        shootingLocationReason: LOCATION_UNKNOWN,
      }))
      .sort((a, b) => (b.days ?? -1) - (a.days ?? -1) || a.premises.localeCompare(b.premises)),
    cannotEstimate: eighthsPerDay === null ? NO_RATE : null,
  };
}
