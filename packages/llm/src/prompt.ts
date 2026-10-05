/**
 * The prompt. One text, both providers.
 *
 * PROMPT_VERSION is recorded with every eval result. A number produced under
 * one prompt is not comparable with a number produced under another, and the
 * only way to know which you are looking at is to have written it down at the
 * time.
 */

import type { EvalSceneInput } from './eval-types.js';
import { MOOD_TAGS } from './eval-types.js';
import { MOOD_NONE } from './schema.js';


/**
 * The mood definitions, verbatim from the owner.
 *
 * These are the discriminations that actually matter and the ones a model gets
 * wrong by default — it will call anything with raised voices "intense" and
 * anything without them "peaceful". The distinction between SAID OUT LOUD and
 * STILL UNDER THE TABLE is the whole of the intense/tense boundary, and
 * "settled" versus "merely uneventful" is the whole of peaceful.
 */
export const MOOD_DEFINITIONS: Record<(typeof MOOD_TAGS)[number], string> = {
  intense: 'The real thing has been said out loud. It is in the open now.',
  tense: 'It is still under the table. Everyone knows and nobody has said it.',
  action: 'Physical event drives the scene — movement, force, urgency.',
  romantic: 'Charge between people: attraction, intimacy, reconciliation.',
  peaceful: 'Genuinely settled. NOT merely uneventful — a quiet scene where ' +
    'something is unresolved is tense or melancholic, not peaceful.',
  melancholic: 'Loss, absence, or something already gone. Sadness without conflict.',
  laughter: 'Played for comedy, whether or not anyone in the scene is amused.',
};

/**
 * The prompt, BY VERSION, so a before/after is reproducible rather than a
 * git-history artefact.
 *
 * A number produced under one prompt is not comparable with a number produced
 * under another. Keeping the old text runnable is what makes "v2 improved
 * intense by 0.200" a measurement instead of a recollection.
 */
const SHARED_HEAD = `You are a costume-department assistant reading one scene of a screenplay.

You are given the scene and the SPEAKING CHARACTERS a deterministic parser has
already extracted from it. That roster is correct and complete. Never repeat,
correct, or re-derive it.

Your job is the part the parser cannot do:

1. present_characters — the DELTA. People PHYSICALLY PRESENT in the scene who
   are NOT in the roster you were given. A character who speaks only as (V.O.)
   is not physically present.__DELTA_PRIOR__

2. background_count — non-speaking background people. Use the number the script
   states when it states one ("forty people on twelve chairs" is 40).

3. setting_type, weather, continuity_notes, costume_brief — what a costume
   director needs. weather is "" when the scene states none.
`;

/** v1: a bare seven-value enum. The model was asked to guess our taxonomy. */
const MOOD_BLOCK_V1 = `
4. mood_tag — one of exactly:
${MOOD_TAGS.map((t) => `   ${t}`).join('\n')}
   ${MOOD_NONE}  The scene has no content to have a mood about.
`;

/** v2 onward: the definitions, verbatim from the owner. */
const MOOD_BLOCK_V2 = `
4. mood_tag — one of exactly these seven, using these definitions:

   intense     the real thing has been said out loud - confrontation,
               someone at a limit
   tense       the real thing is still under the table - suspicion, waiting,
               withholding
   action      physical urgency - running, fighting, escaping, weather doing
               damage
   romantic    intimacy, attraction, longing
   peaceful    genuinely settled, at rest - NOT merely uneventful
   melancholic grief, loss, resignation, aftermath
   laughter    comedy, warmth, levity

   ${MOOD_NONE}        The scene has no content to have a mood about.

   The intense/tense boundary is whether it has been SAID. The peaceful
   boundary is whether it is SETTLED — a quiet scene with something unresolved
   is tense or melancholic, not peaceful.
`;

/**
 * v3: three rules about what is NOT a present character.
 *
 * Every one is a real failure mode measured on v2, and every one is a
 * DISTINCTION the model was never given rather than an instruction it ignored.
 * The two failures it DID ignore — repeating the roster, and duplicates — are
 * fixed in code after the response, because a deterministic problem does not
 * belong in a prompt.
 */
