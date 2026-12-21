/**
 * THE SCENES A MEASUREMENT SPECIFICATION CAN BE LINKED TO — and the ones it cannot yet.
 *
 * The scene picker lists `/api/scripts/:id/scenes`, which is the EDITED
 * breakdown: a scene merged in Scene Studio has the id `m:<hash>` and an added
 * one `a:<seq>`. The specification route resolves a picked scene by its row
 * uuid (measurement-specs.ts `resolveSceneKey`), and those two kinds have no
 * row. So picking one used to fail after the fact — the header save went into
 * its error state, the chip showed an empty name, and a reload showed no scene.
 *
 * Until linking to them is built, they are offered as what they are and
 * cannot be chosen. Which kind a scene is comes from its key, through the one
 * function every surface uses for that (lib/format.ts `sceneOriginLabel`).
 */
import { sceneOriginLabel } from './format';
import { headingLabel, type Correctable } from './heading-correction';

export interface SpecSceneOption {
  /** The scene's id from the listing: its value and its React key. */
  id: string;
  label: string;
  linkable: boolean;
}

export function specSceneOptions(scenes: readonly (Correctable & { id: string })[]): SpecSceneOption[] {
  return scenes.map((sc) => {
    const origin = sceneOriginLabel(sc.id);
    // A heading a person corrected is offered as corrected (`headingLabel`).
    const heading = headingLabel(sc);
    return origin === null
      ? { id: sc.id, label: heading, linkable: true }
      : { id: sc.id, label: `${heading} (${origin}: cannot be linked yet)`, linkable: false };
  });
}
