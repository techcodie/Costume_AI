/**
 * SCENE RESEARCH — the teacher's "brain of Content Studio" (his "Scene Research · Content Studio" file,
 * 3 December 2026): the production's own scenes × story frameworks × psychology → garment decisions.
 *
 * THE CONTRACT between the API (GET/PUT /v1/scene-research…, apps/api/src/routes/scene-research.ts, whose
 * engine computes every figure) and the page (app/scene-research). The API mirrors these shapes; the
 * page imports them from here. No React here.
 *
 * Where each value comes from, and it is never anything else:
 *   - the PARSER: scenes, their keys, labels, INT/EXT, time of day, length, who is in them and how many
 *     lines each speaks — deterministic, never a model's;
 *   - the MODEL's mood for a scene (the one job a model has here), shown as a suggestion with its source;
 *   - the TEAM's costumes, and which one a character wears in which scene (the app's own derivation,
 *     the same the costume flow draws);
 *   - the DESIGNER's inputs (tension, light, set colour, emotion, intent, focal character, look colours…),
 *     each `null` until someone sets it. A value nobody set is never assumed: a figure that needs it is
 *     `null`, and says which inputs it needs.
 */
import { headingLabel, type HeadingCorrection } from './heading-correction';

/** A scene's identity everywhere in the product: p:<fingerprint>, m:<hash>, a:<seq> — derived, never a row id or a position. */
export type SceneKey = string;
export type Hex = string;

/** His eleven emotions, his eight scene intents, his eight story shapes and his eight brain regions — keys only; names, colours and words come in `vocab`. */
export type EmotionKey = 'suspicion' | 'focus' | 'curiosity' | 'unease' | 'dread' | 'urgency' | 'grief' | 'betrayal' | 'fear' | 'resolve' | 'warmth';
export type IntentKey = 'establish' | 'threat' | 'intimacy' | 'confrontation' | 'loss' | 'reveal' | 'action' | 'resolution';
export type ShapeKey = 'transformation' | 'descent' | 'mystery' | 'journey' | 'conflict' | 'timeshape' | 'cause' | 'legacy';
export type RegionKey = 'pfc' | 'visual' | 'face' | 'amyg' | 'reward' | 'hippo' | 'sensory' | 'lang';
export type Silhouette = 'structured' | 'fitted' | 'flowing' | 'oversized';
export type DialogueLevel = 'silent' | 'light' | 'medium' | 'heavy';

export interface SrVocab {
  emotions: { key: EmotionKey; label: string; colour: Hex }[];
  intents: { key: IntentKey; label: string }[];
  shapes: { key: ShapeKey; label: string; description: string }[];
  regions: { key: RegionKey; label: string; colour: Hex }[];
  silhouettes: Silhouette[];
  /** His six skin tones, lightest first: a character's tone is 1–6 or not set. */
  skinTones: Hex[];
  /** How the script's own count of dialogue lines becomes a level, said in words on the page (e.g. "0 lines: silent"). */
  dialogueRule: { level: DialogueLevel; minLines: number }[];
}

/** What the designer sets for one scene. Every field is null until set. */
export interface SceneInput {
  light: string | null;
  setColour: Hex | null;
  tension: number | null;        // 0–10
  action: number | null;         // 0–10
  /** Overrides the level the script's line count gives; null = use the script's. */
  dialogue: DialogueLevel | null;
  emotion: EmotionKey | null;
  intent: IntentKey | null;
  focalCharacterId: string | null;
  drama: string | null;          // "What happens"
  takeaway: string | null;       // "What the audience should take away"
  pixarStage: number | null;     // 1–6
  statement: { who: string | null; what: string | null; why: string | null };
}

