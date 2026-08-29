/**
 * WHAT THE SCRIPT ACTUALLY SPECIFIED ABOUT A GARMENT.
 *
 * One lexicon, two jobs, and they have to be the same lexicon or the guarantee
 * is worthless:
 *
 *   1. The costume-record summary says which attributes the script gave.
 *   2. The image prompt may repeat those and MUST NOT INVENT ANY OTHER — and
 *      the test that enforces that reads this same list.
 *
 * If detection and enforcement used different vocabularies, a word could be
 * absent from the summary, present in the prompt, and invisible to the check.
 *
 * ── WHY A CLOSED LIST AND NOT A MODEL ──
 *
 * Same reason the garment layer is an enum. A closed vocabulary cannot invent
 * outside itself, and the whole point here is a guarantee about what CANNOT
 * appear. A classifier that is right 97% of the time turns "the prompt never
 * invents a colour" into "the prompt rarely invents a colour", which is not a
 * property anybody can rely on when the output is a reference plate a buyer
 * shops from.
 *
 * ── WHAT COUNTS AS AN ATTRIBUTE, AND WHAT DELIBERATELY DOES NOT ──
 *
 * An ATTRIBUTE is a property the script could have specified and often did
 * not: colour, material, pattern, era, condition, fit. Those are the words a
 * longer prompt is tempted to fill in, and filling them in is inventing
 * evidence about a costume.
 *
 * GARMENT TYPE and CONSTRUCTION are not attributes. "Button-down", "ankle",
 * "casual", "coverall" name what a thing IS or how it is built — the prompt is
 * free to render them because they came from the item text and describe the
 * object rather than decorating it.
 *
 * `worn` AND `unworn` ARE DELIBERATELY ABSENT from the condition list, and they
 * are the one judgement call here. Both are real condition words — a worn coat
 * is a shabby coat, an unworn one is pristine — but in this domain they
 * overwhelmingly mean "on a body" and "not on a body".
 *
 * One of the twenty spike entries reads "bath towel worn as a shawl", where
 * flagging it would report a condition the script never gave. And the shipped
 * prompt says "the garment is empty and unworn", which is framing — there is no
 * wearer — rather than a claim that the garment is new.
 *
 * `unworn` was found by the test rather than by foresight: the default template
 * came back carrying two violations where one was expected, and the second was
 * this. Excluding one and keeping the other would have been the inconsistency,
 * so both go. A lexicon that over-reports is worse than one two words short,
 * because over-reporting is what licenses the prompt to say it.
 */

/** Colour words, including the modifiers that only ever qualify a colour. */
const COLOUR = [
  'black', 'white', 'off-white', 'grey', 'gray', 'charcoal', 'silver', 'ivory',
  'cream', 'beige', 'tan', 'khaki', 'olive', 'brown', 'chestnut', 'chocolate',
  'rust', 'ochre', 'gold', 'golden', 'bronze', 'copper', 'yellow', 'mustard',
  'orange', 'red', 'crimson', 'scarlet', 'burgundy', 'maroon', 'wine', 'pink',
  'rose', 'purple', 'violet', 'plum', 'lilac', 'lavender', 'blue', 'navy',
  'indigo', 'teal', 'turquoise', 'cyan', 'green', 'emerald', 'sage', 'mint',
  'dark', 'light', 'pale', 'deep', 'bright', 'muted', 'vivid', 'neon',
  'monochrome', 'colourful', 'colorful', 'multicoloured', 'multicolored',
];

/** What it is made of, and the constructions that name a fabric. */
const MATERIAL = [
  'leather', 'suede', 'shearling', 'fur', 'denim', 'wool', 'woollen', 'woolen',
  'cotton', 'silk', 'satin', 'linen', 'velvet', 'velour', 'corduroy', 'tweed',
  'cashmere', 'mohair', 'nylon', 'polyester', 'rayon', 'viscose', 'acrylic',
  'chiffon', 'organza', 'taffeta', 'lace', 'canvas', 'jersey', 'flannel',
  'fleece', 'elastic', 'spandex', 'lycra', 'rubber', 'latex', 'vinyl', 'pvc',
  'mesh', 'knit', 'knitted', 'crochet', 'quilted', 'sequined', 'beaded',
  'metallic', 'lame', 'brocade', 'gabardine', 'chambray', 'twill', 'poplin',
];

