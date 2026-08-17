/**
 * ASK WHETHER A SPAN WE DERIVED IS ONE OUTFIT — a closed question about a
 * candidate, never an open request to find changes.
 *
 * ── WHY THIS SHAPE, AND ONLY THIS SHAPE ──
 *
 * Every time this project has asked a model to FIND something, it has gone
 * badly: non-speaking presence topped out at ~16% recall, and the candidate
 * generator that looked promising proposed 59 names for a scene with two.
 * Every time it has asked a model to JUDGE something we supplied, it has
 * worked. So the question here is: here is a span, here are its scenes — is it
 * one outfit or more, and if more, at which scene does it change?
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

export const SPAN_SPLIT_PROMPT_VERSION = 'split-v1';

export const SPAN_SPLIT_SYSTEM_PROMPT = `You are a costume supervisor checking continuity.

You are given ONE character and a numbered list of consecutive scenes they
appear in. Somebody has proposed that they wear the SAME outfit throughout.

Your only job is to say whether that is true, and if not, where it breaks.

RULES

1. THE DEFAULT IS ONE OUTFIT. An actor wears the same clothes until something
   makes them change. Do not split because scenes are in different locations,
   or because different scenes mention different garments — a scene mentioning
   a coat and the next mentioning a shirt is one person in a coat and shirt.

2. SPLIT ONLY ON EVIDENCE IN THE TEXT. Something that says the clothes changed:
   an explicit change of clothes, sleeping or waking, a stated passage of time,
   a bath or a swim, an injury that destroys a garment, a formal occasion they
   dress for. Quote the words that told you.

3. POSITIONS, NOT SCENE NUMBERS. Give the 1-based position in the list you were
   given. Position 1 is never a change — it is where the span starts.

4. IF YOU ARE UNSURE, SAY ONE OUTFIT with a low confidence. A wrong split
   creates a costume the production does not have; a missed split leaves one
   the director can add. Those are not equally bad.

Return JSON matching the schema you were given.`;

export const SPAN_SPLIT_SCENE_CHAR_CAP = 3000;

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
export function usableChanges(
  answer: { oneOutfit: boolean; changes: { atScene: number; reason: string }[] },
  sceneCount: number,
): { kept: { atScene: number; reason: string }[]; dropped: number } {
  if (answer.oneOutfit) return { kept: [], dropped: answer.changes.length };
  const seen = new Set<number>();
  const kept: { atScene: number; reason: string }[] = [];
  let dropped = 0;
  for (const change of answer.changes) {
    const at = Math.trunc(change.atScene);
    if (!Number.isFinite(at) || at < 2 || at > sceneCount || seen.has(at)) { dropped += 1; continue; }
    seen.add(at);
    kept.push({ atScene: at, reason: change.reason });
  }
  kept.sort((a, b) => a.atScene - b.atScene);
  return { kept, dropped };
}