const PRESENCE_BLOCK_V3 = `
WHAT IS NOT A PRESENT CHARACTER — these are the mistakes that cost most:

  A CROWD IS NEVER A CHARACTER. "eleven thousand people", "troopers",
  "five asleep patients", "the queue", "costumed children" are a NUMBER, not
  names. They go in background_count, which exists for exactly this. Never put
  a group, a plural, or a count in present_characters.

  MENTIONED IS NOT PRESENT. A person named in dialogue, narrated in voice-over,
  shown in a photograph, heard on a telephone, or remembered is NOT physically
  present. Include someone only when the ACTION describes them in the space —
  standing, entering, watching, doing something. If the scene only talks about
  them, they are not there.

  ANIMALS ARE NOT CHARACTERS. A dog, a horse, a police dog — note it in
  continuity_notes and leave it out of present_characters.
`;

/**
 * v1-v3 closing. The first sentence is a LOSS FUNCTION, not a rule.
 *
 * "INVENTING IS WORSE THAN DECLINING" tells the model nothing about how to
 * decide whether a person is in a room; it moves the threshold regardless of
 * what the scene says. Kept verbatim in v1-v3 so those numbers stay
 * reproducible; cut in v4.
 */
const CLOSING = `
INVENTING IS WORSE THAN DECLINING. If a scene is an OMITTED slot or has no
content, return "${MOOD_NONE}", an empty brief, and no characters. A confident
answer about an empty scene is a failure, not a neutral result.`;

/**
 * v4 closing. The empty-scene RULE survives; the loss function does not.
 *
 * An OMITTED slot genuinely has nobody in it, and saying so is a
 * classification rule about a specific case. "Inventing is worse than
 * declining" is a thumb on the scale for every scene at once.
 */
const CLOSING_V4 = `
If a scene is an OMITTED slot or has no content, return "${MOOD_NONE}", an
empty brief, and no characters. A confident answer about an empty scene is a
failure, not a neutral result.`;

/**
 * v4b only: worked examples of the POSITIVE case.
 *
 * Every example in v1-v3 is an exclusion. A model shown only what to leave out
 * learns a threshold, not a distinction. These are the same shape as the misses
 * measured on v3 — a named person doing something physical, in the action, with
 * no dialogue — and one of them is worth more than another paragraph of rule.
 *
 * Deliberately NOT drawn from the eval set. Testing on scenes the prompt
 * quotes would measure recall of the prompt.
 */
const EXAMPLES_V4B = `
WORKED EXAMPLES — these people ARE present and MUST be listed:

  Roster: (none)
  Scene:  "EXT. QUARRY - DAY
           The pit is quiet. MERCER stands at the lip with a clipboard,
           counting something that does not move."
  -> present_characters: ["MERCER"]
  Named, in the action, doing something. No dialogue is required for
  presence — silence is not absence.

  Roster: NOOR, DECLAN
  Scene:  "INT. WAITING ROOM - NIGHT
           NOOR signs the form. Behind her a PORTER wheels an empty
           trolley through and does not look up."
  -> present_characters: ["PORTER"]
  Unnamed but individuated, and physically in the space. One person doing
  one thing is a character, not background.

  Roster: ELEANOR
  Scene:  "INT. LIBRARY - DAY
           ELEANOR reads. Her BROTHER waits by the window with his coat
           still on."
  -> present_characters: ["BROTHER"]
  Related to someone in the roster, and a separate person in the room.`;

export type PromptVersion = 'v1' | 'v2' | 'v3' | 'v4a' | 'v4b' | 'v5' | 'v6';

export const PROMPT_VERSIONS: PromptVersion[] = ['v1', 'v2', 'v3', 'v4a', 'v4b', 'v5', 'v6'];

/**
 * v4: CUT THE PRIOR, KEEP EVERY RULE.
 *
 * v3 measured 2 of 16 delta scenes. The diagnosis was not comprehension — the
 * payload contained the evidence, the model wrote a costume brief for a
 * character it then declined to list — but the BALANCE of the prompt: roughly
 * two lines telling the model what to include against sixteen telling it what
 * to leave out, plus three separate instructions to prefer an empty array.
 *
 * The three cuts are all statements that help the model classify NOTHING:
 *
 *   "Most scenes have none: return an empty array rather than reaching"
 *   "Empty array when there are none, which is the common case"   (schema)
 *   "INVENTING IS WORSE THAN DECLINING"
 *
 * "Most scenes have none" is PROBABLY TRUE — 16 deltas across 82 scenes. It
 * goes anyway. A per-scene judgement should rest on that scene's evidence, not
 * on the base rate of other scenes; a prior stated in the prompt is applied to
 * every scene including the ones where the evidence is plain. A true statement
 * can still be a thumb on the scale.
 *
 * EVERY CLASSIFICATION RULE SURVIVES UNCHANGED. A crowd is never a character,
 * mentioned is not present, animals are not characters, (V.O.) is not present.
 * Those tell the model how to DECIDE and they are what stands between this and
 * the phantom characters the parser spent a week removing.
 *
 *   v4a — the three cuts, nothing else.
 *   v4b — v4a plus positive worked examples.
 *
 * Two variants so that a result attributes to a cause. The field name is
 * unchanged in BOTH, so it cannot be a hidden third variable.
 */
