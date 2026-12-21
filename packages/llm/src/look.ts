/**
 * ONE CALL PER COSTUME, NOT PER SCENE.
 *
 * ── WHY THE UNIT CHANGED ──
 *
 * Asking per scene and union-ing the answers cannot work, and the reason is
 * not that any answer is wrong. On the real 112-scene script a 29-scene span
 * accumulated 18 "garments" — `shirt`, `casual shirt`, `collared shirt with
 * blazer`, `smart casual shirt` — because the model sees one scene at a time
 * and names whatever that scene mentions. Every answer was a defensible
 * partial view of ONE outfit. Union-ing partial views of one thing produces a
 * wardrobe, not an outfit, and the cost estimate that follows is wrong by the
 * number of views.
 *
 * So the unit is the SPAN. The span is derived deterministically — character
 * from the parser's roster, boundaries from explicit evidence, no model input
 * at all — and then the model is asked once: this person, these scenes, what
 * is the single outfit?
 *
 * ── AND THE MODEL NEVER NAMES THE CHARACTER ──
 *
 * The span already knows who it is. Asking cost us thirteen invented people on
 * the first run: full names where the cue is a first name, descriptions, and
 * placeholders like "(NOT PROVIDED)". A field the model cannot fill wrongly is
 * better than a field we have to reconcile.
 *
 * ── NO PRICES, SAME AS EVERYWHERE ──
 *
 * The model identifies and judges; code multiplies by the production's rates.
 * `currency_leak` rejects money in any field of this response too.
 */

import { GARMENT_COMPLEXITY, GARMENT_SOURCING } from './schema.js';
import { charsForTokens, estimateRequestTokens, REQUEST_FRAME_TOKENS } from './service-limits.js';

/**
 * WHERE A GARMENT SITS IN AN OUTFIT. Closed, and `unspecified` is a member.
 *
 * A closed set cannot invent outside itself. `unspecified` is included so the
 * model has somewhere honest to go — without it, a required enum forces a
 * guess, which is what a required free-text field already did once.
 */
export const GARMENT_LAYERS = [
  'base', 'mid', 'outer', 'accessory', 'footwear', 'headwear', 'unspecified',
] as const;
export type GarmentLayer = (typeof GARMENT_LAYERS)[number];

/**
 * How many items one outfit can plausibly have.
 *
 * A costume is ONE LOOK. Head to foot with accessories, a heavily specified
 * military dress runs to about eight named pieces — tunic, trousers, boots,
 * belt, cap, gloves, insignia, greatcoat. Ten is generous.
 *
 * ── WHAT IT ACTUALLY DOES, MEASURED ──
 *
 * It is not a validator gate. `outfit_too_many_items` has fired ZERO times in
 * 455 stored draws. The number appears in the PROMPT and in the schema
 * description, and the model complies — so the cap works by instruction and
 * never by refusal.
 *
 * It does bind. Raising it to 40 — two tokens changed, `10` and `ten`, nothing
 * else — put 8 of 100 draws above ten, one of them at eighteen. So roughly 8%
 * of draws want past it and stop because they were told to.
 *
 * ── THE STATED RATIONALE IS SUPERSEDED ──
 *
 * The reasoning below was about DUPLICATION: past ten the model is listing
 * several outfits or naming one garment twice. That failure now has its own
 * detector, `outfit_duplicate_item`, which fires on the string rather than on
 * the count. Lifting the cap barely moved it — 6 duplicate violations against
 * 7 across the same 20 costumes.
 *
 * ── REMOVAL WAS TESTED AND REJECTED ON THE EVIDENCE ──
 *
 * 20 costumes spanning every aggregate-size band, 100 draws per arm, the same
 * span text in both (verified by the provider's own tokeniser: input drift
 * 1.000x on all 20, so the arms differ by the number and by nothing else).
 *
 *                            capped    uncapped(40)
 *     support 1               45.3%          48.1%
 *     mean draw size           6.14           6.63
 *     max draw size              10             18
 *     duplicate violations        6              7
 *     distinct garments         256            235
 *
 * Support did not concentrate, which was the reason for running it: the flat
 * support distribution is not an artifact of the cap. Duplication did not rise.
 * And the union across draws got SMALLER — longer answers naming fewer distinct
 * garments, because the extra entries are re-listings rather than new pieces.
 *
 * That last number is the case for keeping it. The cap was never suppressing
 * garments; the thing it suppresses is re-listing, which is what it should do.
 *
 * DO NOT RE-RUN THIS ARGUMENT FROM THE COMMENT ALONE. The measurement is
 * cheap — about $0.014 for the uncapped arm at `low` — and it is the only
 * thing here that is evidence.
 */
export const MAX_OUTFIT_ITEMS = 10;

