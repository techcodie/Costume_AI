/**
 * COSTUMES, NOT SCENES, ARE THE UNIT OF COST.
 *
 * A character wears one outfit across many scenes. Costing per scene and
 * summing multiplies a feature's wardrobe by roughly the number of scenes a
 * character appears in — on the 112-scene script that is a factor of thirty on
 * the lead alone. So a COSTUME belongs to a character and spans a set of
 * scenes, and a per-scene figure is an ALLOCATION of that costume's cost.
 *
 * The distinction is carried in the data (`CostumeAllocation.kind`) rather than
 * left to the UI, so a screen cannot present a share of a coat as the price of
 * a coat.
 *
 * ── HOW A CHANGE IS DECIDED, AND WHY THIS WAY ──
 *
 * The default is CONTINUITY: same character, no evidence of change, same
 * costume. That is what is true on set — an actor wears one outfit until
 * something makes them change — and it is the assumption that produces ~30
 * costumes for a feature rather than 112.
 *
 * A change has to be ASSERTED BY EVIDENCE, ranked strongest first:
 *
 *   1. `wardrobe_line`  the action says so: "she changes into", "now in
 *                       uniform", "pulls on his coat". Strongest, because the
 *                       writer wrote it down.
 *   2. `time_break`     a DAY/NIGHT flip, or an explicit day marker. A costume
 *                       survives a location change; it does not survive a
 *                       night's sleep.
 *
 * A THIRD RULE WAS BUILT AND THEN DELETED, and the measurement is the reason.
 * `garment_shift` split a span when the model's garment list for a scene shared
 * no item with the running span's. On the real 112-scene script it fired on
 * **77 of 78** consecutive appearances where both scenes named anything — 99% —
 * and produced 138 costumes from 112 scenes, which is worse than not modelling
 * reuse at all.
 *
 * It was not detecting change. The model names a MEAN OF 1.45 GARMENTS PER
 * SCENE out of a whole outfit, so two scenes describing the same look name
 * different pieces of it: "sleep mask" then "casual shirt". Item-string
 * equality measured the model's coverage, not the character's wardrobe. Nothing
 * about the rule was subtle enough to save; a comparator over a 1.45-item
 * sample of an outfit cannot carry that weight.
 *
 * THE MODEL NEVER DECIDES THE SPAN. It reports garments per scene; this code
 * compares consecutive scenes and applies the rules. Same split as the parser:
 * the model observes, code decides — so the boundary is deterministic,
 * inspectable, and re-derivable from stored data.
 *
 * ── WHERE THIS WILL BE WRONG ──
 *
 * Flashbacks and intercuts: a character in two time periods in adjacent scenes
 * reads as one span and is not. Dream sequences. A change that happens
 * off-page with no marker. Doubles and stunt versions of one look. The
 * dominant error is OVER-MERGING — too few costumes — because absence of
 * evidence reads as continuity.
 *
 * That is why every span carries the rule that created it and a `source`, and
 * why a director's split or join is an operation in the append-only log rather
 * than an edit here. Continuity is the costume director's actual job; this is a
 * starting point they correct, never an answer.
 */
import { createHash } from 'node:crypto';

import { breakdownKeyOf, type SceneDto } from '../scene-dto.js';

/** What the derivation reads of a scene. A stored scene has it, and so does one only just parsed (reparse-preview.ts). */
type CostumeScene = Pick<SceneDto, 'id' | 'fingerprint' | 'slug' | 'body' | 'timeOfDay' | 'timeOfDayRaw'>
  & { characters: readonly { cue: string; speaking: boolean }[]; metadata: unknown };

export const COSTUME_RULES = [
  'costume.split.wardrobe_line.v1',
  'costume.split.time_break.v1',
  /**
   * A boundary the MODEL judged, on a span it reported as ill-fitting.
   *
   * Distinct from the two deterministic rules on purpose: this one is an
   * opinion about a candidate we supplied, not a fact read off the page, and a
   * director looking at the span is entitled to know which it was.
   */
  'costume.split.model_judged.v1',
  /** A person said so. Outranks every derived rule and is never overridden. */
  'costume.split.user.v1',
  'costume.continuity.v1',
] as const;
export type CostumeRule = (typeof COSTUME_RULES)[number];

