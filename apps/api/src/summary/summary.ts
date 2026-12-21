/**
 * THE ONE-PAGE PRODUCTION SUMMARY. Every figure is a count, and the parser
 * counts them.
 *
 * ── THE AI DOES NOT COUNT THE SCRIPT ──
 *
 * Scenes, characters, locations, pages, eighths, INT/EXT, DAY/NIGHT are
 * arithmetic over a parse. There is no version of these numbers a model
 * produces better, and a page labelled "AI-generated" hands away the only
 * property that makes a summary worth reading: every line is checkable.
 *
 * This is the third of the three claims in design/README.md, and it is the same
 * trap as the first, one step further out. A summary LOOKS like the natural
 * place for a model — it is a page of prose-shaped facts — and the moment it is
 * labelled model-written, the next feature needing a count gets pointed at the
 * model too. The claim licences the architecture.
 *
 * So nothing here calls a provider. The only model-derived figures are the ones
 * carried in `analysis`, and they are separated into their own field precisely
 * so a renderer cannot mix them in with the counts by accident.
 *
 * ── A COUNT WITH NO EVIDENCE IS UNKNOWN, NEVER 0 ──
 *
 * Three separate §-numbered findings say so: an unknown model's cost, an unset
 * rate card, an undescribed costume. Zero is a CLAIM — it asserts that somebody
 * looked and found none. Where nothing looked, the field is null and the page
 * renders UNKNOWN with the reason.
 *
 * ── AND IT DESCRIBES THE CURRENT BREAKDOWN ──
 *
 * Merges, adds and approvals are applied before anything is counted, so the
 * figures match what the contact sheet shows. The page says which it is: a raw
 * parse and an edited breakdown are different documents and a producer reading
 * "112 scenes" is entitled to know whether a person moved any of them.
 */
import { suspectedAliases, type SuspectedAlias } from './aliases.js';
import { speakingCount } from '../cast/roster.js';
import type { BreakdownScene } from '../breakdown/types.js';
import type { SceneDto } from '../scene-dto.js';
import type { ShootTimeReport } from '../budget/shoot-time.js';

export type Counted<T> = T | null;

export interface ProductionSummary {
  scriptId: string;
  filename: string | null;

  /** Which document these figures describe. Never left implied. */
  breakdown: {
    source: 'parse' | 'edited';
    operations: number;
    merged: number;
    added: number;
    approved: number;
    /** Log entries that could not be applied. Reported, never dropped. */
    conflicts: number;
    /**
     * Scenes (omitted slots excluded) whose heading a person corrected (✎ Edit scene). Every count below reads the
     * SCRIPT's heading — the correction sits beside the parse, not over it — so the page says how many it counted
     * as the script reads them rather than letting a corrected scene vanish into a tally unmarked.
     */
    headingsCorrected: number;
  };

  scenes: {
    /** Scenes in the current breakdown, EXCLUDING omitted slots. */
    total: number;
    /**
     * OMITTED slots, counted apart.
     *
     * `47 OMITTED` is a locked number that survives a cut. It is not a scene
     * anybody shoots and it is not nothing — folding it into either figure
     * loses a fact a shooting schedule depends on.
     */
    omitted: number;
  };

  /** Speaking roster, from the parser. Non-speaking presence is parked — §7. */
  cast: { speaking: number };

  locations: {
    /** What a production secures. First slugline segment, normalised. */
    premises: number;
    /** What it schedules. INT/EXT x location. */
    setups: number;
    /** Locations carrying a sub-area (`TAVERN - THE BAR`). A footnote. */
    withSubArea: number;
    /** Places shot both inside and out — one location, two setups. */
    bothIntAndExt: number;
    /** NOT merged. A prompt for a person; see aliases.ts. */
    suspectedAliases: SuspectedAlias[];
  };

  pages: {
    /**
     * The DOCUMENT's page count, from the layout.
     *
     * Not the highest page a scene starts on, which is what this counted at
     * first and which undercounts by however much of the last page runs past
     * the final slugline — 123 against a real 124 on one script. A page count
     * that is nearly right is worse than one that is absent, because nobody
     * checks it.
     */
    physical: Counted<number>;
    /**
     * The PRINTED range, first and last, as printed. `12A` survives a revision
     * and a shooting script's printed numbers do not start at 1.
     *
     * A count of distinct printed numbers would be a different quantity
     * wearing the same label — scenes do not start on every page.
     */
    printed: Counted<{ first: string; last: string }>;
  };

  eighths: {
    /**
     * Total, and the split. NEVER one number hiding both.
     *
     * An estimate presented as a measurement is a day of shooting nobody
     * costed. The split is the whole point of reporting this at all.
     */
    total: Counted<number>;
    measured: number;
    estimated: number;
    /** ADDED scenes: not in the document, so not measurable. Not zero. */
    unmeasurable: number;
    /** Scenes carrying no eighths at all. */
    unknown: number;
  };

