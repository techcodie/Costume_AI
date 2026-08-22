/**
 * THE PROMPT MAY ADD CRAFT. IT MAY NEVER ADD AN ATTRIBUTE.
 *
 * Craft is how a reference plate is made: flat-lay framing, construction
 * vocabulary, lighting, backdrop, no human model, resolution and format. All of
 * that is about the PHOTOGRAPH and none of it is a claim about the garment.
 *
 * An attribute — colour, material, pattern, era, condition, fit — is a claim
 * about the garment, and if the script did not make it, neither may we. On the
 * twenty-entry spike set, ELEVEN carry no specified attribute at all; their
 * prompts must contain zero attribute vocabulary.
 *
 * ── WHY THIS IS A TEST AND NOT CARE ──
 *
 * A longer template is precisely the thing that invents attributes to fill its
 * own slots. "Neutral tones", "period-appropriate", "in good condition" are all
 * things a well-written prompt reaches for, all of them invent evidence, and
 * none of them look wrong while you are writing them. The previous template
 * already contained one: `plain white seamless background`. White is a colour.
 * It was describing the backdrop rather than the garment, which is exactly the
 * reasoning that makes an exception feel safe — so the rule is absolute and the
 * backdrop is now described by its properties instead.
 *
 * ── WHY THIS FIXTURE AND NOT THE SPIKE SET ──
 *
 * The spike's twenty entries are real garment lines from a client screenplay.
 * They live in `.local/` and they are barred from a committed test as firmly as
 * from a commit message. The set below is anonymised and deliberately HARDER:
 * it covers every attribute kind, includes attribute-free items, and includes
 * words chosen to break a naive substring matcher.
 *
 * The real set was run as a measurement and reported separately: 20 entries,
 * 11 with no specified attribute, 0 prompts inventing anything.
 */
import { describe, expect, it } from 'vitest';

import { craftPromptFor, promptFor } from '../src/images/garment-image.js';
import {
  ATTRIBUTE_KINDS, ATTRIBUTE_WORDS, inventedAttributes, specifiedAttributes,
} from '../src/images/attributes.js';

/**
 * Anonymised garment lines. Shaped like the real ones — inconsistent case,
 * alternatives, parentheticals, trailing context — because the template has to
 * survive what a model actually writes.
 */
const ITEMS_WITH_NO_ATTRIBUTE = [
  'underwear',
  'Skirt',
  'PAJAMA PANTS',
  'Button-down shirt',
  'work trousers',
  'Ankle boots or flats',
  'Name badge plate (on shirt pocket)',
  'T-shirt or undershirt beneath the coverall',
  'Slippers or casual shoes',
  'bath towel worn as a shawl over sweat clothes',
  'elasticated back support',
  'a hat',
];

const ITEMS_WITH_ATTRIBUTES: { item: string; expect: string[] }[] = [
  { item: 'Dark burgundy blazer', expect: ['burgundy', 'dark'] },
  { item: 'Black leather belt', expect: ['black', 'leather'] },
  { item: 'Grey or charcoal knit cardigan', expect: ['grey', 'charcoal', 'knit'] },
  { item: 'Thin black belt', expect: ['black', 'thin'] },
  { item: 'shirt in a bold print', expect: ['print'] },
  { item: 'a faded denim jacket, 1970s', expect: ['faded', 'denim', '1970s'] },
  // `tightly`, not `tight` — the lexicon matches whole words, so the adverb is
  // its own entry. Expecting the adjective here is what surfaced that.
  { item: 'tightly fitted striped waistcoat', expect: ['striped', 'tightly', 'fitted'] },
];

/** Words that CONTAIN a lexicon word but are not one. */
const NEAR_MISSES = ['redcoat', 'printer', 'blacksmith’s apron', 'longshoreman’s coat'];

const ALL = [
  ...ITEMS_WITH_NO_ATTRIBUTE,
  ...ITEMS_WITH_ATTRIBUTES.map((x) => x.item),
  ...NEAR_MISSES,
];

