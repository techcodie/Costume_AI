/**
 * The score chart's bar labels (lib/scene-research.ts `barLabel`): the printed number, or nothing — never a number
 * the script does not print, and never the whole label, which stood a few letters a line under a bar.
 */
import { describe, expect, it } from 'vitest';

import { NO_HEADING, unreadFact } from '../lib/scene-frame';
import { barLabel, sceneOrigin } from '../lib/scene-research';

describe('barLabel', () => {
  it('is the printed number of a numbered scene, inserted ones included', () => {
    expect(barLabel({ label: 'Sc 12 · INT. WAR ROOM - NIGHT', slug: 'INT. WAR ROOM - NIGHT' })).toBe('12');
    expect(barLabel({ label: 'Sc 47A · EXT. HARBOUR - DAY', slug: 'EXT. HARBOUR - DAY' })).toBe('47A');
  });

  it('is nothing where the script prints no number, with or without a page', () => {
    expect(barLabel({ label: 'INT. WAR ROOM - NIGHT', slug: 'INT. WAR ROOM - NIGHT' })).toBe('');
    expect(barLabel({ label: 'INT. WAR ROOM - NIGHT · page 3', slug: 'INT. WAR ROOM - NIGHT' })).toBe('');
  });

  it('is nothing for a label that is not a number followed by its slug', () => {
    expect(barLabel({ label: 'Sc 12 · INT. WAR ROOM - NIGHT', slug: 'INT. RADIO ROOM - DAY' })).toBe('');
    expect(barLabel({ label: 'Scene 12 · INT. WAR ROOM - NIGHT', slug: 'INT. WAR ROOM - NIGHT' })).toBe('');
    expect(barLabel({ label: '', slug: '' })).toBe('');
  });
});

/*
 * WHAT A NULL HEADING FACT SAYS on the scene sheet: Scene Studio's words, from `lib/scene-frame.ts` (`unreadFact`,
 * `NO_HEADING`), with the scene's origin read from its own key (`sceneOrigin`). A null INT/EXT or time is not
 * "the heading prints none" — a heading the parser cannot read prints all three, and a scene added by hand was
 * never read from a script at all.
 */
describe('sceneOrigin, and the words the scene sheet shares with Scene Studio', () => {
  it('reads the origin from the key, never from a position', () => {
    expect(sceneOrigin('p:3f9c0a1b')).toBe('parsed');
    expect(sceneOrigin('m:77aa01bc')).toBe('merged');
    expect(sceneOrigin('a:4')).toBe('added');
  });

  it('a parsed or merged scene: the fact was not read from the heading', () => {
    expect(unreadFact({ origin: sceneOrigin('p:3f9c0a1b') })).toBe('not read from the heading');
    expect(unreadFact({ origin: sceneOrigin('m:77aa01bc') })).toBe('not read from the heading');
  });

  it('a scene added by hand was never read from a script', () => {
    expect(unreadFact({ origin: sceneOrigin('a:4') })).toBe('added by hand, not read from a script');
  });

  it('never says the heading lacks the fact', () => {
    for (const key of ['p:3f9c0a1b', 'm:77aa01bc', 'a:4']) {
      expect(unreadFact({ origin: sceneOrigin(key) })).not.toMatch(/not in the heading/);
    }
  });

  it('an empty heading is said as what was found', () => {
    expect(NO_HEADING).toBe('no heading found');
  });
});
