/**
 * THE AI EDIT INSTRUCTION: one line per pin, in a fixed order, placed only by
 * x and y — and a template that adds no attribute of its own.
 */
import { describe, expect, it } from 'vitest';

import { ATTRIBUTE_WORDS, inventedAttributes } from '../src/images/attributes.js';
import {
  buildEditPrompt, NothingToChange, where, type EditPin,
} from '../src/moodboards/edit-prompt.js';

const pin = (over: Partial<EditPin>): EditPin => ({
  id: '00000000-0000-4000-8000-000000000001', type: 'detail', label: 'Collar', comment: 'Make it wider',
  x: 0.5, y: 0.5, createdAt: '2026-10-24T10:00:00.000Z', ...over,
});

describe('where a pin is, from x and y alone', () => {
  it.each([
    [0, 0, 'upper left'], [1, 0, 'upper right'], [0, 1, 'lower left'], [1, 1, 'lower right'],
    [0.5, 0.5, 'centre'], [0.5, 0, 'upper centre'], [0, 0.5, 'middle left'], [1, 0.5, 'middle right'],
    [0.5, 1, 'lower centre'], [0.3333, 0.6667, 'lower left'],
  ])('(%d, %d) is %s', (x, y, expected) => {
    expect(where(x, y)).toBe(expected);
  });
});

describe('buildEditPrompt', () => {
  it('orders lines by creation time, then id — never by the order they were given', () => {
    const { lines } = buildEditPrompt('front', [
      pin({ id: 'b', label: 'Hem', comment: 'Shorten by a hand', createdAt: '2026-10-24T10:00:02.000Z', y: 0.9 }),
      pin({ id: 'z', label: 'Collar', comment: 'Change to black and white stripes', createdAt: '2026-10-24T10:00:01.000Z', y: 0.05 }),
      pin({ id: 'a', label: 'Cuff', comment: 'Add a button', createdAt: '2026-10-24T10:00:02.000Z', x: 0.9 }),
    ]);
    expect(lines).toEqual([
      '1. Collar: Change to black and white stripes (upper centre)',
      '2. Cuff: Add a button (middle right)',
      '3. Hem: Shorten by a hand (lower centre)',
    ]);
  });

  it('names the view, and says left and right are as seen in the photo', () => {
    expect(buildEditPrompt('front', [pin({})]).prompt).toContain('Edit this photo of a garment (front view).');
    expect(buildEditPrompt('back', [pin({})]).prompt).toContain('Edit this photo of a garment (back view).');
    expect(buildEditPrompt('single', [pin({})]).prompt).toContain('Edit this photo of a garment. ');
    expect(buildEditPrompt('single', [pin({})]).prompt).toContain('(left and right as seen in the photo)');
  });

  it('holds exactly the lines it returns', () => {
    const { lines, prompt } = buildEditPrompt('single', [pin({}), pin({ id: 'z', createdAt: '2026-10-24T11:00:00.000Z' })]);
    for (const line of lines) expect(prompt).toContain(line);
  });

  it('zero pins is not a prompt', () => {
    expect(() => buildEditPrompt('front', [])).toThrow(NothingToChange);
  });

  /**
   * THE TEMPLATE INVENTS NOTHING. With pins whose own words carry no
   * attribute, the whole prompt must carry none — every colour, fabric,
   * pattern, era, condition and fit word in the app's vocabulary is checked.
   */
  it('the fixed text contains no colour, fabric or pattern word', () => {
    expect(ATTRIBUTE_WORDS.length).toBeGreaterThan(100);
    for (const view of ['front', 'back', 'single'] as const) {
      const { prompt } = buildEditPrompt(view, [pin({ label: 'Collar', comment: 'Make it wider' })]);
      expect(inventedAttributes(prompt, '')).toEqual([]);
    }
  });

  it('attribute words come through from the pins, and only from them', () => {
    const { prompt } = buildEditPrompt('front', [pin({ label: 'Collar', comment: 'Change to black and white stripes' })]);
    expect(inventedAttributes(prompt, '', ['Change to black and white stripes'])).toEqual([]);
    expect(inventedAttributes(prompt, '')).toEqual(expect.arrayContaining(['black', 'white']));
  });
});