/**
 * THE LOOK SCHEMA. ONE COPY, HERE, BESIDE THE PROMPT THAT DESCRIBES IT.
 *
 * ── WHY IT MOVED ──
 *
 * There were TWO. A Zod `lookSchema` lived here and was used by nothing; the
 * schema the model actually saw was a hand-written JSON one inside
 * `apps/api/src/budget/looks.ts`. They drifted the moment anybody edited the
 * wrong one — which happened immediately: `item`/`worn`/`alternatives` was
 * added to the Zod copy, the prompt was updated to ask for the new fields, and
 * the run returned NONE of them, because the schema the provider enforced still
 * had `required: ['item','complexity','sourcing']` and
 * `additionalProperties: false`. The model was structurally forbidden from
 * obeying an instruction it had been given, and $0.0574 bought nothing.
 *
 * A schema and the prompt that describes it must be readable in one place or
 * they will disagree, and the disagreement is invisible: valid output, wrong
 * shape, no error anywhere.
 *
 * ── AND WHY JSON RATHER THAN ZOD ──
 *
 * Same reason as `schema.ts`: this is what the providers enforce. OpenAI strict
 * mode needs every property in `required` and `additionalProperties: false`,
 * and a Zod schema would need converting to this anyway — a conversion is a
 * second representation with extra steps.
 */
export const LOOK_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'notes', 'confidence'],
  properties: {
    items: {
      type: 'array',
      description: `The pieces of this ONE outfit. At most ${MAX_OUTFIT_ITEMS}. Never a price.`,
      items: {
        type: 'object',
        additionalProperties: false,
        // STRICT MODE MEANS EVERY PROPERTY IS REQUIRED, including the two that
        // are usually empty. `worn` and `alternatives` are "" and [] when the
        // script says nothing — absent is not available to us here.
        required: ['item', 'layer', 'worn', 'alternatives', 'complexity', 'sourcing'],
        properties: {
          item: {
            type: 'string',
            description: 'ONE garment, few words. No position, no alternatives, '
              + 'no parenthetical — those have their own fields.',
          },
          /**
           * WHERE IN THE OUTFIT — A CLOSED VOCABULARY, NOT FREE TEXT.
           *
           * This recovers the half of `worn` that was real. "Beneath the
           * coverall" is layer information; "around the waist" for a belt is
           * anatomy. Free text conflated the two, and tightening the prompt to
           * suppress the anatomy suppressed the layering with it — 82% down to
           * 8%, and the 8% still mixed.
           *
           * A CLOSED SET CANNOT INVENT OUTSIDE ITSELF, which is the shape that
           * has worked every time here: mood tags, complexity tiers, sourcing.
           * The model can be wrong about which layer; it cannot manufacture a
           * new one, and it cannot smuggle anatomy in.
           *
           * `unspecified` IS IN THE SET on purpose. Without an honest way out,
           * a required enum forces a guess — the same pressure that made a
           * required string produce "around the waist". Same reason
           * `mood_declined` exists.
           *
           * Three jobs: the editor gets a unit, image composition gets an
           * order, and layered-outfit handling becomes structure rather than a
           * validator rule.
           */
          layer: {
            type: 'string',
            enum: GARMENT_LAYERS as unknown as string[],
            description: 'Where this sits in the outfit. '
              + 'base: next to the skin — vest, t-shirt worn under something. '
              + 'mid: over a base and under an outer — shirt, sweater, cardigan. '
              + 'outer: the outermost body garment — coat, jacket, coveralls. '
              + 'accessory: worn with the outfit but not a body layer — belt, watch, '
              + 'tie, bag, gloves, jewellery. '
              + 'footwear: anything on the feet. '
              + 'headwear: anything on the head. '
              + 'unspecified: THE HONEST ANSWER when the scenes do not place it. '
              + 'A lone shirt with nothing over it is `mid` only if the script layers '
              + 'it; otherwise `unspecified`. Never guess to fill this in.',
          },
          /*
           * BOTH OF THESE ARE ALMOST ALWAYS EMPTY, AND THE FIRST ATTEMPT
           * PROVED THE MODEL WILL NOT LEAVE THEM SO.
           *
           * Strict mode has no "absent": every property is required, so the
           * model must emit SOMETHING, and a plausible value beats an empty
           * one every time. Measured on the first run: 82% of garments came
           * back with `worn` and 36% with `alternatives` — and the content was
           * anatomy ("around the waist" for a belt, "on the feet" for boots)
           * and invented substitutes ("dress shoes", "sneakers" for work
           * boots). One returned the literal string "none" as an alternative.
           *
           * This is §9 arriving in a text field: adding a slot invites a
           * commitment. The counter is to make the empty answer the CHEAP one —
           * say what does not count, by example, and say it is normal to be
           * empty.
           */
          worn: {
            type: 'string',
            description: 'LAYERING the script states, and nothing else: "beneath the '
              + 'coverall", "over the shirt", "on the left breast pocket". '
              + 'NOT anatomy — "on the feet", "around the waist", "on the torso" are '
              + 'WRONG, they describe what a garment is, not what the script said. '
              + 'MOST GARMENTS HAVE NONE. "" is the normal answer.',
          },
          alternatives: {
            type: 'array',
            items: { type: 'string' },
            description: 'ONLY when the script itself offers a choice with the word '
              + '"or": ["flats"] for "ankle boots or flats". NOT substitutes you '
              + 'consider plausible, NOT the string "none", NOT a related garment. '
              + 'MOST GARMENTS HAVE NONE. [] is the normal answer.',
          },
          complexity: {
            type: 'string',
            enum: ['simple', 'standard', 'complex', 'specialist'],
            description: 'simple: everyday clothing, off the shelf. standard: needs '
              + 'fitting, ageing or alteration. complex: period, uniform, or built to '
              + 'a design. specialist: stunt, effects, or a hero piece needing duplicates.',
          },
          /*
           * DESCRIBED HERE BECAUSE IT WAS DESCRIBED NOWHERE.
           *
           * The prompt-versus-schema guard found this on its first run: a
           * REQUIRED enum the prompt never mentions and the schema never
           * explained. The enum values constrain the answer, which is why it
           * never produced obvious nonsense — and the model still had to pick
           * between three with no statement of what they mean.
           */
          sourcing: {
            type: 'string',
            enum: ['rent', 'make', 'either'],
            description: 'How this garment would be obtained IF THE SCRIPT SETTLES IT. '
              + 'rent: a stock piece a costume house would hold. make: built for this '
              + 'production, because the script asks for something specific. '
              + 'either: THE NORMAL ANSWER — the script does not settle it, and a '
              + 'supervisor decides on budget and availability.',
          },
        },
      },
    },
    notes: { type: 'string', description: 'One sentence for a designer. "" when nothing to add.' },
    confidence: { type: 'number', description: '0 to 1.' },
  },
};

