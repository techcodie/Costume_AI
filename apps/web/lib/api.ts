/**
 * The API client, and the session it needs.
 *
 * ── NO MOCK DATA ANYWHERE ──
 *
 * There is no fixture module, no `SCENES = [...]`, no dev fallback that fills
 * the screen when the API is down. The prototype's six hardcoded scenes are
 * exactly what made it look finished while backing nothing, and a mock layer
 * here would recreate that: the screen would look right in development and
 * nobody would find out otherwise until a real script hit it.
 *
 * When the API is unreachable the UI says so. That is a state, not a failure of
 * the design.
 *
 * ── WHY EVERY CALL GOES THROUGH A NEXT ROUTE HANDLER ──
 *
 * The bearer token lives in an httpOnly cookie, which the browser cannot read
 * and therefore cannot put in an Authorization header. Proxying through
 * `app/api/*` keeps the token server-side.
 *
 * The one exception is the upload PUT, which goes BROWSER STRAIGHT TO STORAGE
 * with a presigned URL. That is the whole point of presigning: a 25MB PDF must
 * not pass through a Node process.
 */
import type { HeadingCorrection } from './heading-correction';
import type { GeneratedPicture as GeneratedBoardPicture } from './board-generations';

export interface Session {
  token: string;
  orgId: string;
  projectId: string;
}

/**
 * Read the session from cookies, server-side.
 *
 * AUTHENTICATION IS NOT BUILT. There is no login page and no token-issuing
 * endpoint — the API verifies a JWT it never mints. Until that exists the
 * session is set out of band, and the UI says so plainly rather than
 * pretending to be logged out.
 *
 * Deliberately not faked. A stub login that hands out a token to anyone would
 * be indistinguishable from the real thing in every screenshot and would
 * quietly become the login.
 */
export const SESSION_COOKIE = { token: 'costume_token', org: 'costume_org', project: 'costume_project' } as const;

export const API_BASE = process.env['API_BASE_URL'] ?? 'http://localhost:3001';

/* ── the shapes the API actually returns ── */

/**
 * `unmeasurable` belongs to ADDED scenes only.
 *
 * Not estimated and certainly not zero: the scene is not in the document, so
 * its length is unknowable until somebody writes the pages. Estimated and
 * measured must never be confused, and folding "cannot be measured" into
 * either is the same error one step further on.
 */
export type EighthsSource = 'measured' | 'estimated' | 'unmeasurable';
export type SceneKind = 'standard' | 'montage' | 'series_of_shots' | 'intercut';

export interface SceneCharacter {
  cue: string;
  speaking: boolean;
  physicallyPresent: boolean;
  /** As printed: (V.O.), (O.S.), (CONT'D). */
  extensions: string[];
  lineCount?: number;
  /**
   * The joint cues, as printed, under which this character spoke TOGETHER with others here: `VESNA AND DRAGUTIN
   * MILOSAVLJEVIC` credits both names and is not a cast member itself. Empty when it spoke only under its own cue.
   * The parser splits a joint cue only when every name in it also speaks alone in the script (creditJointCues); the
   * joint cue keeps its lines, so this is how a reader tells it from a cast member the parser missed. Stored by 0238.
   */
  jointCues: string[];
}

/**
 * One line of the scene, with the type the PARSER gave it.
 *
 * Not re-derived here. A screenplay's meaning is carried by typography, the
 * parser worked it out from margins with a corpus behind it, and guessing at it
 * in a component would be exactly the instinct this product refuses.
 */
export interface BodyElement {
  /**
   * `super` is on-screen text that nobody speaks — a superimposed date, a
   * location card, a chyron, a sign or a name plate read in shot. It is set at
   * the character margin in all caps and is therefore typographically
   * identical to a cue; the parser separates them by whether anything is
   * spoken underneath. Rendering it as a cue would put a person who does not
   * exist on the breakdown.
   */
  type:
    | 'action' | 'character' | 'super' | 'dialogue' | 'parenthetical'
    | 'transition' | 'shot' | 'unknown';
  text: string;
  /**
   * THE PARSER'S OWN 1-BASED PAGE NUMBER.
   *
   * The only page model in this product. A screen that paginates must break
   * where this changes and nowhere else — CSS overflow or a lines-per-page sum
   * in the browser would be a SECOND model, and it would disagree with the
   * eighths the first one produced. The book's page 3 has to be the script's
   * page 3.
   *
   * Optional because rows written before it was carried do not have it. A
   * consumer that finds it missing must say the script needs re-parsing rather
   * than invent a break.
   */
  page?: number;
  /**
   * Blank lines the PARSER measured above this line on its page — a PDF's
   * baseline gap over its modal leading, a text or Fountain file's blank run.
   * Absent where the source format measures none (Final Draft) and on rows
   * stored before it was carried; `lib/screenplay.ts` then uses the format's
   * rule. A layout input only: it never moves a line to another page.
   */
  blankBefore?: number;
  /** Which column of a dual-dialogue block, where the parser found one. */
  column?: 'left' | 'right';
  /** The parser's id for that dual-dialogue block, shared by both columns. */
  dual?: string;
}

export interface Scene {
  id: string;
  scriptId: string;
  index: number;
  /** As PRINTED — "47", "47A". Null on a spec script. Never invented. */
  displayNumber: string | null;
  slug: string;
  intExt: string | null;
  location: string | null;
  /** Every segment, in order. `location` is only the first. */
  locationParts: string[];
  timeOfDay: string | null;
  /** What was printed, before normalisation. "MAGIC HOUR" is a costume decision. */
  timeOfDayRaw: string | null;
  timeOfDayInherited: boolean;
  pageStart: number | null;
  pageEnd: number | null;
  printedPageStart: string | null;
  printedPageEnd: string | null;
  /** Count of 1/8 units. 26 renders as "3 2/8". */
  eighths: number | null;
  /** Never rendered without this. */
  eighthsSource: EighthsSource | null;
  omitted: boolean;
  sceneKind: SceneKind;
  intercutWith: string[];
  revisionMarked: boolean;
  boundaryRuleId: string;
  characters: SceneCharacter[];
  /** Raw text. Kept for search and copy; the panel renders bodyElements. */
  body: string;
  bodyElements: BodyElement[];
  /** Null until something analyses it. Nothing does yet. */
  moodTag: string | null;
  moodLabel: string | null;
  /** The generated row, or NULL where nothing has been generated. */
  metadata: SceneMetadata | null;

  /* ── the edit layer ──────────────────────────────────────────────────── */

  /**
   * Content identity, stable across a re-parse.
   *
   * Sent so the client can reason about the same scene the operation log
   * reasons about. The client never puts these in a request — it sends scene
   * ids and the API translates — but a UI that cannot tell whether two
   * breakdowns are showing the same scene is a UI that has to guess.
   */
  fingerprint: string;
  slugFingerprint: string;
  slugOccurrence: number;

  /**
   * Where this scene came from.
   *
   * `added` scenes are NOT in the script. They must be distinguishable from
   * parsed ones everywhere they appear — a user's invented stunt sequence and
   * a scene the parser found are different kinds of fact.
   */
  origin: 'parsed' | 'merged' | 'added';
  /** The log entry that added it. */
  addedBySeq: number | null;
  /**
   * When this exact scene was signed off, or null.
   *
   * Attaches to a precise constituent set, so a merged scene is never born
   * approved — the approval named the scenes that went in, not the one that
   * came out.
   */
  approvedAt: string | null;
  /** True when this scene is the result of a merge operation. */
  isMerged: boolean;
  /** What went into it, in document order. Null when not merged. */
  mergedFrom: Constituent[] | null;
  /** The log entry that produced it. */
  mergedBySeq: number | null;
  /**
   * FALSE when the constituents do not sit on contiguous pages. The merge is
   * allowed — they are adjacent in the DOCUMENT — but the page range is then
   * wider than the content, so the card says so rather than implying pages it
   * does not cover. Null when not merged.
   */
  pageContiguous: boolean | null;
  /**
   * The scene HAD metadata and the merge invalidated it. Distinct from never
   * having been generated: only one of the two means the model needs re-running.
   */
  metadataInvalidated: boolean;
  /**
   * A person's correction to this scene's heading facts, or null — kept BESIDE
   * the fields above, which stay what the parser read. Read it through
   * `lib/heading-correction`, which also says when to draw the "corrected"
   * mark. Optional because an older payload does not carry it.
   */
  headingCorrection?: HeadingCorrection | null;
}

/** One scene that went into a merge. */
export interface Constituent {
  fingerprint: string;
  slugFingerprint: string;
  slugOccurrence: number;
  index: number;
  displayNumber: string | null;
  slug: string;
  location: string | null;
  pageStart: number | null;
  pageEnd: number | null;
  eighths: number | null;
}

/** One entry in the edit log. */
export interface Operation {
  seq: number;
  body: { kind: string; [k: string]: unknown };
  createdBy: string | null;
  createdAt: string;
}

/**
 * A log entry that could not be applied to the current parse.
 *
 * Reported, never dropped — a merge that silently vanishes after a revision is
 * a costume director's work disappearing with no event to point at.
 */
export interface OperationConflict {
  seq: number;
  code: string;
  message: string;
}

/**
 * What an analysis run would cover and cost, before it runs.
 *
 * `costUsd` is null for a provider we hold no prices for — UNKNOWN, never
 * zero, the same rule the ledger follows. `isFake` is separate because a fake
 * run genuinely costs nothing AND produces nothing worth reading, and $0.0000
 * on its own would teach a user that the model is free.
 */
export interface AnalysisEstimate {
  scriptId: string;
  scope: 'missing' | 'all';
  provider: string;
  model: string;
  missingScenes: number;
  totalScenes: number;
  /** The run's own size when one was asked for (the next 10, 25); null for the whole scope. */
  limit?: number | null;
  scenes: number;
  /** AI requests the run makes: one a scene, a floor (an answer that fails its checks is asked once more). */
  requests?: number;
  /** Scenes too long for one request to the AI service: not sent, and not counted in `requests`. */
  tooLong?: number;
  /** What the AI service last said is left today for this model, with when; null until it has answered once. */
  allowance?: {
    model: string; requestsLimit: number | null; requestsRemaining: number | null;
    tokensLimit: number | null; tokensRemaining: number | null; readAt: string;
  } | null;
  inputTokens: number;
  outputTokens: number;
  /** 0 is a declared price of 0 (a free plan); null is no price set — "not known", never zero. */
  costUsd: number | null;
  isFake: boolean;
}

