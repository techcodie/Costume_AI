/**
 * THE CHAT CORNER'S CONFIG (src/assistant/config.ts), with no database: what decides whether a page's corner is
 * the assistant at all.
 *
 * The corner is the assistant only while the admin's switch is on AND the library has something to quote. On a
 * fresh database the switch is seeded on and the library empty (0232); a corner turned into the assistant then would
 * answer "I could not find this in our material" to every question, in place of the member's helper over the
 * app's guides, which answers them. So with nothing to quote, the corner stays what it was.
 *
 * Every setting and line below is written for these tests.
 */
import { describe, expect, it } from 'vitest';

import { configOf, stockedOf, type ConfigSnapshot } from '../src/assistant/config.js';
import { ASSISTANT_MESSAGE_KEYS, type AssistantMessages } from '../src/assistant/contract.js';

const MESSAGES = Object.fromEntries(ASSISTANT_MESSAGE_KEYS.map((k) => [k, `the ${k} line of {bot}`])) as AssistantMessages;

function snapshot(onSite: boolean, stocked: boolean): ConfigSnapshot {
  return {
    settings: { bot: 'Test bot', idleSeconds: 8, contactHref: '/consult', maxFileMB: 5, topicWords: 'cape', onSite },
    messages: MESSAGES,
    menus: [{ id: 'menu-scene', path: 'Content Studio › Scene Studio', keywords: 'scene', href: '/scene', position: 0 }],
    lanes: [{ id: 'lane-all', name: 'Ask anything', everything: true, menuIds: [], position: 0 }],
    pages: [{ id: 'page-scene', name: 'Scene Studio', match: '/scene', menuId: 'menu-scene', opening: 'Hi from {bot} on {menu}.', quick: ['How?'], position: 0 }],
    stocked,
  };
}

describe('whether the corner is the assistant', () => {
  it('is the assistant when the switch is on and the library has something to quote', () => {
    expect(configOf(snapshot(true, true), '/scene').on).toBe(true);
  });

  it('is not, with the switch on and nothing in the library: the member keeps the helper over the guides', () => {
    expect(configOf(snapshot(true, false), '/scene').on).toBe(false);
  });

  it('is not, with the switch off, whatever the library holds', () => {
    expect(configOf(snapshot(false, true), '/scene').on).toBe(false);
    expect(configOf(snapshot(false, false), '/scene').on).toBe(false);
  });

  it('says the rest exactly as before, whichever way it went', () => {
    for (const stocked of [true, false]) {
      const c = configOf(snapshot(true, stocked), '/scene/abc');
      expect(c.bot).toBe('Test bot');
      expect(c.opening).toEqual({ pageId: 'page-scene', name: 'Scene Studio', text: 'Hi from Test bot on Scene Studio.', quick: ['How?'] });
      expect(c.messages.greet).toBe('the greet line of Test bot');
      expect(c.lanes).toEqual([{ id: 'lane-all', name: 'Ask anything' }]);
    }
  });
});

describe('a snapshot without `stocked`', () => {
  it('is refused, naming the cause: a database that ran 0232 before `stocked` was added', () => {
    // Read as "not stocked", its absence would refuse every question with "nothing in its library", which is false
    // whenever the library has material.
    expect(() => stockedOf({ settings: {} })).toThrow(/0232/);
    expect(() => stockedOf({ stocked: null })).toThrow(/0232/);
    expect(() => stockedOf(null)).toThrow(/0232/);
  });

  it('passes a boolean through', () => {
    expect(stockedOf({ stocked: true })).toBe(true);
    expect(stockedOf({ stocked: false })).toBe(false);
  });
});
