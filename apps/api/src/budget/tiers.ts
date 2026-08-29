/**
 * WHICH TIER IS THIS COSTUME, DERIVED FROM STRUCTURE ALONE.
 *
 * ── WHY THE MODEL NO LONGER TOUCHES THIS ──
 *
 * `complexity` was drawn by the model per garment and the rate card spread 3x
 * across tiers, so the model was choosing a PRICE through a classification. The
 * modal tier across five draws took the wobble out of that, and then the
 * measurement took the whole approach out: the committed itemisation covers 4.2
 * garments of the ~8 in an outfit, so costing from it underestimates by about
 * half, always, in one direction.
 *
 * A systematic error is worse than a noisy one. It does not average out across
 * a production and nothing on the screen announces it.
 *
 * So the money comes from what is exact. Everything this file reads — who
 * speaks, in which scenes, in what order — is the parser's, deterministic, and
 * identical on every run.
 *
 * ── THE TIER IS A PROPERTY OF THE CHARACTER, NOT OF THE COSTUME ──
 *
 * This is the load-bearing choice and it is worth stating why.
 *
 * Production cost attaches to the character's standing. A lead's sixth costume,
 * worn in two scenes, still gets the fittings, the duplicates and the continuity
 * discipline of a lead's costume — the wardrobe department does not treat it as
 * a day player's shirt because the story only needed it briefly.
 *
 * Tiering on the COSTUME's own extent gets that exactly backwards: it would make
 * a lead's brief costume `incidental` and a background character who lingers
 * across a long sequence `principal`. Costume extent varies with the story;
 * budget varies with the cast list.
 *
 * ── AND WHY SCENES, NOT EIGHTHS ──
 *
 * Eighths measure screen time better than a scene count does. They are also
 * NULL on an added scene and `estimated` rather than `measured` on some parsed
 * ones — and an estimated denominator inside the money path is the thing this
 * whole redesign exists to remove. Scene count is exact everywhere and never
 * null. When eighths are measured everywhere, this is the first thing to
 * revisit.
 */
import type { BreakdownScene } from '../breakdown/types.js';
import type { SceneDto } from '../scene-dto.js';
import type { Costume } from './costumes.js';

export const COSTUME_TIERS = ['principal', 'supporting', 'incidental'] as const;
export type CostumeTier = (typeof COSTUME_TIERS)[number];

export interface CharacterStanding {
  character: string;
  /** Scenes this character speaks in. Exact, from the parser. */
  scenes: number;
  /** Index of the first scene they speak in. The tie-break, and never null. */
  firstAt: number;
  /** 1 is the most-seen character. Ties resolved by `firstAt`. */
  rank: number;
  tier: CostumeTier;
}

/**
 * Rank the speaking cast and assign each a tier.
 *
 * `principalCount` is the production's, not the script's. The measured
 * distribution of scenes per character on a real feature was
 *
 *     53, 14, 10, 9, 9, 7, 5, 4, 4, 4, 3x6, 2x3, 1x11
 *
 * — one gap, between the lead and everyone else, and a smooth tail below it.
 * There is no second break to find, so a principal/supporting boundary under the
 * lead is a number somebody chose. Thresholds are derived, never chosen; this
 * one is therefore ASKED FOR rather than invented.
 *
 * `incidental` is different and IS derived: a character who speaks in exactly
 * one scene is a day player, and that is a real break rather than a chosen
 * point on a continuum. On the same script it caught 11 of 30 characters.
 */
export function standings(
  scenes: readonly BreakdownScene<SceneDto>[],
  principalCount: number,
): Map<string, CharacterStanding> {
  const seen = new Map<string, { scenes: number; firstAt: number }>();
  for (const [index, scene] of scenes.entries()) {
    // One vote per scene per character: a character with three cues in a scene
    // appears in one scene, not three.
    const inThisScene = new Set<string>();
    for (const c of scene.characters) {
      if (!c.speaking) continue;
      const cue = c.cue.trim().toUpperCase();
      if (cue === '' || inThisScene.has(cue)) continue;
      inThisScene.add(cue);
      const entry = seen.get(cue);
      if (entry === undefined) seen.set(cue, { scenes: 1, firstAt: index });
      else entry.scenes += 1;
    }
  }

  /*
   * MOST-SEEN FIRST, TIES BY FIRST APPEARANCE.
   *
   * Both keys are exact integers from the parse, so the order is total and the
   * same on every run. A sort that left ties to the engine would make the tier
   * of the Nth and (N+1)th character an implementation detail of V8, and the
   * total would move between runs for no reason anybody could point at.
   */
  const ordered = [...seen.entries()]
    .map(([character, v]) => ({ character, ...v }))
    .sort((a, b) => b.scenes - a.scenes || a.firstAt - b.firstAt
      || a.character.localeCompare(b.character));

  const out = new Map<string, CharacterStanding>();
  for (const [i, row] of ordered.entries()) {
    const rank = i + 1;
    const tier: CostumeTier = row.scenes <= 1
      ? 'incidental'
      : rank <= principalCount ? 'principal' : 'supporting';
    out.set(row.character, { ...row, rank, tier });
  }
  return out;
}

/**
 * A costume's tier, which is its wearer's.
 *
 * `incidental` for a character the roster does not know: a costume whose
 * character never speaks cannot be a principal's, and the cheapest tier is the
 * right default for something we cannot place — an over-estimate invented from
 * absence is the more expensive mistake, and the coverage line says how many
 * costumes are in play either way.
 */
export function tierOf(
  costume: Pick<Costume, 'character'>,
  cast: ReadonlyMap<string, CharacterStanding>,
): CostumeTier {
  return cast.get(costume.character.trim().toUpperCase())?.tier ?? 'incidental';
}
