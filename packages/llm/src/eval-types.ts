/**
 * The eval set's contract. Types only — no prompt, no client, no model call.
 *
 * Built BEFORE the thing it measures, deliberately: a benchmark written after
 * the model has been seen is a benchmark written around whatever the model
 * happened to do. The parser was built the same way and it is the reason its
 * numbers mean anything.
 */

/**
 * EXACTLY what a model is given for one scene. Nothing else may be added here
 * without a matching change to the labels, or the eval stops measuring the
 * task we are actually shipping.
 *
 * Note what is NOT here: no location, no intExt, no scene number. Those are
 * parsed facts the model must never be asked to re-derive, and putting them in
 * the prompt invites it to try.
 */
export interface EvalSceneInput {
  slug: string;
  body: string;
  /**
   * The parser's SPEAKING roster, already correct.
   *
   * Supplied so the model can answer the only character question it is good
   * at: WHO ELSE is physically here. `physicallyPresent: false` marks a cue
   * that is V.O. or off-screen — the character speaks but needs no costume.
   */
  speakingCharacters: { cue: string; physicallyPresent: boolean }[];
  timeOfDay: string | null;
  pageCount: number;
}

/**
 * Where a scene came from. Not shown to the model.
 *
 * Most are FIXTURE-DERIVED: pulled through the real parser from the corpus, so
 * the input is byte-for-byte what production will send.
 *
 * Six are AUTHORED, and the distinction is worth carrying in the data rather
 * than in a comment. The corpus is one body of material and contains no
 * romantic or comic scenes at all — two of the seven mood classes the UI
 * renders. An eval blind to two classes looks healthy right up until the
 * product meets one. The parser is already proven at 1.000 across 52 fixtures,
 * so these six do not need to test parsing; they need to test extraction, and
 * for that a hand-written scene is as good as a parsed one.
 */
export type EvalSceneSource =
  | { kind: 'fixture'; fixture: string; sceneIndex: number; why: string }
  | { kind: 'authored'; why: string }
  /**
   * Pseudonymised extracts of a real client screenplay. LOCAL ONLY — the
   * directory is gitignored and CI will not have them.
   *
   * These are the only scenes in the set that were not written by a model, and
   * that is exactly what makes them worth having: the authored-minus-real gap
   * is the measurement of how optimistic the synthetic eval is.
   */
  | { kind: 'real'; why: string };

export interface EvalScene {
  id: string;
  input: EvalSceneInput;
  source: EvalSceneSource;
}

/**
 * The seven mood tags, closed.
 *
 * These map to CSS classes in the UI, so a value outside this set does not
 * fail loudly — it renders unstyled and nobody notices for a month. A model
 * returning free text here is a schema violation, not a near miss.
 */
export const MOOD_TAGS = [
  'intense', 'action', 'romantic', 'tense', 'peaceful', 'melancholic', 'laughter',
] as const;
export type MoodTag = (typeof MOOD_TAGS)[number];

/** What a model is expected to return, and what a label asserts. */
export interface CostumeExtraction {
  /**
   * Physically present and NOT in the speaking roster — the DELTA, only.
   *
   * The parser already knows who speaks and is right about it. Asking a model
   * to repeat that work can only lose information, and any disagreement would
   * be the model being wrong.
   */
  present_characters: string[];
  background_count: number;
  setting_type: string;
  weather: string | null;
  continuity_notes: string[];
  costume_brief: string;
  mood_tag: MoodTag | null;
  /**
   * TRUE when the model returned the `"none"` sentinel.
   *
   * `mood_tag: null` alone is ambiguous — it is what a DECLINE normalises to
   * AND what a failure looks like. The sentinel exists to keep those apart
   * (see MOOD_NONE), and dropping it at the normalisation boundary destroyed
   * the distinction one layer below where it was created.
   *
   * Three states, and they are three different things to a reader:
   *   mood_tag set                  the model assigned a mood
   *   mood_declined true            the model said "no mood here" — an ANSWER
   *   neither                       nothing came back — a FAILURE
   *
   * OPTIONAL because `EvalLabel` extends this type and a HAND-WRITTEN label has
   * no such thing: a human expresses "this scene cannot carry a mood" with
   * `mood_applicable: false`, which is a statement about the SCENE. A decline
   * is a statement about the MODEL's answer. Requiring it on labels would make
   * the two look like one field.
   */
  mood_declined?: boolean;
  mood_label: string | null;
  /**
   * How sure the extractor is about {@link mood_tag}, 0..1, when it says.
   *
   * Optional, and its absence is not treated as confidence 0 — an extractor
   * that returns a mood for an unmoodable scene and declines to say how sure it
   * is has still returned a mood for an unmoodable scene.
   */
  mood_confidence?: number | null;
  /**
   * Garments, per character, with a complexity TIER and a sourcing judgement.
   *
   * NEVER a price. The model identifies and judges; code multiplies by the
   * production's rate card. `currency_leak` in content-validity.ts rejects an
   * extraction that puts money in any field, and it was written before this
   * one existed.
   */
  garments: { character: string; item: string; complexity: string; sourcing: string }[];
}

