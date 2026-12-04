/**
 * DESIGN MAPPING — the teacher's 4 December module of Scene Research ("Design thinking, idea maps and psychology").
 *
 * What a designer writes into his framework (0163): his seven questions answered per scene, his twenty
 * design-thinking activities ticked, and his genre segments renamed or re-noted for this production. His
 * framework's own words are content in the web app (apps/web/lib/design-mapping-content.ts); the lists here are
 * only what the API must check a write against, and they match the migration's CHECKs.
 *
 * THE DRAFT. His "Draft empty answers from the scene" fills the questions nobody has answered from what the scene
 * already says. Here it reads only what the team set on the scene sheet (intent, drama, emotion, focal character,
 * light, set colour) and the dialogue level the script gives: an answer whose inputs are not set stays empty
 * rather than being guessed, and an answer somebody wrote is never overwritten. "Constraints" is never drafted;
 * he leaves it empty too.
 */
import type { OrgTx } from '../org-context.js';
import type { SceneInput } from './engine.js';
import type { DialogueLevel } from './vocab.js';

export const DESIGN_QUESTIONS = ['purpose', 'audience', 'problem', 'message', 'context', 'constraints', 'success'] as const;
export type DesignQuestion = (typeof DESIGN_QUESTIONS)[number];

/** His stage key and the activity's place in it (four a stage): emp0 … tes3. */
export const DESIGN_ACTIVITY = /^(emp|def|ide|pro|tes)[0-3]$/;

/** His genres and how many segments each has (his film anatomy). */
export const DESIGN_GENRES: Readonly<Record<string, number>> = {
  Action: 7, 'Rom-com': 6, 'Art house': 7, 'Sci-fi': 6, Horror: 7, 'Period drama': 6,
};

export interface DesignData {
  /** Per scene key, the questions answered. A question with no answer is absent. */
  answers: Record<string, Partial<Record<DesignQuestion, string>>>;
  /** The activities ticked, in his order. */
  process: string[];
  /** The segments this production rewrote; null keeps his name, note, share of the film or colour. */
  anatomy: { genre: string; segment: number; name: string | null; note: string | null; weight: number | null; colour: string | null }[];
}

const ACTIVITY_ORDER = ['emp', 'def', 'ide', 'pro', 'tes'];
const activityRank = (a: string): number => ACTIVITY_ORDER.indexOf(a.slice(0, 3)) * 10 + Number(a.slice(3));

export async function readDesign(tx: OrgTx, projectId: string): Promise<DesignData> {
  const answers: DesignData['answers'] = {};
  const rows = await tx<{ scene_key: string; question: DesignQuestion; answer: string }[]>`
    select scene_key, question, answer from design_answers where project_id = ${projectId}::uuid`;
  for (const r of rows) (answers[r.scene_key] ??= {})[r.question] = r.answer;
  const ticks = await tx<{ activity: string }[]>`select activity from design_process where project_id = ${projectId}::uuid`;
  const anatomy = await tx<{ genre: string; segment: number; name: string | null; note: string | null; weight: number | null; colour: string | null }[]>`
    select genre, segment, name, note, weight, colour from design_anatomy where project_id = ${projectId}::uuid order by genre, segment`;
  return {
    answers,
    process: ticks.map((t) => t.activity).sort((a, b) => activityRank(a) - activityRank(b)),
    anatomy: anatomy.map((a) => ({ genre: a.genre, segment: a.segment, name: a.name, note: a.note, weight: a.weight, colour: a.colour })),
  };
}

export interface DraftScene {
  slug: string;
  input: SceneInput;
  /** The script's own level, or null for a scene the script does not have. */
  dialogueFromScript: DialogueLevel | null;
}

/**
 * His draft, from what is set — each answer only when its inputs are, and nothing for constraints. The words are
 * his ("Viewers of …; they are reading faces", "… feels …", "A viewer reads … within three seconds").
 */
export function draftAnswers(
  scene: DraftScene,
  labels: { emotion: (k: string) => string | undefined; intent: (k: string) => string | undefined; character: (id: string) => string | undefined },
): Partial<Record<DesignQuestion, string>> {
  const out: Partial<Record<DesignQuestion, string>> = {};
  const i = scene.input;
  const intent = i.intent === null ? undefined : labels.intent(i.intent);
  if (intent !== undefined) out.purpose = `${intent}.`;
  const dialogue = i.dialogue ?? scene.dialogueFromScript;
  if (dialogue !== null) out.audience = `Viewers of this scene; ${dialogue === 'heavy' ? 'they are reading faces' : 'they read the whole frame'}.`;
  if (i.drama !== null && i.drama.trim() !== '') out.problem = i.drama.trim();
  const emotion = i.emotion === null ? undefined : labels.emotion(i.emotion);
  const focal = i.focalCharacterId === null ? undefined : labels.character(i.focalCharacterId);
  if (focal !== undefined && emotion !== undefined) out.message = `${focal} feels ${emotion.toLowerCase()}.`;
  if (i.light !== null || i.setColour !== null) {
    out.context = [scene.slug, i.light, i.setColour === null ? null : `set colour ${i.setColour}`].filter((x): x is string => x !== null && x !== '').join(', ') + '.';
  }
  if (emotion !== undefined) out.success = `A viewer reads "${emotion.toLowerCase()}" from the garment within three seconds.`;
  return out;
}
