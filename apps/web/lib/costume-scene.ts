/**
 * THE COSTUME EDITOR'S SCENE FIELD, VALUED ON THE IDENTITY THE COSTUME STORES.
 *
 * A costume keeps its scene as a DERIVED key, `p:<fingerprint>` (0075), and the
 * API hands that key back as the costume's `sceneId`. A character's
 * appearances come back with the scene ROW uuid as `sceneId` — a handle a
 * re-parse replaces — and, beside it, the same derived key as `sceneKey`.
 *
 * The field used to be valued on the row uuid. So after the first save the
 * draft held a key no option carried: the field showed "No specific scene" for
 * a costume that had one, and every later save sent that key back to a route
 * that accepted only a uuid and refused it. Renaming a linked costume failed,
 * every time, behind a generic "please try again".
 *
 * Two rules here, both CLAUDE.md's identity rule:
 *
 *  - The options are keyed and valued on the scene KEY. Two uploads of one
 *    script share a fingerprint for every unchanged scene, so the same key can
 *    arrive twice; it is offered once, or two options would share a React key
 *    and a value.
 *  - A stored key that names none of the character's current scenes is SHOWN
 *    as such, never displayed as "No specific scene". "Linked to a scene we can
 *    no longer find" and "linked to nothing" are different facts.
 */
import type { CharacterAppearance } from './api';
import { sceneLabel } from './entities';
import { headingLabel } from './heading-correction';

export interface CostumeSceneOption {
  /** The scene key: the option's value and its React key. */
  key: string;
  label: string;
}

/** What an option reads when the costume names a scene no appearance carries. */
export const LOST_SCENE_LABEL = 'A scene we can no longer find';

/**
 * The options for the costume's scene field, in the order the appearances
 * arrive, one per scene key — plus, last, the costume's own stored key when
 * none of the appearances carries it.
 */
export function costumeSceneOptions(
  appearances: readonly CharacterAppearance[],
  current: string | null,
): CostumeSceneOption[] {
  const seen = new Set<string>();
  const options: CostumeSceneOption[] = [];
  for (const a of appearances) {
    if (seen.has(a.sceneKey)) continue;
    seen.add(a.sceneKey);
    options.push({
      key: a.sceneKey,
      // A heading a person corrected is offered as corrected (`headingLabel`).
      label: `${sceneLabel(a, a.scriptNumbersScenes)} · ${headingLabel(a)}${a.physicallyPresent ? '' : ' (voice only)'}`,
    });
  }
  if (current !== null && !seen.has(current)) {
    options.push({ key: current, label: LOST_SCENE_LABEL });
  }
  return options;
}

/**
 * The scene part of a save: present only when the person changed it.
 *
 * Re-sending an untouched link asks the server to re-validate something nobody
 * edited — and a link it can no longer resolve would then refuse a save that
 * only renamed the costume.
 */
export function costumeScenePatch(
  saved: string | null,
  draft: string | null,
): { sceneId?: string | null } {
  return saved === draft ? {} : { sceneId: draft };
}

/** The appearance a stored scene key names, matched on the key, or null. */
export function appearanceForCostume(
  appearances: readonly CharacterAppearance[],
  sceneKey: string | null,
): CharacterAppearance | null {
  if (sceneKey === null) return null;
  return appearances.find((a) => a.sceneKey === sceneKey) ?? null;
}