/* ── budget ─────────────────────────────────────────────────────────────── */

export interface BudgetLine {
  label: string; units: number; rate: number; amount: number;
}
export type CostumeTier = 'principal' | 'supporting' | 'incidental';
export interface CostumeEstimate {
  costumeId: string; character: string;
  /** From the parser's cast structure. Never from the model. */
  tier: CostumeTier;
  sceneCount: number;
  /** DESCRIPTION, not a cost input: how many garments the draws agreed on. */
  garmentCount: number;
  /** How many the script left unspecified. A count, never money. */
  unspecifiedGarments: number;
  lines: BudgetLine[]; subtotal: number; buffer: number; total: number;
}
export interface CostumeView {
  id: string; character: string; sceneRowIds: string[]; sceneCount: number;
  /**
   * Where this change begins. Choices are stored against it, not against the
   * span's extent — see migration 0064 and docs/costume-identity.md.
   */
  changeKey?: string;
  /**
   * HOW MANY GARMENT CHOICES THIS CHANGE IS HOLDING, counted server-side.
   *
   * Only rows that would render — a `chosen` array with something in it. The
   * screen makes a claim about what a designer will see, so the count behind it
   * has to be the count of visible things.
   *
   * Optional because an older payload does not carry it; the copy treats
   * `undefined` as "not stated" and says nothing rather than "none".
   */
  heldChoices?: number;
  /**
   * WHAT GENERATING WOULD COST, RENDERED BY THE SERVER.
   *
   * A string, not coefficients. Coefficients invite a second implementation —
   * the browser had built one, so the exact cost model stopped a layer short of
   * the screen. Nothing here computes a price.
   */
  quotes?: {
    costume: string;
    proposing: number;
    /** Summed per garment on the server, each with its own render path. */
    fillAll?: string;
    /** Spent on this costume's images, and its ceiling. */
    spentUsd?: number;
    ceilingUsd?: number;
  };
  /** Enough to label a split control without a second request. `slug` is the script's; a correction rides beside it. */
  scenes: { key: string; displayNumber: string | null; slug: string; headingCorrection?: HeadingCorrection | null }[];
  /**
   * WHERE it is worn. Premises — what a production secures — not setups.
   *
   * `couldCollapseTo` is the floor if every suspected alias inside the span is
   * one place; equal to `names.length` when nothing here is in dispute.
   */
  premises: {
    names: string[];
    /**
     * The same places, numbered PROJECT-WIDE — `#2` is the same place on every
     * row — each carrying the numbers of any place it might actually be.
     *
     * Optional because a response written before the numbering existed does
     * not have it; a consumer that finds it missing falls back to the count.
     */
    places?: { name: string; number: number; mayBeSameAs: number[] }[];
    couldCollapseTo: number;
  };
  /** The previous costume for the same character, when there is one. */
  joinableWith: string | null;
  startedBy: string; source: 'derived' | 'user';
  garments: {
    character: string; item: string; complexity: string; sourcing: string;
  /** Closed vocabulary: base|mid|outer|accessory|footwear|headwear|unspecified. */
  layer?: string;
    /** Conditional: the model said so, or the draws did not agree. */
    contingent?: boolean;
    /** Named in `support` of `draws` ACCEPTED draws. Null when asked once. */
    support?: number | null;
    /**
     * How many draws the validator ACCEPTED — not how many were asked.
     *
     * The asked count lives on the costume's `unstable` badge and is always
     * five. Two fields called `draws`, meaning different things, on one
     * costume: the surfaces now name which they mean.
     */
    draws?: number;
    /**
     * What was in the parentheses of the item name, once it was cleaned out.
     * `cigarette (prop)` becomes `cigarette` with a note of `prop`.
     */
    note?: string;
    /**
     * WHAT THE SCRIPT SPECIFIED about this garment, from the SERVER's lexicon.
     *
     * Attached by the API rather than derived here so one vocabulary answers
     * everywhere — the summary a user reads, the prompt built from it, and the
     * test that enforces the prompt invents nothing.
     *
     * Empty is the common case and is a FACT, not a gap: eleven of the twenty
     * spike garments specify no attribute at all.
     */
    specified?: { kind: string; word: string }[];
    /**
     * WHAT WE CHOSE. A SEPARATE FIELD, ALWAYS.
     *
     * Never merged with `specified`, and there is deliberately no field holding
     * both — see apps/api/test/chosen-is-never-specified.test.ts, which fails
     * the moment one appears.
     *
     * `null` is nobody has proposed anything; `[]` is a designer cleared it.
     */
    chosen?: { kind: string; word: string }[] | null;
    chosenSource?: 'proposed' | 'user_edited' | null;
    /**
     * `proposal_rejected` is "we asked and could not keep the answer", which is
     * NOT the same as nothing having been proposed. The difference is what a
     * designer does next: one is a button, the other is the vocabulary.
     */
    choiceState?: 'chosen' | 'not_applicable' | 'proposal_rejected' | 'proposal_empty';
    choiceReason?: string | null;
    /** Repairs the proposal needed. Null when nothing was proposed. */
    choiceRepairs?: number | null;
    /**
     * HOW THIS GARMENT'S COLOUR WILL REACH THE MODEL.
     *
     * Decided by the server, because resolving a word to a hex is server-side
     * and a client recomputing it would be a second copy of the decision. The
     * two paths are not close — mean dE 7.62 against 41.76 — so a screen must
     * be able to show which one a garment is getting.
     */
    render?: {
      path: 'swatch' | 'word';
      reason:
        | 'chosen-colour'
        | 'specified-colour'
        | 'no-colour-anywhere'
        | 'unresolvable-colour'
        | 'plate';
      colourWord: string | null;
      hex: string | null;
      /** Whether the word was a design decision or the writer's own. */
      colourFrom: 'chosen' | 'specified' | null;
      /**
       * Whether the hex was picked by a person (`palette`) or is our standing
       * interpretation of the word (`representative`). Consistently applied,
       * and still ours — worth saying rather than presenting as a choice.
       */
      hexFrom: 'palette' | 'representative' | null;
    };
    /**
     * WHAT A GRID CAN DRAW FROM THIS ENTRY.
     *
     * The label stays the designer's; the units are what a cell counts. Zero
     * for a hedge or a non-garment, one for a garment or a disjunction, two
     * for a collective.
     */
    /** EXTRA condition states. Each is a distinct physical garment. */
    states?: { stateName: string; multiples: number; note: string | null }[];
    atomic?: {
      kind: 'single' | 'disjunction' | 'conjunction' | 'collective' | 'hedge' | 'not-clothing';
      units: string[];
      alternatives: string[];
    };
  }[];
  /**
   * AGREEMENT ACROSS DRAWS, 0..1. Computed from our own repeated calls, not
   * reported by the model. Null means asked once — never 1.0.
   */
  agreement: number | null;
  /**
   * Accepted, but not on every draw. `refused 1 of 3` means the figure came
   * from a different sample of the same question — worth showing, and not the
   * same thing as a refusal.
   */
  unstable: { draws: number; refusedDraws: number } | null;
  /** How much the SCRIPT says. Low is the worklist, not a defect. */
  confidence: number | null;
  lookStatus: 'ok' | 'failed' | 'invalid' | null;
  notes: string | null;
}
export interface RateCard {
  version: number; currency: string;
  /** Cost of ONE COSTUME at each tier, minor units. Not per garment. */
  costume: { principal: number; supporting: number; incidental: number };
  /** How many characters this production counts as principals. Entered. */
  principalCount: number;
  bufferBps: number; totalBudget: number | null;
  /**
   * Shooting pace in EIGHTHS per day. Null means nobody set one, which reads as
   * CANNOT ESTIMATE. The form shows and accepts PAGES — divide by eight — because
   * pages per day is the unit a 1st AD works in.
   */
  shootEighthsPerDay: number | null;
  /** `seed` = an example, not this production's figures. */
  source: 'user' | 'seed';
}
/**
 * Every figure is an ESTIMATE and the envelope says so in the DATA.
 *
 * There is no "spent so far" and there cannot be — nothing in this system
 * knows what anyone paid.
 */
export type BudgetResponse = {
  scriptId: string;
  rateCard: RateCard | null;
  costumes: CostumeView[];
  budget:
    | {
      kind: 'estimate'; status: 'ok'; currency: string; rateCardVersion: number;
      rateCardSource: 'user' | 'seed';
      costumes: CostumeEstimate[]; subtotal: number; buffer: number; total: number;
      totalBudget: number | null; remaining: number | null;
      perScene: { sceneKey: string; kind: 'allocation'; amount: number }[];
      /** Costumes NOT in the total, with the reason. Never silently absent. */
      notCosted: {
        costumeId: string; character: string; sceneCount: number;
        reason: 'not_described' | 'look_invalid' | 'look_failed' | 'all_contingent';
        /**
         * What was wrong, in the refusing code's own words. Null when there is
         * nothing to say — `not_described` needs no elaboration, and a refusal
         * predating the stored reason says so rather than guessing one.
         */
        detail: string | null;
      }[];
      /** How many costumes the total covers. Now: all of them. */
      costumesCosted: number;
      /** Garments the script left unspecified. A COUNT — there is no money. */
      unspecifiedGarments: number;
      /** Where the money is, by tier. The total, decomposed once. */
      byTier: { tier: CostumeTier; costumes: number; total: number }[];
    }
    | {
      kind: 'estimate'; status: 'cannot_estimate'; reason: string; detail: string;
      costumes: number; garments: number;
    };
};

/** What re-asking a set of costumes would cost, before it runs. */
export interface LookEstimate {
  scriptId: string; provider: string; model: string;
  costumes: number;
  /** Each costume is asked this many times. The projection already includes it. One on the compatible service. */
  draws: number;
  /** AI requests the run makes: one a draw of each costume asked. */
  requests?: number;
  inputTokens: number; outputTokens: number;
  costUsd: number | null; isFake: boolean;
}

export interface OperationsSummary {
  total: number;
  applied: number;
  conflicts: OperationConflict[];
}

