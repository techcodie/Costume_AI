/**
 * THE MASTER COSTUME BREAKDOWN, ASSEMBLED FOR PAPER.
 *
 * ── WHY A VIEW AND NOT A NEW DERIVATION ──
 *
 * Every fact here already exists somewhere: scenes from `loadBreakdown`, days
 * from `storyDayState`, spans from `deriveCostumes`, outfits from
 * `storedLooks`, provenance from `specifiedAttributes` and `choicesFor`. This
 * file calls those and arranges the answers. It derives nothing of its own,
 * because a second derivation is free to disagree with the screen the printout
 * was made from — and the printout is the copy that goes in a binder and gets
 * believed for six weeks.
 *
 * ── WHICH COLUMNS EXIST, AND WHY THESE ──
 *
 * Chosen from measured fill rates on both real scripts, against thresholds
 * registered before the measurement ran. `scripts/breakdown-fields.mts` holds
 * the bands and the table. Two results shaped this payload and neither was
 * predictable from the schema:
 *
 *   - `background_count` is filled on 97-99% of scenes and EVERY VALUE IS 0.
 *     A full column carrying no information. It is not in this payload, and an
 *     `Extras` column does not exist, because printing 0 down eighty rows tells
 *     a supervisor there are no background artists rather than that nobody
 *     asked.
 *   - Time of day is on 16% of one script's headings and 99% of the other's.
 *     Below the band for a column of its own on the worse script, so it rides
 *     inside the location cell where the heading printed one, and there is no
 *     reserved Time column standing empty on five rows in six.
 *
 * ── THE BREAKDOWN ELEMENTS ARE THE ONE PART A PERSON WROTE ──
 *
 * Props, vehicles, music and the other ten categories are TAGGED, never
 * detected: a person highlighted the words in Scene Studio and picked the
 * category (docs/parser-design.md §7). They are replayed here from the same log
 * and by the same `tagsByScene` the screen reads, so the sheet cannot carry an
 * element the screen does not.
 *
 * `elementCategories` lists ONLY the categories somebody tagged in this script.
 * A column for a category nobody tagged would be blank on every row, and a
 * blank Vehicles column reads as "this film has no vehicles" — the
 * `background_count` mistake again, with a person's silence standing in for a
 * zero. So a category with no tag is absent from the payload, and a renderer
 * cannot draw its column even by accident.
 *
 * ── WHAT THIS PAYLOAD MUST NEVER LET A PAGE DO ──
 *
 * Render a story day without saying who decided it, and without the heading
 * fraction beside it. `docs/story-day.md` §8(b) and §8(c). The fraction is a
 * REQUIRED field here rather than an optional one precisely so a renderer
 * cannot omit it by forgetting — the obligation was previously satisfied only
 * because no export carried a story day at all, which the document itself flags
 * as a vacuous kind of true. This is the surface that ends that.
 */
import { specifiedAttributes, type SpecifiedAttribute } from '../images/attributes.js';
import { choicesFor } from '../images/choices-store.js';
import { statesFor } from '../images/states-store.js';
import { aggregationKey } from '@costume/llm';
import { continuityQuestions } from '../budget/continuity.js';
import { deriveCostumes } from '../budget/costumes.js';
import { storedLooks, userBoundaries } from '../budget/service.js';
import { loadBreakdown } from '../scene-dto.js';
import { readLog } from './store.js';
import { storyDayState } from './story-day.js';
import { breakdownKeyOf } from './keys.js';
import type { HeadingCorrection } from './types.js';
import {
  groupElements, tagsByScene, type ElementGroup, type TaggedCategory,
} from './tags.js';
import type { OrgTx } from '../org-context.js';

/**
 * ONE GARMENT, WITH WHO DECIDED EACH THING ABOUT IT.
 *
 * The three-way vocabulary is `attribute-block.ts`'s and is not re-spelled
 * here: `specified` is the writer's, `chosen` is the designer's, `state` is a
 * second physical garment the designer built and named. They are different
 * claims about who is responsible, and on paper that difference is the
 * difference between a note to the writer and a note to the workroom.
 */