export interface SrScene {
  key: SceneKey;
  /** As the app labels a scene everywhere: the printed number, else slug and page — never a position. */
  label: string;
  slug: string;
  intExt: string | null;
  timeOfDay: string | null;
  /**
   * A person's correction to the heading, beside `slug`/`intExt`/`timeOfDay` (✎ Edit scene), and the time as the
   * heading printed it — what a corrected time's mark says the script said. `label` already names a corrected
   * heading as corrected. Optional: an older payload has none, read as "not corrected".
   */
  headingCorrection?: HeadingCorrection | null;
  timeOfDayRaw?: string | null;
  timeOfDayInherited?: boolean;
  /** Length in eighths of a page, as the breakdown has it; null when the parse has none. */
  eighths: number | null;
  /** Who is ON SCREEN (physically present). A voice-over is heard, not seen: not listed here, but its lines are in `dialogueLines`. */
  characters: { id: string; name: string; speaking: boolean; lines: number }[];
  /** Which costume each on-screen character wears here (the costume derivation's span, by change key); null = none derived for them here. */
  looks: { characterId: string; costumeId: string | null }[];
  /** The script's own count (everyone who speaks, voices included), and the level it gives — null for a scene the script does not have (one added by hand). */
  dialogueLines: number;
  dialogueFromScript: DialogueLevel | null;
  /** The model's read of the scene (its one job here), or null if never analysed. `declined` = it looked and named none. */
  mood: { label: string | null; declined: boolean } | null;
  input: SceneInput;
}

export interface SrCharacter { id: string; name: string; skinTone: number | null }

export interface SrCostume {
  /** The costume's change key, `c:<CHARACTER>:<the scene key it starts at>` — the anchor moodboards use; survives the span growing. Only costumes worn on screen somewhere in the draft. */
  id: string;
  characterId: string;
  name: string;
  attrs: { colour: Hex | null; accent: Hex | null; silhouette: Silhouette | null; texture: number | null; motif: string | null; fabric: string | null };
}

export interface SrStory {
  hingeKey: SceneKey | null;
  endingKey: SceneKey | null;
  /** "Move the ending to" — the what-if ending, compared with the real one. */
  altEndingKey: SceneKey | null;
  shape: ShapeKey | null;
  /** Where Act II and Act III begin; where Crisis, Quest and Conquest begin. Null until set. */
  acts: { act2: SceneKey | null; act3: SceneKey | null };
  hero: { crisis: SceneKey | null; quest: SceneKey | null; conquest: SceneKey | null };
  /** His Story Building System: seven yes/no answers and a note each. */
  system: { answers: ('yes' | 'no' | null)[]; notes: (string | null)[] };
  culture: 'global' | 'india';
}

export interface SrCheck {
  id: string;
  status: 'ok' | 'warn' | 'info';
  title: string;
  detail: string;
  /** Which of his laws it applies (the Library's ids). */
  law: string;
  fix: string | null;
}

export interface SceneAnalysis {
  /** 0–100 planning heuristic per region (his formulas, shown on the page); null when an input it needs is not set. */
  brain: Record<RegionKey, number | null>;
  /** For each region whose figure is null: the inputs it needs, in words ("tension", "set colour", "Vesna's costume colour"). */
  needs: Record<RegionKey, string[]>;
  focalContrastToSet: number | null;
  focalContrastToSkin: number | null;
  hues: number | null;
  saturation: number | null;
  accents: number | null;
  /** Reading order of the figures (his saliency); empty when no costume colours are set. */
  saliency: { characterId: string; score: number }[];
  checks: SrCheck[];
  /** Checks that could not be run, and why — counted, never dropped. */
  notChecked: { id: string; title: string; needs: string[] }[];
  /** His garment jobs for the scene, each with its reason. */
  jobs: { title: string; why: string }[];
  /** Share of runnable checks that pass, 0–1; null when none could run. */
  score: number | null;
}

export interface SrClue {
  motif: string;
  ownerId: string;
  setups: number;
  /** clue: planted twice before the hinge, changed or gone by the ending; setup: planted, never paid off; noise: too rare to read. */
  status: 'clue' | 'setup' | 'noise';
}

export interface FilmAnalysis {
  /** Match of the actual garment saturation arc to the chosen shape, 0–100; null without a shape or with too few colours. */
  arcMatch: number | null;
  actualSaturation: Record<SceneKey, number | null>;
  targetSaturation: Record<SceneKey, number> | null;
  clues: SrClue[] | null;        // null until hinge and ending are set
  cluesAlt: SrClue[] | null;     // with the what-if ending
}

export interface SceneResearch {
  script: { id: string; filename: string } | null;
  archived: boolean;
  vocab: SrVocab;
  story: SrStory;
  characters: SrCharacter[];
  costumes: SrCostume[];
  /** In document order; addressed by `key`. */
  scenes: SrScene[];
  analysis: { scenes: Record<SceneKey, SceneAnalysis>; film: FilmAnalysis };
  /** His Design Mapping module: what was written into his framework for this production (0163). */
  design: DesignData;
}

