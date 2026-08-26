/**
 * SWATCH OR WORD — DECIDED IN ONE PLACE.
 *
 * ── WHY ONE PLACE ──
 *
 * Three things need this answer: what to SEND the provider, what to QUOTE
 * before somebody clicks, and what to RECORD against the image afterwards. If
 * they decided separately they would disagree, and the way they would disagree
 * is the cost-estimate defect again — a user quoted the cheap path and billed
 * the dear one. So the decision is a function, and the quote and the render
 * both call it.
 *
 * ── WHY THE SWATCH IS WORTH IT ──
 *
 * Measured over five colours spanning light, mid-saturated, dark, muted and
 * near-neutral, one garment held constant, colour word withheld from the
 * swatch arm so the result could not be explained by the text:
 *
 *     mean dE       word 41.76   swatch 7.62
 *     inside dE 10  word 0/5     swatch 5/5
 *
 * Word-only never landed inside the threshold the picker itself calls a match,
 * so there is no band where it is correct — only bands where it is less wrong.
 * That is why this is unconditional rather than a rule about dark colours.
 *
 * ── WHERE THE HEX COMES FROM, AND WHAT IT IS NOT ──
 *
 * The palette row's STORED hex first: that is a colour a designer actually
 * picked. Failing that, the representative for the word — the same point the
 * picker showed them under that name, so the image is rendered in the colour
 * they were looking at when they chose it.
 *
 * Neither is read from the browser. The server holds the word, resolves the
 * hex, and draws the swatch itself, so the bytes the model sees cannot drift
 * from the record.
 */
import { hexForWord } from './colour-hex.js';
import type { SpecifiedAttribute } from './attributes.js';

export type RenderPath = 'swatch' | 'word';

/** Where the colour word came from. NEVER conflated — see `pathForGarment`. */
export type ColourFrom = 'chosen' | 'specified';

/**
 * Where the hex came from.
 *
 * `palette` is a colour a person picked. `representative` is OUR standing
 * interpretation of a word — consistently applied, and still ours. A surface
 * that shows a rendered colour should be able to say which, because
 * `navy -> #000080` is a defensible reading rather than somebody's decision.
 */
export type HexFrom = 'palette' | 'representative';

export interface PathDecision {
  path: RenderPath;
  /** The colour the swatch will be drawn in. Null on the word path. */
  hex: string | null;
  /** The colour word. Present on both paths — it is what the record stores. */
  word: string | null;
  /** Whether the word was a design decision or the writer's own. */
  colourFrom: ColourFrom | null;
  /** Whether the hex was picked by a person or derived by us. */
  hexFrom: HexFrom | null;
  /** Why this path was taken, for a screen that has to explain it. */
  reason:
    | 'chosen-colour'
    | 'specified-colour'
    | 'no-colour-anywhere'
    | 'unresolvable-colour'
    | 'plate';
}

/**
 * Which path one garment renders through.
 *
 * `storedHex` is the palette's own value for a word, or null. It is passed in
 * rather than looked up here so this stays a pure decision — the caller has
 * already read the palette for the whole costume and a per-garment query would
 * be one round trip per garment.
 */
export function pathForGarment(input: {
  chosen: readonly SpecifiedAttribute[];
  /**
   * WHAT THE SCRIPT SAYS. Read here, never written anywhere.
   *
   * ── WHY THE WRITER'S COLOUR RENDERS FROM A SWATCH ──
   *
   * Measured across both scripts: 46 of 1045 garments have a colour the writer
   * stated, ALL 46 resolve to a hex, and exactly 0 of them have a chosen
   * colour. The sets are disjoint by construction — the proposer skips what
   * the script already describes, correctly, because `chosen` is for what the
   * script does NOT say. So reading only `chosen` meant a garment the writer
   * called navy was rendered by naming "navy" in words, at mean dE 41.76,
   * while a hex for navy sat one lookup away.
   *
   * Rendering a colour the writer stated is not a design decision. Rendering
   * it wrongly is just wrong.
   *
   * ── AND IT MUST NOT BECOME A CHOICE ──
   *
   * This function READS `specified` and returns a rendering decision. It
   * writes nothing, and no caller may turn its answer into a `chosen` row:
   * that would launder the script's words into ours, which is the one thing
   * the specified/chosen split exists to prevent. `chosen-is-never-specified`
   * fails if anybody does — verified by doing it.
   */
  specified: readonly SpecifiedAttribute[];
  storedHex: (word: string) => string | null;
}): PathDecision {
  /*
   * CHOSEN OUTRANKS SPECIFIED, because a designer who set a colour has
   * overridden the script deliberately and the picture must follow them.
   */
  const chosen = input.chosen.find((a) => a.kind === 'colour');
  const fromScript = input.specified.find((a) => a.kind === 'colour');
  const colour = chosen ?? fromScript;
  const colourFrom: ColourFrom | null = chosen !== undefined
    ? 'chosen'
    : fromScript !== undefined ? 'specified' : null;

  if (colour === undefined || colourFrom === null) {
    return {
      path: 'word', hex: null, word: null,
      colourFrom: null, hexFrom: null, reason: 'no-colour-anywhere',
    };
  }

  const stored = input.storedHex(colour.word);
  const hex = stored ?? hexForWord(colour.word);
  if (hex === null) {
    /*
     * A colour we hold but cannot draw. Measured today this bucket is EMPTY —
     * 0 of 1045 garments — because every word anyone has chosen or written
     * resolves. It is still a distinct outcome rather than folded into "no
     * colour", because the two send a person to different places: one needs a
     * colour picked, the other needs a word added to the table.
     */
    return {
      path: 'word', hex: null, word: colour.word,
      colourFrom, hexFrom: null, reason: 'unresolvable-colour',
    };
  }
  return {
    path: 'swatch',
    hex,
    word: colour.word,
    colourFrom,
    hexFrom: stored === null ? 'representative' : 'palette',
    reason: colourFrom === 'chosen' ? 'chosen-colour' : 'specified-colour',
  };
}

/**
 * A PLATE IS ALWAYS THE WORD PATH.
 *
 * One garment, one swatch. A plate carries several garments and the endpoint
 * accepts one reference image, so sending a swatch would mean one colour
 * governing every garment on the sheet — and nothing afterwards could say
 * which garment it was meant for. The association would exist only in the
 * prompt text, which is a claim nothing can check.
 */
export function pathForPlate(): PathDecision {
  return {
    path: 'word', hex: null, word: null,
    colourFrom: null, hexFrom: null, reason: 'plate',
  };
}

/**
 * The colour attribute is carried BY THE IMAGE on the swatch path, so it comes
 * out of the text.
 *
 * This is not tidying. The measured prompt withheld the colour word, and that
 * is what produced dE 7.62 — a prompt naming the colour AND attaching a swatch
 * is a variant nobody has measured, and it is exactly the variant where the
 * text's own strong prior ("emerald" read as bottle green) could pull against
 * the reference. Everything else the designer chose stays in the text.
 */
export function withoutColour(
  chosen: readonly SpecifiedAttribute[],
): SpecifiedAttribute[] {
  return chosen.filter((a) => a.kind !== 'colour');
}
