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
   is not physically present. Most scenes have none: return an empty array
   rather than reaching for something.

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

const CLOSING = `
INVENTING IS WORSE THAN DECLINING. If a scene is an OMITTED slot or has no
content, return "${MOOD_NONE}", an empty brief, and no characters. A confident
answer about an empty scene is a failure, not a neutral result.`;

export type PromptVersion = 'v1' | 'v2' | 'v3';

export const PROMPT_VERSIONS: PromptVersion[] = ['v1', 'v2', 'v3'];

export function systemPrompt(version: PromptVersion): string {
  const mood = version === 'v1' ? MOOD_BLOCK_V1 : MOOD_BLOCK_V2;
  const presence = version === 'v3' ? PRESENCE_BLOCK_V3 : '';
  return `${SHARED_HEAD}${mood}${presence}${CLOSING}`;
}

/** The version in use unless a run overrides it. */
export const PROMPT_VERSION: PromptVersion = 'v3';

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