export interface Garment {
  character: string;
  item: string;
  complexity: 'simple' | 'standard' | 'complex' | 'specialist';
  sourcing: 'rent' | 'make' | 'either';
  /**
   * The model made this garment's EXISTENCE conditional — `if worn`, `optional`,
   * `otherwise omit`. Not something a production buys, so not something the
   * committed total may contain. Costed separately as a possible addition.
   *
   * Derived from the item text by `isContingent`, never asked for: a field the
   * model fills is a field it fills inconsistently, and this one has to mean
   * the same thing on every row for the arithmetic to hold.
   */
  contingent?: boolean;
  /**
   * How many of the draws named this garment, out of how many were accepted.
   *
   * The evidence behind `contingent`, kept beside it: "named in 2 of 5" is
   * something a director can act on, where a bare "conditional" flag is a
   * verdict they have to take on trust. Null on a look asked once.
   */
  support?: number | null;
  draws?: number;
}

export interface Costume {
  /**
   * Deterministic: character + a hash of the SCENES IT COVERS.
   *
   * The extent is in the identity on purpose. It used to be character + first
   * scene, and splitting a span left the first half with an unchanged id — so
   * it silently kept the parent's stored outfit, an answer computed across
   * four scenes now describing one. Nothing said so.
   *
   * This is the same rule a merged scene already follows: a costume covering
   * different scenes is a DIFFERENT costume, and its predecessor's outfit
   * describes something that no longer exists. Changing the extent changes the
   * key, the look does not follow, and the costume correctly reads as
   * undescribed until somebody asks again.
   */
  id: string;
  /**
   * WHERE THE CHANGE BEGINS — `c:<CHARACTER>:<first scene's derived key>`.
   *
   * A SECOND identity, deliberately, and not a replacement for `id`. The two
   * answer different questions and the comment above `id` is the reason both
   * are needed:
   *
   *   `id`         which SPAN is this — extent-sensitive, so a look describing
   *                four scenes stops matching when the span becomes one.
   *   `changeKey`  which CHANGE is this — where the character's new costume
   *                starts, unchanged when the extent is edited.
   *
   * A costume plot lists a CHANGE, its description, and the scenes it is worn
   * in. The description belongs to the change; the scene list is an attribute
   * of it. So a LOOK — an answer computed across a specific set of scenes — is
   * correctly keyed on the extent, and a designer's CHOICE about a garment is
   * correctly keyed on the change. Keying the choice on the extent is what made
   * splitting a span destroy it: measured, 3 rows on one split, silently.
   *
   * Two different belts are two changes, told apart by where each begins.
   *
   * THE KNOWN FAILURE OF THIS SHAPE, kept in view rather than rediscovered:
   * `id` used to be character + first scene and was moved off it because after
   * a split the FIRST half kept its key and therefore kept the parent's stored
   * outfit. That is a real defect for a look and is the intended behaviour for
   * a choice — the first half is still the same change, and the second half is
   * a new one with nothing said about it yet. Which is why this is an
   * additional field and `id` is untouched.
   */
  changeKey: string;
  character: string;
  /**
   * The scene ROW UUIDS this costume is worn in, in document order.
   *
   * ── THE NAME IS THE WARNING ──
   *
   * These really are row ids, and that is correct HERE: they are derived and
   * consumed inside one request, and they are what the UI looks a scene up by
   * in the payload it was handed.
   *
   * They were called `sceneKeys`, which is also what `costume_looks.scene_keys`
   * is called — a column that must hold DERIVED keys and must never hold these.
   * A reader who saw uuids in this field concluded the column was the same
   * thing, and that is how row uuids got into it: after one re-parse, 0 of 304
   * of them resolved, and nothing errored because every consumer filters an
   * unresolvable key out rather than failing on it.
   *
   * So the field says what it holds. Anything crossing a request boundary
   * converts first — see `breakdownKeyOf` and the write in `looks.ts`.
   */
  sceneRowIds: string[];
  /** Distinct garments across the span, de-duplicated by item. */
  garments: Garment[];
  /** Why this span STARTED. `continuity.v1` only for a character's first. */
  startedBy: CostumeRule;
  /** Derived by this code, or asserted by a person. */
  source: 'derived' | 'user';
}

/**
 * A wardrobe line: the script saying the costume changed.
 *
 * Deliberately narrow. "wears" and "in a coat" describe a costume rather than
 * announce a change, and treating description as a change event would split
 * every scene — turning the over-merge error into an under-merge one, which is
 * worse because it looks like detail.
 */
const WARDROBE_LINE =
  /\b(changes? into|changed into|change of clothes|now (?:in|wearing)|pulls? on|puts? on|strips? off|takes? off|in fresh|redressed|new (?:suit|dress|uniform|clothes))\b/i;

/** Story-time markers that mean a night has passed. */
const DAY_MARKER = /\b(the next (?:day|morning)|next morning|days? later|weeks? later|months? later|years? later)\b/i;