/** The shape a look comes back in. Mirrors LOOK_JSON_SCHEMA above. */
export interface WireLook {
  items: {
    item: string; layer: string; worn: string; alternatives: string[];
    complexity: string; sourcing: string;
  }[];
  notes: string;
  confidence: number;
}

/**
   * BUMPED because `sourcing` gained a description, and the schema is sent to
   * the model — a change to it changes what the model reads, exactly as a
   * change to the prompt does. Stored look-v3 rows predate it; the next
   * extraction picks it up.
   */
export const LOOK_PROMPT_VERSION = 'look-v5';

/**
 * The system prompt for a look.
 *
 * NO WORKED EXAMPLES, for the reason recorded in §9: v4b shipped five and the
 * model copied the character names into its answers. The tiers are defined,
 * not illustrated.
 */
export const LOOK_SYSTEM_PROMPT = `You are a costume supervisor reading a film script.

You are given ONE character and the scenes in which they wear ONE outfit. The
scene range has already been decided; you are not being asked when they change.

Describe that single outfit, itemised.

RULES

1. ONE OUTFIT. The scenes are a continuity span — the same clothes throughout.
   Different scenes will mention different parts of it. Combine them into one
   list of distinct garments; do not list "shirt" and "casual shirt" as two
   items, and do not produce a wardrobe.

2. AT MOST ${MAX_OUTFIT_ITEMS} ITEMS. An outfit is head to foot with
   accessories. If you find yourself past ten you are describing more than one
   look, or repeating one garment in different words.

3. ONE GARMENT PER ENTRY. "Casual unbuttoned shirt over t-shirt" is two
   garments and must be two lines: the shirt, and the t-shirt. Layered pieces
   are worn separately, made separately and costed separately. Never join two
   items with "over", "with", "under" or "and".

3a. EVERY GARMENT GETS A \`layer\`, from a fixed list: base, mid, outer,
   accessory, footwear, headwear, unspecified. \`unspecified\` is the honest
   answer when the scenes do not place the garment — use it rather than
   guessing. A shirt is \`mid\` only if the script puts something over it.

3b. \`item\` IS THE GARMENT ALONE. Put where it sits in \`worn\` and put a
   script-offered choice in \`alternatives\`. "T-shirt beneath the coverall"
   is item "t-shirt", worn "beneath the coverall". "Ankle boots or flats" is
   item "ankle boots", alternatives ["flats"]. "Name badge plate (on shirt
   pocket)" is item "name badge plate", worn "on the shirt pocket".

   BOTH EXTRA FIELDS ARE USUALLY EMPTY, and that is the correct answer.

   \`worn\` is LAYERING the script states. It is not anatomy: a belt is worn
   around the waist and a boot on the foot, and saying so adds nothing the
   word "belt" did not. If the script does not place the garment relative to
   ANOTHER garment, \`worn\` is "".

   \`alternatives\` is only for a choice the script itself offers, usually with
   the word "or". A substitute you think plausible is not an alternative. The
   string "none" is not an alternative. If the script names one garment,
   \`alternatives\` is [].

3c. AN ALTERNATIVE IS THE SAME SLOT, NOT ANOTHER GARMENT. Boots or flats are
   one pair of shoes the production will choose between. A shirt and a jacket
   are two garments. If both would be worn at once, they are separate entries.

4. GARMENTS ONLY. A cigar, a coffee cup, a briefcase and a newspaper are props,
   not costume. Do not list them.

5. WHAT THE SCRIPT SAYS. Where it says nothing about a garment, do not invent
   one — return fewer items and a lower confidence. An empty list is a valid
   answer for a character the script never dresses.

6. COMPLEXITY IS A JUDGEMENT, NOT A PRICE.
     simple      everyday clothing, off the shelf
     standard    needs fitting, ageing or alteration
     complex     period, uniform, or built to a design
     specialist  stunt, effects, or a hero piece needing duplicates

7. NEVER RETURN A PRICE. No currency symbol, no amount, no "approximately X",
   in any field. You do not know what this production pays for anything and a
   figure you supply cannot be checked. Costing is arithmetic done elsewhere
   from rates the production enters itself.

Return JSON matching the schema you were given.`;

