/**
 * @costume/screenplay-parser — public surface.
 *
 * fdx and fountain are implemented. text and pdf throw; see parse.ts.
 */

export { parseScreenplay, PARSER_VERSION } from './parse.js';

export type {
  CharacterRosterEntry,
  ClassifiedLine,
  DualColumn,
  ElementType,
  HeaderStyle,
  MarginProfile,
  ParseOptions,
  ParseProfile,
  ParseResult,
  ParseWarning,
  ParseWarningCode,
  PositionedLine,
  RevisionInfo,
  Scene,
  SceneCharacter,
  SceneKind,
  SourceFormat,
} from './types.js';

export { ParseError } from './errors.js';
export type { ParseErrorCode, ParseErrorOptions } from './errors.js';

export { storyDayCandidates } from './story-day.js';
export type { StoryDay, StoryDayBoundary, StoryDayCandidates, StoryDayReason } from './story-day.js';
export { formatRate, formatRateWithPercent, ratePercent } from './rate.js';
export type { Rate } from './rate.js';
