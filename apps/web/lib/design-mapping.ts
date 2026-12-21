/**
 * DESIGN MAPPING — the working of the teacher's module (his 4 December Scene Research): his genre segments with a
 * production's rewrites laid over them, and the scene in this film where each of his principles matters most.
 *
 * His match table picks a "best test scene" for each principle by a simple rule over his sample film. The same
 * rules run here over the production's own scenes, reading only what the parser counts or the team set: a rule whose
 * inputs nobody has set picks nothing, and the page says what it needs. A rule about his sample film's own people
 * ("isolation") has no counterpart, so it picks nothing either. Ties go to the earlier scene.
 */
import { DESIGN_RAY_COLOURS, type Genre, type GenreSegment } from './design-mapping-content';
import { headingLabel } from './heading-correction';
import { barLabel, type DesignData, type Hex, type MapCentre, type MapRay, type SceneResearch, type SrCostume, type SrScene } from './scene-research';

/** His genre's segments, each with this production's name, note, share and colour where it rewrote them. */
export function segmentsOf(genre: Genre, rewrites: DesignData['anatomy']): GenreSegment[] {
  return genre.seg.map((s, i) => {
    const r = rewrites.find((x) => x.genre === genre.n && x.segment === i);
    return { w: r?.weight ?? s.w, c: r?.colour ?? s.c, n: r?.name ?? s.n, note: r?.note ?? s.note };
  });
}

/** What each rule reads, said where it cannot pick a scene. */
export const BEST_NEEDS: Readonly<Record<string, string>> = {
  gestalt: 'scenes with people on screen',
  figure: 'a focal character with a costume colour, and the set colour',
  isolation: 'his rule is about his sample film: choose this one by eye',
  emotional: 'tension set on a scene',
  aesthetic: 'a scene',
  miller: 'costume colours',
  peakend: 'the hinge or the ending chosen',
  exposure: 'a planted detail on a costume',
  colourpsy: 'costume colours',
  load: 'the dialogue level',
  serial: 'a scene',
  embody: 'action set on a scene',
};

const DIALOGUE_RANK = { silent: 0, light: 1, medium: 2, heavy: 3 } as const;

/** HSL saturation of a #rrggbb colour, 0 to 1. */
export function saturation(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return 0;
  return l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min);
}

/** The scene where principle `id` matters most in this film, or null when what its rule reads is not set. */
export function bestTestScene(id: string, data: SceneResearch): SrScene | null {
  const costume = new Map(data.costumes.map((c) => [c.id, c]));
  const worn = (s: SrScene): SrCostume['attrs'][] => s.looks
    .map((l) => (l.costumeId === null ? undefined : costume.get(l.costumeId)?.attrs))
    .filter((a): a is SrCostume['attrs'] => a !== undefined);
  const last = data.scenes.length - 1;
  const score = (s: SrScene, i: number): number | null => {
    switch (id) {
      case 'gestalt': return s.characters.length;
      case 'figure': {
        const c = data.analysis.scenes[s.key]?.focalContrastToSet ?? null;
        return c === null ? null : -c;
      }
      case 'emotional': return s.input.tension;
      case 'aesthetic': return i === 0 ? 1 : 0;
      case 'miller': return new Set(worn(s).map((a) => a.colour).filter((c): c is string => c !== null)).size;
      case 'peakend': return s.key === data.story.hingeKey ? 9 : s.key === data.story.endingKey ? 8 : 0;
      case 'exposure': return worn(s).filter((a) => a.motif !== null && a.motif !== '').length;
      case 'colourpsy': return worn(s).filter((a) => a.colour !== null && saturation(a.colour) > 0.3).length;
      case 'load': {
        const level = s.input.dialogue ?? s.dialogueFromScript;
        return level === null ? null : DIALOGUE_RANK[level];
      }
      case 'serial': return i === 0 || i === last ? 5 : 0;
      case 'embody': return s.input.action;
      default: return null;
    }
  };
  let best: SrScene | null = null;
  let top = 0;
  data.scenes.forEach((s, i) => {
    const v = score(s, i);
    // A rule that scores every scene zero (nothing set to count) picks nothing, rather than the first scene by default.
    if (v !== null && (best === null ? v > 0 || id === 'figure' : v > top)) { best = s; top = v; }
  });
  return best;
}

/* ── his design map ──────────────────────────────────────────────────────── */

const uniq = <T,>(xs: readonly (T | null | undefined)[]): T[] => [...new Set(xs.filter((x): x is T => x !== null && x !== undefined && x !== ''))];
const ray = (i: number, idea: string, palette: Hex[], note: string, length: number): Omit<MapRay, 'id'> =>
  ({ idea, colour: DESIGN_RAY_COLOURS[i] ?? DESIGN_RAY_COLOURS[0] ?? '', marker: 'dot', length, palette, images: [], note });
/** A list in words, the first few by name and the rest counted: "A, B, C and 4 more". */
const named = (xs: string[], n = 6): string => (xs.length <= n ? xs.join(', ') : `${xs.slice(0, n).join(', ')} and ${xs.length - n} more`);