/**
 * How much of each scene to send.
 *
 * A span can cover thirty scenes; sending them whole would make one call larger
 * than the entire per-scene run it replaces. The cap is applied per scene and
 * the number of characters dropped is REPORTED by the caller rather than
 * silently swallowed — a truncation nobody is told about is the same defect as
 * a silently truncated preview.
 */
/*
 * Raised from 1200 on 2026-08-17. At 1200 the cap dropped 39,316 characters
 * across the run — about a third of the evidence — and the whole cost of
 * keeping it was $0.001. Reasoning from less material to save a tenth of a cent
 * is the wrong trade on a feature whose output is a budget.
 */
export const LOOK_SCENE_CHAR_CAP = 3000;

export interface LookInput {
  /** The parser's cue. Given for context, never asked for back. */
  character: string;
  scenes: { slug: string; body: string }[];
}

export function renderLook(input: LookInput, sceneCharCap: number = LOOK_SCENE_CHAR_CAP): { text: string; truncatedChars: number } {
  let truncated = 0;
  const cap = Math.max(0, Math.min(LOOK_SCENE_CHAR_CAP, sceneCharCap));
  const parts = input.scenes.map((s) => {
    const body = s.body.length > cap
      ? (truncated += s.body.length - cap, `${s.body.slice(0, cap)}\n[…]`)
      : s.body;
    return `${s.slug}\n${body}`;
  });
  return {
    text: `CHARACTER: ${input.character}\nSCENES: ${input.scenes.length}\n\n${parts.join('\n\n---\n\n')}`,
    truncatedChars: truncated,
  };
}

/** A look's output reserve: one outfit is small, and the same for a 3-scene span as a 30-scene one. */
export const LOOK_OUTPUT_TOKENS = 700;

/**
 * THE SPAN, SIZED TO A REQUEST BUDGET (a free plan: service-limits.ts).
 *
 * The span's scenes share what the budget leaves after the prompt, the schema
 * and the output: each scene is cut to the same, smaller cap, so a 30-scene
 * span is read across all thirty rather than as its first few in full. What
 * is cut is counted in `truncatedChars`, which every look already stores and
 * reports — the same counter the 3,000-character cap has always fed.
 */
export function renderLookWithin(input: LookInput, budget: number | null): { text: string; truncatedChars: number; sceneCharCap: number } {
  if (budget === null) return { ...renderLook(input), sceneCharCap: LOOK_SCENE_CHAR_CAP };
  const room = budget - LOOK_OUTPUT_TOKENS - REQUEST_FRAME_TOKENS
    - estimateRequestTokens(LOOK_SYSTEM_PROMPT, JSON.stringify(LOOK_JSON_SCHEMA));
  const n = Math.max(1, input.scenes.length);
  let cap = Math.min(LOOK_SCENE_CHAR_CAP, Math.floor(charsForTokens(room) / n));
  for (;;) {
    const rendered = renderLook(input, cap);
    const used = estimateRequestTokens(rendered.text);
    if (used <= room || cap === 0) return { ...rendered, sceneCharCap: cap };
    cap = Math.max(0, Math.min(cap - 1, Math.floor((cap * room) / used)));
  }
}

/**
 * IS THIS ITEM A GARMENT, OR A GARMENT THE MODEL IS NOT SURE ABOUT?
 *
 * ── WHY IT MATTERS ──
 *
 * `jacket or outer layer (if worn for scenes outside)` is not something a
 * production buys. Costing it identically to a garment the script names is the
 * same error as costing an undescribed costume at zero, pointed the other way:
 * one turns an unknown into a free thing, this one turns an unknown into a
 * committed thing. Both put a number on a screen that nothing supports.
 *
 * On the 112-scene script, 11 of 215 entries were conditional in this sense —
 * about ₹51,300 before buffer, on a total of ₹9,94,175.
 *
 * ── WHAT COUNTS, AND WHAT DELIBERATELY DOES NOT ──
 *
 * CONDITIONAL: the model attaches a condition to the garment's EXISTENCE.
 * `if worn`, `if specified`, `otherwise omit`, `optional`. The production may
 * buy it or may not, and which is not yet known.
 *
 * NOT conditional: an ALTERNATIVE. `watch or bracelet as accessory` is one
 * garment whose identity is unsettled, not a garment whose existence is. It is
 * costed once, because one thing gets bought. Folding these in would move 49
 * entries instead of 11 and would say something false about most of them.
 *
 * Nor is a parenthetical DESCRIPTION conditional: `dress shirt (light color)`
 * is a garment with a note attached.
 */
