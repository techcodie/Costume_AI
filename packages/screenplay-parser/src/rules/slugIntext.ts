import { collapseWhitespace } from '../text-utils.js';
import {
  outsideBodyTextBlock,
  decline,
  describeX,
  harvestedNumber,
  type RuleContext,
  type RuleMatch,
  type SluglineRule,
} from './types.js';

/**
 * `INT. WAR ROOM - NIGHT`, with optional scene numbers in either margin.
 *
 * // A shooting script prints the scene number in BOTH margins and the two are
 * // always the same number: 12 ... 12. If they disagree the line is not a
 * // heading, it is a table row or a list that happens to start with a digit.
 */
const RE_INTEXT =
  /^(?:(\d{1,3}[A-Z]?)[.)]?\s+)?(INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\.?\s*\/\s*E\.?|INT\.?|EXT\.?|EST\.?)(?=[\s.]|$)\s*(.*?)(?:\s+(\d{1,3}[A-Z]?))?$/i;

function normalizeIntExt(token: string): RuleMatch['intExt'] {
  const t = token.toUpperCase().replace(/[.\s]/g, '');
  if (t === 'INT/EXT' || t === 'EXT/INT' || t === 'I/E') return 'INT/EXT';
  if (t === 'EST') return 'EST';
  if (t === 'EXT') return 'EXT';
  return 'INT';
}

export const slugIntextV1: SluglineRule = {
  id: 'slug.intext.v1',
  style: 'intext',
  priority: 100,
  description:
    'Optional leading number, an INT/EXT/EST token, a location, an optional ' +
    '" - TIME", and an optional trailing number which must match the leading one.',
  test(ctx: RuleContext): RuleMatch | null {
    // Matched on the PRINTED text: RE_INTEXT has no dash in it, so the groups
    // are the same either way, and the body keeps the dash the writer typed —
    // `INT. PLACE – NIGHT` stays an en dash when a scene number is stripped,
    // exactly as it does when there is nothing to strip.
    const text = collapseWhitespace(ctx.line.text);
    const match = RE_INTEXT.exec(text);
    if (!match) return decline(ctx, 'no leading INT/EXT/EST token');

    const leading = match[1] ?? null;
    const token = match[2] ?? '';
    const body = (match[3] ?? '').trim();
    // Same as slug.numbered.v1: on a PDF the trailing number has already been
    // lifted into the margin-number map, and without it the agreement check
    // below has nothing to compare against.
    const trailing = match[4] ?? harvestedNumber(ctx);
    if (body === '') return decline(ctx, 'INT/EXT token with no location after it');

    // Both margins present and disagreeing: not a heading.
    if (leading !== null && trailing !== null && leading.toUpperCase() !== trailing.toUpperCase()) {
      return decline(
        ctx,
        `printed numbers disagree: leading ${leading}, trailing ${trailing}`,
      );
    }
    if (!outsideBodyTextBlock(ctx)) {
      return decline(
        ctx,
        `inside the body text block: line at ${describeX(ctx.line.x)}, ` +
          `dialogue margin ${describeX(ctx.margins?.dialogue ?? null)} — a heading ` +
          'cannot be spoken or quoted text',
      );
    }

    const slug = `${token.toUpperCase().replace(/\s+/g, '')}${token.endsWith('.') ? '' : '.'} ${body}`;
    return {
      // Preserve what was printed rather than the reconstruction above when
      // there were no affixes to strip — slug is a verbatim record. Keyed on
      // the numbers found IN THE TEXT, not on `trailing`: a harvested margin
      // number was never in the text, so there is nothing to strip and the
      // verbatim line is still the honest answer.
      slug: leading === null && match[4] === undefined ? collapseWhitespace(ctx.line.text) : slug,
      displayNumber: leading ?? trailing,
      confidence: leading !== null && trailing !== null ? 1 : 0.95,
      intExt: normalizeIntExt(token),
    };
  },
};
