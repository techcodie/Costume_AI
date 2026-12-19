/**
 * A note's pictures while an admin edits them (lib/assistant-pictures-draft.ts): every picture found by its sha256,
 * the order the admin's, captions tidied the way the database tidies them, and Save held back while a picture on
 * the reference-only register is still on the list.
 */
import { describe, expect, it } from 'vitest';

import type { AssistantItemPicture } from '../lib/assistant-contract';
import {
  ALREADY_ON, draftOf, inputOf, isItemPictureList, moved, NOTE_FULL, REMOVE_WITHHELD, sameDraft, saveBlock, tidyCaption, withAdded, withCaption,
  withoutPicture, withWithheld, type DraftPicture,
} from '../lib/assistant-pictures-draft';

const sha = (c: string): string => c.repeat(64);
const A = sha('a');
const B = sha('b');
const C = sha('c');
const D = sha('d');
const E = sha('e');

const row = (s: string, caption = '', withheld = false): DraftPicture => ({ sha256: s, caption, withheld });
const shas = (rows: readonly DraftPicture[]): string[] => rows.map((r) => r.sha256);

describe('the draft from the server', () => {
  it('is in the order the server numbered, with no caption as an empty field', () => {
    const list: AssistantItemPicture[] = [
      { sha256: B, position: 1, caption: null, withheld: true },
      { sha256: A, position: 0, caption: 'Front', withheld: false },
    ];
    expect(draftOf(list)).toEqual([row(A, 'Front'), row(B, '', true)]);
  });

  it('is read through a guard: a bad address, a missing flag or a non-list is refused', () => {
    expect(isItemPictureList([{ sha256: A, position: 0, caption: null, withheld: false }])).toBe(true);
    expect(isItemPictureList([])).toBe(true);
    expect(isItemPictureList([{ sha256: 'A'.repeat(64), position: 0, caption: null, withheld: false }])).toBe(false);
    expect(isItemPictureList([{ sha256: A, position: 0, caption: null }])).toBe(false);
    expect(isItemPictureList([{ sha256: A, position: 0.5, caption: null, withheld: false }])).toBe(false);
    expect(isItemPictureList({ pictures: [] })).toBe(false);
    expect(isItemPictureList(null)).toBe(false);
  });
});

describe('captions', () => {
  it('are tidied as the database tidies them, and an empty one is none', () => {
    expect(tidyCaption('  Front   of\tthe\nkurta  ')).toBe('Front of the kurta');
    expect(tidyCaption('   ')).toBeNull();
    expect(tidyCaption('')).toBeNull();
    expect(inputOf([row(A, '  Back, with the hem '), row(B, ' ')])).toEqual([
      { sha256: A, caption: 'Back, with the hem' },
      { sha256: B, caption: null },
    ]);
  });

  it('typed a letter at a time change only their own picture, and never its identity', () => {
    let rows = [row(A), row(B, 'Back')];
    let typed = '';
    for (const ch of 'oxblood') {
      typed += ch;
      rows = withCaption(rows, A, typed);
      expect(shas(rows)).toEqual([A, B]);
    }
    expect(rows).toEqual([row(A, 'oxblood'), row(B, 'Back')]);
  });
});

describe('adding, moving and removing', () => {
  it('adds at the end; the same picture again, or a fifth, is refused and nothing changes', () => {
    const one = withAdded([row(A)], B);
    expect(one).toEqual({ rows: [row(A), row(B)], problem: null });
    expect(withAdded(one.rows, A)).toEqual({ rows: [row(A), row(B)], problem: ALREADY_ON });
    const four = [row(A), row(B), row(C), row(D)];
    expect(withAdded(four, E)).toEqual({ rows: four, problem: NOTE_FULL });
  });

  it('moves a picture by its identity, and not past either end', () => {
    // Two pictures with the same caption are still two pictures.
    const rows = [row(A, 'Same'), row(B, 'Same'), row(C)];
    expect(shas(moved(rows, B, -1))).toEqual([B, A, C]);
    expect(shas(moved(rows, B, 1))).toEqual([A, C, B]);
    expect(shas(moved(rows, A, -1))).toEqual([A, B, C]);
    expect(shas(moved(rows, C, 1))).toEqual([A, B, C]);
    expect(shas(moved(rows, D, 1))).toEqual([A, B, C]);
    expect(moved(rows, B, 1)).toEqual([row(A, 'Same'), row(C), row(B, 'Same')]);
  });

  it('removes only the picture named', () => {
    expect(shas(withoutPicture([row(A), row(B), row(C)], B))).toEqual([A, C]);
    expect(shas(withoutPicture([row(A)], D))).toEqual([A]);
  });
});

describe('Save', () => {
  it('has nothing to save when only spaces changed, and something when the order or the words did', () => {
    const saved = [row(A, 'Front'), row(B)];
    expect(sameDraft([row(A, '  Front '), row(B, '  ')], saved)).toBe(true);
    expect(sameDraft([row(B), row(A, 'Front')], saved)).toBe(false);
    expect(sameDraft([row(A, 'Front view'), row(B)], saved)).toBe(false);
    expect(sameDraft([row(A, 'Front')], saved)).toBe(false);
    expect(sameDraft([], [])).toBe(true);
  });

  it('waits while a reference-only picture is still on the list', () => {
    expect(saveBlock([row(A), row(B, '', true)])).toBe(REMOVE_WITHHELD);
    expect(saveBlock([row(A)])).toBeNull();
    expect(saveBlock([])).toBeNull();
  });

  it('after a refused save, flags what the note holds that is now withheld, by its bytes, keeping the admin’s edits', () => {
    const held = (s: string, position: number, withheld: boolean): AssistantItemPicture => ({ sha256: s, position, caption: null, withheld });
    // The admin moved B first, typed a caption on A, and added C, which the note does not hold yet.
    const draft = [row(B, 'Back, pleats'), row(A, 'Front'), row(C)];
    const now = withWithheld(draft, [held(A, 0, true), held(B, 1, false)]);
    expect(now).toEqual([row(B, 'Back, pleats'), row(A, 'Front', true), row(C)]);
    expect(saveBlock(now)).toBe(REMOVE_WITHHELD);
    // Nothing withheld: the draft as it was.
    expect(withWithheld(draft, [held(A, 0, false), held(B, 1, false)])).toEqual(draft);
    expect(withWithheld([], [held(A, 0, true)])).toEqual([]);
  });
});
