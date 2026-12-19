/**
 * THE COSTUME EDITOR'S SCENE FIELD (lib/costume-scene.ts).
 *
 * A costume stores its scene as a derived key and reads back with that key as
 * `sceneId`; an appearance carries the row uuid as `sceneId` and the key as
 * `sceneKey`. The field was valued on the row uuid, so a saved link matched no
 * option and every later save was refused. These pin the three things that
 * fix it: options valued on the key, one option per key, and a save that sends
 * the scene only when it changed. Names are the anonymised corpus's.
 */
import { describe, expect, it } from 'vitest';

import type { CharacterAppearance } from '../lib/api';
import {
  LOST_SCENE_LABEL, appearanceForCostume, costumeSceneOptions, costumeScenePatch,
} from '../lib/costume-scene';

const KEY_WAR_ROOM = `p:${'a'.repeat(32)}`;
const KEY_HARBOUR = `p:${'b'.repeat(32)}`;
const LOST = 'u:3f2504e0-4f89-41d3-9a0c-0305e82c3301';

function appearance(over: Partial<CharacterAppearance>): CharacterAppearance {
  return {
    sceneId: '11111111-1111-4111-8111-111111111111',
    sceneKey: KEY_WAR_ROOM,
    scriptId: '99999999-9999-4999-8999-999999999999',
    index: 0,
    displayNumber: null,
    slug: 'INT. WAR ROOM - NIGHT',
    speaking: true,
    physicallyPresent: true,
    // The fixture's script prints no scene numbers, so its labels are our count.
    scriptNumbersScenes: false,
    ...over,
  };
}

const WAR_ROOM = appearance({});
const HARBOUR = appearance({
  sceneId: '22222222-2222-4222-8222-222222222222', sceneKey: KEY_HARBOUR,
  index: 1, slug: 'EXT. HARBOUR - DAY', physicallyPresent: false,
});

describe('costumeSceneOptions', () => {
  it('says "no number" for an unnumbered appearance in a script that numbers its scenes, never our count', () => {
    // Both appearances are unnumbered, yet the SCRIPT numbers its scenes: the flag is the
    // script's, from the API, and is not read from these two rows (finding 10's proxy).
    const options = costumeSceneOptions(
      [appearance({ scriptNumbersScenes: true }), { ...HARBOUR, scriptNumbersScenes: true }], null);
    expect(options).toHaveLength(2);
    expect(options.map((o) => o.label)).toEqual([
      'no number · INT. WAR ROOM - NIGHT', 'no number · EXT. HARBOUR - DAY (voice only)']);
  });

  it('offers the saved link as itself: an option carries the key the costume reads back with', () => {
    const options = costumeSceneOptions([WAR_ROOM, HARBOUR], KEY_HARBOUR);
    expect(options.map((o) => o.key)).toEqual([KEY_WAR_ROOM, KEY_HARBOUR]);
    expect(options.find((o) => o.key === KEY_HARBOUR)?.label).toBe('#2 · EXT. HARBOUR - DAY (voice only)');
  });

  it('offers a scene two uploads share once, so no two options share a key', () => {
    const again = appearance({
      sceneId: '33333333-3333-4333-8333-333333333333',
      scriptId: '88888888-8888-4888-8888-888888888888',
    });
    const options = costumeSceneOptions([WAR_ROOM, HARBOUR, again], null);
    expect(options).toHaveLength(2);
    expect(new Set(options.map((o) => o.key)).size).toBe(options.length);
  });

  it('shows a stored key no appearance carries as lost, never as "no specific scene"', () => {
    const options = costumeSceneOptions([WAR_ROOM], LOST);
    expect(options).toHaveLength(2);
    expect(options.find((o) => o.key === LOST)?.label).toBe(LOST_SCENE_LABEL);
  });

  it('adds nothing for a costume with no scene', () => {
    expect(costumeSceneOptions([WAR_ROOM, HARBOUR], null).map((o) => o.key))
      .toEqual([KEY_WAR_ROOM, KEY_HARBOUR]);
  });
});

describe('costumeScenePatch', () => {
  it('leaves the scene out of a save that did not change it', () => {
    expect(costumeScenePatch(KEY_WAR_ROOM, KEY_WAR_ROOM)).toEqual({});
    expect('sceneId' in costumeScenePatch(LOST, LOST)).toBe(false);
    expect('sceneId' in costumeScenePatch(null, null)).toBe(false);
  });

  it('sends a changed scene, including clearing one', () => {
    expect(costumeScenePatch(KEY_WAR_ROOM, KEY_HARBOUR)).toEqual({ sceneId: KEY_HARBOUR });
    expect(costumeScenePatch(KEY_WAR_ROOM, null)).toEqual({ sceneId: null });
    expect(costumeScenePatch(null, KEY_HARBOUR)).toEqual({ sceneId: KEY_HARBOUR });
  });
});

describe('appearanceForCostume', () => {
  it("finds the costume's scene by the key it stores", () => {
    expect(appearanceForCostume([WAR_ROOM, HARBOUR], KEY_HARBOUR)?.slug).toBe('EXT. HARBOUR - DAY');
  });

  it('finds nothing for a lost link or no link', () => {
    expect(appearanceForCostume([WAR_ROOM, HARBOUR], LOST)).toBeNull();
    expect(appearanceForCostume([WAR_ROOM, HARBOUR], null)).toBeNull();
  });
});
