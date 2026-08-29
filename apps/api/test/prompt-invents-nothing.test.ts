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
  allowedAttributeWords, inLayerOrder, numberedGarmentList, wholeCostumePromptFor,
} from '../src/images/costume-image.js';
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

/**
 * Anonymised costumes at the shape the corpus actually has.
 *
 * Measured across 91 current looks: min 2, median 12, p90 17, max 21 garments.
 * The set below spans that range, including one at the maximum, because a
 * multi-garment template invents differently at two garments and at twenty-one
 * — the long one has more slots to fill.
 */
const COSTUMES: {
  label: string;
  garments: {
    item: string; layer: string;
    chosen?: readonly { kind: 'colour' | 'material' | 'pattern' | 'era' | 'condition' | 'fit'; word: string }[];
  }[];
}[] = [
  {
    label: 'two garments, nothing specified',
    garments: [
      { item: 'plain shirt', layer: 'mid' },
      { item: 'work trousers', layer: 'base' },
    ],
  },
  {
    label: 'median, mixed specification',
    garments: [
      { item: 'undershirt', layer: 'base' },
      { item: 'Button-down shirt', layer: 'mid' },
      { item: 'Dark burgundy blazer', layer: 'outer' },
      { item: 'Black leather belt', layer: 'accessory' },
      { item: 'work trousers', layer: 'base' },
      { item: 'Leather dress shoes', layer: 'footwear' },
      { item: 'a hat', layer: 'headwear' },
      { item: 'wristwatch', layer: 'accessory' },
      { item: 'socks', layer: 'base' },
      { item: 'scarf', layer: 'accessory' },
      { item: 'overcoat', layer: 'outer' },
      { item: 'gloves', layer: 'accessory' },
    ],
  },
  {
    label: 'at the measured maximum, 21 garments',
    garments: Array.from({ length: 21 }, (_, i) => ({
      item: `garment number ${i + 1}`,
      layer: ['base', 'mid', 'outer', 'accessory', 'footwear', 'headwear'][i % 6] ?? 'base',
    })),
  },
  {
    /*
     * A COSTUME WITH CHOSEN ATTRIBUTES, so the widened containment set is
     * actually exercised. Without one, Test B would pass on the old behaviour
     * and the widening would be untested — which is the shape of a test that
     * looks like it covers a change it never ran against.
     */
    label: 'chosen attributes on garments the script said nothing about',
    garments: [
      { item: 'plain shirt', layer: 'mid', chosen: [{ kind: 'colour' as const, word: 'cream' }] },
      { item: 'work trousers', layer: 'base', chosen: [{ kind: 'material' as const, word: 'wool' }] },
      { item: 'a hat', layer: 'headwear' },
    ],
  },
  {
    label: 'every layer unplaced',
    garments: [
      { item: 'a coat', layer: 'unspecified' },
      { item: 'a shirt', layer: 'unspecified' },
    ],
  },
];