/**
 * What the model produced for one scene.
 *
 * `present_characters` is DELIBERATELY ABSENT. It is stored and measured
 * unreliable — see docs/parser-design.md §7 — and the API does not send it, so
 * it cannot be rendered by accident.
 */
export interface SceneMetadata {
  moodTag: string | null;
  /**
   * TRUE when the model DECLINED — "this scene has no content to have a mood
   * about". A real answer, and a different thing from no metadata at all.
   */
  moodDeclined: boolean;
  moodLabel: string | null;
  moodConfidence: number | null;
  settingType: string | null;
  weather: string | null;
  backgroundCount: number;
  continuityNotes: string[];
  costumeBrief: string | null;
  provider: string;
  model: string;
  promptVersion: string;
  parserVersion: string | null;
  costUsd: number | null;
  status: string;
  generatedAt: string;
}

/** Per-script rollup, so the header can say WHAT it is showing. */
export interface MetadataSummary {
  exists: boolean;
  scenesWithMetadata: number;
  scenesTotal: number;
  costUsd: number | null;
  providers: string[];
  promptVersions: string[];
  parserVersions: string[];
  currentPromptVersion: string;
  currentParserVersion: string | null;
  /** PROVENANCE: an older prompt produced these. Not a verdict. */
  olderPrompt: boolean;
  /** PROVENANCE: an older parser produced these. Not a reason to re-analyse. */
  olderParser: boolean;
  /** A fake run must never be mistaken for a real one. */
  anyFake: boolean;
}

export interface ParseWarning {
  code: string;
  severity: 'info' | 'warn' | 'error';
  message: string;
  page?: number;
}

export interface ParseProfile {
  style: string;
  confidence: number;
  candidateCounts: Record<string, number>;
  hasSceneNumbers: boolean;
  isShootingScript: boolean;
  /** Which profiling gates ran, and which style each rejected. See lib/close-call.ts. */
  gates?: {
    run?: string[];
    rejections?: { style: string; by: string }[];
  };
}

export interface Script {
  id: string;
  filename: string | null;
  status: string;
  sourceFormat: string;
  /** The Word type for a .docx the API read as text; label both with lib/script-format.ts. */
  mime: string | null;
  parserVersion: string;
  /**
   * The parser running NOW, and whether this breakdown predates it.
   *
   * Sent on every script so the client never has to know a version number to
   * ask the question. Without it a user sees a wrong breakdown, we ship a fix,
   * and they never find out — which is exactly what happened on an 85-page
   * script that went from 1 scene to 112 while the browser kept showing 1.
   */
  currentParserVersion: string;
  stale: boolean;
  pageCount: number | null;
  sceneCount: number | null;
  truncated: boolean;
  parseProfile: ParseProfile | null;
  warnings: ParseWarning[];
  error: unknown;
}

/* ── the cast, its measurements, and the costumes built on it ── */

/**
 * One entry in the project roster.
 *
 * Every one of these was written by the PARSER on upload, from character cues.
 * There is no endpoint that creates a character and this type has no
 * constructor shape, deliberately: a hand-typed cast list is a second source of
 * truth that will disagree with the script, and the parser's is the one with a
 * corpus behind it.
 */
export interface Character {
  id: string;
  canonicalName: string;
  normalized: string;
  sceneCount: number;
  speakingSceneCount: number;
  /** Every printed spelling the parser saw. Not resolved — that is the LLM's job. */
  aliases: string[];
  costumeCount: number;
  /** A boolean, not the numbers: the roster only asks whether anyone was measured. */
  hasMeasurements: boolean;
  /**
   * The body a person chose for this character — man, woman or child — or
   * null. Not a measurement: a character nobody has measured can have one, so
   * the stand-in photograph shows before the first tape (0131 `build`).
   * Optional because older API builds do not send it.
   */
  bodyBuild?: 'man' | 'woman' | 'child' | null;
  /**
   * The production's scripts that name this character as they read now, with how many of each one's scenes print
   * the cue (apps/api/src/cast/in-script.ts). Empty for a name no script prints now.
   */
  inScripts: InScript[];
  /**
   * LEFT BEHIND: the production has a reading and no script of it names this row — a name only an earlier reading
   * put in the cast. The row is kept, with whatever a person recorded on it, and is not counted among the people.
   */
  leftBehind: boolean;
}

/** One script that names a character as it reads now, and in how many of its scenes. */
export interface InScript { scriptId: string; scenes: number }

/**
 * Where a roster row stands against the script as it reads now: NAMED by a script, LEFT BEHIND by a re-read, or
 * UNREAD — the production has no reading to say either. One production's rows are all named-or-left-behind, or all
 * unread, never a mix (apps/api/src/cast/in-script.ts).
 */
export type Standing = 'named' | 'left-behind' | 'unread';

export function standingOf(c: Pick<Character, 'inScripts' | 'leftBehind'>): Standing {
  return c.leftBehind ? 'left-behind' : c.inScripts.length > 0 ? 'named' : 'unread';
}

/** What every surface says, in place of a scene count, for a LEFT BEHIND row (components/EarlierReading.tsx). */
export const EARLIER_ONLY = 'only in an earlier reading';

/** Is this row one of the production's people — every row but a name only an earlier reading printed? */
export function countedAsCast(c: Pick<Character, 'leftBehind'>): boolean {
  return !c.leftBehind;
}

/** Where a character appears, with the presence flag from the join row. */
export interface CharacterAppearance {
  sceneId: string;
  /** The scene as a costume stores it (`p:<fingerprint>`) — compare a costume's `sceneId` with THIS, never with the row uuid above. */
  sceneKey: string;
  scriptId: string;
  index: number;
  displayNumber: string | null;
  /** The heading as the script prints it. */
  slug: string;
  /**
   * A person's correction to the heading, beside `slug` (✎ Edit scene), matched
   * by `sceneKey`. Optional: an older payload has none, read as "not corrected".
   */
  headingCorrection?: HeadingCorrection | null;
  speaking: boolean;
  /** False when every appearance is (V.O.) — heard, not seen, needs no costume. */
  physicallyPresent: boolean;
  /**
   * Does this appearance's SCRIPT print a number for any scene? A fact about
   * the whole script, from the API: a character's appearances are a subset,
   * and every one of them can be unnumbered in a numbered script.
   */
  scriptNumbersScenes: boolean;
}

/**
 * EVERY LENGTH IS CENTIMETRES. The `in` toggle is a display conversion in
 * lib/units.ts and nothing outside a form input ever holds inches.
 */
export interface CharacterMeasurements {
  characterId: string;
  heightCm: number | null;
  weightKg: number | null;
  bodyType: string | null;
  chestCm: number | null;
  waistCm: number | null;
  hipsCm: number | null;
  shoulderWidthCm: number | null;
  sleeveLengthCm: number | null;
  inseamCm: number | null;
  neckCm: number | null;
  armLengthCm: number | null;
  thighCm: number | null;
  /* 0131 (Update 5, Prompt 14b): ten more numbers, in centimetres. */
  headCm: number | null;
  upperBustCm: number | null;
  underBustCm: number | null;
  bicepCm: number | null;
  wristCm: number | null;
  kneeCm: number | null;
  calfCm: number | null;
  ankleCm: number | null;
  backLengthCm: number | null;
  outseamCm: number | null;
  /** The build the figure is drawn on; null means nobody has chosen one. */
  build: 'man' | 'woman' | 'child' | null;
  /** As a person wrote them ("40", "32/32"). */
  shirtSize: string | null;
  trouserSize: string | null;
  /** When the numbers were taken (YYYY-MM-DD), not when they were typed. */
  measuredOn: string | null;
  /** Who took them; may not be a user ("Wardrobe — fitting 2"). */
  measuredBy: string | null;
  /** Free text: "9 US", "42 EU". Not a linear unit, so not converted. */
  shoeSize: string | null;
  preferredUnit: 'cm' | 'in';
  notes: string | null;
  updatedAt: string;
}

/**
 * An embroidery design saved onto a costume.
 *
 * Mirrors `EmbroideryDesign` in `apps/api/src/routes/costumes.ts`, which is
 * the normaliser and therefore the authority on the shape — a value that
 * arrives here has already been through it, so every field is present.
 *
 * `sourceKey` is a STORAGE KEY, not a URL: the URL is presigned and expires,
 * and one stored in a row is a reference with a shelf life that nothing marks.
 */
export interface CostumeEmbroidery {
  sourceKey: string | null;
  sourceName: string | null;
  style: 'flat' | 'satin' | 'puff';
  density: 'low' | 'medium' | 'high';
  stitchLength: 'short' | 'medium' | 'long';
  thickness: 'fine' | 'standard' | 'heavy';
  simplify: number;
  removeBackground: boolean;
  threadKeys: string[];
  /** Which garment surface the design was composed against. The preview
   * surface, not a claim about what the costume is. */
  garment: 'tshirt' | 'top' | 'blouse' | 'jacket' | 'dress' | 'costume_top';
  /**
   * EVERY PLACE THE DESIGN IS WORKED. Never empty — the API stores at least
   * one, and 0076 converted every design that held a single `placement`.
   *
   * A chest motif and a back panel are two pieces of work on one costume. They
   * are priced separately by a workshop and stitched in separate hoopings, so
   * they cannot be one position carrying a preset name.
   */
  placements: {
    /** Minted client-side, stored, and never the array position. */
    id: string;
    preset: 'left-chest' | 'right-chest' | 'centre-chest' | 'sleeve' | 'back' | 'custom';
    x: number;
    y: number;
    scale: number;
    rotation: number;
  }[];
}

export interface CostumeConfig {
  colors: { primary: string | null; secondary: string | null; accent: string | null };
  fabric: { material: string | null; custom: string | null };
  components: {
    top: string | null; bottom: string | null;
    outerwear: string | null; footwear: string | null;
  };
  accessories: string[];
  /** Null until somebody saves one from the Embroidery Studio. */
  embroidery: CostumeEmbroidery | null;
}