describe('the image prompt invents no attribute', () => {
  it('covers every attribute kind, or the guarantee is narrower than it reads', () => {
    /*
     * A lexicon with an empty category would let a whole class of invention
     * through while every other assertion here passed.
     */
    for (const kind of ATTRIBUTE_KINDS) {
      const inKind = ATTRIBUTE_WORDS.filter(
        (w) => specifiedAttributes(w).some((a) => a.kind === kind),
      );
      expect(inKind.length, `the ${kind} lexicon is empty`).toBeGreaterThan(10);
    }
    expect(ATTRIBUTE_WORDS.length, 'lexicon size').toBeGreaterThan(200);
  });

  it('adds NOTHING to an item that specifies no attribute', () => {
    expect(ITEMS_WITH_NO_ATTRIBUTE.length, 'the attribute-free half must be substantial')
      .toBeGreaterThanOrEqual(11);

    for (const item of ITEMS_WITH_NO_ATTRIBUTE) {
      expect(
        specifiedAttributes(item),
        `${item} was supposed to specify nothing — fix the fixture or the lexicon`,
      ).toEqual([]);

      const invented = inventedAttributes(craftPromptFor(item), item);
      expect(
        invented,
        `prompt for "${item}" invented: ${invented.join(', ')}`,
      ).toEqual([]);
    }
  });

  it('repeats a specified attribute and adds no other', () => {
    for (const { item, expect: words } of ITEMS_WITH_ATTRIBUTES) {
      const found = specifiedAttributes(item).map((a) => a.word);
      for (const w of words) {
        expect(found, `"${item}" should specify ${w}`).toContain(w);
      }
      const prompt = craftPromptFor(item);
      // The item is carried through verbatim, so what the script said survives.
      expect(prompt, `"${item}" must appear in its own prompt`).toContain(item.trim());
      expect(
        inventedAttributes(prompt, item),
        `prompt for "${item}" invented an attribute beyond what it specified`,
      ).toEqual([]);
    }
  });

  it('matches whole words, so a near miss is not an attribute', () => {
    for (const item of NEAR_MISSES) {
      expect(
        specifiedAttributes(item),
        `"${item}" contains a lexicon word as a substring and must not match`,
      ).toEqual([]);
      expect(inventedAttributes(craftPromptFor(item), item)).toEqual([]);
    }
  });

  it('the CRAFT half of the template carries no attribute vocabulary at all', () => {
    /*
     * The strongest form, and the one that keeps this true for items nobody
     * has thought of: strip the item out and the remaining template must be
     * attribute-free. If it is, then no input can produce an invented
     * attribute — the only attribute words reaching a prompt are the item's.
     *
     * This is what makes the guarantee mechanical rather than a property of
     * the fixture list above.
     */
    for (const item of ALL) {
      const craftOnly = craftPromptFor(item).split(item.trim()).join(' ');
      const found = ATTRIBUTE_WORDS.filter((w) => {
        const words = craftOnly.toLowerCase().replace(/[’']/g, '').split(/[^a-z0-9-]+/);
        return words.includes(w);
      });
      expect(
        found,
        `the fixed template contains attribute vocabulary: ${found.join(', ')}`,
      ).toEqual([]);
    }
  });

  it('the CURRENT DEFAULT still contains the violation the candidate fixes', () => {
    /*
     * Asserted rather than left implicit, because it is the reason the
     * candidate is not yet the default and the reason it cannot simply be
     * patched. `plain white seamless background` — white is a colour. It
     * describes the backdrop, which is exactly the reasoning that makes an
     * exception feel safe.
     *
     * The default is the text the spike SCORED. Editing it would break the one
     * comparison anybody can make, so it stays until the swap is measured as a
     * whole. This test fails the day somebody promotes the candidate without
     * updating it, which is the point.
     */
    expect(
      inventedAttributes(promptFor('underwear'), 'underwear'),
      'the shipped default is expected to carry exactly this one known violation',
    ).toEqual(['white']);
  });

  it('is longer than the one it replaces, and still one template for every garment', () => {
    // The point of the change: more craft. 440-odd characters before.
    expect(craftPromptFor('underwear').length).toBeGreaterThan(900);

    // NOT tuned per item. Two different garments differ only by their own text
    // and by which slot-closing sentence applies.
    const a = craftPromptFor('underwear');
    const b = craftPromptFor('Skirt');
    expect(a.replace('underwear', 'X')).toBe(b.replace('Skirt', 'X'));
  });
});
