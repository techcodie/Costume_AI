/**
 * WHERE DOES THIS CHARACTER'S COSTUME CHANGE, ACROSS EVERYTHING THEY APPEAR IN.
 *
 * ── THE WINDOW IS THE WHOLE SEQUENCE, AND THAT IS THE POINT ──
 *
 * This was first run WITHIN each derived span, and by construction such a call
 * cannot report a boundary at position 1 — position 1 is where the span starts.
 * The 26-scene span whose boundary was wrong had its only wardrobe evidence in
 * its FIRST scene, so the detector was asked to find a misplaced edge inside a
 * window whose edge was the misplaced thing. It answered "no change" three
 * times and was right each time; the answer was outside the frame.
 *
 * So the window is now every scene the character appears in, in order, and the
 * spans fall OUT of the answer rather than framing the question. See
 * docs/parser-design.md §9, "check whether the window can contain the answer".
 *
 * ── WHY THIS SHAPE, AND ONLY THIS SHAPE ──
 *
 * Every time this project has asked a model to FIND something, it has gone
 * badly: non-speaking presence topped out at ~16% recall, and the candidate
 * generator that looked promising proposed 59 names for a scene with two.
 * Every time it has asked a model to JUDGE something we supplied, it has
 * worked. So the question here is: here is one character and every scene they
 * are in — where do the clothes change?
 *
 * The question carries NO PRIOR. v1 told the model to prefer one outfit when
 * unsure and got exactly that, 16 times out of 16, on spans that contained
 * changes. A policy inside a detector stops it detecting — §9. The asymmetry
 * that motivated it is real and now lives downstream: a detected change is a
 * SUGGESTION, and no costing moves until a person confirms it.
 *
 * The model does not choose the character, does not choose the scene range, and
 * cannot invent a boundary outside the range it was given. Code validates the
 * answer against the range before it is used.
 *
 * ── AND WHY ONLY ON LOW CONFIDENCE ──
 *
 * `confidence` from the look call is not a description-quality score. It is the
 * model's report on how well "one outfit" fits the scenes it was handed — so a
 * low value is precisely the signal that the SPAN is wrong, and it earns its
 * keep as a control signal rather than a label. Three spans, not thirty-five.
 * See docs/parser-design.md §9.
 */
import { z } from 'zod';

export const spanSplitSchema = z.object({
  oneOutfit: z
    .boolean()
    .describe('True when the character wears the same clothes throughout these scenes.'),
  changes: z
    .array(z.object({
      atScene: z
        .number()
        .describe(
          'The 1-based POSITION IN THE LIST YOU WERE GIVEN at which the new outfit '
            + 'begins. Not a scene number from the script.',
        ),
      reason: z
        .string()
        .describe('What in the text says the costume changed. Quote it if you can.'),
    }))
    .describe('Empty when oneOutfit is true. One entry per change, in order.'),
  confidence: z.number().describe('0 to 1, in this judgement.'),
});

export type WireSpanSplit = z.infer<typeof spanSplitSchema>;

/**
 * v2 removed the prior. v1 is kept for comparison and must not be edited — a
 * version whose text changes cannot be compared against a run that used it.
 */
/**
 * v3 widened the window from one span to the character's whole sequence. v1 and
 * v2 are kept unedited: a version whose text changes cannot be compared against
 * a run that used it.
 */
export const SPAN_SPLIT_PROMPT_VERSION = 'split-v3';

/**
 * NEUTRAL. No prior in either direction, and that is the whole change from v1.
 *
 * v1 said "the default is one outfit" and "if you are unsure, say one outfit",
 * justified by a real asymmetry: a wrong split invents a costume the production
 * does not have. The model complied — ONE OUTFIT on 16 spans out of 16,
 * including one whose own look note described the change. The asymmetry was
 * correct and in the wrong place: a policy inside a detector stops it
 * detecting. See docs/parser-design.md §9.
 *
 * So the policy moved downstream. This asks only what the material shows; a
 * detected change becomes a SUGGESTION a person confirms, and nothing in the
 * costing moves until they do.
 *
 * Note what is NOT here: no instruction naming an outcome. Every rule below
 * names EVIDENCE — what to look at, and to quote it.
 */
export const SPAN_SPLIT_SYSTEM_PROMPT = `You are a costume supervisor reading continuity.

You are given ONE character and a numbered list of EVERY scene they appear in,
in story order.

Question: across the whole sequence, where does what they are wearing change?

Position 1 is the first outfit and needs no reporting. Report every position at
which they are wearing something different from the position before it. A
character who never changes has no changes to report; a character who changes
six times has six.

WHAT COUNTS AS EVIDENCE

Report a change where the text shows one. Things that show one:

  - the character dressing, undressing, or changing clothes
  - sleeping, waking, bathing, swimming
  - a stated passage of time between scenes — the next day, weeks later
  - dressing for an occasion: a wedding, a funeral, a uniform, a performance
  - a garment destroyed, soaked, bloodied or lost
  - the text describing them in clothes incompatible with the previous scenes

Things that do NOT show one:

  - a different location, or moving between rooms
  - different scenes mentioning different garments — a coat in one and a shirt
    in the next is one person wearing both
  - a change of mood, company or activity

QUOTE THE WORDS that told you, for every change you report.

POSITIONS, NOT SCENE NUMBERS. Give the 1-based position in the list you were
given. Position 1 is where the sequence starts and cannot be a change.

Report what the scenes show. Somebody else decides what to do about it.

Return JSON matching the schema you were given.`;

