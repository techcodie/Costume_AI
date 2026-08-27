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

export type EighthsSource = 'measured' | 'estimated';
export type SceneKind = 'standard' | 'montage' | 'series_of_shots' | 'intercut';

export interface SceneCharacter {
  cue: string;
  speaking: boolean;
  physicallyPresent: boolean;
  /** As printed: (V.O.), (O.S.), (CONT'D). */
  extensions: string[];
  lineCount?: number;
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
}

export interface Script {
  id: string;
  filename: string | null;
  status: string;
  sourceFormat: string;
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
  firstSceneId: string | null;
  /** Every printed spelling the parser saw. Not resolved — that is the LLM's job. */
  aliases: string[];
  costumeCount: number;
  /** A boolean, not the numbers: the roster only asks whether anyone was measured. */
  hasMeasurements: boolean;
}

/** Where a character appears, with the presence flag from the join row. */
export interface CharacterAppearance {
  sceneId: string;
  scriptId: string;
  index: number;
  displayNumber: string | null;
  slug: string;
  speaking: boolean;
  /** False when every appearance is (V.O.) — heard, not seen, needs no costume. */
  physicallyPresent: boolean;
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
  /** Free text: "9 US", "42 EU". Not a linear unit, so not converted. */
  shoeSize: string | null;
  preferredUnit: 'cm' | 'in';
  notes: string | null;
  updatedAt: string;
}

export interface CostumeConfig {
  colors: { primary: string | null; secondary: string | null; accent: string | null };
  fabric: { material: string | null; custom: string | null };
  components: {
    top: string | null; bottom: string | null;
    outerwear: string | null; footwear: string | null;
  };
  accessories: string[];
}

export interface Costume {
  id: string;
  name: string;
  /** "Casual", "Formal" — a variation is a sibling row, not a nested thing. */
  variationLabel: string | null;
  status: 'draft' | 'approved';
  /** Optional: a costume can be a general look with no single scene. */
  sceneId: string | null;
  config: CostumeConfig;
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
};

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

/** A fixed, small vocabulary — the schematic body-simulation panel only
 * knows how to resize these regions. See BodySimulationPanel.tsx. */
export type BodyRegion =
  | 'neck' | 'shoulder' | 'chest' | 'waist' | 'hip' | 'sleeve' | 'inseam' | 'thigh' | 'length';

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
   * straight through from `pom_definitions.body_region` at fetch time. */
  pomBodyRegion: BodyRegion | null;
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

export interface MeasurementSpecificationDetail extends SpecificationContext {
  id: string;
  projectId: string;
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