export interface Costume {
  id: string;
  /**
   * A PRESIGNED URL FOR THE SAVED ARTWORK, minted at read time and absent from
   * the list endpoints — only the single-costume read computes one, because
   * only the studio needs it. Never stored: it expires, and `sourceKey` is the
   * durable reference. Read-only, and deliberately a sibling of `config` so
   * that echoing a config back on write cannot carry it.
   */
  artworkUrl?: string | null;
  name: string;
  /** "Casual", "Formal" — a variation is a sibling row, not a nested thing. */
  variationLabel: string | null;
  status: 'draft' | 'approved';
  /** Optional: a costume can be a general look with no single scene. */
  sceneId: string | null;
  config: CostumeConfig;
  /**
   * WHAT THIS COPY OF THE CONFIG WAS READ AT, to be handed back when writing
   * it. `config` is replaced wholesale, so a write necessarily carries every
   * key — including keys another surface may have changed since this was
   * read. The server compares this token and REFUSES a stale write with 409
   * rather than letting it erase the newer work.
   *
   * Opaque on purpose: it is compared for equality and never parsed. Do not
   * do arithmetic on it, and do not render it.
   */
  version: string;
}

/** The character detail response — everything the editor needs in one trip. */
export interface CharacterDetail extends Character {
  projectId: string;
  projectTitle: string;
  /** Null when nobody has been measured. A different fact from "no such character". */
  measurements: CharacterMeasurements | null;
  costumes: Costume[];
  appearances: CharacterAppearance[];
}

/** The shape the editor holds before anything is saved. */
export const EMPTY_COSTUME_CONFIG: CostumeConfig = {
  colors: { primary: null, secondary: null, accent: null },
  fabric: { material: null, custom: null },
  components: { top: null, bottom: null, outerwear: null, footwear: null },
  accessories: [],
  embroidery: null,
};

/**
 * A costume config in the shape the API ACCEPTS, which is not the shape it
 * RETURNS. The difference is one field, and it is deliberate on both sides.
 */
export type CostumeConfigWrite = Omit<CostumeConfig, 'embroidery'> & {
  embroidery:
    | (Omit<CostumeEmbroidery, 'sourceKey'> & { sourceSha256: string | null })
    | null;
};

/**
 * Put the digest back where the storage key was, so a costume that was READ
 * can be WRITTEN.
 *
 * `embroidery.sourceKey` is derived server-side from the caller's organisation
 * and the costume's project, and both costume routes REFUSE, by name, any
 * request carrying one — correctly: a key the client chooses is a key that can
 * point at another organisation's object. But it is RETURNED on every read,
 * and the costume route replaces `config` wholesale. So for a costume that has
 * been through the Embroidery Studio there was no request the editor could
 * make at all — sending the config as read was refused, and dropping the
 * embroidery to get past that destroyed the design.
 *
 * The digest is the key's last segment (`orgs/<org>/projects/<project>/<sha>`),
 * which is what makes this recoverable without a second round trip. Sending it
 * is safe in the way sending the key is not: the server still builds the key
 * from its own facts about who is asking, so this restores the round trip
 * without widening what a client can address.
 */
export function costumeConfigForWrite(config: CostumeConfig): CostumeConfigWrite {
  const { embroidery, ...rest } = config;
  if (embroidery === null) return { ...rest, embroidery: null };
  const { sourceKey, ...design } = embroidery;
  /* A design whose settings were saved before any artwork has no key, and
     therefore no digest — a real state, and not the same as no design. */
  const sha = sourceKey === null ? null : sourceKey.split('/').pop() ?? null;
  return { ...rest, embroidery: { ...design, sourceSha256: sha } };
}

/** Every ParseError the API can return. Each has its own remedy panel. */
export type ParseErrorCode =
  | 'UNSUPPORTED_FORMAT'
  | 'SCANNED_PDF_NO_TEXT_LAYER'
  | 'EMPTY_DOCUMENT'
  | 'CORRUPT_FILE'
  | 'TOO_MANY_PAGES'
  | 'PDF_PASSWORD_REQUIRED'
  | 'PDF_PASSWORD_INCORRECT';

export interface ApiFailure {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
}