/**
 * His starting map for a centre that has none saved — his own rays (his dmSeed), each filled only from what this
 * production has: the character's costumes, or the scene's sheet, looks and garment jobs. Where nothing is set the
 * ray says so rather than inventing a word. Shown as a draft, and saved only when somebody changes it.
 */
export function mapDraft(centre: MapCentre, data: SceneResearch): Omit<MapRay, 'id'>[] {
  if (centre.kind === 'character') {
    const looks = data.costumes.filter((c) => c.characterId === centre.id);
    const cols = uniq(looks.map((l) => l.attrs.colour));
    const acc = uniq(looks.map((l) => l.attrs.accent));
    const sils = uniq(looks.map((l) => l.attrs.silhouette));
    const fabs = uniq(looks.map((l) => l.attrs.fabric));
    const motifs = uniq(looks.map((l) => l.attrs.motif));
    return [
      ray(0, 'Colour story', uniq([...cols, ...acc]).slice(0, 6),
        looks.length > 0 ? `Looks used: ${named(looks.map((l) => l.name))}.` : 'No costume is made for this character yet.', 2),
      ray(1, 'Silhouette', [], sils.length > 0 ? `Silhouettes: ${sils.join(', ')}.` : 'No silhouette is set on the costumes yet.', 3),
      ray(2, 'Fabric and texture', [], fabs.length > 0 ? `${fabs.join('; ')}.` : 'No fabric is set on the costumes yet.', 2),
      ray(3, 'Planted detail', acc.slice(0, 2), motifs.length > 0 ? `${motifs.join(', ')}.` : 'No detail planted yet.', 3),
      ray(4, 'Era and reference', [], 'Add reference images and notes.', 2),
    ];
  }
  const sc = data.scenes.find((s) => s.key === centre.key);
  if (sc === undefined) return [];
  const inp = sc.input;
  const emo = data.vocab.emotions.find((e) => e.key === inp.emotion);
  const intent = data.vocab.intents.find((x) => x.key === inp.intent)?.label ?? null;
  const worn = uniq(sc.looks.map((l) => data.costumes.find((c) => c.id === l.costumeId)?.attrs.colour));
  const jobs = data.analysis.scenes[sc.key]?.jobs ?? [];
  return [
    ray(0, emo === undefined ? 'Mood' : `Mood: ${emo.label}`, uniq([emo?.colour, inp.setColour]),
      intent ?? (emo === undefined ? 'No emotion is set on the scene sheet yet.' : 'No intent is set on the scene sheet yet.'), 2),
    // A corrected heading says so (`headingLabel`): a ray's text has no room for the mark.
    ray(1, 'Location', uniq([inp.setColour]), [headingLabel(sc), inp.light].filter((x) => x !== null && x !== '').join(' · '), 3),
    ray(2, 'Light', [], `${inp.light === null || inp.light === '' ? 'No light is set on the scene sheet yet' : inp.light}. In low light separate by value, not hue.`, 2),
    ray(3, 'Costume jobs', worn, jobs.length > 0 ? `${jobs.map((j) => j.title).join('; ')}.` : 'No garment jobs are worked out for this scene yet.', 3),
  ];
}

/** What the centre of the map shows: a name, a second line, its colour, a skin tone for a character, and its ring of colours. */
export interface MapCentreView { name: string; sub: string; colour: Hex | null; skin: Hex | null; ring: Hex[] }

export function mapCentreView(centre: MapCentre, data: SceneResearch, current: SrScene): MapCentreView {
  if (centre.kind === 'character') {
    const ch = data.characters.find((c) => c.id === centre.id);
    const looks = data.costumes.filter((c) => c.characterId === centre.id);
    const here = current.looks.find((l) => l.characterId === centre.id)?.costumeId ?? null;
    const colour = (here === null ? undefined : data.costumes.find((c) => c.id === here)?.attrs.colour) ?? uniq(looks.map((l) => l.attrs.colour))[0] ?? null;
    const scenes = data.scenes.filter((s) => s.characters.some((c) => c.id === centre.id)).length;
    return {
      name: ch?.name ?? '', sub: `On screen in ${scenes} scene${scenes === 1 ? '' : 's'}`, colour,
      skin: ch?.skinTone === null || ch === undefined ? null : data.vocab.skinTones[ch.skinTone - 1] ?? null,
      ring: uniq(looks.flatMap((l) => [l.attrs.colour, l.attrs.accent])).slice(0, 10),
    };
  }
  const sc = data.scenes.find((s) => s.key === centre.key);
  if (sc === undefined) return { name: '', sub: '', colour: null, skin: null, ring: [] };
  // The printed number when the script prints one; a spec script's scene is named by its slug, never by a position.
  const n = barLabel(sc);
  const worn = sc.looks.map((l) => data.costumes.find((c) => c.id === l.costumeId)?.attrs);
  return {
    name: n === '' ? 'SCENE' : `SCENE ${n}`, sub: headingLabel(sc), colour: sc.input.setColour, skin: null,
    ring: uniq([sc.input.setColour, ...worn.flatMap((a) => [a?.colour, a?.accent])]).slice(0, 10),
  };
}
