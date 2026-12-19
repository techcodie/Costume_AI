/**
 * SCENE RESEARCH — the teacher's vocabularies, once (his "Scene Research · Content Studio", 3 December 2026:
 * EMO, STYPES, FAM, REG, SKIN). The API sends them to the page in `vocab`, so the page never keeps a second copy
 * of a key the database checks (0157's CHECKs list the same keys).
 */

export type EmotionKey = 'suspicion' | 'focus' | 'curiosity' | 'unease' | 'dread' | 'urgency' | 'grief' | 'betrayal' | 'fear' | 'resolve' | 'warmth';
export type IntentKey = 'establish' | 'threat' | 'intimacy' | 'confrontation' | 'loss' | 'reveal' | 'action' | 'resolution';
export type ShapeKey = 'transformation' | 'descent' | 'mystery' | 'journey' | 'conflict' | 'timeshape' | 'cause' | 'legacy';
export type RegionKey = 'pfc' | 'visual' | 'face' | 'amyg' | 'reward' | 'hippo' | 'sensory' | 'lang';
export type Silhouette = 'structured' | 'fitted' | 'flowing' | 'oversized';
export type DialogueLevel = 'silent' | 'light' | 'medium' | 'heavy';

/** His EMO: each emotion's target hue, saturation and lightness for a base garment, and its chip colour. */
export const EMOTIONS: Readonly<Record<EmotionKey, { h: number; s: number; l: number; c: string }>> = {
  suspicion: { h: 160, s: 0.25, l: 0.30, c: '#2a8f8a' },
  focus: { h: 215, s: 0.22, l: 0.55, c: '#5f7fb0' },
  curiosity: { h: 190, s: 0.35, l: 0.55, c: '#4fb0c0' },
  unease: { h: 80, s: 0.22, l: 0.38, c: '#8a9a4f' },
  dread: { h: 215, s: 0.25, l: 0.30, c: '#3d5a80' },
  urgency: { h: 15, s: 0.55, l: 0.42, c: '#d1773b' },
  grief: { h: 220, s: 0.12, l: 0.40, c: '#7a8aa8' },
  betrayal: { h: 350, s: 0.45, l: 0.25, c: '#9b2a42' },
  fear: { h: 205, s: 0.18, l: 0.70, c: '#9bb4c9' },
  resolve: { h: 232, s: 0.40, l: 0.28, c: '#4a3a8a' },
  warmth: { h: 28, s: 0.38, l: 0.55, c: '#c98a5a' },
};
export const EMOTION_KEYS = Object.keys(EMOTIONS) as EmotionKey[];

/** His STYPES, keyed. The label is his word for word. */
export const INTENTS: readonly { key: IntentKey; label: string }[] = [
  { key: 'establish', label: 'Establish world' },
  { key: 'threat', label: 'Build threat' },
  { key: 'intimacy', label: 'Intimacy' },
  { key: 'confrontation', label: 'Confrontation' },
  { key: 'loss', label: 'Loss' },
  { key: 'reveal', label: 'Reveal / hinge' },
  { key: 'action', label: 'Action / escape' },
  { key: 'resolution', label: 'Resolution' },
];
export const INTENT_KEYS = INTENTS.map((i) => i.key);