/**
 * `garments` is omitted as well as `mood_confidence`.
 *
 * A label asserts what the answer SHOULD be, and nothing scores garments yet —
 * requiring the field would mean hand-authoring a wardrobe for every fixture
 * to satisfy a compiler rather than to check anything. It comes back the day
 * garment accuracy is measured, and not before.
 */
export type EvalLabel = Omit<CostumeExtraction, 'mood_confidence' | 'garments'> & {
  id: string;
  /**
   * Can this scene carry a mood at all?
   *
   * FALSE means "there is nothing here to have a mood about" — an OMITTED slot
   * holding a locked scene number and no content. It is a different claim from
   * `mood_tag: null`, which means "a human has not labelled this yet", and
   * conflating the two would let an unlabelled set look like a deliberately
   * excluded one.
   *
   * Excluded from mood ACCURACY, and scored separately for hallucination: an
   * extractor asked to mood an empty scene must decline, not guess.
   */
  mood_applicable: boolean;
  /**
   * Who wrote {@link mood_tag}.
   *
   * `drafted` — written here. `human-corrected` — the owner changed it in
   * review, and it must never be edited again by anything but a human.
   *
   * Provenance is what turns a review into a NUMBER: the share of drafts the
   * owner changed is the draft-vs-reviewed agreement rate, and that rate is
   * the human-model ceiling. Mood accuracy is reported against it, never
   * against 1.0 — a model cannot beat the agreement between two people
   * looking at the same scene, and quoting its score against a perfect 1.0
   * makes a good result look mediocre and a mediocre one look broken.
   */
  mood_source: 'drafted' | 'human-corrected';
  /**
   * Has a human LOOKED at this label? Independent of {@link mood_source}.
   *
   * The two fields answer different questions and neither substitutes for the
   * other. `mood_source` says who WROTE the value; `reviewed` says whether a
   * human has passed judgement on it. A draft the owner read and agreed with is
   * `{ mood_source: 'drafted', reviewed: true }` — and without this field it was
   * indistinguishable from a draft nobody had opened.
   *
   * That distinction is the denominator of the draft-vs-reviewed agreement rate.
   * Counting corrections instead could not tell "reviewed 82, disagreed with 3"
   * from "reviewed 3", and those imply wildly different ceilings — 0.96 versus
   * no estimate at all.
   *
   * ABSENT means false, except on a corrected label: a correction is proof the
   * label was reviewed. Absence must never default to true, or an unreviewed
   * set would report a ceiling it has not earned.
   */
  reviewed: boolean;
};

/** A model, or a stub. Returns usage so cost per scene is measurable. */
export type Extractor = (input: EvalSceneInput) => Promise<{
  extraction: Partial<CostumeExtraction>;
  /**
   * `costUsd` is nullable: null means the model is not in a pricing table and
   * the cost is UNKNOWN, which is a different fact from a run that cost
   * nothing. See ProviderResult.costUsd.
   */
  usage?: { inputTokens: number; outputTokens: number; costUsd: number | null };
}>;