/** Surface pattern. */
const PATTERN = [
  'striped', 'stripe', 'stripes', 'pinstripe', 'pinstriped', 'plaid', 'check',
  'checked', 'chequered', 'checkered', 'tartan', 'gingham', 'houndstooth',
  'herringbone', 'argyle', 'paisley', 'floral', 'polka', 'spotted', 'dotted',
  'print', 'printed', 'patterned', 'camo', 'camouflage', 'animal-print',
  'leopard', 'zebra', 'tie-dye', 'embroidered', 'appliqued', 'graphic',
];

/** When it is from. */
const ERA = [
  'victorian', 'edwardian', 'regency', 'georgian', 'medieval', 'renaissance',
  'antebellum', 'vintage', 'antique', 'period', 'retro', 'modern',
  'contemporary', 'futuristic', 'traditional', 'classical',
  '1920s', '1930s', '1940s', '1950s', '1960s', '1970s', '1980s', '1990s',
  'twenties', 'thirties', 'forties', 'fifties', 'sixties', 'seventies',
  'eighties', 'nineties',
];

/** What state it is in. See the note above about `worn`. */
const CONDITION = [
  'torn', 'ripped', 'frayed', 'faded', 'patched', 'mended', 'darned',
  'stained', 'soiled', 'muddy', 'bloodied', 'dirty', 'grubby', 'shabby',
  'threadbare', 'ragged', 'tattered', 'battered', 'scuffed', 'distressed',
  'weathered', 'pristine', 'immaculate', 'crisp', 'pressed', 'starched',
  'rumpled', 'crumpled', 'wrinkled', 'brand-new',
];

/** How it sits on the body. */
const FIT = [
  'thin', 'slim', 'skinny', 'narrow', 'wide', 'loose', 'baggy', 'oversized',
  'tight', 'snug', 'fitted', 'tailored', 'boxy', 'flowing', 'draped',
  'cropped', 'long', 'short', 'floor-length', 'knee-length', 'ankle-length',
  'oversize', 'close-fitting', 'form-fitting',
  /*
   * ADVERB FORMS, because that is how the specification is actually written.
   * "tightly fitted" specifies a fit and `tightly` is not `tight` to an
   * exact-word matcher — found by a fixture that expected the adverb and got
   * nothing, which is the fixture doing its job.
   */
  'tightly', 'loosely', 'closely', 'snugly', 'sharply',
];

export const ATTRIBUTE_KINDS = ['colour', 'material', 'pattern', 'era', 'condition', 'fit'] as const;
export type AttributeKind = (typeof ATTRIBUTE_KINDS)[number];

/**
 * THE SPECIFIED VOCABULARY. CLOSED, HARDCODED, AND IT STAYS THAT WAY.
 *
 * `chosen` draws on a TABLE that grows by an explicit authored act. This one
 * does not, and the asymmetry is deliberate: these words are matched against
 * the WRITER's text to decide what the script SAID. Adding one changes what
 * every existing garment is read as saying, retroactively and silently, across
 * every costume in the database — which is not a designer's decision and is
 * not the same kind of act as choosing a colour.
 *
 * Exported so the vocabulary table can be SEEDED from it and the two agree on
 * day one. Seeding is a copy, not a link: the table diverging upwards is the
 * point of the table.
 */
export const LEXICON: Record<AttributeKind, readonly string[]> = {
  colour: COLOUR,
  material: MATERIAL,
  pattern: PATTERN,
  era: ERA,
  condition: CONDITION,
  fit: FIT,
};

