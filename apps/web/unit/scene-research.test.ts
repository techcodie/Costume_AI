/**
 * The score chart's bar labels (lib/scene-research.ts `barLabel`): the printed number, or nothing — never a number
 * the script does not print, and never the whole label, which stood a few letters a line under a bar.
 */
import { describe, expect, it } from 'vitest';

import { barLabel } from '../lib/scene-research';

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