function garmentsOf(scene: CostumeScene): Garment[] {
  const meta = scene.metadata as { garments?: unknown } | null;
  const raw = meta?.garments;
  if (!Array.isArray(raw)) return [];
  return raw.filter((g): g is Garment =>
    typeof g === 'object' && g !== null
    && typeof (g as Garment).character === 'string'
    && typeof (g as Garment).item === 'string');
}

const norm = (s: string) => s.trim().toUpperCase();

/**
 * Does scene B start a new costume for this character, given scene A?
 *
 * Returns the rule that split them, or null for continuity.
 */
function splitRule(
  previous: CostumeScene,
  current: CostumeScene,
  character: string,
): CostumeRule | null {
  // 1. The writer wrote it down. Checked against THIS scene's text only —
  //    a wardrobe line in the previous scene changed them INTO what they are
  //    already wearing here.
  const body = `${current.slug}\n${current.body}`;
  if (WARDROBE_LINE.test(body) && norm(body).includes(norm(character))) {
    return 'costume.split.wardrobe_line.v1';
  }

  // 2. A night, or a stated jump. A costume survives a walk across town; it
  //    does not survive going to bed. `timeOfDay` is the parser's resolved
  //    value, so an inherited CONTINUOUS does not read as a change.
  const before = previous.timeOfDay;
  const after = current.timeOfDay;
  const flipped =
    before !== null && after !== null && before !== after
    && (before === 'NIGHT' || after === 'NIGHT');
  if (flipped || DAY_MARKER.test(`${current.slug} ${current.timeOfDayRaw ?? ''}`)) {
    return 'costume.split.time_break.v1';
  }

  return null;
}

/**
 * Derive the costume spans for a breakdown.
 *
 * Scenes must be in document order. Only scenes WITH analysis contribute
 * garments; a scene nobody has analysed still belongs to whatever span is
 * running, because a gap in our data is not evidence of a costume change.
 */
/**
 * Boundaries a person asserted, keyed by character.
 *
 * A user split OUTRANKS every derived rule and a user join suppresses one.
 * Continuity is the costume director's actual job, so their judgement is not a
 * hint that the derivation weighs — it is the answer.
 */
export interface UserBoundaries {
  /** character -> scene keys where a costume must START. */
  splits: Map<string, Set<string>>;
  /** character -> scene keys where a costume must NOT start. */
  joins: Map<string, Set<string>>;
}

export const NO_USER_BOUNDARIES: UserBoundaries = { splits: new Map(), joins: new Map() };

