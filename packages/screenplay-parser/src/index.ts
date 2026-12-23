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
export type { StoryDay, StoryDayBoundary, StoryDayCandidates, StoryDayReason, StoryDayScene } from './story-day.js';
/**
 * THE HEADING READER, exported so the EDIT LAYER can use the same one.
 *
 * A user who adds a scene types a slugline. Reading a time out of it is the
 * identical act the parser performs on a printed heading, and the API doing it
 * with its own regex would be a second implementation of the one rule this
 * product is built around. `apps/api/src/breakdown/apply.ts` calls this.
 *
 * NOTE FOR THE CALLER: a time read out of a TYPED heading is not a time the
 * SCRIPT printed. `timeOfDayRaw` must stay null for an added scene however this
 * resolves — the field means "a page printed this", and there is no page.
 */
export { parseHeading } from './heading.js';
export type { ParsedHeading, TimeResolution } from './heading.js';
export {
  headingCandidates, headingParts, hintsFromProposal, isClearlyBetterSplit, mergeHeadingHints, missedHeadings, openingLines, readHeadingHints,
} from './heading-hints.js';
export type { HeadingHints, HeadingHintStyle, HintLine, HintTimeMeaning } from './heading-hints.js';
export { formatRate, formatRateWithPercent, ratePercent } from './rate.js';
export type { Rate } from './rate.js';
