/**
 * DESIGN MAPPING — the working of the teacher's module (his 4 December Scene Research): his genre segments with a
 * production's rewrites laid over them, and the scene in this film where each of his principles matters most.
 *
 * His match table picks a "best test scene" for each principle by a simple rule over his sample film. The same
 * rules run here over the production's own scenes, reading only what the parser counts or the team set: a rule whose
 * inputs nobody has set picks nothing, and the page says what it needs. A rule about his sample film's own people
 * ("isolation") has no counterpart, so it picks nothing either. Ties go to the earlier scene.
 */
import type { Genre, GenreSegment } from './design-mapping-content';
import type { DesignData, SceneResearch, SrCostume, SrScene } from './scene-research';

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