/**
 * v5: STOP ASKING THE MODEL TO SUBTRACT.
 *
 * Every version through v4 asks for a DELTA — everyone present who is NOT in
 * the supplied roster. That is set subtraction, which models are unreliable at
 * and which code does exactly. We hold the roster deterministically, so we were
 * asking the garnish to do the product's arithmetic.
 *
 * v5 asks for the FULL cast physically present, roster members included, and
 * subtracts in code. `stripUnwantedDelta` already removes roster names — under
 * v1-v4 that was a CLEANUP for an instruction the model ignored; under v5 it is
 * the intended arithmetic. The structural token check hardened for the
 * ZOUCHE YARDLEY case means a recombined roster name is handled too.
 *
 * ONE VARIABLE. Every classification rule from v3 is unchanged — crowds,
 * mentioned-not-present, animals, V.O. — and so is the PRIOR, which v4 proved
 * is load-bearing against inventions. Changing the task and the prior together
 * would produce another uninterpretable result.
 *
 * IT ALSO BUYS A DIAGNOSTIC WE HAVE NEVER HAD. If the model's full list omits
 * a speaking character the parser knows is present, that is a measurement of
 * its reliability which the delta framing structurally hides — under a delta
 * prompt an omitted roster member is indistinguishable from correct behaviour.
 */
const FULL_CAST_BULLET = `1. present_characters — EVERY person physically present in the scene.
   Include the speaking characters listed above as well: list everyone in the
   room, and we will do the rest. A character who speaks only as (V.O.) is NOT
   physically present and must be left out. Most scenes add nobody beyond the
   roster: return just the roster rather than reaching for something.`;

/**
 * v6's addition: GARMENTS, AND NEVER A PRICE.
 *
 * The one instruction this block exists to carry is the negative one. A model
 * asked about costume reaches for cost unprompted — it is the most natural
 * next sentence — and a single invented figure on a budget panel is
 * indistinguishable from a computed one to the person reading it.
 *
 * The tiers are stated as JUDGEMENTS the model can defend from the text rather
 * than as proxies for money, because a tier described as "expensive" is a
 * price with the numerals removed.
 *
 * NO WORKED EXAMPLES HERE, deliberately. v4b put five and the model copied the
 * character names into its answers; §9 records it. The tiers are defined, not
 * illustrated.
 */
const GARMENTS_BLOCK_V6 = `

GARMENTS

For each named character who is dressed in this scene, list what they wear.

   character   the cue exactly as printed in the script
   item        the garment in as few words as possible
   complexity  simple      everyday clothing, off the shelf
               standard    needs fitting, ageing or alteration
               complex     period, uniform, or built to a design
               specialist  stunt, effects, or a hero piece needing duplicates
   sourcing    rent | make | either

Judge complexity from what the script says the garment IS, not from what you
imagine it would cost. "either" is the right sourcing for ordinary clothing and
you should use it freely; forcing rent or make on a plain shirt is a decision
the script does not support.

NEVER RETURN A PRICE. No currency symbol, no amount, no "approximately X", in
this field or any other. You do not know what this production pays for
anything, and a figure you supply cannot be checked by anyone. Costing is
arithmetic done elsewhere from rates the production enters itself.

Return an empty array when the scene describes nobody's wardrobe.`;

export function systemPrompt(version: PromptVersion): string {
  const v4 = version === 'v4a' || version === 'v4b';
  const mood = version === 'v1' ? MOOD_BLOCK_V1 : MOOD_BLOCK_V2;
  // v5 keeps every v3 classification rule — that is the whole point of the
  // variant. Omitting it here would have changed two variables at once and
  // produced another uninterpretable result.
  const presence =
    version === 'v3' || v4 || version === 'v5' || version === 'v6' ? PRESENCE_BLOCK_V3 : '';
  const examples = version === 'v4b' ? EXAMPLES_V4B : '';
  let head = SHARED_HEAD.replace(
    '__DELTA_PRIOR__',
    v4 ? '' : ' Most scenes have none: return an empty array\n   rather than reaching for something.',
  );
  if (version === 'v5') {
    // Replace the whole delta bullet, leaving bullets 2-4 and every rule intact.
    head = head.replace(
      /1\. present_characters[\s\S]*?\n\n2\./,
      `${FULL_CAST_BULLET}\n\n2.`,
    );
  }
  // v6 is v3 plus garments. One version for the schema change and the prompt
  // change together, because they are one capability — but nothing else moves,
  // so a difference in mood or presence between v3 and v6 is a real regression
  // rather than two variables tangled.
  const garments = version === 'v6' ? GARMENTS_BLOCK_V6 : '';
  return `${head}${mood}${presence}${garments}${examples}${v4 ? CLOSING_V4 : CLOSING}`;
}