/**
 * What a designer wrote into his Design Mapping: his seven questions answered per scene (a question nobody answered
 * is absent), the design-thinking activities ticked (emp0 … tes3, in his order), and the genre segments this
 * production renamed or re-noted (null keeps his word).
 */
export interface DesignData {
  answers: Record<SceneKey, Partial<Record<string, string>>>;
  process: string[];
  anatomy: { genre: string; segment: number; name: string | null; note: string | null; weight: number | null; colour: string | null }[];
  /** His design map (0184): every centre's rays, each centre's in its order around the centre. */
  map: DesignMapRay[];
}

/** A design map's centre: a character by id (kept across re-parse), or a scene by its key — never a row id. */
export type MapCentre = { kind: 'character'; id: string } | { kind: 'scene'; key: SceneKey };
export type MapMarker = 'dot' | 'diamond' | 'square' | 'star' | 'arrow';
export interface MapPicture { sha256: string; mediaType: string }
/** One idea on the map: a ray. Its id is minted when the idea is added and never changes with its words. */
export interface MapRay { id: string; idea: string; colour: Hex; marker: MapMarker; length: number; palette: Hex[]; images: MapPicture[]; note: string }
export interface DesignMapRay extends MapRay { centre: MapCentre }

/** His palette suggestion for one character in one scene: Base, Support, Neutral, Accent (and Collar when the base is too close to the skin). */
export interface SrSuggestion { role: 'Base' | 'Support' | 'Neutral' | 'Accent' | 'Collar'; hex: Hex; why: string }

/*
 * ROUTES (the API's; the page reaches them through app/api/scene-research/[[...rest]]):
 *   GET  /v1/scene-research?script=<id>                              → SceneResearch (the production's current script when absent)
 *   PUT  /v1/scene-research/scenes/:key?script=<id>   Partial<SceneInput>       → SceneResearch
 *   PUT  /v1/scene-research/story?script=<id>         Partial<SrStory>          → SceneResearch
 *   PUT  /v1/scene-research/costumes/:id?script=<id>  Partial<SrCostume['attrs']> → SceneResearch
 *   PUT  /v1/scene-research/characters/:id?script=<id> { skinTone }           → SceneResearch
 *   GET  /v1/scene-research/suggest?script=<id>&scene=<key>&character=<id>  → { suggestions: SrSuggestion[] | null, needs: string[] }
 *   PUT  /v1/scene-research/design/map?script=<id>    { centre: MapCentre, rays: MapRay[] }   → SceneResearch (one centre's list, whole)
 *   GET  /v1/scene-research/design/map/image/:sha256   a ray's picture (the page reaches it through app/api/design-map-image/[sha])
 * Every PUT validates the whole body before writing; an archived production answers 409.
 */

/**
 * What a bar of the score chart prints under itself: the scene's printed number, as his chart has, and nothing for a
 * script that prints none. A scene's label is its number and its slug ("Sc 12 · INT. …"), or its slug with a page
 * where the slug repeats; the whole label under a bar stood a few letters a line. The bar's tooltip keeps the label.
 * Worked out from the label and the slug the API gives, so it never makes a number up: a label that is not its
 * number followed by its slug gives nothing.
 */
export function barLabel(scene: Pick<SrScene, 'label' | 'slug' | 'headingCorrection'>): string {
  // The heading the label carries: a corrected one, said corrected (`headingLabel`), as the API builds the label.
  const heading = headingLabel(scene);
  if (scene.slug === '' || scene.label === heading || !scene.label.endsWith(heading)) return '';
  const head = scene.label.slice(0, scene.label.length - heading.length).trim();
  const m = /^Sc\s+(\S+)\s+·$/.exec(head);
  return m?.[1] ?? '';
}

/**
 * Where a scene came from, read from its own key (`p:` parsed, `m:` merged, `a:` added by hand), the identity
 * every page shares, never from its position. The scene sheet passes it to `unreadFact` in `lib/scene-frame.ts`,
 * so Scene Research says what Scene Studio says for a heading fact the parser did not read, in the same words.
 */
export function sceneOrigin(key: SceneKey): 'parsed' | 'merged' | 'added' {
  if (key.startsWith('a:')) return 'added';
  if (key.startsWith('m:')) return 'merged';
  return 'parsed';
}