/**
 * WORDS THE LEXICON NEEDS AND A DESIGNER MUST NEVER BE OFFERED.
 *
 * ── TWO PURPOSES, ONE LIST, AND THAT WAS THE BUG ──
 *
 * The lexicon exists to DETECT attribute words in a prompt, so it needs
 * `muted`, `bright`, `monochrome` and `vivid` — a prompt containing them is
 * making a claim and the test has to catch it.
 *
 * The vocabulary table exists so a designer can CHOOSE, and it was seeded from
 * the lexicon wholesale. So the picker offered `dark`, `deep`, `pale`, `neon`
 * and `colourful` as colours. They are modifiers: they say HOW a colour is,
 * not WHICH colour it is, and a modifier presented as a choice is a decision
 * that cannot be made.
 *
 * ── AND THE DUPLICATE SPELLINGS ──
 *
 * `gray`/`grey` and `gold`/`golden` are one colour each. Detection wants both
 * because a script may use either; choice wants one, because offering the same
 * colour twice is offering a decision that is not a decision. The British
 * spelling wins, matching `colour` everywhere else here.
 *
 * ── ONE LIST, TWO READERS ──
 *
 * `seedVocabulary` reads it so new orgs are seeded correctly, and migration
 * 0038 applied the same set to rows that already existed. A second copy would
 * have drifted the first time somebody added a word to one of them.
 */
export const NOT_CHOOSABLE: ReadonlySet<string> = new Set([
  'bright', 'colorful', 'colourful', 'dark', 'deep', 'light',
  'monochrome', 'multicolored', 'multicoloured', 'muted', 'neon',
  'pale', 'vivid',
  'gray', 'golden',
]);

/** Every attribute word, for the enforcement test. */
export const ATTRIBUTE_WORDS: readonly string[] = Object.values(LEXICON).flat();

export interface SpecifiedAttribute {
  kind: AttributeKind;
  /** The word as the lexicon holds it, lowercase. */
  word: string;
}

/**
 * Split on anything that is not a letter, digit or an intra-word hyphen.
 *
 * Hyphens are kept inside words because several lexicon entries contain one
 * (`off-white`, `tie-dye`, `knee-length`) and dropping them would make those
 * unmatchable. A trailing or leading hyphen is punctuation and goes.
 */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9-]+/)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter((w) => w !== '');
}

/**
 * Which attributes this item text actually specifies.
 *
 * WORD BOUNDARIES, not substring. `redcoat` is not red and `printer` is not a
 * print; a substring match would report attributes the script never gave, which
 * is the exact failure this file exists to prevent — one layer earlier.
 */
export function specifiedAttributes(item: string): SpecifiedAttribute[] {
  const seen = new Set(words(item));
  const out: SpecifiedAttribute[] = [];
  for (const kind of ATTRIBUTE_KINDS) {
    for (const word of LEXICON[kind]) {
      if (seen.has(word) && !out.some((a) => a.word === word)) out.push({ kind, word });
    }
  }
  return out;
}

/** True when the script gave no attribute at all — 11 of the 20 spike entries. */
export function hasNoSpecifiedAttribute(item: string): boolean {
  return specifiedAttributes(item).length === 0;
}

/**
 * Attribute words present in `text` that the RECORD does not hold.
 *
 * The enforcement primitive. Empty is the only acceptable answer for a prompt:
 * anything here is an attribute the prompt invented.
 *
 * ── WHAT `recorded` IS FOR, AND WHY IT IS NOT A LOOSENING ──
 *
 * The guarantee is that a prompt says nothing the record does not hold — not
 * that it says nothing beyond the script. A chosen `oxblood` is not in the
 * script either and reaches the prompt legitimately, because a person decided
 * it and the decision is a row with an author.
 *
 * A condition state name stands on exactly that footing: a human created the
 * state, named it from the vocabulary, and `garment_states.created_by` records
 * who. So the caller passes the words the record holds for THIS request, and
 * what widens is the record rather than the licence. See
 * `docs/condition-state.md` §10.
 *
 * Callers that pass nothing get the original behaviour exactly: specified only.
 */
export function inventedAttributes(
  text: string,
  item: string,
  recorded: readonly string[] = [],
): string[] {
  const allowed = new Set(specifiedAttributes(item).map((a) => a.word));
  /*
   * SPLIT, because a state name may be a PHRASE and this check is per token.
   * `blood stage one` reaches the prompt as three words; allowing the phrase
   * as one string would allow nothing at all, and the guard would fire on a
   * name the record does hold.
   */
  for (const entry of recorded) for (const word of words(entry)) allowed.add(word);
  const present = new Set(words(text));
  return ATTRIBUTE_WORDS.filter((w) => present.has(w) && !allowed.has(w));
}