/**
 * The version in use unless a run overrides it.
 *
 * v6 = v3 + garments. Moving this makes every existing analysis report as
 * stale-prompt, which is correct and is reported rather than hidden — those
 * rows were generated by a prompt that no longer runs.
 */
export const PROMPT_VERSION: PromptVersion = 'v6';

/** Back-compat for callers that want the current prompt. */
export const SYSTEM_PROMPT = systemPrompt(PROMPT_VERSION);

export function renderScene(input: EvalSceneInput): string {
  const roster =
    input.speakingCharacters.length === 0
      ? '(none — the parser found no speaking characters in this scene)'
      : input.speakingCharacters
          .map((c) => `- ${c.cue}${c.physicallyPresent ? '' : '  (VOICE ONLY — not physically present)'}`)
          .join('\n');
  return [
    `SLUG: ${input.slug || '(none)'}`,
    `TIME OF DAY: ${input.timeOfDay ?? '(not stated)'}`,
    `PAGES: ${input.pageCount}`,
    '',
    'SPEAKING CHARACTERS ALREADY EXTRACTED (do not repeat these):',
    roster,
    '',
    'SCENE:',
    input.body,
  ].join('\n');
}

/**
 * Render ONE scene again, naming what was wrong with the last answer.
 *
 * `architecture.md` §4.3 asks for "**one** repair attempt that includes the
 * validation error". This is that attempt's body. A repair call is always at
 * batch size 1, so there is no batched form.
 *
 * ── WHY THE ERRORS GO IN, AND WHAT THEY MUST NOT BECOME ──
 *
 * Telling a model `present_characters must be string[]` is the difference
 * between a correction and a second guess. Without it the repair re-rolls the
 * same dice — same prompt, same temperature 0 — so a deterministic provider
 * would be expected to return the same malformed answer, and the retry would be
 * a second charge for the first result.
 *
 * THE ERRORS ARE A CONSTRAINT RESTATED, NEVER A NEW QUESTION. Same schema, same
 * fields, same closed mood enum. That matters because the standing rule is that
 * every change moves work AWAY from the model, and a repair note that began
 * asking for extra judgement would move it back. No new field appears here.
 *
 * NOT VERSIONED, DELIBERATELY. {@link PROMPT_VERSION} tags the system prompt
 * that produces the measured numbers, and schema validity is measured on FIRST
 * ATTEMPT — a call that never sees this text. Bumping the version for a
 * repair-only addendum would invalidate every stored eval result in order to
 * describe a path none of them exercised.
 */
export function renderRepair(input: EvalSceneInput, violations: readonly string[]): string {
  // No violations to report means nothing to correct, so this is an ordinary
  // retry and must read as one rather than as an empty accusation.
  if (violations.length === 0) return renderScene(input);
  return [
    'Your previous answer for this scene was REJECTED. The problems were:',
    ...violations.map((v) => `- ${v}`),
    '',
    'Return the same scene again, correcting those problems. Do not change',
    'anything else, and do not add fields that were not asked for.',
    '',
    renderScene(input),
  ].join('\n');
}

/**
 * Render one call's worth of scenes.
 *
 * The batched form is what SHIPS: a system prompt and schema paid for once and
 * amortised across eight scenes. The single form is the isolation control.
 */
export function renderBatch(
  tagged: { ref: string; input: EvalSceneInput }[],
  batched: boolean,
): string {
  if (!batched) {
    const only = tagged[0];
    return only === undefined ? '' : renderScene(only.input);
  }
  return [
    `You are given ${tagged.length} scenes. Return one object per scene in "scenes".`,
    'Echo each scene_ref back EXACTLY as given. Judge each scene on its own —',
    'a scene sharing a call with others is not related to them.',
    '',
    ...tagged.map(({ ref, input }) => [`=== scene_ref: ${ref} ===`, renderScene(input), ''].join('\n')),
  ].join('\n');
}