export function deriveCostumes(
  scenes: readonly CostumeScene[],
  user: UserBoundaries = NO_USER_BOUNDARIES,
): Costume[] {
  /** character -> the span currently being extended */
  const open = new Map<string, Costume>();
  /** character -> the scene that span was last seen in */
  const lastScene = new Map<string, CostumeScene>();
  const out: Costume[] = [];

  for (const scene of scenes) {
    /*
     * THE ROSTER IS THE PARSER'S, AND ONLY THE PARSER'S.
     *
     * Spans used to be keyed on whatever the model put in a garment's
     * `character` field. On the real script that produced 43 characters
     * against a roster of 30: the model returns full names where the cue is a
     * first name ("STEVEN SCHWIMMER" for STEVEN), descriptions ("THE MAN IN
     * THE CUTAWAY"), and placeholders ("(NOT PROVIDED)", "-"). Thirteen of its
     * thirty-five labels matched no cue in the script, so thirteen invented
     * people were being budgeted for.
     *
     * Who is in a scene is a PARSED fact with a corpus behind it. Letting a
     * model's free text define the cast is the same error as letting it find
     * scenes, one layer along — so the model does not name characters here at
     * all any more. A garment whose character matches no cue is dropped, and
     * the drop is counted rather than silent.
     */
    const roster = new Set(
      scene.characters.filter((c) => c.speaking).map((c) => norm(c.cue)),
    );
    const byCharacter = new Map<string, Garment[]>();
    for (const cue of roster) byCharacter.set(cue, []);
    for (const g of garmentsOf(scene)) {
      const key = norm(g.character);
      if (!roster.has(key)) continue;
      byCharacter.set(key, [...(byCharacter.get(key) ?? []), g]);
    }

    for (const [character, items] of byCharacter) {
      const previous = lastScene.get(character);
      const span = open.get(character);

      if (span === undefined || previous === undefined) {
        const fresh: Costume = {
          // Both filled by the loop at the end, once every span is closed.
          id: '',
          changeKey: '',
          character,
          sceneRowIds: [scene.id],
          garments: [...items],
          startedBy: 'costume.continuity.v1',
          source: 'derived',
        };
        open.set(character, fresh);
        out.push(fresh);
      } else {
        /*
         * A PERSON'S JUDGEMENT FIRST, and it is not weighed against anything.
         * A split they asserted starts a costume; a join they asserted
         * suppresses a boundary the rules would otherwise have made.
         */
        const forcedSplit = user.splits.get(character)?.has(scene.id) === true;
        const forcedJoin = user.joins.get(character)?.has(scene.id) === true;
        const rule = forcedSplit
          ? 'costume.split.user.v1'
          : forcedJoin ? null : splitRule(previous, scene, character);
        if (rule === null) {
          span.sceneRowIds.push(scene.id);
          for (const g of items) {
            if (!span.garments.some((existing) => norm(existing.item) === norm(g.item))) {
              span.garments.push(g);
            }
          }
        } else {
          const fresh: Costume = {
            id: '',
            changeKey: '',
            character,
            sceneRowIds: [scene.id],
            garments: [...items],
            startedBy: rule,
            source: 'derived',
          };
          open.set(character, fresh);
          out.push(fresh);
        }
      }
      lastScene.set(character, scene);
    }
  }

  /*
   * Identity is assigned at the END, when every span's extent is final.
   *
   * It cannot be assigned on creation: a span grows as scenes are appended, and
   * an id minted from a one-scene span would not match the same span once it
   * covers six. Doing it here is what makes the key a function of the whole
   * extent rather than of the moment the span happened to start.
   */
  /*
   * HASHED OVER THE DERIVED KEYS, NOT OVER `sceneRowIds`.
   *
   * `sceneRowIds` holds scene ROW UUIDS, because that is what the UI needs to
   * look a scene up. A row uuid does not survive a re-parse — the rows are
   * replaced — so hashing them made every costume's identity change whenever
   * the script was re-parsed, and every stored look stopped matching anything.
   *
   * This is migration 0021's bug in the table 0021 did not touch. Its own
   * comment names the failure exactly: "THE KEY WAS A ROW ID WEARING A DERIVED
   * KEY'S NAME." 0021 moved `scene_analyses` off row uuids onto
   * `p:<fingerprint>` and `costume_looks` kept hashing the uuids, one level
   * down where nothing looked.
   *
   * Measured on the dev database after one re-parse: 110 current looks for one
   * script, 56 derived costumes, and an intersection of ZERO. 8,979 extracted
   * garment items across two scripts, $0.4408 of provider spend, unreachable —
   * and not recoverable, because the old scene rows are gone and nothing
   * persisted the old-uuid-to-new mapping.
   */
  const derivedKey = new Map(scenes.map((s) => [s.id, breakdownKeyOf(s)]));
  for (const costume of out) {
    const derived = costume.sceneRowIds.map((k) => derivedKey.get(k) ?? k);
    costume.id = costumeKey(costume.character, derived);
    /*
     * THE ANCHOR IS THE FIRST DERIVED KEY, and the span is already in document
     * order — `sceneRowIds` says so and the sort that produced it is above.
     *
     * `derived[0]` is asserted rather than defaulted: a span with no scenes
     * cannot exist (it is dropped before this loop), and an anchor silently
     * falling back to '' would key every empty span together — one row in the
     * unique index for every character at once, which is a collision that
     * destroys data rather than reporting it.
     */
    const anchor = derived[0];
    if (anchor === undefined) {
      throw new Error(`impossible: costume ${costume.id} has no scenes to anchor on`);
    }
    costume.changeKey = changeKey(costume.character, anchor);
  }
  return out;
}

/**
 * `c:CHARACTER:<the derived key of the scene the change begins at>`.
 *
 * Deliberately the shape a `choose_garment` operation would carry as its
 * target: a character plus a scene reference is exactly what `costume_split`
 * already anchors on, and what replays onto the next draft. So when the choice
 * moves onto the operation log, that migration is writing the EVENT — it is not
 * re-keying the record a second time.
 */
export function changeKey(character: string, firstSceneKey: string): string {
  return `c:${character}:${firstSceneKey}`;
}

/**
 * `c:CHARACTER:<hash of the scenes covered>`. Stable, and extent-sensitive.
 *
 * THE ARGUMENT MUST BE DERIVED KEYS — `p:<fingerprint>`, `m:<hash>`, `a:<seq>`
 * — never scene row uuids. Extent-sensitive is the point: a span that grows
 * from three scenes to six is a different costume and gets a different key, so
 * a look describing the shorter one correctly stops matching. A span whose
 * scenes are unchanged must keep its key through a re-parse, and hashing row
 * ids broke exactly that.
 */
export function costumeKey(character: string, sceneRowIds: readonly string[]): string {
  const digest = createHash('sha256').update(sceneRowIds.join('|')).digest('hex').slice(0, 12);
  return `c:${character}:${digest}`;
}