const CONTINGENT =
  /\b(?:if\s+(?:worn|specified|appears?|mentioned|any|it|they|the|in|for|needed|required)|otherwise\s+omit|optional|as\s+needed)\b/i;

/**
 * True when the model made this garment's existence conditional.
 *
 * Deterministic and cheap on purpose: the same rule has to run at costing time
 * and in any report, and two spellings of it would drift the way two budget
 * assemblers would.
 */
export function isContingent(item: string): boolean {
  return CONTINGENT.test(item);
}

/**
 * WHEN ARE TWO ITEM STRINGS THE SAME GARMENT? TWO ANSWERS, ON PURPOSE.
 *
 * This was one function serving both callers, on the reasoning that a single
 * notion of "same garment" is better than two that could drift. That reasoning
 * was wrong, and measurement is what showed it: the two callers are asking
 * different questions with OPPOSITE ERROR TOLERANCES.
 *
 *   the VALIDATOR   "did one answer name a garment twice?" A false positive
 *                   REFUSES a paid-for answer. It must be reluctant to merge.
 *   the AGGREGATOR  "did two draws name the same garment?" A false negative
 *                   invents disagreement that is not there and drops a real
 *                   garment out of the committed total. It must be willing.
 *
 * One function cannot be both reluctant and willing. Held together, the strict
 * rule won and the aggregator inherited it: on the real script 65% of distinct
 * garments read as named-once-in-five, because `garmentKey` takes the LAST WORD
 * and the model writes descriptive phrases —
 *
 *     "Trousers in a neutral tone (slacks)"      -> tone
 *     "Jacket or blazer in a dark, classic cut"  -> cut
 *     "Watch or minimal jewelry"                 -> jewelry
 *
 * — so the support count was partly measuring whether two draws ended their
 * sentence the same way. See docs/parser-design.md §9.
 */

/**
 * THE DUPLICATE KEY. Unchanged, and deliberately so.
 *
 * Last content word, parentheticals stripped. Strict: it merges only strings
 * that end the same way, so it rarely calls two different garments one. That is
 * the right bias HERE, because saying "you listed that twice" about an answer
 * that did not is how a validator ends up switched off — and this one refuses
 * work somebody has already paid for.
 *
 * NOT FOR COUNTING SUPPORT. Use `aggregationKey`. If you find yourself loosening
 * this function to fix an aggregation problem, that is the merge this comment
 * exists to prevent: it will start refusing good answers, and the two failures
 * are a screen apart and will not be connected.
 *
 * Parentheticals go first because they carry adjectives, not garments — taking
 * the last word outright once reduced `pocket square (subtle color)` and `dress
 * shirt (light color)` both to `color)` and the validator refused a paid-for
 * answer that was fine.
 *
 * Returns '' when there is no word left to key on. A caller must skip those
 * rather than group them together.
 */
export function garmentKey(item: string): string {
  const bare = item.trim().toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z\s'-]/g, ' ');
  return bare.split(/\s+/)
    .filter((w) => w !== '' && !['a', 'an', 'the', 'or', 'and', 'with'].includes(w))
    .pop() ?? '';
}

/**
 * Garment nouns, longest first so a compound wins over its own suffix.
 *
 * `sweatshirt` must not key as `shirt` and `undershirt` must not either — they
 * are different garments a production buys separately. Ordering by length makes
 * that automatic rather than a list of special cases.
 */
const GARMENT_NOUNS = [
  'sweatshirt', 'undershirt', 'nightgown', 'turtleneck', 'waistcoat', 'overcoat',
  'stockings', 'cufflinks', 'jumpsuit', 'raincoat', 'trousers', 'slippers', 'cardigan',
  'pullover', 'sneakers', 'trainers', 'necklace', 'bracelet', 'earrings', 'headscarf',
  'sleepwear', 'footwear', 'overalls', 'leggings', 'sandals', 'blouse', 'blazer',
  'jacket', 'sweater', 'hoodie', 'anorak', 'jersey', 'shorts', 'slacks', 'kameez',
  'salwar', 'apron', 'tunic', 'parka', 'poncho', 'shawl', 'gloves', 'scarf', 'boots',
  'shoes', 'socks', 'jeans', 'shirt', 'dress', 'skirt', 'pants', 'tshirt', 'watch',
  'badge', 'kurta', 'dhoti', 'saree', 'lungi', 'gown', 'robe', 'suit', 'vest', 'coat',
  'belt', 'sari', 'hat', 'cap', 'tie', 'bag', 'tee',
  /*
   * ── ADDED FROM THE DATA, because a missing noun inverts a disjunction ──
   *
   * `aggregationKey` takes the first alternative's garment noun and only falls
   * back when it finds none. A garment the list does not know is therefore not
   * a head, so `tights or leggings` skipped `tights` and keyed as `leggings` —
   * the second alternative winning, which is the exact bug the fallback fix
   * addressed from the other side.
   *
   * NOUNS, NOT SYNONYMS. Nothing here folds two garments together, so the
   * list's own rule — synonyms only, never hyponyms — is untouched. These are
   * simply words for garments a production buys, taken from entries in the
   * current corpus.
   */
  'neckwear', 'bandana', 'handbag', 'necktie', 'tights', 'purse', 'clutch', 'wig',
].sort((a, b) => b.length - a.length);