/*
 * Lower than the look call's, because the window is now the character's WHOLE
 * sequence rather than one span — 60 scenes at 3000 would be a very large call
 * for a question that turns on a sentence or two per scene. The dropped count
 * is reported by the caller, never swallowed.
 */
export const SPAN_SPLIT_SCENE_CHAR_CAP = 1500;

export interface SpanSplitInput {
  character: string;
  scenes: { slug: string; body: string }[];
}

export function renderSpanSplit(input: SpanSplitInput): { text: string; truncatedChars: number } {
  let truncated = 0;
  const parts = input.scenes.map((s, i) => {
    const body = s.body.length > SPAN_SPLIT_SCENE_CHAR_CAP
      ? (truncated += s.body.length - SPAN_SPLIT_SCENE_CHAR_CAP,
        `${s.body.slice(0, SPAN_SPLIT_SCENE_CHAR_CAP)}\n[…]`)
      : s.body;
    return `[${i + 1}] ${s.slug}\n${body}`;
  });
  return {
    text:
      `CHARACTER: ${input.character}\n`
      + `SCENES IN THIS SPAN: ${input.scenes.length}\n\n`
      + parts.join('\n\n---\n\n'),
    truncatedChars: truncated,
  };
}

/**
 * Keep only the change points that are usable.
 *
 * A boundary outside the range, at position 1, or duplicated is DROPPED and
 * counted — the model is judging a candidate we supplied and an answer outside
 * that candidate is not a judgement about it. Silently honouring one would let
 * the model invent a span after all, which is the whole thing this shape exists
 * to prevent.
 */
/**
 * A "change" whose own reason says nothing changed.
 *
 * Widening the window from one span to a character's whole sequence flipped the
 * failure from under-detection to over-detection: on the real script one
 * character got 13 reported changes across 14 appearances, every one carrying a
 * reason reading `no clothing change described; dialogue continues`. The model
 * had stopped detecting and started enumerating positions, and it SAID SO in
 * the field we asked it to fill with evidence.
 *
 * Deterministic, and it costs nothing. The instruction "quote the words that
 * told you" is what makes this checkable: a reason that quotes nothing and
 * denies itself is not evidence, whatever the boolean beside it says.
 */
const DENIES_CHANGE = new RegExp(
  [
    // "no clothing change", "no explicit wardrobe changes", "no change"
    '\\bno\\s+(?:explicit\\s+|apparent\\s+|specific\\s+|dressing\\s+)?'
    + '(?:clothing|wardrobe|costume|outfit|garment|dressing)?\\s*changes?\\b',
    // "not described", "not explicitly noted"
    '\\bnot?\\s+(?:explicitly\\s+)?(?:described|noted|mentioned|indicated)\\b',
    // "same outfit", "same clothes"
    '\\bsame\\s+(?:outfit|clothes|clothing|wardrobe)\\b',
    // "clothing not noted changing"
    '\\bnot\\s+noted\\s+changing\\b',
  ].join('|'),
  'i',
);

export function deniesChange(reason: string): boolean {
  return DENIES_CHANGE.test(reason);
}

export function usableChanges(
  answer: { oneOutfit: boolean; changes: { atScene: number; reason: string }[] },
  sceneCount: number,
): { kept: { atScene: number; reason: string }[]; dropped: number; disagreed: boolean } {
  /*
   * THE EVIDENCE OUTRANKS THE SUMMARY.
   *
   * `oneOutfit` is a conclusion; `changes` is what was observed, each entry
   * carrying the words that prompted it. When they disagree — a true boolean
   * beside a populated list — the list wins, and the disagreement is reported.
   *
   * This is the corollary in §9: a by-product of a neutral task is better
   * evidence than a direct answer. Dropping the changes because a flag said
   * "one outfit" is how the sleepwear transition sat unread in a notes column
   * through two runs.
   */
  const disagreed = answer.oneOutfit && answer.changes.length > 0;
  const seen = new Set<number>();
  const kept: { atScene: number; reason: string }[] = [];
  let dropped = 0;
  for (const change of answer.changes) {
    const at = Math.trunc(change.atScene);
    if (!Number.isFinite(at) || at < 2 || at > sceneCount || seen.has(at)) { dropped += 1; continue; }
    // The reason is the evidence. One that denies itself is not evidence.
    if (deniesChange(change.reason)) { dropped += 1; continue; }
    seen.add(at);
    kept.push({ atScene: at, reason: change.reason });
  }
  kept.sort((a, b) => a.atScene - b.atScene);
  return { kept, dropped, disagreed };
}
