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
import { z } from 'zod';

import { GARMENT_COMPLEXITY, GARMENT_SOURCING } from './schema.js';

/**
 * How many items one outfit can plausibly have.
 *
 * A costume is ONE LOOK. Head to foot with accessories, a heavily specified
 * military dress runs to about eight named pieces — tunic, trousers, boots,
 * belt, cap, gloves, insignia, greatcoat. Ten is generous.
 *
 * Above that the model is not itemising an outfit, it is either listing several
 * outfits or naming the same garment repeatedly, and both produce a cost
 * inflated by exactly the amount of the duplication. The 18-item span that
 * produced this constant would have been ~18x the true figure for that
 * character on a panel nobody could audit.
 */
export const MAX_OUTFIT_ITEMS = 10;

export const outfitItemSchema = z.object({
  item: z
    .string()
    .describe(
      'ONE garment, in as few words as possible: "wool overcoat", "state trooper '
        + 'uniform". Never two joined by over/with/under/and — a shirt worn over a '
        + 't-shirt is two entries, because they are made and costed separately.',
    ),
  complexity: z
    .enum(GARMENT_COMPLEXITY)
    .describe(
      'simple: everyday clothing, off the shelf. standard: needs fitting or ageing. '
        + 'complex: period, uniform, or built to a design. specialist: stunt, effects, '
        + 'or a hero piece needing duplicates.',
    ),
  sourcing: z
    .enum(GARMENT_SOURCING)
    .describe('rent | make | either. Say "either" when the script does not settle it.'),
});

export const lookSchema = z.object({
  items: z
    .array(outfitItemSchema)
    .describe(
      `The pieces of this ONE outfit, head to foot. At most ${MAX_OUTFIT_ITEMS}. `
        + 'Do not list the same garment twice under different words, and do not '
        + 'list a second outfit — if the character changes, that is a different '
        + 'costume and you are not being asked about it.',
    ),
  /** Free text for the designer. Not costed, not parsed. */
  notes: z
    .string()
    .describe('One sentence a costume designer would want. "" when there is nothing to add.'),
  confidence: z
    .number()
    .describe('0 to 1. How much the scenes actually say about what this person wears.'),
});

export type WireLook = z.infer<typeof lookSchema>;

export const LOOK_PROMPT_VERSION = 'look-v1';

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

export function renderLook(input: LookInput): { text: string; truncatedChars: number } {
  let truncated = 0;
  const parts = input.scenes.map((s) => {
    const body = s.body.length > LOOK_SCENE_CHAR_CAP
      ? (truncated += s.body.length - LOOK_SCENE_CHAR_CAP, `${s.body.slice(0, LOOK_SCENE_CHAR_CAP)}\n[…]`)
      : s.body;
    return `${s.slug}\n${body}`;
  });
  return {
    text: `CHARACTER: ${input.character}\nSCENES: ${input.scenes.length}\n\n${parts.join('\n\n---\n\n')}`,
    truncatedChars: truncated,
  };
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
 * WHEN ARE TWO ITEM STRINGS THE SAME GARMENT?
 *
 * One rule, used in two places that must not disagree:
 *
 *   the VALIDATOR   refuses a look naming one garment twice — `shirt` and
 *                   `casual shirt` in the same answer
 *   the AGGREGATOR  counts how many draws named a garment, so `dress shirt`
 *                   in draw 1 and `light-colored dress shirt` in draw 4 have
 *                   to land on the same tally
 *
 * A second spelling of "same garment" would make the support count disagree
 * with the duplicate check — a garment could be counted twice by one and once
 * by the other, and the number on screen would be neither.
 *
 * THE HEAD NOUN, after stripping parentheticals. Coarse on purpose: `dress
 * shirt` and `sport shirt` both reduce to `shirt`, which is right for both
 * callers. Within one answer they are the same garment described twice; across
 * answers they are the same slot in the outfit, described differently.
 *
 * Parentheticals go first because they carry adjectives, not garments — taking
 * the last word outright once reduced `pocket square (subtle color)` and `dress
 * shirt (light color)` both to `color)` and the validator refused a paid-for
 * answer that was fine.
 *
 * Returns '' when there is no word left to key on. A caller must skip those
 * rather than group them together.
 *
 * ── MEASURED DEFECT, UNFIXED: THE LAST WORD IS OFTEN NOT THE GARMENT ──
 *
 * Right for `wool overcoat`. Wrong for every descriptive phrase the model
 * writes, and it writes a lot of them:
 *
 *     "Trousers in a neutral tone (slacks)"     -> tone
 *     "Jacket or blazer in a dark, classic cut" -> cut
 *     "Watch or minimal jewelry"                -> jewelry
 *
 * On the real script this splits one garment into two tallies and inflates the
 * "named once" share from about 51% to 65%. Re-aggregating the stored draws
 * under a first-vocabulary-word key merged 105 of 517 distinct garments and
 * moved median agreement 0.38 -> 0.45. See docs/parser-design.md §9.
 *
 * NOT CHANGED YET, deliberately: `checkLook`'s duplicate rule uses this same
 * function, and a looser key there refuses more answers. The two callers want
 * the same NOTION of sameness but tolerate errors in opposite directions, and
 * that is a decision to take on purpose rather than as a side effect of fixing
 * the aggregator. Whoever changes it must re-run both measurements.
 */
export function garmentKey(item: string): string {
  const bare = item.trim().toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z\s'-]/g, ' ');
  return bare.split(/\s+/)
    .filter((w) => w !== '' && !['a', 'an', 'the', 'or', 'and', 'with'].includes(w))
    .pop() ?? '';
}