  intExt: { int: number; ext: number; other: number };

  /**
   * DAY / NIGHT / other, and how many scenes state nothing.
   *
   * `none` is a real answer on a spec script — 107 of 112 scenes on one real
   * script carry no time of day — and it must not be folded into `other`.
   */
  timeOfDay: { day: number; night: number; other: number; none: number };

  /** Derived costumes and their tiers. Structural; no model, no rate card. */
  costumes: { total: number; principal: number; supporting: number; incidental: number };

  /**
   * SHOOT TIME — eighths times a pace the production set.
   *
   * The only figure on this page that needs an input from outside the script,
   * which is why it is a whole object with its own `cannotEstimate` rather than
   * a number in the list above. Filled by the service; null-shaped until then.
   */
  shootTime: ShootTimeReport;

  /**
   * SONGS: a count of what a PERSON TAGGED, or UNKNOWN if nobody has.
   *
   * Never detected. No standard convention exists for marking a musical number
   * and every scheduling tool in the industry treats Music as a manual tag — a
   * person highlights a span and picks a category. See §7.
   *
   * `count: null` means nobody has tagged this script yet, and that is UNKNOWN
   * rather than 0: zero would claim somebody looked. Once one scene is tagged
   * the count becomes a fact with a person behind it, and `taggedBy` says so.
   */
  songs: { count: number | null; taggedScenes: number; reason: string };

  /**
   * THE ONLY MODEL-DERIVED FIGURES ON THE PAGE, in their own field so a
   * renderer cannot mix them into the counts by accident.
   */
  analysis: {
    scenesAnalysed: number;
    scenesTotal: number;
    providers: string[];
    promptVersions: string[];
    parserVersions: string[];
    /** True when ANY analysis came from the fake provider. */
    fake: boolean;
    /** The parser running now. */
    currentParserVersion: string;

    /*
     * ── STALENESS IS TWO FACTS, AND THEY WERE ONE FLAG ──
     *
     * `staleParser` was `parserVersions.some(v => v !== PARSER_VERSION)`, and
     * it drove the banner. That collapses two unrelated things:
     *
     *   the scene this analysis describes has CHANGED   content
     *   an older PARSER produced it                     provenance
     *
     * Only the first means re-analyse. The second means nothing on its own,
     * and it was the one alarming.
     *
     * Measured: the 0.4.0 -> 0.5.0 bump changed the eighths denominator and
     * moved no boundary at all — the re-parse preview matched 84/84 and
     * 112/112 BY FINGERPRINT, which is `sha256(slug + body)`. Every analysis
     * on both scripts flagged stale anyway, and acting on that flag would have
     * meant re-paying for 196 scenes to receive identical text.
     *
     * A warning that fires on every parser release is a warning nobody reads
     * by the third one — and by then it is also firing on the release where
     * boundaries really did move. Same failure as MOOD_NONE: two states worth
     * telling apart, folded into one value, and the fold is invisible.
     */

    /**
     * CONTENT. Analyses whose scene text no longer matches what was analysed.
     *
     * `input_hash` is `sha256(scene body)`, recorded at analysis time, so this
     * is an exact comparison rather than a proxy for one. THIS is what the
     * banner speaks to: it means re-analyse, and it costs money to ignore.
     */
    describingChangedScenes: number;

    /**
     * PROVENANCE. An older parser produced some of these.
     *
     * Available, never alarming. It answers "what made this" — a real question
     * three months later — and it is not on its own a reason to do anything.
     */
    olderParser: boolean;

    mixedPrompts: boolean;
  };
}

const norm = (s: string): string =>
  s.replace(/[‘’]/g, "'").trim().toUpperCase().replace(/^THE\s+/, '').replace(/\s+/g, ' ');