export interface ExportGarment {
  item: string;
  /** From the script's own words. Derived, never stored, never written. */
  specified: SpecifiedAttribute[];
  /** A designer's decision. Disjoint from `specified` by construction. */
  chosen: SpecifiedAttribute[];
  /** Condition states built for this garment, by name. */
  states: string[];
  /**
   * The model named this in a minority of draws. Printed as a hedge rather
   * than as an item, because a garment invented on one draw of five is not the
   * same claim as one the script states.
   */
  contingent: boolean;
}

export interface ExportCostume {
  key: string;
  character: string;
  /**
   * THIS CHARACTER'S Nth COSTUME, IN DOCUMENT ORDER, AND HOW MANY THEY HAVE.
   *
   * DERIVED BY US, and the printed sheet says so. A real breakdown carries a
   * costume-change number assigned by the costume designer; this product has no
   * source for one — `scripts/breakdown-fields.mts` lists it among the fields
   * with no source — so this is a reading aid computed from the span order, not
   * a production's own numbering, and it must never be quoted to a department
   * as though it were.
   *
   * It exists because a costume spans scenes: without an ordinal the only way
   * to say "the same costume as three rows up" is to reprint all seventeen
   * garments, which is what the first version did.
   */
  ordinal: number;
  ofTotal: number;
  /**
   * The row where this costume's garments are printed in full.
   *
   * Every other scene in the span refers to it rather than repeating the list.
   */
  firstSceneIdentifier: string;
  /**
   * Whether that reference is the PRODUCTION's number or OUR position.
   *
   * The same distinction `identifierFrom` carries for the row itself, and it
   * was missing here — so on a spec script the sheet printed "continues from
   * scene 12" beside a Scene cell reading "12 (position)". The row labelled
   * its own number and the cross-reference did not, which is worse than either
   * being consistently unlabelled: a reader who has learned to trust the
   * `(position)` mark reads its absence as "this one IS the production's".
   */
  firstSceneFrom: 'printed' | 'position';
  /** True on the scene where the span begins — the row that prints the detail. */
  isFirstScene: boolean;
  /** How many scenes this span covers. A costume is not a per-scene fact. */
  sceneCount: number;
  /**
   * THE §5 QUESTION FOR THIS SPAN, or null when it asks none.
   *
   * ── TAKEN FROM `continuityQuestions`, NOT RECOMPUTED ──
   *
   * This started as a local `daysTouched.size > 1`, which is a second
   * implementation of a rule that already exists — and the two were free to
   * disagree with the §5 panel a designer reads on screen. Worse, it would have
   * disagreed in a specific way: §5 distinguishes a `settled` boundary from an
   * `exposed` one, and a bare "crosses a day" flag silently asserts the day
   * boundary is real when the script may never have settled it.
   *
   * A QUESTION, NEVER A FINDING. §5 measured the one shape that could earn an
   * assertion at 0 of 22 on the corpus and 0 of 10 on the real scripts. A coat
   * worn three days running is routinely correct; this says where to LOOK.
   */
  question: {
    fromDay: number;
    toDay: number;
    /** `exposed` — the DAY is also unresolved, so both are open. */
    boundary: 'settled' | 'exposed';
    /** What the derivation saw, in its own words. Never a verdict. */
    saw: string;
  } | null;
  garments: ExportGarment[];
  note: string | null;
  /** Null when nobody has asked for this costume's outfit. Not the same as empty. */
  described: boolean;
}

/**
 * Breakdown elements on paper. Defined beside the replay in `tags.ts`, where
 * the grouping lives, so the column rule is testable without a database.
 */
export type { ElementGroup as ExportElementGroup, TaggedCategory as ExportElementCategory } from './tags.js';

/** A heading correction as a document carries it: what it says, and what the script says. No author id. */
export type ExportHeadingCorrection = Pick<
  HeadingCorrection, 'intExt' | 'location' | 'timeOfDay' | 'heading' | 'scriptHeading'
>;