/** SHA-256 in the BROWSER, before anything is uploaded. */
export async function sha256(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * One key per USER ACTION, reused across every retry of that action.
 *
 * Generated when the user picks a file, not when the request is sent. A key
 * minted per request would be a different key on the retry, which is the same
 * as having no key at all — and the failure it exists to prevent is two
 * breakdowns and two bills from one double-click on bad wifi.
 */
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

/* ── garment measurement specifications: POM, sizing, grading, tolerance ──
 *
 * A DIFFERENT concept from CharacterMeasurements above. That is a body: what
 * a person measures. This is a garment: what a jacket measures, at every
 * size it is cut in. See packages/db/src/schema.ts for the full reasoning.
 */

export interface MeasurementCategory {
  id: string;
  name: string;
}

/**
 * WHERE ON A BODY a measurement is taken — a fixed, small vocabulary, matching
 * the CHECK on both region columns (0054, 0058, widened by 0060).
 *
 * THIS IS NOT THE LIST THE CROQUIS CAN RESIZE, and the difference is the point.
 * It used to be: the schematic figure was the only reader, so "somewhere a tape
 * goes" and "a shape the drawing can stretch" were the same nine words. A knee
 * and an ankle are measured on every trouser and every boot — and since 0060
 * the figure has geometry for both. Height and the two bust bands (0068) are
 * the ones it does NOT resize by: `SimulationRegion` in BodySimulationPanel.tsx
 * excludes them, so a measurement tagged to one is stored, typed, tagged and
 * reported in the table, and moves nothing on the croquis.
 */
export type BodyRegion =
  | 'neck' | 'shoulder' | 'chest' | 'waist' | 'hip' | 'sleeve' | 'inseam' | 'thigh'
  | 'knee' | 'ankle' | 'length'
  /* 0068: three more places a tape goes, and — unlike the knee and the ankle
     — not three more shapes. Height is stature, not a girth; the bust bands
     have no warp geometry. `SimulationRegion` excludes them, by name. */
  | 'height' | 'upper-bust' | 'under-bust';

/**
 * How a measurement was taken, stored per measurement (migration 0058).
 *
 * A circumference is not the distance between its two endpoints, so this is
 * a fact about the measurement, not a property of its region — which is what
 * lets a custom "Bicep girth" be a girth without the region vocabulary
 * having to grow a bicep.
 */
export type MeasurementType = 'point_to_point' | 'circumference';

/** The regions conventionally measured as a girth. Used to PROPOSE a type
 * when somebody picks a region — never to decide one that is already
 * stored. */
export const CIRCUMFERENCE_BY_CONVENTION: ReadonlySet<BodyRegion> =
  new Set<BodyRegion>(['neck', 'chest', 'waist', 'hip', 'thigh', 'upper-bust', 'under-bust']);

/**
 * Every landmark, HEAD TO TOE — so a picker reads like a body rather than like
 * an alphabetised list, which is how anybody scanning for "waist" actually
 * looks for it.
 *
 * Spelled here once. Both the table's region column and the actor workspace's
 * measure bar offer this list, and they used to hold a copy each: two lists
 * that must agree, edited in two files, is the drift this codebase keeps
 * finding in other clothes. `Record<BodyRegion, string>` below makes the
 * labels exhaustive by construction, so a region added to the type cannot
 * reach a control unnamed.
 */
export const BODY_REGIONS_HEAD_TO_TOE: readonly BodyRegion[] = [
  /* Height first: it is the whole body, and it is where a measurement sheet
     starts. The bust bands sit either side of the chest, as they do on one. */
  'height', 'neck', 'shoulder', 'upper-bust', 'chest', 'under-bust', 'sleeve',
  'waist', 'hip', 'thigh', 'inseam', 'knee', 'ankle', 'length',
];

export const REGION_LABELS: Record<BodyRegion, string> = {
  neck: 'Neck', shoulder: 'Shoulder', chest: 'Chest', sleeve: 'Sleeve / Arm',
  waist: 'Waist', hip: 'Hip', thigh: 'Thigh', inseam: 'Inseam',
  knee: 'Knee', ankle: 'Ankle', length: 'Length',
  /* The measurement table's own words, so the two surfaces say the same. */
  height: 'Height', 'upper-bust': 'Upper bust', 'under-bust': 'Under bust',
};

export const MEASUREMENT_TYPE_LABELS: Record<MeasurementType, string> = {
  point_to_point: 'Point-to-point',
  circumference: 'Circumference',
};

/**
 * The type a region is USUALLY measured as — a proposal for a control's
 * initial value, never a derivation of one already stored.
 *
 * The distinction is the whole of Phase 1: a bicep girth is a girth, and no
 * rule about regions could ever know that, so what a person chose beats what a
 * convention expects. This exists only so the common case needs one click
 * instead of two.
 */
export function proposedTypeFor(region: BodyRegion | null): MeasurementType {
  return region !== null && CIRCUMFERENCE_BY_CONVENTION.has(region)
    ? 'circumference'
    : 'point_to_point';
}

/**
 * One garment of a costume (0062) — a shirt, a jacket, a pair of trousers.
 *
 * It carries no measurements, deliberately. The body is `specification_poms`,
 * once, and every garment derives from it: a garment measurement is
 * `body + ease`, computed and never stored. A measurement here would be the
 * second body this whole model refuses.
 */
/**
 * WHERE A RECURRING COSTUME PIECE IS USED (0063).
 *
 * One entry per fitting, so a piece worn in three scenes has three. The scene
 * is named by its SLUG and by the number the script actually prints — never by
 * a position. A spec script has no scene numbers, the parser refuses to invent
 * them, and `#{index + 1}` on a costume sheet is a number an AD has never seen.
 */
export interface GarmentIdentityUsage {
  specificationId: string;
  specificationName: string;
  sceneId: string | null;
  sceneSlug: string | null;
  sceneDisplayNumber: string | null;
}

/**
 * A RECURRING COSTUME PIECE — "Black Leather Jacket" (0063).
 *
 * The thing that is the same across scenes. It owns the name, the type and the
 * fit a scene inherits when it has said nothing; it owns no measurements, and
 * no per-scene state at all — visibility, order, scene notes and an overriding
 * fit all belong to the fitting, because all four legitimately differ between
 * two uses of one jacket.
 */
export interface GarmentIdentity {
  id: string;
  projectId: string;
  name: string;
  garmentType: GarmentType | null;
  defaultFitProfile: FitProfile;
  notes: string | null;
  /** Only the regions set ON THE PIECE. Absent means the fit profile answers —
   * the same convention, and the same reason, as everywhere else. */
  easeDefaults: Record<string, number>;
  usage: GarmentIdentityUsage[];
}

/**
 * ONE GARMENT IN ONE COSTUME — a FITTING, once 0063 gave pieces their own row.
 *
 * It carries no measurements, deliberately. The body is `specification_poms`,
 * once, and every garment derives from it: a garment measurement is
 * `body + ease`, computed and never stored.
 *
 * `name` and `fitProfile` are NULLABLE, and NULL means one thing in both: THE
 * PIECE ANSWERS THIS. A null name is not a garment nobody named — it is a
 * garment that keeps no name of its own, so a rename of the piece cannot fail
 * to reach it. A null fit is this scene inheriting the piece's default, which
 * is a different fact from a scene that happens to have chosen the same value.
 */
export interface SpecificationGarment {
  id: string;
  /** The recurring piece this is a use of, or null for a garment that exists
   * only in this costume. */
  identityId: string | null;
  /** That piece, resolved — sent with the fitting because a fitting whose name
   * is null cannot be read without it. */
  identity: GarmentIdentity | null;
  /** This garment's OWN name, or null when `identity` supplies it. Never the
   * type's label by necessity: the name is what gets said in a fitting room,
   * the type is what decides which regions carry an allowance. */
  name: string | null;
  /** Null means the neutral base layer for an unlinked garment, and means
   * "the piece decides" for a linked one. */
  garmentType: GarmentType | null;
  /** THIS SCENE'S fit, or null to follow the piece's default. */
  fitProfile: FitProfile | null;
  sortOrder: number;
  /** Whether this layer is DRAWN — never whether it exists. Per FITTING, so
   * hiding a jacket in scene 14 leaves it visible in scene 12. */
  visible: boolean;
  /** THIS SCENE'S note — "sleeves rolled". Never the piece's general one. */
  notes: string | null;
  /** This garment's own hand-set allowances for THIS scene, same shape and same
   * meaning as the specification's: absent means an inherited answer decides. */
  easeOverrides: Record<string, number>;
}

export type SimulationBodyKind = 'man' | 'woman' | 'kid';
export type SpecificationSection = 'upper' | 'bottom';
export type SpecificationStatus = 'draft' | 'final';

export interface PomDefinition {
  id: string;
  name: string;
  code: string;
  description: string | null;
  categoryId: string | null;
  categoryName: string | null;
  /** Which body-simulation region this POM drives, if tagged. Null is
   * common and fine — the simulation falls back to matching the POM's name. */
  bodyRegion: BodyRegion | null;
}

/** A calculated cell is safe to overwrite whenever the base or grade changes;
 * an override never is — this is the field that says which a cell is. */
export type PomValueSource = 'calculated' | 'override';

export interface PomCellValue {
  valueCm: number;
  source: PomValueSource;
}

/** Which technical view a measurement was taken on. All three render the
 * same neutral scaled grid today — see MeasurementCanvas — the column exists
 * so a real front/side/back illustration can replace it without a migration. */
export type SketchView = 'front' | 'side' | 'back';

/** Where a measurement's number came from (0131, `specification_poms.value_source`). */
export type ValueSource = 'typed' | 'sketch' | 'preset' | 'projection' | 'copied';
/**
 * What the printed sheet says about each source — on EVERY row, never only the
 * doubtful ones: marking a projection and leaving a preset unmarked would teach
 * a reader that unmarked means measured, which a preset is not either.
 */
export const VALUE_SOURCE_LABELS: Record<ValueSource, string> = {
  typed: 'Typed',
  sketch: 'From points placed on the grid or a photo',
  preset: 'From a body-type preset, not measured',
  projection: 'From a projection, not measured',
  copied: 'Copied from a person’s measurements',
};
/** A value written before 0131 — said, not guessed. */
export const VALUE_SOURCE_UNRECORDED = 'source not recorded';
/** Where a tolerance came from (0131, `specification_poms.tolerance_source`). */
export type ToleranceSource = 'house' | 'block' | 'fabric' | 'fitting' | 'typed';
export const TOLERANCE_SOURCES: readonly ToleranceSource[] = ['house', 'block', 'fabric', 'fitting', 'typed'];
export const TOLERANCE_SOURCE_LABELS: Record<ToleranceSource, string> = {
  house: 'house standard', block: 'pattern block', fabric: 'fabric behaviour',
  fitting: 'decided at a fitting', typed: 'typed, no reason given',
};
/** A tolerance with no recorded source — the demo seed's, and every one before 0131. */
export const TOLERANCE_SOURCE_UNSTATED = 'source not stated';

/**
 * One measured point within a specification — a table row, AND (when it
 * carries sketch coordinates) a line on the measurement canvas. The same
 * record either way: `pomDefinitionId`/`pomName`/`pomCode` are null until
 * the user names the measurement, which happens AFTER it is placed, not
 * before — the click pair is what creates the row.
 */
export interface SpecificationPom {
  id: string;
  pomDefinitionId: string | null;
  pomName: string | null;
  pomCode: string | null;
  /** The value AT the specification's base size. Derived from the sketch
   * points and the spec's scale when the POM has coordinates; a plain typed
   * number otherwise — the two are indistinguishable once stored. */
  baseValueCm: number;
  /** Delta applied per size step outward from the base, in both directions.
   * Null means ungraded — every size reads as the base value. */
  gradeIncrementCm: number | null;
  /** A manufacturing allowance, never blended into the calculated value. */
  toleranceCm: number | null;
  notes: string | null;
  sortOrder: number;
  /** Keyed by size label — every size the specification currently lists. */
  values: Record<string, PomCellValue>;

  /** Which technical view this measurement's points live on. */
  view: SketchView;
  /** Grid units, not pixels — meaningful across a canvas resize or a future
   * illustration swap. All four null together means "not placed on the
   * sketch" (nothing creates a POM that way today, but nothing should have
   * to assume otherwise). */
  startX: number | null;
  startY: number | null;
  endX: number | null;
  endY: number | null;
  /** Assigned once at creation ("A"/"B") and frozen — never re-derived from
   * position, so deleting one measurement never relabels another. */
  startLabel: string | null;
  endLabel: string | null;
  /** The body region of the POM this row is named after, if tagged — read
   * straight through from `pom_definitions.body_region` at fetch time.
   *
   * This is the LIBRARY's default, not this measurement's own answer. It is
   * still consulted, but only after `bodyRegion` below. */
  pomBodyRegion: BodyRegion | null;

  /**
   * What kind of measurement this is — a straight span, or a girth.
   *
   * Stored per measurement (migration 0058) rather than inferred from the
   * region, so a custom girth like "Bicep" is representable. Rows created
   * before 0058 read 'point_to_point', which is what they genuinely are.
   */
  measurementType: MeasurementType;

  /**
   * THIS measurement's own body region, set at creation. The body simulation
   * reads this FIRST — ahead of `pomBodyRegion` and ahead of any name match —
   * which is what makes a measurement drive its region regardless of what it
   * is called.
   *
   * Null means untagged: either a row predating 0058, or one whose region
   * nobody has chosen yet. Untagged is a real state and is shown as such,
   * never guessed at.
   */
  bodyRegion: BodyRegion | null;
  /**
   * WHERE THE NUMBER CAME FROM (0131): typed, two points placed on the grid or
   * a photo (`sketch`), a body-type `preset`, saved from Live Body
   * (`projection`), or `copied` from a person's measurements. Null on rows
   * written before 0131: "source not recorded", never a guess. Optional only
   * because pages build some measurements of their own; every one the API
   * returns carries it.
   */
  valueSource?: ValueSource | null;
  /** Where the tolerance came from (0131); null prints "source not stated". */
  toleranceSource?: ToleranceSource | null;
  /**
   * WHERE THIS MEASUREMENT SITS ON THE REFERENCE PHOTOGRAPH (0059).
   *
   * Normalised to the image: (0,0) is its top-left, (1,1) its bottom-right.
   * Nothing about a viewport is stored, so zoom, pan, a resized window and a
   * changed layout cannot move the point — there is no screen quantity in the
   * value to go stale. `view` says which image the pair belongs to, which is
   * what makes Front and Side separate coordinate spaces.
   *
   * All four null together means "not marked on the actor". Independent of
   * `startX`..`endY`, which are grid units on the drawn sketch: a measurement
   * has one or the other, never a projection of one into the other.
   */
  anchorAx: number | null;
  anchorAy: number | null;
  anchorBx: number | null;
  anchorBy: number | null;
}

/**
 * What one unit of actor space is worth in centimetres, on ONE view.
 *
 * The two points somebody clicked and the real distance they said lies
 * between them are all kept, so a calibration can be read back and corrected;
 * `cmPerUnit` is derived server-side from exactly those, so the browser never
 * re-implements the rule.
 */
export interface SpecificationCalibration {
  view: SketchView;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  knownCm: number;
  /** knownCm / hypot(bx - ax, by - ay). Derived, never stored. */
  cmPerUnit: number;
}

/**
 * Every field below `characterId` is OPTIONAL CONTEXT, never required by the
 * core measurement engine — a spec with none of them set is a complete,
 * standalone size chart. See the schema's own comment on
 * `measurement_specifications` for why `sceneId` and `locationNote` are
 * independent of each other rather than one deriving the other.
 */
interface SpecificationContext {
  sceneId: string | null;
  sceneSlug: string | null;
  sceneLocation: string | null;
  locationNote: string | null;
  section: SpecificationSection | null;
  simulationBodyKind: SimulationBodyKind | null;
  status: SpecificationStatus;
}

export interface MeasurementSpecificationSummary extends SpecificationContext {
  id: string;
  name: string;
  sizeLabels: string[];
  baseSizeLabel: string;
  preferredUnit: 'cm' | 'in';
  categoryId: string | null;
  categoryName: string | null;
  characterId: string | null;
  characterName: string | null;
  pomCount: number;
  updatedAt: string;
}

/**
 * WHAT a costume is (0061). A CONTROLLED vocabulary, and not a second spelling
 * of `categoryName` — a category is free text a department invents to organise
 * its own specs, while this decides which body regions get an allowance at
 * all. The product defaults for each are in `lib/garment.ts`; this is only the
 * wire type, and it must stay in step with the CHECK on
 * `measurement_specifications.garment_type` and with the API's own list.
 */
export type GarmentType =
  | 'top' | 'tshirt' | 'blouse' | 'jacket' | 'dress'
  | 'trousers' | 'skirt' | 'shorts'
  | 'costume_top' | 'costume_bottom' | 'custom';

/** HOW MUCH room a garment has. No null: every garment has a fit whether or
 * not anybody chose one, which is why the column is NOT NULL with a default. */
export type FitProfile = 'fitted' | 'regular' | 'relaxed' | 'oversized';

/** A mark on the reference picture, as stored: `x` is null for a level
 * (crown, floor), which is a height and nothing else. Absence is the
 * starting place, unplaced — `referenceMarksFrom` fills the rest. */
export interface StoredReferenceMark { x: number | null; y: number; placed: boolean }

/** One view's reference person, as the API returns it. */
export interface SpecificationReference {
  id: string;
  /** Presigned and short-lived — minted on every read, never stored, and
   * never written back. */
  imageUrl: string;
  /** What the person said the picture is; `ReferenceSource` in
   * body-reference.ts, read back through `REFERENCE_SOURCES`. */
  source: string;
  /** Null means "where the marks put it". */
  face: { cx: number; cy: number; rx: number; ry: number } | null;
  marks: Record<string, StoredReferenceMark>;
}

export interface MeasurementSpecificationDetail extends SpecificationContext {
  id: string;
  projectId: string;
  /**
   * WHAT the costume is, and HOW MUCH room it has (0061).
   *
   * Deliberately on the DETAIL and not on `SpecificationContext`, which the
   * list summary also extends: the list query does not select these, and a
   * type that promised them there would be a field the summary never has.
   *
   * `garmentType` null means nobody has said, which is neither a garment nor
   * "no clothes" — the simulation draws its neutral base layer for it.
   */
  garmentType: GarmentType | null;
  fitProfile: FitProfile;
  /**
   * ONLY the regions somebody has overridden by hand. An ABSENT region means
   * "use the fit profile's own allowance", and that is a different fact from a
   * stored `0`, which means "this garment has no allowance here". Both are
   * legal and storable, so filling this map out with profile values would
   * destroy the distinction on arrival.
   */
  easeOverrides: Record<string, number>;
  /**
   * HOW FAR EACH EDGE OF THE BODY HAS BEEN BENT, keyed by curve.
   *
   * ONLY THE CURVES SOMEBODY BENT. A curve at rest has no entry — the database
   * refuses a stored zero — so an absent key means "its natural shape" rather
   * than "deliberately flat", and `body-curves.ts` fills the rest from its
   * catalogue.
   *
   * No view dimension, and that is deliberate: an `outline` curve is the
   * body's own edge, the same silhouette from in front and behind, so one bend
   * serves both. Which views show which curve is the catalogue's job.
   */
  bodyCurves: Record<string, number>;
  /**
   * THE POINTS A DESIGNER ADDED THEMSELVES, beside the predefined landmarks.
   *
   * `unknown` ON PURPOSE. Each entry is a stored document, and
   * `body-custom-points.ts` is the one reader that decides whether one is
   * loadable — it refuses a malformed point rather than repairing it, because
   * a coordinate moved to 0 is a point in the corner of the frame and nobody
   * can tell that from one somebody put there. Typing this as `CustomPoint[]`
   * would assert here what only that reader can establish.
   */
  customPoints: readonly unknown[];
  /**
   * ONLY THE LANDMARKS SOMEBODY MOVED, keyed by landmark.
   *
   * An absent key means "where the model puts it", not "deliberately at the
   * default" — `DEFAULT_POSITIONS` in `body-points.ts` fills the rest, and it
   * is a static catalogue so absence is well defined without asking the body
   * type, the measurements or a photograph.
   */
  landmarks: Record<string, { x: number; y: number }>;
  /**
   * THE REFERENCE PERSON, PER VIEW (0069): the picture, its label, the face
   * region and the marks a designer moved or placed on THAT picture. Null
   * where a view has no picture. The marks and the face hang off the row's
   * `id`, which is what a write names — a replaced picture is a new row.
   */
  references: { front: SpecificationReference | null; back: SpecificationReference | null };
  /**
   * EVERY GARMENT OF THIS COSTUME, in layer order.
   *
   * EMPTY IS THE ORDINARY CASE and it does not mean "no clothes": it means this
   * specification's own `garmentType`/`fitProfile` describe its one garment.
   * `resolveGarments` in lib/garment.ts is the single place that is turned back
   * into a garment, so nothing downstream ever branches on which kind it has.
   */
  garments: SpecificationGarment[];
  name: string;
  sizeLabels: string[];
  baseSizeLabel: string;
  preferredUnit: 'cm' | 'in';
  categoryId: string | null;
  categoryName: string | null;
  characterId: string | null;
  characterName: string | null;
  /** Grid units → centimetres for this spec's measurement canvas. */
  sketchScaleCmPerUnit: number;
  /** A presigned, short-lived read URL for each view's reference photo — null
   * when none has been uploaded, in which case the canvas draws its neutral
   * grid instead. Recomputed on every read; never cached across requests. */
  frontImageUrl: string | null;
  sideImageUrl: string | null;
  backImageUrl: string | null;
  /** One per calibrated view; a view with no entry has no scale yet, and
   * measurements marked on it read 0cm until one is set. */
  calibrations: SpecificationCalibration[];
  poms: SpecificationPom[];
}

/** The fields the optional Script → Scene picker needs — a thin slice of the
 * much larger rows `/v1/projects/:id/scripts` and `/v1/scripts/:id/scenes`
 * actually return. A project can hold more than one script (each upload is a
 * new draft, not a replacement — see scripts.ts's own comment on why scenes
 * are scoped to ONE script rather than unioned across a project), which is
 * why this is a two-step picker rather than one flat scene list. */
export interface ScriptSummary {
  id: string;
  filename: string | null;
  status: string;
}
export interface SceneSummary {
  id: string;
  slug: string;
  location: string | null;
}

/* ── moodboards: named collections of reference images ──
 *
 * NOT costume_images. There is no provider, no model, no cost field on a
 * moodboard image anywhere in this shape — every image here is a human
 * upload. See apps/api/src/routes/moodboards.ts and packages/db migration
 * 0073 for the full reasoning.
 */

/** The eight-value closed vocabulary 0079 adds, shared with Movie Merch's own
 * print-source picker — a reference categorised 'merchandise' reads as that
 * on both sides of the link. */
export const MOODBOARD_IMAGE_CATEGORIES = [
  'costume', 'fabric', 'color', 'print', 'embroidery', 'silhouette', 'merchandise', 'other',
] as const;
export type MoodboardImageCategory = (typeof MOODBOARD_IMAGE_CATEGORIES)[number];

/**
 * Title case for a reader; the wire value stays the lower-case vocabulary
 * word everywhere else — one spelling stored, one spelling computed for
 * display, never two independently typed.
 *
 * Phase 46: lives HERE, not in `MoodboardsWorkspace.tsx` (a `'use client'`
 * module), because it used to — and a server component (`app/students/
 * library/page.tsx`) importing a plain object export across that boundary
 * silently resolved to `undefined` at render time: no build error, no
 * crash, just every category card's own title rendering as empty text,
 * confirmed by a real browser screenshot showing eight blank-titled cards
 * reading only "none yet". `lib/api.ts` has no `'use client'` directive, so
 * both the client workspace and any server component can import this
 * value the same, ordinary way `MOODBOARD_IMAGE_CATEGORIES` itself
 * already was.
 */
export const MOODBOARD_IMAGE_CATEGORY_LABEL: Record<MoodboardImageCategory, string> = {
  costume: 'Costume', fabric: 'Fabric', color: 'Color', print: 'Print',
  embroidery: 'Embroidery', silhouette: 'Silhouette', merchandise: 'Merchandise', other: 'Other',
};

/** The ten-value closed vocabulary 0081 adds — WHAT one marked point on a
 * reference is about. Deliberately separate from `MOODBOARD_IMAGE_CATEGORIES`
 * above: that classifies the WHOLE image, this classifies ONE point on it. */
export const ANNOTATION_TYPES = [
  'garment', 'silhouette', 'neckline', 'sleeve', 'fabric',
  'print', 'embroidery', 'color', 'detail', 'other',
] as const;
export type AnnotationType = (typeof ANNOTATION_TYPES)[number];

/** A marked point on one reference image — WHAT (type/label), WHERE (x, y,
 * normalised 0-1 to the image, never a raw pixel coordinate so a marker
 * stays attached when the image is resized), and WHAT SHOULD HAPPEN
 * (comment, required). */
export interface MoodboardImageAnnotation {
  id: string;
  moodboardImageId: string;
  type: AnnotationType;
  label: string;
  comment: string;
  x: number;
  y: number;
  createdAt: string;
  updatedAt: string;
}

export interface MoodboardImage {
  id: string;
  contentHash: string;
  byteSize: number;
  mediaType: string;
  category: MoodboardImageCategory;
  note: string | null;
  createdAt: string;
  /** A storage object confirmed present at read time — never assumed from
   * the row existing. A missing object renders as a named state, never a
   * broken <img>. */
  available: boolean;
  url: string | null;
  annotations: MoodboardImageAnnotation[];
  /** 0085: where the picture came from. A Pinterest import keeps its
   * canonical link and the creator the page named — the picture is theirs. */
  sourceKind: MoodboardImageSourceKind;
  sourceUrl: string | null;
  sourceTitle: string | null;
  sourceAuthor: string | null;
  /** 0086: this image is the back view of that image (its front); null otherwise. */
  backOfImageId: string | null;
  /** 0090: a stock photo's photographer profile; null otherwise. */
  sourceAuthorUrl?: string | null;
  /** 0088: open comment threads on this image, and comments the signed-in person has not read. */
  openThreads?: number;
  unreadComments?: number;
}

export type MoodboardImageSourceKind = 'upload' | 'pinterest_link' | 'stock';

/** One AI version of a reference (0087). `seq` 1 is shown as v2: the original is v1. */
export interface MoodboardEdit {
  id: string;
  imageId: string;
  view: 'front' | 'back' | 'single';
  seq: number;
  runId: string;
  baseEditId: string | null;
  prompt: string;
  pinsSnapshot: { id: string; type: string; label: string; comment: string; x: number; y: number }[];
  width: number;
  height: number;
  provider: 'openai' | 'fake';
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** NULL is unknown, never zero. */
  costUsd: number | null;
  createdAt: string;
  available: boolean;
  url: string | null;
}

export interface MoodboardEditEstimate {
  views: {
    imageId: string; view: 'front' | 'back' | 'single'; pinCount: number; editable: boolean; calls: number;
    costPerCallUsd: number | null; assumedInputTokens?: number; thinlyMeasured?: boolean;
  }[];
  totalUsd: number | null;
  model: string;
  size: string;
  quality: string;
  provider: { state: 'fake' } | { state: 'openai'; model: string } | { state: 'unavailable'; reason: string };
  limit: { ceilingUsd: number; spentUsd: number; remainingUsd: number; period: string; includesFakeSpend: boolean };
}

/** 0088: comment threads on a moodboard image. */
export type ThreadAnchor =
  | { kind: 'image' }
  | { kind: 'pin'; removed: false; annotationId: string; pinNumber: number | null; label: string; x: number; y: number; snapshot: string | null }
  | { kind: 'pin'; removed: true; snapshot: string | null }
  | { kind: 'point'; x: number; y: number }
  | { kind: 'edit'; editId: string; seq: number | null; x: number | null; y: number | null };

export type ThreadComment =
  | { id: string; authorId: string; authorName: string; deleted: true; createdAt: string }
  | { id: string; authorId: string; authorName: string; deleted: false; body: string; createdAt: string; editedAt: string | null };

export interface CommentThread {
  id: string;
  imageId: string;
  view: 'front' | 'back' | 'single';
  anchor: ThreadAnchor;
  status: 'open' | 'resolved';
  resolvedBy: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  createdBy: string;
  createdAt: string;
  unread: number;
  comments: ThreadComment[];
}

export interface ThreadsResponse {
  threads: CommentThread[];
  openCount: number;
  resolvedCount: number;
  unreadCount: number;
  me: { id: string; role: 'owner' | 'admin' | 'designer' | 'viewer'; canWrite: boolean };
}

export interface OrgMember { id: string; displayName: string; role: string }

/** What the API can do for moodboards on this server. */
export interface MoodboardCapabilities {
  linkFetch: boolean;
  /** Pinterest connect is set up on this server (prompt 6). */
  pinterestConnect?: boolean;
  /** Outside production: the variables to set when it is not. */
  pinterestMissing?: string[];
  /** Stock photo search is set up on this server (prompt 7). */
  stockSearch?: boolean;
}

interface MoodboardBase {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  images: MoodboardImage[];
  imagesTotal: number;
  imagesAvailable: number;
  /** How many of `imagesTotal` are back views, folded into their front's card. */
  backViewCount: number;
  /**
   * 0234: pictures generated from the board's notes, newest first (at most twelve), and how many there are in all.
   * Never part of `images` or its counts: those are uploads only. Absent from an API older than 0234.
   */
  generated?: GeneratedBoardPicture[];
  generatedTotal?: number;
}

export type { GeneratedBoardPicture };

export type Moodboard =
  | (MoodboardBase & {
    subjectKind: 'character';
    characterId: string;
    characterName: string | null;
    scriptId: null;
    costumeKey: null;
  })
  | (MoodboardBase & {
    subjectKind: 'costume';
    characterId: null;
    scriptId: string;
    costumeKey: string;
    /** The costume_key no longer names a real costume in this script's
     * current breakdown — a split or merge can do this at any time. Reported,
     * never dropped and never silently re-keyed. */
    orphaned: boolean;
  });

export interface MoodboardListResponse {
  projectId: string;
  moodboards: Moodboard[];
  orphanedCount: number;
  /** 0234: whether pictures can be drawn from a board's notes, and by what. Absent from an older API. */
  imageService?: { ready: boolean; fake: boolean; model: string | null; label: string | null; message: string | null };
}

/**
 * A STUDY BOARD (packages/db 0085) — the Students workspace's own moodboard.
 *
 * About a question a student is researching, not a script row, so it carries
 * no character, script or costume key. Its pins are the same `MoodboardImage`
 * rows a production board holds, reached through the same image and
 * annotation routes. The four study fields belong to a study board only.
 * The Designer's `MoodboardListResponse` never contains one.
 */
export interface StudyBoard {
  id: string;
  name: string;
  /** What the board is for, in the student's own words. NULL until written. */
  brief: string | null;
  /** Mood words, at most `STUDY_BOARD_LIMITS.keywords`. Empty, never null. */
  keywords: string[];
  /** Lowercase `#rrggbb`, picked from the pins' own pixels or by hand. */
  palette: string[];
  /** The student's credits for the images. NULL until written. */
  sources: string | null;
  createdAt: string;
  updatedAt: string;
  images: MoodboardImage[];
  imagesTotal: number;
  imagesAvailable: number;
}

export interface StudyBoardListResponse {
  projectId: string;
  studyBoards: StudyBoard[];
}

/** The same numbers 0085's CHECKs and study-boards.ts enforce, so the form can
 * say a limit before the server has to refuse it. */
export const STUDY_BOARD_LIMITS = {
  name: 120,
  brief: 1000,
  sources: 2000,
  keywords: 12,
  keyword: 32,
  palette: 12,
} as const;

/**
 * The one-page production summary. EVERY FIGURE IS A COUNT.
 *
 * `null` means UNKNOWN and never 0 — a count with no evidence behind it is not
 * a count of zero, and the reason travels with the absence so a renderer
 * cannot show the gap without it.
 */
export interface SuspectedAlias {
  premises: string[];
  sharedTokens: string[];
  /** How many premises use the rarest shared token. 2 means a proper noun. */
  rarity: number;
}

export interface ShootTimeReport {
  eighthsPerDay: number | null;
  pagesPerDay: number | null;
  /**
   * PER SCENE — days, source and the Music flag with its reason.
   *
   * The API has returned this since the feature was built and the client type
   * did not carry it, so nothing could render it: a feature named "shoot time
   * per scene" delivering only totals. See docs/reachability.md.
   */
  scenes: {
    /** `slug` is the script's heading; a person's correction rides beside it (✎ Edit scene). */
    key: string; slug: string; headingCorrection?: HeadingCorrection | null;
    eighths: number | null; eighthsSource: string | null;
    days: number | null; unreliable: boolean; reason: string | null;
  }[];
  totals: {
    days: number | null; flaggedDays: number | null;
    unestimated: number; flagged: number;
  };
  byPremises: {
    premises: string; scenes: number; days: number | null; flagged: number;
    /** ALWAYS null. A production decision, absent from the screenplay. */
    shootingLocation: string | null;
    shootingLocationReason: string;
  }[];
  /** Non-null means no pace was set, and the page must say so. */
  cannotEstimate: string | null;
}

export interface ProductionSummary {
  scriptId: string;
  filename: string | null;
  breakdown: {
    source: 'parse' | 'edited';
    operations: number; merged: number; added: number; approved: number; conflicts: number;
    /** Scenes whose heading a person corrected; the counts read the script's heading. Absent from an older payload. */
    headingsCorrected?: number;
  };
  scenes: { total: number; omitted: number };
  cast: { speaking: number };
  locations: {
    premises: number; setups: number; withSubArea: number; bothIntAndExt: number;
    suspectedAliases: SuspectedAlias[];
  };
  pages: { physical: number | null; printed: { first: string; last: string } | null };
  eighths: {
    total: number | null; measured: number; estimated: number;
    unmeasurable: number; unknown: number;
  };
  intExt: { int: number; ext: number; other: number };
  timeOfDay: { day: number; night: number; other: number; none: number };
  costumes: { total: number; principal: number; supporting: number; incidental: number };
  /** Eighths x the production's pace. Its own object: it needs an outside input. */
  shootTime: ShootTimeReport;
  /**
   * A count of what a PERSON TAGGED, or null for UNKNOWN.
   *
   * Never detected — no convention exists to detect, and every breakdown tool
   * treats Music as a manual category. Null means nobody has tagged one yet,
   * which is UNKNOWN rather than 0.
   */
  songs: { count: number | null; taggedScenes: number; reason: string };
  /** The ONLY model-derived figures. Kept apart so a renderer cannot mix them in. */
  analysis: {
    scenesAnalysed: number; scenesTotal: number;
    providers: string[]; promptVersions: string[]; parserVersions: string[];
    fake: boolean; currentParserVersion: string; mixedPrompts: boolean;
    /** CONTENT: analyses whose scene text has changed since. This is the alarm. */
    describingChangedScenes: number;
    /** PROVENANCE: an older parser produced some of these. Informational. */
    olderParser: boolean;
  };
}

/**
 * The tagging vocabulary. DATA, not code — a fourteenth category is a row.
 *
 * Disabled categories are returned and rendered greyed out, the same rule the
 * sidebar follows for unbuilt pages: the shape of the product reads, and
 * nothing pretends to work.
 */
export interface ElementCategory {
  key: string;
  label: string;
  description: string;
  sort: number;
  enabled: boolean;
}

/**
 * One breakdown element, TAGGED BY A PERSON.
 *
 * `text` is what they highlighted. It is the evidence behind the count and the
 * thing propagation matches on — a count with no evidence is worth nothing,
 * the same rule as the costume support counts.
 */
export interface SceneTag {
  category: string;
  text: string;
  /** True when it came from confirming a propagation offer, not a fresh tag. */
  propagated: boolean;
  /** The log entry that applied it. */
  seq: number;
}

/**
 * Movie Merchandise — see packages/db migration 0080 and
 * apps/api/src/routes/merchandise.ts. No provider, no model, no cost column
 * anywhere here: a collection, a product and a design are production
 * bookkeeping, not model output.
 */

export interface MerchandiseCollection {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MerchandiseCollectionListResponse {
  projectId: string;
  collections: (MerchandiseCollection & { productCount: number })[];
}

export interface MerchandiseProduct {
  id: string;
  collectionId: string;
  productType: string;
  name: string;
  packSize: number;
  createdAt: string;
}

export interface MerchandiseProductListResponse {
  collection: MerchandiseCollection;
  products: MerchandiseProduct[];
}

export interface MerchandiseProductDetail {
  product: MerchandiseProduct;
  collection: MerchandiseCollection;
  project: { id: string; title: string } | null;
}

export type MerchView = 'front' | 'back';

/** The same closed placement vocabulary Embroidery Studio and this
 * product's print/embroidery placement controls both use. */
export const MERCH_PLACEMENT_PRESETS = [
  'left-chest', 'right-chest', 'centre-chest', 'sleeve', 'back', 'custom',
] as const;
export type MerchPlacementPreset = (typeof MERCH_PLACEMENT_PRESETS)[number];

export interface MerchPrintPlacement {
  preset: MerchPlacementPreset;
  x: number; y: number; scale: number; rotation: number;
}

export const EMBROIDERY_STYLES = ['flat', 'satin', 'puff'] as const;
export const EMBROIDERY_DENSITIES = ['low', 'medium', 'high'] as const;
export const EMBROIDERY_STITCH_LENGTHS = ['short', 'medium', 'long'] as const;
export const EMBROIDERY_THICKNESSES = ['fine', 'standard', 'heavy'] as const;

export interface MerchEmbroideryPlacement {
  preset: MerchPlacementPreset;
  x: number; y: number; scale: number; rotation: number;
}

/** What the server actually stored for one view's embroidery — never a raw
 * storage key, only the digest (`sourceSha256`) a later edit can resend to
 * keep the SAME artwork without re-uploading it. */
export interface MerchEmbroideryDesign {
  sourceSha256: string | null;
  sourceName: string | null;
  style: (typeof EMBROIDERY_STYLES)[number];
  density: (typeof EMBROIDERY_DENSITIES)[number];
  stitchLength: (typeof EMBROIDERY_STITCH_LENGTHS)[number];
  thickness: (typeof EMBROIDERY_THICKNESSES)[number];
  simplify: number;
  removeBackground: boolean;
  threadKeys: string[];
  placement: MerchEmbroideryPlacement;
}

/** One view's embroidery, resolved — `available`/`sourceUrl` reflect a
 * real storage check at read time, not an assumption. `null` when this
 * view never had embroidery settings saved at all (distinct from settings
 * saved with no artwork yet, which is `design.sourceSha256 === null`). */
export interface MerchResolvedEmbroidery {
  design: MerchEmbroideryDesign;
  available: boolean;
  sourceUrl: string | null;
}

/** A moodboard-image or generated-concept print source, resolved — only
 * ever non-null for the concept case (the moodboard case is resolved
 * client-side against the project's already-loaded moodboards, unchanged
 * since 0082). `orphaned` is true if the concept row itself was deleted. */
export interface MerchResolvedConceptPrintSource {
  kind: 'design_request_concept'; available: boolean; url: string | null; orphaned: boolean;
  /** The Design Request that produced this concept — lets the UI link
   * back to `/design-requests/[id]`, which already shows the full
   * provenance (reference, annotations, requested changes, concept
   * history) rather than duplicating any of it here. `null` only once the
   * concept itself has been deleted (`orphaned: true`) — nothing on this
   * design names which request produced it once that row is gone. */
  designRequestId: string | null;
}

/** One garment region's OWN print assignment, for ONE view — Phase 25
 * (moodboard only), extended to generated-concept sources in Phase 26, the
 * SAME two kinds the top-level print source already has. A moodboard-kind
 * entry is resolved client-side against the project's already-loaded
 * moodboards, unchanged since Phase 25; a concept-kind entry's `concept`
 * is resolved SERVER-SIDE, the identical shape `printSource`/
 * `backPrintSource` already carry at the top level. */
export interface MerchRegionPrint {
  kind: 'moodboard_image' | 'design_request_concept';
  moodboardImageId: string | null;
  conceptId: string | null;
  /** Non-null only when `kind` is `'design_request_concept'`. */
  concept: MerchResolvedConceptPrintSource | null;
  placement: MerchPrintPlacement;
}

/** Per-region, PER-VIEW print assignments, keyed by a region
 * `GARMENT_REGIONS` names for this product type — independent of the
 * top-level `print` field above (the whole-garment print) and independent
 * of `regionColors` (which is not view-scoped; this is). Empty for a design
 * saved before this field existed, identical to "no region has its own
 * print". */
export type MerchRegionPrintMap = Record<MerchView, Record<string, MerchRegionPrint>>;

export interface MerchandiseDesign {
  id: string;
  productId: string;
  name: string;
  garmentColorHex: string;
  /** The FRONT view's print source — named without a `front` prefix
   * because it predates the back view having one of its own; see the
   * migration's own header. */
  printSourceMoodboardImageId: string | null;
  printSourceDesignRequestConceptId: string | null;
  printSource: MerchResolvedConceptPrintSource | null;
  /** True whenever a print source WAS chosen for this view (either kind)
   * and its target row no longer resolves — a deleted moodboard image
   * reports this too, not only a deleted concept (whose own `printSource.
   * orphaned` already covered it). "Collect, do not apply": never
   * silently reset to "no print chosen". */
  printSourceOrphaned: boolean;
  backPrintSourceMoodboardImageId: string | null;
  backPrintSourceDesignRequestConceptId: string | null;
  backPrintSource: MerchResolvedConceptPrintSource | null;
  backPrintSourceOrphaned: boolean;
  /** The view last being edited when this design was saved — a UI
   * convenience, not a constraint on which view can be customised. */
  view: MerchView;
  /** Garment silhouette length — RECORDED, never rendered as a different
   * garment shape; no template draws a sleeveless/long-sleeve variant yet.
   * See `MerchandiseCustomizer.tsx`'s own honest note on this control. */
  sleeve: 'Short' | 'Long' | 'Sleeveless' | 'Raglan';
  /** True only for a design saved before independent front/back embroidery
   * existed, whose `embroideryApplied` flag was true — the artwork itself
   * was never persisted back then and cannot be recovered; this says a
   * fact about history without inventing the artwork. */
  legacyEmbroideryApplied: boolean;
  print: Record<MerchView, MerchPrintPlacement>;
  embroidery: Record<MerchView, MerchResolvedEmbroidery | null>;
  /** Per-region garment-colour overrides, keyed by a region
   * `apps/web/lib/merch-garments.ts`'s `GARMENT_REGIONS` names for this
   * product type (e.g. `{ collar: '#1b1b1b' }`) — applies to both views,
   * same as `garmentColorHex`. Empty for a design saved before this field
   * existed, which reads identically to "no region overridden". */
  regionColors: Record<string, string>;
  regionPrint: MerchRegionPrintMap;
  createdAt: string;
  updatedAt: string;
}

export interface MerchandiseDesignListResponse {
  product: MerchandiseProduct;
  designs: MerchandiseDesign[];
}

/**
 * A themed bundle (Phase 11) — a named grouping of several DIFFERENT
 * products within one collection. See migration 0084's own header: NOT
 * `packSize` (N identical units of ONE product) and not a replacement
 * for it. Membership is a PRODUCT, not a design — see
 * `MerchandiseBundleItem.design`'s own comment for why.
 */
export interface MerchandiseBundle {
  id: string;
  collectionId: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MerchandiseBundleSummary extends MerchandiseBundle {
  itemCount: number;
}

export interface MerchandiseBundleItem {
  /** The membership row's own id — used nowhere except internally; removal
   * and reordering both address a member by `productId`, never by this. */
  itemId: string;
  productId: string;
  productName: string;
  productType: string;
  packSize: number;
  /** Display order only, Phase 9's own convention extended here — never a
   * quantity. See migration 0084's own header. */
  position: number;
  /** The product's most recently updated saved design, "where available" —
   * `null` is a real, legitimate, honestly-reported state: a product can
   * be bundled before it has ever been customised. Never fabricated. */
  design: { id: string; name: string; garmentColorHex: string } | null;
}

export interface MerchandiseBundleDetail extends MerchandiseBundle {
  items: MerchandiseBundleItem[];
}

export interface MerchandiseBundleListResponse {
  collection: MerchandiseCollection;
  bundles: MerchandiseBundleSummary[];
}

/**
 * Reference -> Annotation -> Design Request -> (optional) Generated Concept.
 * See packages/db migration 0081 and apps/api/src/routes/design-requests.ts.
 */

export const DESIGN_REQUEST_TARGET_KINDS = ['unset', 'merchandise', 'costume'] as const;
export type DesignRequestTargetKind = (typeof DESIGN_REQUEST_TARGET_KINDS)[number];

export interface DesignRequestReference {
  id: string;
  moodboardId: string;
  moodboardName: string;
  mediaType: string;
  available: boolean;
  url: string | null;
}

export interface DesignRequestAnnotation {
  id: string;
  type: AnnotationType;
  label: string;
  comment: string;
  x: number;
  y: number;
}

export interface DesignRequestConcept {
  id: string;
  width: number;
  height: number;
  provider: string;
  model: string;
  prompt: string;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  createdAt: string;
  available: boolean;
  url: string | null;
}

export interface DesignRequest {
  id: string;
  projectId: string;
  /** Null when the request has no reference, or its reference was deleted —
   * the two cases are not distinguished (see the API route's own comment on
   * why a flag claiming to mean the second would mean the first just as
   * often). The UI treats both as "no reference to show". */
  reference: DesignRequestReference | null;
  requestedChanges: string;
  annotations: DesignRequestAnnotation[];
  targetKind: DesignRequestTargetKind;
  targetMerchandiseProductId: string | null;
  targetMerchandiseProductName: string | null;
  /** The product's own collection — needed to link straight to its
   * customiser (`/merchandise/[collectionId]/products/[productId]`) when
   * handing a concept forward as a print source. Null whenever the product
   * id itself is. */
  targetMerchandiseCollectionId: string | null;
  targetScriptId: string | null;
  targetCostumeKey: string | null;
  /** True for a 'merchandise' target whose product was deleted, or a
   * 'costume' target whose costumeKey no longer resolves against the
   * script's current breakdown — reported, never silently dropped or
   * re-keyed, the same way a moodboard costume board reports an unresolved
   * costume_key. */
  targetOrphaned: boolean;
  concepts: DesignRequestConcept[];
  createdAt: string;
  updatedAt: string;
}

export interface DesignRequestListResponse {
  projectId: string;
  designRequests: DesignRequest[];
}