/**
 * Words for one garment, folded to one.
 *
 * SYNONYMS ONLY — different words for the same purchase. Not hyponyms: a blazer
 * is a kind of jacket and a boot is a kind of shoe, and a production buys those
 * separately, so folding them would merge two real garments into one and
 * UNDERSTATE the wardrobe. Getting this list wrong in that direction is the
 * expensive mistake; leaving a pair unfolded only costs a little agreement.
 */
const SYNONYM: Record<string, string> = {
  slacks: 'trousers', pants: 'trousers',
  footwear: 'shoes',
  tee: 'tshirt',
  pullover: 'sweater',
  trainers: 'sneakers',
  vest: 'waistcoat',
  sleepwear: 'pyjamas',
  /*
   * ── FOUND BY THE BOUNDARY FIX, not by review ──
   *
   * `necktie` used to key as `tie` for the WRONG reason: substring matching
   * saw `tie` inside it. Tightening to word boundaries un-folded them, and the
   * orphan check caught two stored choices stranded by exactly that.
   *
   * They are genuine synonyms — one purchase — so the fold is restored here,
   * where it is a stated decision rather than an accident of string matching.
   */
  necktie: 'tie',
};

/**
 * THE AGGREGATION KEY. Willing to merge, because a missed merge invents
 * disagreement and drops a real garment out of the committed total.
 *
 * Three steps, each answering one of the ways the model varies its wording:
 *
 * 1. TAKE THE FIRST ALTERNATIVE. `jacket or blazer` is one garment named
 *    loosely, and the alternatives are offered best-first. Keying on whichever
 *    term the model happened to put second is arbitrary — the same outfit came
 *    back as `blazer` on one draw and `coat` on the next.
 * 2. TAKE THE LAST GARMENT NOUN IN IT, longest-match first so `necktie` and
 *    `tie` land together while `sweatshirt` and `shirt` do not.
 *
 *    LAST, not first, because an English noun phrase heads on its final noun:
 *    `suit jacket` is a jacket, `dress slacks` are slacks, `wool overcoat` is
 *    an overcoat. Keying on the first match returns the MODIFIER — the first
 *    draft of this function did exactly that and split `suit jacket` from
 *    `jacket`, which is the bug it was written to fix arriving from the other
 *    side. Three tests caught it.
 *
 *    Note this is not "the last WORD", which is what `garmentKey` does and what
 *    produced `tone` and `cut`. Non-garment words are skipped entirely.
 * 3. FOLD SYNONYMS. `slacks`, `pants` and `trousers` are one purchase.
 *
 * Falls back to `garmentKey` when no garment noun is found, so an item this
 * vocabulary does not know still gets counted rather than silently dropped —
 * it just gets counted strictly, which is the old behaviour and not a
 * regression.
 */
/**
 * WHAT AN ENTRY ACTUALLY SAYS, once the metadata is taken out of its name.
 *
 * ── WHY THIS EXISTS, AND WHY UPSTREAM ──
 *
 * The whole-costume plate is the first surface that renders the extraction
 * LITERALLY — one object per entry — and it made two things visible that four
 * tables had shown without anyone noticing:
 *
 *   22 of 1059 entries are the extraction saying NOTHING, stored as if it said
 *      something: `none`, `unspecified`, `n/a`, `scarf (none)`. The renderer
 *      drew "N/A" as text and an empty-set glyph, faithfully.
 *   80 of 1059 carry a parenthetical: `(optional)`, `(on head or face)`,
 *      `(prop, not worn)`. That is metadata inside a name.
 *
 * Fixed here rather than in a display filter. A filter leaves the bad rows in
 * the store, and the next surface renders them again — which is precisely why
 * a plate found this and the tables did not.
 *
 * ── WHERE THE PARENTHETICAL GOES ──
 *
 * `(optional)` is DROPPED, because `isContingent` already reads it and sets
 * the flag. Keeping the text as well would store one fact in two places, and
 * the two would eventually disagree.
 *
 * Everything else becomes a `note`. The comment above CONTINGENT already says
 * what these are — "a garment with a note attached" — and a note has never had
 * a field to live in, so it lived in the name.
 *
 * NOTHING IS CLASSIFIED AND NOTHING IS DROPPED FOR BEING A PROP. `cigarette
 * (prop)` keeps its note and stays a garment entry; whether a prop belongs in
 * wardrobe at all is a breakdown-convention question with production-specific
 * boundary cases, and guessing at one of those is expensive and invisible.
 */
const EMPTY_ENTRY = /^(n\/?a|none|null|nil|unspecified|unknown|-+|—|\.)$/i;

export interface NormalisedItem {
  /** The garment name with metadata removed. Empty when the entry says nothing. */
  item: string;
  /** What was in the parentheses, minus anything a field already carries. */
  note: string | null;
  /** True when the entry is the extraction declining, not a garment. */
  empty: boolean;
}