export interface ExportScene {
  id: string;
  /** `p:`/`m:`/`a:` — the identity that survives a re-parse. */
  key: string;
  /** What the row is called. */
  identifier: string;
  /**
   * Whether the identifier is the production's own number or our position.
   *
   * A spec script prints none, and the row still has to be addressable. Saying
   * WHICH is what stops a reader quoting "12" to an AD who has never numbered
   * this script.
   */
  identifierFrom: 'printed' | 'position';
  slug: string;
  intExt: string | null;
  location: string | null;
  /** The time exactly as the heading printed it, or null. Never inherited here. */
  timeOfDayRaw: string | null;
  /** Resolved, and whether that resolution came from the scene before. */
  timeOfDay: string | null;
  timeOfDayInherited: boolean;
  /**
   * A PERSON'S CORRECTION to the heading facts above, or null.
   *
   * The fields above stay what the script says; a sheet that prints a heading
   * prints `heading` from here with a "corrected" mark and the script's words
   * beside it. Optional because a version frozen before corrections existed
   * does not carry the key — read it as null.
   */
  headingCorrection?: ExportHeadingCorrection | null;
  printedPageStart: string | null;
  pageStart: number;
  /**
   * WHICH PAGE NUMBER THE SHEET SHOULD PRINT, and where it came from.
   *
   * The same distinction as `identifierFrom`, and it bit for the same reason: a
   * spec script prints no page numbers, so the sheet falls back to the physical
   * index — and an unlabelled "3" is then indistinguishable from a printed page
   * 3. Disagreement between the two is NORMAL on a revised script (A-pages give
   * more physical pages than the printed numbering), so this is never
   * reconciled, only labelled.
   */
  pageFrom: 'printed' | 'physical';
  eighths: number;
  eighthsSource: 'measured' | 'estimated';
  omitted: boolean;
  storyDay: {
    index: number;
    provenance: 'observed' | 'assumed' | 'chosen';
    /** NIGHT->NIGHT inside this day that nobody has examined. */
    openTransitions: number;
    settledTransitions: number;
  } | null;
  cast: { name: string; speaking: boolean }[];
  costumes: ExportCostume[];
  /** The model's costume-relevant summary of the scene, or null. */
  brief: string | null;
  /** False when nothing has analysed this scene. Distinct from an empty brief. */
  analysed: boolean;
  /**
   * Breakdown elements a PERSON tagged on this scene, grouped by category in
   * the vocabulary's order. Empty when nobody tagged anything here — which is
   * "not tagged", never "has none".
   */
  elements: ElementGroup[];
}

export interface BreakdownExport {
  scriptId: string;
  filename: string | null;
  projectTitle: string;
  parserVersion: string | null;
  generatedAt: string;
  /**
   * THE NUMBERS THAT SAY WHETHER TO TRUST THE DAY COLUMN.
   *
   * `docs/story-day.md` §8(c). Not optional and not nullable: a renderer that
   * can leave these out is a renderer that will. "1 story day" teaches a
   * designer nothing; "1 day, assumed · 18 of 112 headings printed a time, 6
   * resolved" teaches them not to trust it, and why.
   *
   * ── TWO FIGURES, BECAUSE ONE WAS BEING MISREAD AS THE OTHER ──
   *
   * This was a single `withTime`, carrying `scenesWithTime` — the RESOLVED
   * count — under the label "headings carried a time". Those are different
   * quantities: on one real script they are 6 and 18, because twelve headings
   * print a time the rule cannot pin to a clock (`LATER` can cross a
   * midnight). A supervisor reading `6 of 112` concludes the script is nearly
   * timeless when it is three times better timed than that.
   *
   * It survived because on the OTHER real script both figures are 83 — every
   * printed time also resolves — and that is the script the dev session
   * renders. Both are carried now, and named for what they are.
   */
  headingsTimed: {
    /** Headings that printed a time AT ALL. §8(c)'s "carried a time". */
    printed: number;
    /** Of those, how many the rule could resolve to a definite time of day. */
    resolved: number;
    /** The denominator. §8(d): a rate is never printed without one. */
    scenes: number;
  };
  storyDayCount: number | null;
  scenes: ExportScene[];
  /** Scenes nothing has analysed. Stated, so a gap is not read as an answer. */
  scenesNotAnalysed: number;
  /**
   * Costume spans whose stored scene keys no longer resolve.
   *
   * Every consumer of `scene_keys` filters unresolvable entries out, so a stale
   * key is an ABSENCE and the coverage silently reads low. Counted here so the
   * printed document can say its costume column is understated rather than
   * letting a reader assume it is complete.
   */
  unresolvableSpanKeys: number;
  /**
   * Document-level constants, stated ONCE rather than as columns.
   *
   * `eighthsSource` is identical on every scene of both real scripts, so a
   * column of it would be 196 identical cells. The fill-rate measurement calls
   * that `constant` and refuses it a column; the fact is still worth one line
   * in the header, because a schedule built on estimated eighths is a different
   * risk from one built on measured.
   */
  allEighthsMeasured: boolean;
  /**
   * The categories with at least one tag in this script, in the vocabulary's
   * order. Empty when nobody has tagged anything. A renderer draws one column
   * per entry and never one for a category that is not here.
   */
  elementCategories: TaggedCategory[];
}

