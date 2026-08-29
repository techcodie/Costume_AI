/**
 * METADATA COMES OUT OF THE NAME; A NON-ANSWER DOES NOT BECOME A GARMENT.
 *
 * The whole-costume plate is the first surface that renders the extraction
 * literally — one object per entry — and it drew "N/A" as text and an empty-set
 * glyph, faithfully, because those were entries. Four tables had shown the same
 * rows without anyone noticing.
 *
 * ── THE CASE THAT MATTERS MOST IS THE NEGATION ──
 *
 * `scarf (none)` means there is NO scarf. Strip the parenthetical, keep the head
 * noun, and it becomes `scarf` — asserting the garment the extraction just said
 * was absent. Every other case here makes untidy data tidy; this one is the only
 * one where getting it wrong makes correct data WRONG, and the first version did
 * get it wrong.
 */
import { describe, expect, it } from 'vitest';

import { isContingent, normaliseItem } from '../src/index.js';

describe('normaliseItem', () => {
  it('leaves an ordinary garment name alone', () => {
    for (const item of ['linen shirt', 'Black leather belt', 'work trousers']) {
      const n = normaliseItem(item);
      expect(n.item).toBe(item);
      expect(n.note).toBeNull();
      expect(n.empty).toBe(false);
    }
  });

  it('treats an entry that says nothing as EMPTY, not as a garment', () => {
    for (const item of ['none', 'N/A', 'n/a', 'unspecified', 'unknown', '-', '  ']) {
      expect(normaliseItem(item).empty, `${JSON.stringify(item)} should be empty`).toBe(true);
      expect(normaliseItem(item).item).toBe('');
    }
  });

  it('a NEGATING parenthetical voids the entry rather than inverting it', () => {
    /*
     * The bug the first version shipped: `scarf (none)` -> `scarf`. The whole
     * point of the entry is that there is no scarf, and keeping the head noun
     * asserts the opposite. Found by checking the strings the normaliser would
     * REWRITE, not the ones it would drop.
     */
    for (const item of ['scarf (none)', 'hat (n/a)', 'gloves (unspecified)']) {
      const n = normaliseItem(item);
      expect(n.empty, `${item} must be empty, not renamed to its head noun`).toBe(true);
      expect(n.item).toBe('');
    }
  });

  it('moves a parenthetical into `note` and out of the name', () => {
    const n = normaliseItem('cigarette (prop)');
    expect(n.item).toBe('cigarette');
    expect(n.note).toBe('prop');
    expect(n.empty).toBe(false);
  });

  it('drops `(optional)` entirely, because a field already carries it', () => {
    /*
     * ONE FACT, ONE PLACE. `isContingent` reads the word and sets the flag;
     * keeping the text as well stores the same fact twice, and two copies of
     * one fact are two facts that eventually disagree.
     */
    const n = normaliseItem('Pocket square (optional)');
    expect(n.item).toBe('Pocket square');
    expect(n.note, 'the flag carries this, so the note must not').toBeNull();
    expect(isContingent('Pocket square (optional)'), 'and the flag really does carry it')
      .toBe(true);
  });

  it('KEEPS a parenthetical that says more than the flag does', () => {
    // "optional" alone is the flag. "optional, muted colour" is also a note.
    const n = normaliseItem('Neck scarf (optional, muted colour)');
    expect(n.item).toBe('Neck scarf');
    expect(n.note).toBe('optional, muted colour');
  });

  it('joins several parentheticals rather than keeping the last', () => {
    const n = normaliseItem('jacket (worn open) and shirt (pressed)');
    expect(n.item).toBe('jacket and shirt');
    expect(n.note).toBe('worn open; pressed');
  });

  it('is idempotent — running it twice changes nothing', () => {
    /*
     * The backfill can be re-run, and a script that is not idempotent is one
     * nobody dares run twice.
     */
    for (const item of ['cigarette (prop)', 'Pocket square (optional)', 'linen shirt']) {
      const once = normaliseItem(item);
      const twice = normaliseItem(once.item);
      expect(twice.item).toBe(once.item);
      expect(twice.empty).toBe(once.empty);
    }
  });

  it('does not classify anything', () => {
    /*
     * `cigarette (prop)` stays a garment entry with a note. Whether a prop
     * belongs in wardrobe at all is a breakdown convention with
     * production-specific boundary cases — a mask worn versus carried,
     * jewellery, a watch — and CLAUDE.md's rule about not guessing at industry
     * conventions applies. A classifier here would decide one of those and be
     * wrong invisibly.
     */
    for (const item of ['cigarette (prop)', 'browning rifle (gun)', 'lipstick']) {
      expect(normaliseItem(item).empty, `${item} must survive as an entry`).toBe(false);
      expect(normaliseItem(item).item.length).toBeGreaterThan(0);
    }
  });
});
