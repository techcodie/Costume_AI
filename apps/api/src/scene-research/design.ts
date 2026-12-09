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
  /** His design map (0184): every ray this production keeps, grouped by centre, each centre's in its order. */
  map: DesignMapRay[];
}

/* ── his design map (0184) ─────────────────────────────────────────────────── */

export const MAP_MARKERS = ['dot', 'diamond', 'square', 'star', 'arrow'] as const;
export type MapMarker = (typeof MAP_MARKERS)[number];
/** His map draws rays around a centre; sixteen is far more than his eight ideas and the four or five he starts with. */
export const MAP_MAX_RAYS = 16;
export const MAP_MAX_COLOURS = 8;
export const MAP_MAX_IMAGES = 3;

/** A character by its id (ids survive a re-parse), or a scene by its derived key. */
export type MapCentre = { kind: 'character'; id: string } | { kind: 'scene'; key: string };

export interface DesignMapRay {
  id: string;
  centre: MapCentre;
  idea: string;
  colour: string;
  marker: MapMarker;
  /** His "Length", 1–4. */
  length: number;
  palette: string[];
  images: { sha256: string; mediaType: string }[];
  note: string;
}

interface RayRow {
  id: string; centre_kind: 'character' | 'scene'; character_id: string | null; scene_key: string | null;
  idea: string; colour: string; marker: MapMarker; length: number; palette: string[]; images: { sha256: string; mediaType: string }[]; note: string;
}

const centreOf = (r: RayRow): MapCentre | null =>
  r.centre_kind === 'character' && r.character_id !== null ? { kind: 'character', id: r.character_id }
    : r.centre_kind === 'scene' && r.scene_key !== null ? { kind: 'scene', key: r.scene_key } : null;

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
  // Ordered by centre, then by the place the designer left each ray in; the id breaks no tie (positions are unique
  // per centre because a centre's rays are written whole, in one list).
  const rays = await tx<RayRow[]>`
    select id, centre_kind, character_id, scene_key, idea, colour, marker, length, palette, images, note
    from design_map_rays where project_id = ${projectId}::uuid
    order by centre_kind, character_id nulls last, scene_key nulls last, position`;
  const map: DesignMapRay[] = [];
  for (const r of rays) {
    const centre = centreOf(r);
    // The table's centre_whole CHECK makes this impossible; a ray with no centre would be drawn around nothing.
    if (centre === null) throw new Error(`impossible: design map ray ${r.id} has no centre`);
    map.push({ id: r.id, centre, idea: r.idea, colour: r.colour, marker: r.marker, length: r.length, palette: r.palette, images: r.images, note: r.note });
  }
  return {
    map,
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
