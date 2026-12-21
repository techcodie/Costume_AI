/**
 * ONE PRODUCTION'S BREAKDOWN, AS THE TAILOR NETWORK'S TABS READ IT.
 *
 * The Measurement Guide, the Moodboard captions, Budgeting and the New request
 * form all need the same four things about the Working-on production: its
 * scenes (by derived key, with the number a person reads), who is in each, its
 * characters with the performer playing them, and its costumes (by change key)
 * with their garments. This reads them ONCE, through the same derivation the
 * Costume Workspace and the budget use, so a scene or a costume is never
 * spelled two ways between two tabs.
 *
 * ── WHICH SCRIPT ──
 *
 * The production's newest upload: the convention the Costume Workspace and
 * four other pages already follow ("?script= first, newest as the fallback").
 * The answer names the script, and how many the production has, so a page can
 * say which breakdown it is showing rather than leave a reader to assume.
 *
 * ── WHAT A LABEL SAYS ──
 *
 * A scene's number is the PRINTED one when the script has one. A spec script
 * has none, and the parser refuses to invent one, so the label is the scene's
 * position in this breakdown prefixed with `#` — the mark that says "our count,
 * not the production's" (CLAUDE.md, the fifth shape). Positions are computed
 * here from the applied breakdown, so two scenes never share one.
 *
 * A costume's label is built from its identity: the character and the scene
 * its change begins at — never an ordinal like "costume 2", which a split
 * upstream would quietly renumber.
 */
import type { HeadingCorrection } from '../breakdown/types.js';
import type { OrgTx } from '../org-context.js';
import { breakdownKeyOf, loadBreakdown } from '../scene-dto.js';
import { deriveCostumes } from '../budget/costumes.js';
import { storedLooks, userBoundaries } from '../budget/service.js';

export interface ProductionScene {
  /** The derived key — `p:`, `m:` or `a:`. What every stored reference uses. */
  key: string;
  /** The printed scene number, or `#<position>` when the script prints none. */
  number: string;
  numberIsPrinted: boolean;
  /** The heading as the script prints it. */
  slug: string;
  /** A person's correction to the heading, beside `slug` and never over it (✎ Edit scene); null when none. */
  headingCorrection: HeadingCorrection | null;
  /** Characters physically present in the scene. A voice-over needs no costume. */
  characterIds: string[];
}

export interface ProductionCharacter {
  id: string;
  name: string;
  normalized: string;
  /** The performer linked on the Characters page, or null when nobody is. */
  performer: string | null;
}

export interface ProductionCostume {
  changeKey: string;
  characterId: string | null;
  characterName: string;
  /** "Vesna · from 12" — the character and the scene the change begins at. */
  label: string;
  sceneKeys: string[];
  /** The described outfit's garments. Empty when nobody has described it. */
  garments: string[];
  described: boolean;
}

export interface ProductionBreakdown {
  script: { id: string; filename: string | null } | null;
  /** How many scripts the production has; more than one means a newest was chosen. */
  scriptCount: number;
  scenes: ProductionScene[];
  characters: ProductionCharacter[];
  costumes: ProductionCostume[];
}

const norm = (s: string): string => s.trim().toUpperCase();

/** The production's characters, with the performer linked to each. */
export async function productionCharacters(tx: OrgTx, projectId: string): Promise<ProductionCharacter[]> {
  const rows = await tx<{ id: string; canonical_name: string; normalized: string; performer: string | null }[]>`
    select c.id, c.canonical_name, c.normalized, p.name as performer
    from characters c
    left join character_performers cp on cp.character_id = c.id
    left join performers p on p.id = cp.performer_id
    where c.project_id = ${projectId}::uuid
    order by c.canonical_name asc, c.id asc`;
  return rows.map((r) => ({ id: r.id, name: r.canonical_name, normalized: r.normalized, performer: r.performer }));
}

export async function productionBreakdown(tx: OrgTx, projectId: string): Promise<ProductionBreakdown> {
  const characters = await productionCharacters(tx, projectId);
  const scripts = await tx<{ id: string; filename: string | null }[]>`
    select id, filename from scripts where project_id = ${projectId}::uuid
    order by created_at desc, id desc`;
  // This query's own ORDER BY makes the first row the newest upload: the row is
  // chosen by that property, which no other ordering can change under it.
  const newest = scripts[0];
  if (newest === undefined) return { script: null, scriptCount: 0, scenes: [], characters, costumes: [] };

  const byNormalized = new Map(characters.map((c) => [c.normalized, c]));
  const { scenes, log } = await loadBreakdown(tx, newest.id);
  const keyOfId = new Map<string, string>();
  const numberOfKey = new Map<string, string>();
  const out: ProductionScene[] = scenes.map((scene, i) => {
    const key = breakdownKeyOf(scene);
    keyOfId.set(scene.id, key);
    const printed = scene.displayNumber !== null && scene.displayNumber.trim() !== '';
    const number = printed ? (scene.displayNumber ?? '') : `#${i + 1}`;
    numberOfKey.set(key, number);
    const ids = new Set<string>();
    for (const c of scene.characters) {
      if (c.physicallyPresent === false) continue;
      const found = byNormalized.get(norm(c.cue));
      if (found !== undefined) ids.add(found.id);
    }
    return { key, number, numberIsPrinted: printed, slug: scene.slug, headingCorrection: scene.headingCorrection, characterIds: [...ids] };
  });

  const spans = deriveCostumes(scenes, await userBoundaries(tx, newest.id, scenes, log));
  const looks = new Map((await storedLooks(tx, newest.id)).map((l) => [l.costumeKey, l]));
  const costumes: ProductionCostume[] = spans.map((span) => {
    const sceneKeys = span.sceneRowIds.map((id) => keyOfId.get(id)).filter((k): k is string => k !== undefined);
    const character = byNormalized.get(norm(span.character));
    const look = looks.get(span.id);
    const described = look !== undefined && look.status === 'ok';
    const first = sceneKeys[0];
    const name = character?.name ?? span.character;
    return {
      changeKey: span.changeKey,
      characterId: character?.id ?? null,
      characterName: name,
      label: first === undefined ? name : `${name} · from ${numberOfKey.get(first) ?? first}`,
      sceneKeys,
      garments: described ? look.items.map((item) => item.item) : [],
      described,
    };
  });
  return { script: newest, scriptCount: scripts.length, scenes: out, characters, costumes };
}
