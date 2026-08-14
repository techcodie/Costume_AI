import { collapseWhitespace, normalizeDashes } from '../text-utils.js';
import {
  outsideBodyTextBlock,
  decline,
  describeX,
  type RuleContext,
  type RuleMatch,
  type SluglineRule,
} from './types.js';

/** `SCENE 12 - RAILWAY STATION - DAY`, common in Indian production scripts. */
const RE_KEYWORD = /^SCENE\s+(\d{1,3}[A-Z]?)\b[\s.:-]*(.*)$/i;

/** The hybrid case: the keyword is followed by an INT/EXT token as well. */
const RE_INTEXT_HEAD = /^(INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\.?\s*\/\s*E\.?|INT\.?|EXT\.?|EST\.?)(?=[\s.]|$)/i;

function normalizeIntExt(token: string): RuleMatch['intExt'] {
  const t = token.toUpperCase().replace(/[.\s]/g, '');
  if (t === 'INT/EXT' || t === 'EXT/INT' || t === 'I/E') return 'INT/EXT';
  if (t === 'EST') return 'EST';
  if (t === 'EXT') return 'EXT';
  return 'INT';
}

export const slugSceneKeywordV1: SluglineRule = {
  id: 'slug.scenekeyword.v1',
  style: 'scene_keyword',
  priority: 110,
  description:
    'SCENE <n> followed by dash-separated parts. Handles the hybrid form where ' +
    'an INT/EXT token follows the keyword, populating intExt in that case.',
  test(ctx: RuleContext): RuleMatch | null {
    const text = collapseWhitespace(normalizeDashes(ctx.line.text));
    const match = RE_KEYWORD.exec(text);
    if (!match) return decline(ctx, 'does not begin with the keyword SCENE followed by a number');
    const number = match[1] ?? null;
    const rest = (match[2] ?? '').trim();
    if (rest === '') return decline(ctx, `"SCENE ${number ?? '?'}" with nothing after it`);
    if (!outsideBodyTextBlock(ctx)) {
      return decline(
        ctx,
        `inside the body text block: line at ${describeX(ctx.line.x)}, ` +
          `dialogue margin ${describeX(ctx.margins?.dialogue ?? null)} — a heading ` +
          'cannot be spoken or quoted text',
      );
    }

    // The keyword is the OUTER structure and is stripped from the slug; an
    // INT/EXT token, if present, is an inner attribute of the location and
    // SURVIVES into the slug. Fixture 28 turns on exactly this asymmetry.
    const intExtMatch = RE_INTEXT_HEAD.exec(rest);
    return {
      slug: rest,
      displayNumber: number,
      confidence: 1,
      intExt: intExtMatch ? normalizeIntExt(intExtMatch[1] ?? '') : null,
    };
  },
};