export function summarise(input: {
  scriptId: string;
  filename: string | null;
  scenes: readonly BreakdownScene<SceneDto>[];
  /** The document's own page count. Null when the format has no geometry. */
  pageCount: number | null;
  operations: number;
  conflicts: number;
  currentParserVersion: string;
  /** Scenes a PERSON has tagged as Music. Never a detector's opinion. */
  taggedMusicScenes: number;
}): ProductionSummary {
  const { scenes } = input;

  /*
   * OMITTED SLOTS ARE NOT SCENES. Everything below counts the shootable ones;
   * the omitted count is reported beside them and never inside them.
   */
  const live = scenes.filter((s) => !s.omitted);
  const omitted = scenes.length - live.length;

  /*
   * ONE DERIVATION, SHARED WITH /cast — see cast/roster.ts.
   *
   * This was its own loop here and another query there, and the two answered
   * 27 and 55 for the same file. A test that the numbers match would have
   * caught it; one loop means they cannot differ at all.
   */
  const speaking = speakingCount(live);

  const premises = new Set<string>();
  const setups = new Set<string>();
  const withSubArea = new Set<string>();
  const intByPremises = new Map<string, Set<string>>();
  for (const scene of live) {
    const parts = (scene.locationParts ?? []).filter((p) => p.trim() !== '');
    if (parts.length === 0) continue;
    const head = norm(parts[0] ?? '');
    const path = parts.map(norm).join(' / ');
    premises.add(head);
    if (parts.length > 1) withSubArea.add(path);
    setups.add(`${scene.intExt ?? '?'}::${path}`);
    intByPremises.set(head, (intByPremises.get(head) ?? new Set()).add(scene.intExt ?? '?'));
  }
  const bothIntAndExt = [...intByPremises.values()]
    .filter((s) => s.has('INT') && s.has('EXT')).length;

  const printedSeen = live.flatMap((s) => (s.printedPageStart === null ? [] : [s.printedPageStart]));

  let measured = 0; let estimated = 0; let unmeasurable = 0; let unknownEighths = 0;
  let eighthsTotal = 0;
  let anyEighths = false;
  for (const scene of live) {
    if (scene.eighths === null) { unknownEighths += 1; continue; }
    anyEighths = true;
    eighthsTotal += scene.eighths;
    if (scene.eighthsSource === 'measured') measured += scene.eighths;
    else if (scene.eighthsSource === 'estimated') estimated += scene.eighths;
    else unmeasurable += scene.eighths;
  }

  const intExt = { int: 0, ext: 0, other: 0 };
  for (const scene of live) {
    if (scene.intExt === 'INT') intExt.int += 1;
    else if (scene.intExt === 'EXT') intExt.ext += 1;
    else intExt.other += 1;
  }

  const timeOfDay = { day: 0, night: 0, other: 0, none: 0 };
  for (const scene of live) {
    const t = scene.timeOfDay;
    if (t === null || t === '') timeOfDay.none += 1;
    else if (t.toUpperCase() === 'DAY') timeOfDay.day += 1;
    else if (t.toUpperCase() === 'NIGHT') timeOfDay.night += 1;
    else timeOfDay.other += 1;
  }

  const merged = scenes.filter((s) => s.isMerged).length;
  const added = scenes.filter((s) => s.origin === 'added').length;
  const approved = scenes.filter((s) => s.approvedAt !== null).length;

  return {
    scriptId: input.scriptId,
    filename: input.filename,
    breakdown: {
      // "parse" only when NOTHING has been applied. A single merge makes this a
      // different document from the one the parser produced.
      source: input.operations === 0 ? 'parse' : 'edited',
      operations: input.operations,
      merged,
      added,
      approved,
      conflicts: input.conflicts,
      headingsCorrected: live.filter((s) => (s.headingCorrection ?? null) !== null).length,
    },
    scenes: { total: live.length, omitted },
    cast: { speaking },
    locations: {
      premises: premises.size,
      setups: setups.size,
      withSubArea: withSubArea.size,
      bothIntAndExt,
      suspectedAliases: suspectedAliases([...premises]),
    },
    pages: {
      // Null, not 0: a format with no page geometry has an UNKNOWN page count,
      // and a script is never actually zero pages long.
      physical: input.pageCount,
      printed: printedSeen.length === 0
        ? null
        : { first: printedSeen[0] ?? '', last: printedSeen[printedSeen.length - 1] ?? '' },
    },
    eighths: {
      total: anyEighths ? eighthsTotal : null,
      measured, estimated, unmeasurable, unknown: unknownEighths,
    },
    intExt,
    timeOfDay,
    costumes: { total: 0, principal: 0, supporting: 0, incidental: 0 },
    // Replaced wholesale by the service. Shaped as "no rate set" so a caller
    // that somehow renders this object un-filled shows CANNOT ESTIMATE rather
    // than a zero-day schedule.
    shootTime: {
      eighthsPerDay: null, pagesPerDay: null, scenes: [],
      totals: { days: null, flaggedDays: null, unestimated: 0, flagged: 0 },
      byPremises: [],
      cannotEstimate: 'No shooting pace has been set for this production.',
    },
    songs: {
      // Filled by the service from the tag log. Null until somebody tags one.
      count: input.taggedMusicScenes === 0 ? null : input.taggedMusicScenes,
      taggedScenes: input.taggedMusicScenes,
      reason: input.taggedMusicScenes === 0
        ? 'Nothing tagged yet. Songs are TAGGED, not detected — no standard '
          + 'convention exists for marking a musical number, and every breakdown '
          + 'tool treats Music as a manual category. 0 would claim somebody looked.'
        : 'Tagged by you. Nothing here was detected.',
    },
    analysis: {
      scenesAnalysed: 0, scenesTotal: live.length,
      providers: [], promptVersions: [], parserVersions: [],
      fake: false,
      currentParserVersion: input.currentParserVersion,
      describingChangedScenes: 0,
      olderParser: false,
      mixedPrompts: false,
    },
  };
}