export function normaliseItem(raw: string): NormalisedItem {
  const notes: string[] = [];
  /*
   * A PARENTHETICAL THAT IS ITSELF A DENIAL NEGATES THE WHOLE ENTRY.
   *
   * `scarf (none)` means there is no scarf. Stripping the parenthetical and
   * keeping the head noun turns it into `scarf` — asserting the garment the
   * extraction just said was absent. Inverting a meaning is worse than leaving
   * the entry untouched, and this is the only case here where the fix could
   * have made the data wrong rather than merely untidy.
   *
   * Found by checking the normaliser against the strings it would rewrite,
   * rather than against the ones it would drop.
   */
  let negated = false;
  const stripped = raw
    .replace(/\(([^)]*)\)/g, (_m, inner: string) => {
      const text = inner.trim();
      if (text === '') return ' ';
      /*
       * A parenthetical that is ONLY a contingency marker is dropped: the flag
       * already carries it. One that merely CONTAINS the word is kept, because
       * "(optional, if the scene runs cold)" says more than the flag does.
       */
      if (/^(optional|if worn|as needed|if needed)$/i.test(text)) return ' ';
      // A parenthetical that is itself empty carries no note either.
      if (EMPTY_ENTRY.test(text)) { negated = true; return ' '; }
      notes.push(text);
      return ' ';
    })
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '')
    .trim();

  /*
   * EMPTY IS DECIDED AFTER STRIPPING, which is the case a naive check misses:
   * `scarf (none)` is not the literal string `none`, and it is exactly as
   * empty. So is `(none)` on its own.
   */
  const empty = negated || stripped === '' || EMPTY_ENTRY.test(stripped);
  return {
    item: empty ? '' : stripped,
    note: notes.length === 0 ? null : notes.join('; '),
    empty,
  };
}

/**
 * WHAT AN ALTERNATION IS ACTUALLY ALTERNATING.
 *
 * ── TWO SHAPES THAT LOOK IDENTICAL ──
 *
 *     'purse or clutch'          two GARMENTS. Pick one; the first is right.
 *     'leather or denim jacket'  one JACKET whose material is undecided. The
 *                                first alternative is `leather`, which is not
 *                                a garment at all.
 *
 * Both are `A or B`. Telling them apart is the difference between a grid cell
 * headed "purse" and one headed "leather", and the second is not a thing that
 * can be drawn.
 *
 * The test is whether the HEAD names a garment. If it does, the alternation is
 * between garments. If it does not and something later does, the alternation
 * is over a modifier and the garment is shared.
 *
 * ── ONE IMPLEMENTATION, TWO CALLERS ──
 *
 * `aggregationKey` needs this to key an entry and `atomicEntry` needs it to
 * decide what a cell draws. They had it separately and disagreed: the key
 * resolved `leather or denim jacket` to `jacket` while the unit resolved it to
 * `leather`. Two spellings of one question is how they drift.
 */
export type AlternationKind = 'none' | 'garment' | 'attribute';

export interface Alternation {
  kind: AlternationKind;
  /** The alternatives exactly as written. Empty when there is no alternation. */
  parts: string[];
  /**
   * The garment this resolves to.
   *
   * For a garment alternation it is the first alternative — a default, not a
   * decision. For an attribute alternation it is the shared garment noun,
   * WITHOUT the undecided modifier, because "denim jacket" would assert a
   * material nobody chose.
   */
  head: string;
  /**
   * The modifiers still to be chosen between, on an attribute alternation.
   *
   * A fact worth keeping rather than discarding: it is a choice the designer
   * has not made, which is precisely what `chosen` is for.
   */
  undecided: string[];
}

/**
 * The first garment noun in a string, or null.
 *
 * ── WORD BOUNDARIES, NOT SUBSTRINGS ──
 *
 * This matched with `word.includes(noun)`, which fires wherever the letters
 * happen to appear: `rag` inside `fragrance`, `hose` inside `chose`, `tie`
 * inside `tied`. That is why short nouns could not simply be added to the
 * list — every one carried a false positive into unrelated words.
 *
 * A boundary match makes the list safe to grow, which is the actual fix. It is
 * ANCHORED rather than merely bounded: `word === noun` plus the two suffixes a
 * garment list legitimately needs — a plural and a possessive — so `jackets`
 * and `jacket's` still resolve while `jacketed` does not.
 */
function matchesNoun(word: string, noun: string): boolean {
  if (word === noun) return true;
  if (word === `${noun}s`) return true;
  if (word === `${noun}'s`) return true;
  /*
   * HYPHENATED COMPOUNDS. `includes` used to catch `shirt` inside `t-shirt`
   * for the wrong reason, and tightening to an exact match lost it — measured,
   * `graphic or plain t-shirt` stopped resolving to a garment at all and was
   * misread as an alternation between garments.
   *
   * So a hyphen is a boundary like a space: `t-shirt` matches `shirt`,
   * `half-jacket` matches `jacket`, and `fragrance` still matches nothing.
   */
  return word.split('-').some((part) => part === noun || part === `${noun}s`);
}

