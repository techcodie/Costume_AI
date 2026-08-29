/**
 * THE ATTRIBUTE BLOCK BOTH PROMPTS CARRY, BUILT ONCE.
 *
 * ── WHY ONE FUNCTION AND NOT TWO ──
 *
 * The per-garment prompt and the whole-costume prompt are two different
 * documents. That is why the same coat comes back a different colour in each:
 * nothing said what colour it was, so the renderer picked, twice, differently.
 *
 * A locked block fixes that only if it is byte-identical in both. Two builders
 * would diverge — not loudly, but by a word here and a comma there — and the
 * divergence would surface as two coats that do not match, which reads as the
 * RENDERER's fault. The bug this exists to remove would become the bug it
 * causes. Same reasoning as `numberedGarmentList`.
 *
 * ── SPECIFIED AND CHOSEN ARE INTRODUCED BY DIFFERENT SENTENCES ──
 *
 * Not for the renderer's benefit — it does not care who decided. It is so the
 * STORED PROMPT, which is the only record of what was asked, still says which
 * words came from the script and which came from us when somebody reads it back
 * in a year. An image cannot decline to assert; the text is the only place the
 * distinction can survive.
 *
 * ── AND THE BLOCK IS EMPTY WHEN THERE IS NOTHING TO SAY ──
 *
 * A garment with no specified attribute and no chosen one contributes no text
 * at all, which is exactly today's behaviour. Nothing regresses while the field
 * fills in, and the bare template stays free of attribute words — the assertion
 * the whole guarantee rests on.
 */
import type { SpecifiedAttribute } from './attributes.js';

export interface GarmentAttributes {
  /** The garment name, as the prompt lists it. */
  item: string;
  /** From the script. Derived, never written. */
  specified: readonly SpecifiedAttribute[];
  /** Our decision. Empty or absent when none has been made. */
  chosen: readonly SpecifiedAttribute[];
  /**
   * WHICH CONDITION STATE THIS IS A PICTURE OF, or null for the garment itself.
   *
   * A THIRD CATEGORY, not a kind of `chosen`. The three differ in who decided,
   * which is the only thing the stored prompt can still say about them a year
   * later:
   *
   *   specified — the writer wrote it
   *   chosen    — the designer picked it, for the garment, in every state
   *   state     — the designer built a SECOND PHYSICAL GARMENT and named it
   *
   * It earns its own sentence for the same reason `chosen` did. Folding it into
   * `chosen` would say "we have chosen bloodied" about a coat nobody chose to
   * be bloodied — they built a bloodied copy — and folding it into `specified`
   * would attribute the whole state to the script, which is the one thing this
   * must never do.
   */
  state?: string | null;
}

/** `colour: mustard, yellow · material: corduroy` */
function phrase(attributes: readonly SpecifiedAttribute[]): string {
  const byKind = new Map<string, string[]>();
  for (const a of attributes) {
    byKind.set(a.kind, [...(byKind.get(a.kind) ?? []), a.word]);
  }
  return [...byKind].map(([kind, words]) => `${kind}: ${words.join(', ')}`).join('; ');
}

/**
 * The block for one garment, or `''` when it has nothing to state.
 *
 * The empty string rather than a placeholder sentence: "no attributes are
 * known" is a claim the renderer would try to draw, and there is nothing to
 * draw. Silence is the correct instruction for an unspecified attribute and
 * always has been.
 */
export function attributeBlockFor(garment: GarmentAttributes): string {
  const specified = phrase(garment.specified);
  const chosen = phrase(garment.chosen);
  const state = garment.state?.trim() ?? '';
  if (specified === '' && chosen === '' && state === '') return '';

  const lines: string[] = [];
  if (specified !== '') {
    lines.push(`${garment.item} — the script specifies ${specified}.`);
  }
  if (chosen !== '') {
    /*
     * "WE HAVE CHOSEN" IS THE LOAD-BEARING PHRASE, and it is not decoration.
     * Read back, this line is the only thing distinguishing a decision the
     * costume department made from something the writer wrote — and once those
     * two are indistinguishable in the record, nothing can separate them again.
     */
    lines.push(
      `${garment.item} — the script does not say; we have chosen ${chosen}.`,
    );
  }
  if (state !== '') {
    /*
     * "A CONDITION STATE THE PRODUCTION BUILT" IS THE LOAD-BEARING PHRASE.
     *
     * It says three things a reader needs and the other two sentences cannot:
     * that this picture is of ONE state and not of the garment generally; that
     * the state is a physical object somebody decided to build; and — by not
     * saying "the script specifies" — that the writer did not put it there.
     *
     * The wording deliberately does not reuse either of the phrases above. Two
     * sentences that read alike are two facts that stop being separable, and
     * the whole reason `chosen` got its own sentence was to keep a design
     * decision from reading as something the writer wrote.
     */
    lines.push(
      `${garment.item} — this is the ${state} version of it, `
      + 'a condition state the production built.',
    );
  }
  return lines.join('\n');
}

/**
 * The block for a set of garments, in the order given.
 *
 * The ORDER IS THE CALLER'S, so a whole-costume prompt states attributes in the
 * same sequence it numbers the garments. Two orderings would make line 7 of the
 * list and line 7 of the block describe different things.
 */
export function attributeBlock(garments: readonly GarmentAttributes[]): string {
  const blocks = garments.map(attributeBlockFor).filter((b) => b !== '');
  if (blocks.length === 0) return '';
  return (
    'WHAT IS KNOWN ABOUT THESE GARMENTS, and nothing beyond it:\n\n'
    + `${blocks.join('\n')}\n\n`
    + 'Render exactly what these lines state. Where a line says nothing about a '
    + 'garment, nothing is known about it and nothing may be inferred.'
  );
}