/**
 * The costume brief off a scene's analysis blob, or null.
 *
 * `SceneDto.metadata` is `Record<string, unknown>` — it is assembled by a
 * `json_build_object` in SQL, so the type system genuinely does not know what
 * is in it. NARROWED rather than cast: a cast here would let a non-string
 * through to a page that prints it, and `String({})` on paper is `[object
 * Object]` in a binder. An empty brief becomes null, because a blank cell and
 * a cell containing nothing are the same thing to a reader and only one of them
 * needs rendering.
 */
function costumeBriefOf(metadata: Record<string, unknown> | null): string | null {
  if (metadata === null) return null;
  const brief = metadata['costumeBrief'];
  if (typeof brief !== 'string') return null;
  const trimmed = brief.trim();
  return trimmed === '' ? null : trimmed;
}

/** `3 2/8`, the industry form. 26 eighths is three pages and two eighths. */
export function eighthsLabel(eighths: number): string {
  const pages = Math.floor(eighths / 8);
  const rest = eighths % 8;
  if (pages === 0) return `${rest}/8`;
  return rest === 0 ? `${pages}` : `${pages} ${rest}/8`;
}

export async function breakdownExport(
  tx: OrgTx,
  input: { scriptId: string; filename: string | null; projectTitle: string; parserVersion: string | null },
): Promise<BreakdownExport> {
  const { scenes, log } = await loadBreakdown(tx, input.scriptId);
  const story = storyDayState(scenes, log);
  const boundaries = await userBoundaries(tx, input.scriptId, scenes, log);
  const spans = deriveCostumes(scenes, boundaries);
  const looks = new Map((await storedLooks(tx, input.scriptId)).map((l) => [l.costumeKey, l]));
  const states = await statesFor(tx, { scriptId: input.scriptId });
  /*
   * THE SAME REPLAY THE SCREEN READS. `GET /tags` calls `tagsByScene` over the
   * same scenes and log, so an element on the sheet is an element on screen.
   */
  const vocabulary = await tx<{ key: string; label: string; sort: number }[]>`
    select key, label, sort from element_categories order by sort`;
  const elements = groupElements(tagsByScene(log, scenes), vocabulary);

  /*
   * §5's OWN ENUMERATION of the spans that cross a day, keyed by costume. The
   * same call the /continuity endpoint makes, over the same scenes and the same
   * spans, so the printed sheet and the on-screen panel cannot disagree about
   * which costumes have a question against them.
   */
  const questions = new Map(
    continuityQuestions(spans, scenes.map((s) => s.id), story.candidates)
      .questions.map((q) => [q.costumeKey, q]),
  );

  /*
   * Which story day each scene sits in, expanded from the day ranges. The rule
   * emits contiguous ordered days, so this is an expansion and not a lookup —
   * and an off-by-one here would put a costume in the wrong day, which is
   * exactly the class of error that has to be impossible rather than unlikely.
   */
  const dayOf = new Map<number, BreakdownExport['scenes'][number]['storyDay']>();
  for (const d of story.candidates.days) {
    for (let i = d.startsAtScene; i <= d.endsAtScene && i < scenes.length; i += 1) {
      dayOf.set(i, {
        index: d.index,
        provenance: d.provenance,
        openTransitions: d.openTransitions,
        settledTransitions: d.settledTransitions,
      });
    }
  }

  const sceneIndexById = new Map(scenes.map((s, i) => [s.id, i]));

  /*
   * Costume choices are read PER COSTUME because that is the shape
   * `choicesFor` has and the shape the table is keyed in. One query per span is
   * more round trips than a join would be; it is also the only version that
   * cannot silently attach one costume's choices to another, which is the
   * failure this codebase has already paid for twice.
   */
  const bySceneId = new Map<string, ExportCostume[]>();
  let unresolvableSpanKeys = 0;
  /** Spans with their resolved scene indices, before ordinals can be assigned. */
  const pending: {
    shared: Omit<ExportCostume, 'ordinal' | 'ofTotal' | 'isFirstScene'>;
    indices: number[];
  }[] = [];

  for (const span of spans) {
    const look = looks.get(span.id) ?? null;
    const described = look !== null && look.status === 'ok';
    const choices = await choicesFor(tx, { scriptId: input.scriptId, changeKey: span.changeKey });
    const spanStates = states.get(span.id) ?? [];

    const garments: ExportGarment[] = described
      ? look.items.map((i) => {
        const key = aggregationKey(i.item);
        const choice = choices.get(key);
        return {
          item: i.item,
          specified: specifiedAttributes(i.item),
          chosen: choice?.chosen ?? [],
          states: spanStates
            .filter((s) => s.aggregationKey === key)
            .map((s) => s.stateName),
          contingent: false,
        };
      })
      : [];

    /*
     * The scenes this span covers, resolved against THIS breakdown. A row id
     * that does not resolve is counted rather than dropped: "this span had a
     * scene we can no longer name" and "this span was shorter" are different
     * facts and only one of them is a real short answer.
     */
    const indices: number[] = [];
    for (const rowId of span.sceneRowIds) {
      const idx = sceneIndexById.get(rowId);
      if (idx === undefined) { unresolvableSpanKeys += 1; continue; }
      indices.push(idx);
    }

    const question = questions.get(span.id) ?? null;

    /*
     * THE ROW §5 CANNOT PRODUCE.
     *
     * `continuityQuestions` emits a question exactly when the FIRST and LAST
     * day of the span differ — first and last in `sceneRowIds` order, which is
     * the order it walks. So a disagreement here means the two walks are
     * looking at different scene lists, which is the defect this file removed a
     * second copy of the rule to prevent.
     *
     * ── AND IT MIRRORS §5's DEFINITION RATHER THAN APPROXIMATING IT ──
     *
     * The first version compared a SET SIZE — "does this span touch more than
     * one day". That is a different predicate, and it comes apart from §5's
     * exactly when `sceneRowIds` is not in document order: a span running
     * 2 -> 3 -> 2 touches two days and has equal first and last. §5 would ask
     * nothing, this would insist it should have, and the export would throw on
     * data that is perfectly correct.
     *
     * A guard that fires on correct input is worse than no guard, because the
     * failure it produces is indistinguishable from the one it was written to
     * catch. So the check computes what §5 computes, from the same list, in the
     * same order.
     */
    const spanDays = indices
      .map((i) => dayOf.get(i)?.index)
      .filter((d): d is number => d !== undefined);
    const firstDay = spanDays[0];
    const lastDay = spanDays[spanDays.length - 1];
    const shouldAsk = firstDay !== undefined && lastDay !== undefined && firstDay !== lastDay;
    if ((question !== null) !== shouldAsk) {
      throw new Error(
        `impossible: costume ${span.id} runs from day ${firstDay ?? 'none'} to `
        + `${lastDay ?? 'none'} but §5 ${question === null ? 'asked nothing' : 'asked a question'}. `
        + 'The export and the continuity panel are walking different scene lists.',
      );
    }

    /*
     * The span's OWN first scene, by document order, not by the order the row
     * ids happened to arrive in. `deriveCostumes` emits them in order today;
     * relying on that would be reading a guarantee nobody wrote down, and the
     * cost of sorting a handful of integers is nothing.
     */
    const ordered = [...indices].sort((a, b) => a - b);
    const first = ordered[0];
    const firstScene = first === undefined ? undefined : scenes[first];

    const shared = {
      key: span.id,
      character: span.character,
      sceneCount: ordered.length,
      question: question === null ? null : {
        fromDay: question.fromDay,
        toDay: question.toDay,
        boundary: question.boundary,
        saw: question.saw,
      },
      garments,
      note: look?.notes ?? null,
      described,
      firstSceneIdentifier: firstScene?.displayNumber
        ?? (first === undefined ? '?' : String(first + 1)),
      firstSceneFrom: ((firstScene?.displayNumber ?? null) !== null
        ? 'printed' : 'position') as 'printed' | 'position',
    };
    pending.push({ shared, indices: ordered });
  }

  /*
   * ORDINALS ARE ASSIGNED AFTER EVERY SPAN IS KNOWN, because "costume 2 of 5"
   * needs the 5. Grouped by character and ordered by first appearance.
   */
  const byCharacter = new Map<string, typeof pending>();
  for (const p of pending) {
    const at = byCharacter.get(p.shared.character) ?? [];
    at.push(p);
    byCharacter.set(p.shared.character, at);
  }
  for (const [, spansOf] of byCharacter) {
    spansOf.sort((a, b) => (a.indices[0] ?? 0) - (b.indices[0] ?? 0));
    spansOf.forEach((p, n) => {
      for (const i of p.indices) {
        const scene = scenes[i];
        if (scene === undefined) continue;
        const costume: ExportCostume = {
          ...p.shared,
          ordinal: n + 1,
          ofTotal: spansOf.length,
          isFirstScene: i === p.indices[0],
        };
        bySceneId.set(scene.id, [...(bySceneId.get(scene.id) ?? []), costume]);
      }
    });
  }

  const exported: ExportScene[] = scenes.map((s, i) => {
    /*
     * ANALYSED means a row exists, NOT that the row said anything.
     *
     * A scene the model looked at and declined a mood for is analysed and has
     * no mood; a scene nothing has run over is neither. Collapsing the two
     * would print the same blank for "asked, nothing to say" and "never asked",
     * which is the distinction `mood_declined` exists to keep.
     */
    const analysed = s.metadata !== null;
    return {
      id: s.id,
      key: breakdownKeyOf(s),
      identifier: s.displayNumber ?? String(i + 1),
      identifierFrom: s.displayNumber !== null ? 'printed' : 'position',
      slug: s.slug,
      intExt: s.intExt,
      location: s.location,
      timeOfDayRaw: s.timeOfDayRaw,
      timeOfDay: s.timeOfDay,
      timeOfDayInherited: s.timeOfDayInherited,
      headingCorrection: s.headingCorrection === null ? null : {
        intExt: s.headingCorrection.intExt,
        location: s.headingCorrection.location,
        timeOfDay: s.headingCorrection.timeOfDay,
        heading: s.headingCorrection.heading,
        scriptHeading: s.headingCorrection.scriptHeading,
      },
      printedPageStart: s.printedPageStart,
      pageStart: s.pageStart ?? 0,
      pageFrom: s.printedPageStart !== null ? 'printed' : 'physical',
      eighths: s.eighths ?? 0,
      eighthsSource: (s.eighthsSource ?? 'estimated') as 'measured' | 'estimated',
      omitted: s.omitted,
      storyDay: dayOf.get(i) ?? null,
      cast: s.characters
        .filter((c) => c.physicallyPresent)
        .map((c) => ({ name: c.cue, speaking: c.speaking })),
      costumes: bySceneId.get(s.id) ?? [],
      brief: costumeBriefOf(s.metadata),
      analysed,
      elements: elements.byScene.get(s.id) ?? [],
    };
  });

  return {
    scriptId: input.scriptId,
    filename: input.filename,
    projectTitle: input.projectTitle,
    parserVersion: input.parserVersion,
    generatedAt: new Date().toISOString(),
    headingsTimed: {
      printed: story.candidates.scenesWithPrintedTime,
      resolved: story.candidates.scenesWithTime,
      scenes: story.candidates.scenesTotal,
    },
    storyDayCount: story.candidates.dayCount,
    scenes: exported,
    scenesNotAnalysed: exported.filter((s) => !s.analysed).length,
    unresolvableSpanKeys,
    allEighthsMeasured: exported.length > 0
      && exported.every((s) => s.eighthsSource === 'measured'),
    elementCategories: elements.categories,
  };
}