const smooth = (t: number, a: number, b: number): number => {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

/** His FAM: each story shape's colour-intensity curve over the film, t from 0 (first scene) to 1 (last). */
export const SHAPES: readonly { key: ShapeKey; label: string; description: string; f: (t: number) => number }[] = [
  { key: 'transformation', label: 'Transformation', description: 'The palette blooms after the turn.', f: (t) => 0.1 + 0.8 * smooth(t, 0.4, 0.8) },
  { key: 'descent', label: 'Descent', description: 'Colour drains as things fall apart.', f: (t) => 0.85 - 0.7 * t },
  { key: 'mystery', label: 'Mystery', description: 'Muted and tonal until the reveal, then one spike.', f: (t) => 0.15 + 0.1 * Math.sin(t * 9) + (t > 0.75 ? 0.5 : 0) },
  { key: 'journey', label: 'Journey', description: 'Waves: lift, dip, lift as the quest moves.', f: (t) => 0.45 + 0.3 * Math.sin(t * Math.PI * 3) },
  { key: 'conflict', label: 'Conflict', description: 'Rising saturation and contrast as sides harden.', f: (t) => 0.2 + 0.65 * Math.pow(t, 1.4) },
  { key: 'timeshape', label: 'Time-shape', description: 'Alternating bands mark two timelines.', f: (t) => 0.3 + 0.4 * (Math.floor(t * 6) % 2) },
  { key: 'cause', label: 'Cause & effect', description: 'Slow start, then it compounds.', f: (t) => 0.12 + 0.75 * Math.pow(t, 3) },
  { key: 'legacy', label: 'Legacy', description: 'Warm and settling; the colour softens with time.', f: (t) => 0.6 - 0.3 * t },
];
export const SHAPE_KEYS = SHAPES.map((s) => s.key);
/** His SAT_MIN / SAT_MAX: the band a garment's saturation arc is drawn in. */
export const SAT_MIN = 0.06;
export const SAT_MAX = 0.42;

/** His REG names and colours, in his REGORDER. */
export const REGIONS: readonly { key: RegionKey; label: string; colour: string }[] = [
  { key: 'pfc', label: 'Prefrontal cortex', colour: '#4a3a8a' },
  { key: 'visual', label: 'Visual cortex', colour: '#c2557a' },
  { key: 'face', label: 'Face network (fusiform)', colour: '#d1773b' },
  { key: 'amyg', label: 'Amygdala', colour: '#c2415a' },
  { key: 'reward', label: 'Reward system (dopamine)', colour: '#b9822a' },
  { key: 'hippo', label: 'Hippocampus', colour: '#2a8f8a' },
  { key: 'sensory', label: 'Sensory / motor cortex', colour: '#6a9a4f' },
  { key: 'lang', label: 'Language areas', colour: '#5f7fb0' },
];
export const REGION_KEYS = REGIONS.map((r) => r.key);

export const SILHOUETTES: readonly Silhouette[] = ['structured', 'fitted', 'flowing', 'oversized'];

/** His SKIN: six tones, lightest first. A character's tone is 1–6 on this scale. */
export const SKIN: readonly string[] = ['#f3d9c4', '#e2b48f', '#c68e65', '#9c6a45', '#6f4a31', '#4a3122'];

/**
 * HOW THE SCRIPT'S OWN DIALOGUE COUNT BECOMES HIS LEVEL.
 *
 * The count is the parser's `lineCount`: printed lines of dialogue (the narrow column), summed over everyone who
 * speaks in the scene, voice-over included — the audience is listening either way — plus the lines spoken together
 * under a joint cue the parser split, which `lineCount` gives to neither name (joint-lines.ts). A screenplay page holds about
 * 55 lines, and a speech is two or three of them:
 *   - 0 lines: nobody speaks — silent;
 *   - 1 or more: a few short speeches — light;
 *   - 10 or more: a real exchange, a fifth of a page of talk — medium;
 *   - 25 or more: about half a page of dialogue — the scene is carried by talk — heavy.
 * A count, not a density: a long scene with a little talk in each page reads heavier here than it plays, which is
 * why the designer can override the level per scene (and the page says which it is using).
 */
export const DIALOGUE_RULE: readonly { level: DialogueLevel; minLines: number }[] = [
  { level: 'silent', minLines: 0 },
  { level: 'light', minLines: 1 },
  { level: 'medium', minLines: 10 },
  { level: 'heavy', minLines: 25 },
];

export function dialogueLevelOf(lines: number): DialogueLevel {
  let out: DialogueLevel = 'silent';
  for (const r of DIALOGUE_RULE) if (lines >= r.minLines) out = r.level;
  return out;
}

/** His dlgV: how much of the audience's attention dialogue takes. */
export const DIALOGUE_LOAD: Readonly<Record<DialogueLevel, number>> = { silent: 0, light: 0.3, medium: 0.6, heavy: 1 };

/** What the page needs of all this — the keys and words, never the curves. */
export function vocab(): {
  emotions: { key: EmotionKey; label: string; colour: string }[];
  intents: { key: IntentKey; label: string }[];
  shapes: { key: ShapeKey; label: string; description: string }[];
  regions: { key: RegionKey; label: string; colour: string }[];
  silhouettes: Silhouette[];
  skinTones: string[];
  dialogueRule: { level: DialogueLevel; minLines: number }[];
} {
  return {
    emotions: EMOTION_KEYS.map((k) => ({ key: k, label: k.charAt(0).toUpperCase() + k.slice(1), colour: EMOTIONS[k].c })),
    intents: INTENTS.map((i) => ({ ...i })),
    shapes: SHAPES.map(({ key, label, description }) => ({ key, label, description })),
    regions: REGIONS.map((r) => ({ ...r })),
    silhouettes: [...SILHOUETTES],
    skinTones: [...SKIN],
    dialogueRule: DIALOGUE_RULE.map((r) => ({ ...r })),
  };
}