function nounIn(text: string): string | null {
  const bare = text.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z\s'-]/g, ' ');
  let found: string | null = null;
  for (const word of bare.split(/\s+/)) {
    if (word === '') continue;
    for (const noun of GARMENT_NOUNS) {
      if (!matchesNoun(word, noun)) continue;
      found = SYNONYM[noun] ?? noun;
      break;
    }
  }
  return found;
}

export function alternationOf(
  item: string,
  options: {
    /**
     * WHETHER A WORD IS AN ATTRIBUTE, supplied by the caller.
     *
     * The garment-noun test is a PROXY for "the head is a modifier", and it
     * fails when the head is a garment the list does not know: measured,
     * `fedora or cap`, `rag or bandana` and `hose or tights` were all read as
     * attribute alternations because their first word was unrecognised.
     *
     * The real question is whether the head names an ATTRIBUTE, and the
     * vocabulary that answers it lives in the API — `packages/llm` cannot
     * import it and should not. So the caller passes a predicate; without one
     * the noun proxy still applies, which is today's behaviour rather than a
     * silent change.
     */
    isAttributeWord?: (word: string) => boolean;
  } = {},
): Alternation {
  const parts = item
    .split(/\s+or\s+|\s*\/\s*/i)
    .map((p) => p.trim())
    .filter((p) => p !== '');
  if (parts.length < 2) {
    return { kind: 'none', parts: [], head: item.trim(), undecided: [] };
  }
  const head = parts[0] ?? item;
  if (nounIn(head) !== null) {
    // The head names a garment, so the alternation is between garments.
    return { kind: 'garment', parts, head, undecided: [] };
  }
  const shared = nounIn(item);
  /*
   * WITH A VOCABULARY, the head decides. An alternation is over an ATTRIBUTE
   * only when the head actually names one — `leather or denim jacket` yes,
   * `fedora or cap` no, however unfamiliar `fedora` is.
   */
  if (options.isAttributeWord !== undefined) {
    const headWords = head.toLowerCase().replace(/[^a-z\s'-]/g, ' ').split(/\s+/);
    const headIsAttribute = headWords.some(
      (w) => w !== '' && (options.isAttributeWord?.(w) ?? false),
    );
    if (!headIsAttribute) return { kind: 'garment', parts, head, undecided: [] };
  }
  if (shared === null) {
    /*
     * Nothing in the entry is a known garment. Still a garment alternation —
     * "purse or clutch" before those words were in the list — so the first
     * alternative governs, which is the rule that does not invert.
     */
    return { kind: 'garment', parts, head, undecided: [] };
  }
  /*
   * The head is a modifier and the garment is shared. The undecided values are
   * every part that is not the garment itself.
   */
  const undecided = parts
    .map((p) => p.replace(new RegExp(`\\b${shared}\\b`, 'i'), '').trim())
    .filter((p) => p !== '');
  return { kind: 'attribute', parts, head: shared, undecided };
}

export function aggregationKey(item: string): string {
  const bare = item.trim().toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z\s'-]/g, ' ');
  // The first alternative only. "or" and "/" both introduce one.
  const head = bare.split(/\s+or\s+|\//)[0] ?? bare;
  let found: string | null = null;
  for (const word of head.split(/\s+/)) {
    if (word === '') continue;
    for (const noun of GARMENT_NOUNS) {
      // BOUNDARY, not substring — `tie` must not fire inside `tied`.
      if (!matchesNoun(word, noun)) continue;
      // Keep going rather than returning: the LAST garment noun is the head.
      found = SYNONYM[noun] ?? noun;
      break;
    }
  }
  /*
   * ── A DISJUNCTION OVER A MODIFIER SHARES ITS GARMENT ──
   *
   * "leather or denim jacket" alternates the MATERIAL, not the garment: there
   * is one jacket. The head is "leather", which holds no garment noun, so a
   * head-only rule keys it as `leather` — worse than the bug it replaced,
   * which happened to land on `jacket` for the wrong reason.
   *
   * So when the head names no garment, look for one anywhere in the entry
   * before falling back. That distinguishes the two shapes without
   * reintroducing the inversion:
   *
   *     'leather or denim jacket'  head has none, entry has 'jacket'  -> jacket
   *     'purse or clutch'          neither is a known noun            -> purse
   */
  if (found === null) found = nounIn(item);

  /*
   * ── THE FALLBACK TAKES THE HEAD, NOT THE WHOLE ENTRY ──
   *
   * This was `garmentKey(item)`, which throws away the first-alternative rule
   * the four lines above just applied. `garmentKey` takes the LAST word of
   * whatever it is given, so for an entry whose first alternative holds no
   * known garment noun the key came from the SECOND alternative:
   *
   *     'purse or clutch'  ->  clutch      (should be purse)
   *     'purse'            ->  purse
   *
   * Two spellings of the same bag keyed apart, and the aggregate under-counted
   * support by exactly the entries the disjunction rule was written for.
   * Passing `head` makes the fallback obey the same rule as the path above it.
   */
  return found ?? garmentKey(head);
}