describe('the WHOLE-COSTUME prompt invents no attribute either', () => {
  it('the bare template carries no attribute vocabulary at all', () => {
    /*
     * ── TEST A. UNCHANGED, AND IT MUST NOT BE TOUCHED. ──
     *
     * The strong form, and the one that makes this mechanical: with NO
     * garments, the template must contain no attribute word. If it does not,
     * then every attribute word in any prompt came from a garment's own text —
     * whatever costume it is given, including ones nobody has thought of.
     *
     * `chosen` did not weaken this. A garment with no chosen attributes
     * contributes no block at all, so the bare render is byte-identical to what
     * it was before the field existed.
     *
     * THE THING THAT COULD BREAK IT is now a designer adding a vocabulary term
     * that collides with the craft language — `plain`, `soft`, `flat`. That is
     * refused at the ADD path (`vocabulary.ts`), so the failure lands where the
     * mistake is made rather than here, in a file about the template.
     */
    /*
     * BOTH TEMPLATES, not just this one.
     *
     * This rendered only the whole-costume template, and the per-garment one
     * still contained `plain white seamless background` — a colour, in the
     * template, exactly the defect this file's header describes as fixed. It
     * was fixed in the candidate and in the plate and left behind in the
     * shipped single-garment prompt, because nothing here rendered it bare.
     *
     * Found by the vocabulary seed refusing to offer `white` as a choosable
     * colour. A test that covers one of two things covers one of two things.
     */
    for (const [label, bare] of [
      ['whole-costume', wholeCostumePromptFor([])],
      ['per-garment', promptFor('')],
      ['per-garment candidate', craftPromptFor('')],
    ] as [string, string][]) {
      const found = ATTRIBUTE_WORDS.filter((w) =>
        bare.toLowerCase().replace(/[’']/g, '').split(/[^a-z0-9-]+/).includes(w));
      expect(found, `the bare ${label} template contains: ${found.join(', ')}`).toEqual([]);
    }
  });

  it('adds nothing beyond what its own garments specify OR we chose', () => {
    /*
     * ── TEST B, AND IT IS HONESTLY WEAKER THAN IT LOOKS ──
     *
     * It used to read "every attribute word came from the garment's own text",
     * which was a PROVENANCE claim. Widened to "specified or chosen" it is a
     * CONTAINMENT claim: the words in the prompt are words we know about. Since
     * we write `chosen` ourselves, it can no longer tell the script's words
     * from our own.
     *
     * That weakening is real and is not hidden. The provenance guarantee moved
     * to `chosen-is-never-specified.test.ts`, which asserts on OUTPUT SURFACES
     * instead. A reader who sees only this test and Test A would conclude the
     * founding rule was relaxed; it was not, it was relocated, and that file
     * says so at the top.
     *
     * What this still buys, with the vocabulary being a table: nothing
     * UNDECLARED reaches a prompt. Every word is either in the item text or in
     * a vocabulary row somebody added on purpose.
     */
    for (const { label, garments } of COSTUMES) {
      const prompt = wholeCostumePromptFor(garments);
      const allowed = allowedAttributeWords(garments);
      const present = prompt.toLowerCase().replace(/[’']/g, '').split(/[^a-z0-9-]+/);
      const invented = ATTRIBUTE_WORDS.filter(
        (w) => present.includes(w) && !allowed.includes(w),
      );
      expect(invented, `${label}: invented ${invented.join(', ')}`).toEqual([]);
    }
  });

  it('says NOTHING about how the pieces relate to one another', () => {
    /*
     * The failure a multi-garment template invites and a single-garment one
     * cannot: "coordinated palette", "cohesive look", "colours that work
     * together". These are claims about the ENSEMBLE that no script line
     * supports, and they are harder to spot than an invented colour because
     * they read as art direction rather than as data.
     */
    const RELATIONAL = [
      'coordinated', 'coordinating', 'cohesive', 'harmonious', 'harmony',
      'complementary', 'complement', 'palette', 'styled', 'styling',
      'matching', 'matched', 'tonal', 'balanced', 'curated', 'cohesion',
      'together as', 'work well', 'suits the', 'pairs with',
    ];
    for (const { label, garments } of COSTUMES) {
      const prompt = wholeCostumePromptFor(garments).toLowerCase();
      const found = RELATIONAL.filter((w) => prompt.includes(w));
      expect(found, `${label}: relational language — ${found.join(', ')}`).toEqual([]);
    }
  });

  it('names EVERY garment and states the count, twice', () => {
    /*
     * Completeness is the rule this whole commit is governed by: the image
     * contains every garment or it is not called whole. The prompt is where
     * that starts, so every item appears and the number is stated rather than
     * implied — enumeration is the failure mode of every image model.
     */
    for (const { label, garments } of COSTUMES) {
      const prompt = wholeCostumePromptFor(garments);
      for (const g of garments) {
        expect(prompt, `${label}: omits ${g.item}`).toContain(g.item);
      }
      const n = garments.length;
      expect(prompt, `${label}: does not state the count`).toContain(`exactly ${n}`);
      expect(prompt, `${label}: does not repeat the count`).toContain(`All ${n}`);
    }
  });

  it('orders by the layer enum, base outwards, and says the order is that', () => {
    const { garments } = COSTUMES[1] ?? { garments: [] };
    const ordered = inLayerOrder(garments);
    const prompt = wholeCostumePromptFor(garments);
    // The numbered list follows the layer order, so a reader scoring the plate
    // and the prompt are counting the same sequence.
    const positions = ordered.map((g) => prompt.indexOf(g.item));
    for (let i = 1; i < positions.length; i += 1) {
      expect(positions[i] ?? 0, 'the list is not in layer order')
        .toBeGreaterThan(positions[i - 1] ?? 0);
    }
    expect(ordered[0]?.layer, 'base comes first').toBe('base');
  });

  it('writes the no-wearer constraint as if there were no track record', () => {
    /*
     * 0 of 20 on a single garment is not evidence about a COMPLETE OUTFIT — a
     * full outfit is the thing a person wears, and it is the strongest cue for
     * a body there is. These are the specific escapes a full-outfit render
     * reaches for, and they are excluded by name rather than by inheritance.
     */
    const prompt = wholeCostumePromptFor(COSTUMES[1]?.garments ?? []).toLowerCase();
    for (const phrase of [
      'no person', 'no body', 'no model', 'no mannequin', 'dress form',
      'no hanger', 'no torso', 'no limbs', 'no skin',
      'stuffed', 'silhouette',
    ]) {
      expect(prompt, `the exclusions do not cover: ${phrase}`).toContain(phrase);
    }
  });

  it('numbers the prompt from the SAME list the screen renders', () => {
    /*
     * ONE NUMBERING, OR THE CHECK CHECKS NOTHING.
     *
     * The list beside the plate exists so a reader can hold object 7 in the
     * frame against line 7 in the list. Two numberings would not fail loudly \u2014
     * they would caption "3. coat" over a plate whose third object is a shirt,
     * which reads as the RENDERER having got it wrong. The one bug this
     * surface exists to expose would become the bug it manufactures.
     *
     * Asserted by reading the numbered lines back OUT of the prompt: a test
     * that called `numberedGarmentList` twice would agree with itself no
     * matter what the prompt said.
     */
    for (const { label, garments } of COSTUMES) {
      if (garments.length === 0) continue;
      const stored = numberedGarmentList(garments);
      const inPrompt = [...wholeCostumePromptFor(garments).matchAll(/^(\d+)\. (.+)$/gm)];
      expect(inPrompt.map((m) => m[2]), `${label}: the prompt lists something else`)
        .toEqual(stored);
      expect(inPrompt.map((m) => m[1]), `${label}: the prompt is not numbered 1..n`)
        .toEqual(stored.map((_, i) => String(i + 1)));
    }
  });

  it('calls it the costume worn in this scene, not this scene\u2019s costume', () => {
    // A costume is a continuity span across several scenes. A user reading
    // this in scene 12 must not take it as specific to scene 12.
    const prompt = wholeCostumePromptFor(COSTUMES[0]?.garments ?? []);
    expect(prompt).toContain('the complete costume worn in this scene');
  });
});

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

  it('the shipped default no longer carries the violation it was pinned with', () => {
    /*
     * ── THIS TEST USED TO ASSERT THE OPPOSITE, AND SAYING SO IS THE POINT ──
     *
     * It read: `expect(inventedAttributes(promptFor('underwear'), 'underwear'))
     * .toEqual(['white'])` — pinning a KNOWN violation. The default said
     * `plain white seamless background`, white is a colour, and the reasoning
     * for leaving it was that the default is the text the spike SCORED, so
     * editing it would break the one comparison anybody could make.
     *
     * ── WHY IT WAS FIXED ANYWAY ──
     *
     * The vocabulary seed refused to offer `white` as a choosable colour, on
     * the grounds that the template already used the word. That guard exists
     * for a different reason entirely — stopping a designer adding a term that
     * collides with craft language — and it caught this one on the way past.
     *
     * With the vocabulary a table, leaving it meant `white` could never be a
     * chosen colour. White is the most ordinary garment colour there is, so the
     * cost of keeping the pin had changed: it was a deferred tidy-up, and it
     * became a hole in the product.
     *
     * The scored spike measured whether a PERSON appeared in frame. Describing
     * the backdrop by its properties rather than by a colour does not touch
     * that, so the comparison the pin protected is intact.
     */
    expect(
      inventedAttributes(promptFor('underwear'), 'underwear'),
      'the shipped default invents an attribute again',
    ).toEqual([]);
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

/**
 * ── A CONDITION STATE IN THE PROMPT ──
 *
 * The guarantee is that a prompt says nothing THE RECORD does not hold — not
 * that it says nothing beyond the script. A chosen `oxblood` is not in the
 * script and reaches the prompt legitimately, because a person decided it and
 * the decision is a row with an author. A state name stands on exactly that
 * footing: a human created the state, named it from the vocabulary, and
 * `garment_states.created_by` records who.
 *
 * So what widens here is the RECORD, not the licence, and the compensating rule
 * comes with it — the same rule `chosen` has, asserted separately rather than
 * by loosening something that already existed. See docs/condition-state.md §10.
 */
describe('a condition state reaches the prompt, and never as the script', () => {
  const ITEM = 'wool overcoat';

  it('states the state, in the prompt, by name', () => {
    const prompt = promptFor(ITEM, [], false, 'bloodied');
    expect(prompt, 'a picture of the bloodied one must say bloodied').toContain('bloodied');
  });

  /**
   * THE COMPENSATING ASSERTION, AND IT IS ITS OWN.
   *
   * A widened version of an existing test is how a check quietly stops asking
   * the question it was written for. This one fails on exactly one thing: a
   * state name presented as something the writer wrote.
   */
  it('NEVER presents a state as something the script specified', () => {
    const prompt = promptFor(ITEM, [], false, 'bloodied');
    /*
     * Line-wise, not substring-wise. `toContain` over the whole prompt would
     * pass while the two sentences sat next to each other and the state name
     * was in the wrong one — which is the only failure this test exists for.
     */
    const specifiedLines = prompt.split('\n').filter((l) => l.includes('the script specifies'));
    for (const line of specifiedLines) {
      expect(line, 'a state was attributed to the writer').not.toContain('bloodied');
    }
    // And it must not read as an attribute anybody chose either — a bloodied
    // coat is a second coat, not a decision about the first one's condition.
    const chosenLines = prompt.split('\n').filter((l) => l.includes('we have chosen'));
    for (const line of chosenLines) {
      expect(line, 'a state was recorded as a chosen attribute').not.toContain('bloodied');
    }
  });

  it('says who built it, in its own sentence', () => {
    const prompt = promptFor(ITEM, [], false, 'bloodied');
    expect(prompt).toContain('a condition state the production built');
  });

  /**
   * The state name is allowed BECAUSE IT IS RECORDED — passed in as such. An
   * unrecorded one is still an invention, and this is the pair of assertions
   * that says the guard still fires.
   */
  it('is invented when it is NOT in the record, and allowed when it is', () => {
    const prompt = promptFor(ITEM, [], false, 'bloodied');
    expect(
      inventedAttributes(prompt, ITEM),
      'with nothing recorded, a state name is an invention like any other word',
    ).toContain('bloodied');
    expect(
      inventedAttributes(prompt, ITEM, ['bloodied']),
      'recorded, it is exactly as allowable as a chosen attribute',
    ).toEqual([]);
  });

  /**
   * A PHRASE, WHICH IS THE SHAPE A STATE NAME USUALLY TAKES.
   *
   * `blood stage one` reaches the prompt as three words and the check is per
   * token, so allowing the phrase as one string would allow nothing — the
   * guard would fire on a name the record does hold.
   */
  it('allows a multi-word state name, which is checked a token at a time', () => {
    const prompt = promptFor(ITEM, [], false, 'blood stage one');
    expect(prompt).toContain('blood stage one');
    expect(inventedAttributes(prompt, ITEM, ['blood stage one'])).toEqual([]);
  });

  it('changes nothing when there is no state — the default is byte-identical', () => {
    expect(promptFor(ITEM, [], false, null)).toBe(promptFor(ITEM));
    expect(inventedAttributes(promptFor(ITEM), ITEM)).toEqual([]);
  });
});
