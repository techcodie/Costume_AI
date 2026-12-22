/**
 * SCENE STUDIO'S CHECKS — sir's "✦ Recommendations", made of plain rules.
 *
 * His file computes three recommendations from the sample and says "computed
 * from the sample script, not written by a model". These are the same kind of
 * thing over the real breakdown: each check is a RULE run on data the product
 * already holds, and each one shows its rule beside what it found. No model is
 * asked anything, no figure is estimated, and a rule that cannot be computed
 * honestly is not here.
 *
 * ── THE RULE TEXTS LIVE HERE, AND ONLY HERE ──
 *
 * So the client can read them in one place and sign them off. Change a
 * sentence here and every screen that prints the check prints the new one.
 */
import { lightOf } from './costume-flow';
import type { Scene } from './api';
import type { ExportScene } from './breakdown-export';
import type { SceneCast } from './scene-workspace';

export type CheckRule = 'crosses-a-story-day' | 'no-garments' | 'not-priced' | 'night-exterior-no-outer-layer';

/** Each rule: a short name, and the rule itself as the screen prints it. For the client to sign off. */
export const CHECK_RULES: Record<CheckRule, { name: string; rule: string }> = {
  'crosses-a-story-day': {
    name: 'A costume crosses a story day',
    rule: 'A costume worn in this scene is also worn on another story day. Was it really the same costume? If not, split it where the day changes.',
  },
  'no-garments': {
    name: 'A costume has no garments yet',
    rule: 'A character in this scene, on camera or heard off-screen, wears a costume with no garments named for it yet.',
  },
  'not-priced': {
    name: 'A costume is not priced',
    rule: 'A costume worn here has no budget plan lines and no rate-card figure.',
  },
  'night-exterior-no-outer-layer': {
    name: 'A night exterior with no outer layer',
    rule: 'The heading says EXT and NIGHT, and a costume worn here names garments but no outer layer (a coat, a jacket, a shawl).',
  },
};

export interface Check {
  rule: CheckRule;
  /** The costume it is about, by span id; null for a rule about the scene. */
  costumeKey: string | null;
  /** What it found, naming who. */
  says: string;
}

/** Every check that fires on one scene, in the rules' order. */
export function sceneChecks(
  scene: Pick<Scene, 'intExt' | 'timeOfDay'>,
  cast: SceneCast,
): Check[] {
  const out: Check[] = [];
  for (const slide of cast.slides) {
    const q = slide.costume?.question ?? null;
    if (slide.costume !== null && q !== null) {
      out.push({
        rule: 'crosses-a-story-day',
        costumeKey: slide.costume.key,
        says: `${slide.name}'s costume ${slide.costume.ordinal} is worn from Day ${q.fromDay} to Day ${q.toDay}.`,
      });
    }
  }
  for (const slide of cast.slides) {
    if (slide.costume !== null && slide.garments.length === 0) {
      out.push({ rule: 'no-garments', costumeKey: slide.costume.key, says: `No garments are named for ${slide.name}'s costume ${slide.costume.ordinal} yet.` });
    }
  }
  for (const slide of cast.slides) {
    if (slide.costume !== null && slide.money.kind === 'unpriced') {
      out.push({ rule: 'not-priced', costumeKey: slide.costume.key, says: `${slide.name}'s costume ${slide.costume.ordinal} has no figure yet.` });
    }
  }
  /*
   * EXT and NIGHT as the PARSER read the heading — an INT./EXT. heading counts,
   * because part of it plays outside. A costume with no garments is the rule
   * above's business, not this one's: "no outer layer" of nothing says nothing.
   */
  const exterior = (scene.intExt ?? '').toUpperCase().includes('EXT');
  if (exterior && lightOf(scene.timeOfDay) === 'night') {
    for (const slide of cast.slides) {
      if (slide.costume === null || slide.garments.length === 0) continue;
      if (slide.garments.some((g) => g.layer === 'outer')) continue;
      out.push({
        rule: 'night-exterior-no-outer-layer',
        costumeKey: slide.costume.key,
        says: `${slide.name}'s costume ${slide.costume.ordinal} names ${slide.garments.length} garment${slide.garments.length === 1 ? '' : 's'}, none of them an outer layer.`,
      });
    }
  }
  return out;
}

/**
 * Across the whole script, how many each rule finds — the costume rules count
 * COSTUMES (one costume over twelve scenes is one finding, not twelve), the
 * night-exterior rule counts scenes.
 */
export function scriptCheckCounts(
  scenes: readonly Pick<Scene, 'id' | 'intExt' | 'timeOfDay'>[],
  castOf: (sceneId: string) => SceneCast,
): Record<CheckRule, number> {
  const costumes: Record<CheckRule, Set<string>> = {
    'crosses-a-story-day': new Set(),
    'no-garments': new Set(),
    'not-priced': new Set(),
    'night-exterior-no-outer-layer': new Set(),
  };
  for (const scene of scenes) {
    for (const check of sceneChecks(scene, castOf(scene.id))) {
      if (check.rule === 'night-exterior-no-outer-layer') { costumes[check.rule].add(scene.id); continue; }
      // Every costume rule names its costume; one that did not would be counted on its scene instead.
      costumes[check.rule].add(check.costumeKey ?? `scene:${scene.id}`);
    }
  }
  return {
    'crosses-a-story-day': costumes['crosses-a-story-day'].size,
    'no-garments': costumes['no-garments'].size,
    'not-priced': costumes['not-priced'].size,
    'night-exterior-no-outer-layer': costumes['night-exterior-no-outer-layer'].size,
  };
}

/** Re-exported so a screen that prints a check needs one import. */
export type { ExportScene };
