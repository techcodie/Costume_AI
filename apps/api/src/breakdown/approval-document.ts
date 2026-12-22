/**
 * THE BREAKDOWN AS A DOCUMENT FOR THE DIRECTOR — frozen, compared, described.
 *
 * Pure: no database. `routes/breakdown-approvals.ts` builds the export with the
 * same `breakdownExport` the Master Costume Breakdown prints from, and hands it
 * here to be frozen into the version a director approves.
 *
 * ── FROZEN BY DERIVED KEY, NEVER BY ROW ──
 *
 * `ExportScene.id` is a scene ROW id, and scene rows are deleted and re-inserted
 * on every re-parse. A version that kept one would hold a reference that stops
 * resolving at the next re-parse and says nothing when it does. So the freeze
 * drops it, every scene is named by its derived key (p:/m:/a:), and a scene
 * whose key is not derived is a THROW, not a skip: continuing would send a
 * director a document that is confidently wrong about which scene is which.
 * The database refuses the same two things (0233), so neither check is the only
 * one.
 *
 * ── CHANGES BETWEEN VERSIONS ARE MATCHED BY KEY ──
 *
 * Never by slug — `INT. WAR ROOM - NIGHT` can head two scenes of one script —
 * and never by position, which every added scene shifts.
 */
import type { BreakdownExport, ExportCostume, ExportScene } from './export-view.js';

/** The format of `breakdown_approvals.document`. A page that does not know a schema refuses rather than guesses. */
export const DOCUMENT_SCHEMA = 1;

/** p:<fingerprint>, m:<hash> or a:<seq> — the three derived scene keys, and nothing else. */
export const DERIVED_SCENE_KEY = /^(p|m|a):[^\n]+$/;

/** A scene as it is frozen: everything the sheet prints, and no row id. */
export type FrozenScene = Omit<ExportScene, 'id'>;

export interface FrozenBreakdown {
  schema: typeof DOCUMENT_SCHEMA;
  /** The studio's printed name when it was sent: the letterhead. */
  studioName: string;
  /** The studio is sample data (orgs.source = 'demo'), so the document says so. */
  sample: boolean;
  projectTitle: string;
  scriptFilename: string | null;
  parserVersion: string | null;
  /** When the breakdown was read for this version. */
  builtAt: string;
  headingsTimed: BreakdownExport['headingsTimed'];
  storyDayCount: number | null;
  scenesNotAnalysed: number;
  unresolvableSpanKeys: number;
  allEighthsMeasured: boolean;
  elementCategories: BreakdownExport['elementCategories'];
  scenes: FrozenScene[];
}

/** There is nothing to send: a script with no scenes. A 409, never a version of zero scenes. */
export class NothingToSend extends Error {
  constructor() {
    super('This script has no scenes, so there is no breakdown to send.');
    this.name = 'NothingToSend';
  }
}

/**
 * Freeze the export into the document a director reads.
 *
 * Throws `impossible:` on a scene key that is not derived, or on one key twice:
 * `breakdownKeyOf` falls back to the row id when a scene has no fingerprint, and
 * a version holding that would stop naming its scene at the next re-parse.
 */
export function freezeBreakdown(exported: BreakdownExport, studio: { studioName: string; sample: boolean }): FrozenBreakdown {
  if (exported.scenes.length === 0) throw new NothingToSend();
  const seen = new Set<string>();
  const scenes: FrozenScene[] = exported.scenes.map(({ id: _rowId, ...scene }) => {
    if (!DERIVED_SCENE_KEY.test(scene.key)) {
      throw new Error(`impossible: scene ${scene.identifier} is keyed "${scene.key}", which is not a derived key (p:/m:/a:). A version keyed on it would stop naming its scene at the next re-parse.`);
    }
    if (seen.has(scene.key)) {
      throw new Error(`impossible: the scene key ${scene.key} appears twice in one breakdown. Two rows would answer to one name.`);
    }
    seen.add(scene.key);
    return scene;
  });
  return {
    schema: DOCUMENT_SCHEMA,
    studioName: studio.studioName,
    sample: studio.sample,
    projectTitle: exported.projectTitle,
    scriptFilename: exported.filename,
    parserVersion: exported.parserVersion,
    builtAt: exported.generatedAt,
    headingsTimed: exported.headingsTimed,
    storyDayCount: exported.storyDayCount,
    scenesNotAnalysed: exported.scenesNotAnalysed,
    unresolvableSpanKeys: exported.unresolvableSpanKeys,
    allEighthsMeasured: exported.allEighthsMeasured,
    elementCategories: exported.elementCategories,
    scenes,
  };
}

/**
 * WHO IS RESPONSIBLE FOR EACH FIELD OF A FROZEN SCENE.
 *
 * Typed over every key, so a field added to the export without a provenance
 * class fails the typecheck rather than reaching a director unattributed.
 *   parser   read from the script by the deterministic parser
 *   people   decided by somebody on the production
 *   model    written by a language model
 *   mixed    carries more than one (a costume: span derived, garments named by a model, attributes chosen by people)
 *   derived  counted or arranged by us from the above
 */
export const SCENE_FIELD_SOURCE: Readonly<Record<keyof FrozenScene, 'parser' | 'people' | 'model' | 'mixed' | 'derived'>> = {
  key: 'derived',
  identifier: 'parser',
  identifierFrom: 'derived',
  slug: 'parser',
  intExt: 'parser',
  location: 'parser',
  timeOfDayRaw: 'parser',
  timeOfDay: 'derived',
  timeOfDayInherited: 'derived',
  headingCorrection: 'people',
  printedPageStart: 'parser',
  pageStart: 'parser',
  pageFrom: 'derived',
  eighths: 'parser',
  eighthsSource: 'derived',
  omitted: 'parser',
  storyDay: 'mixed',
  cast: 'parser',
  costumes: 'mixed',
  brief: 'model',
  analysed: 'derived',
  elements: 'people',
};

/** The counts behind "How this breakdown was made". Every figure carries its denominator. */
export interface DocumentProvenance {
  scenes: number;
  /**
   * Scenes READ FROM THE SCRIPT (p:) whose number the script prints. A scene added or merged by hand carries a number
   * the edit layer made (47A, 12M) or our position; the export calls a non-null number printed, so the key decides.
   */
  numbersPrinted: number;
  /** Scenes whose page number the script prints (the rest are our physical count, marked). */
  pagesPrinted: number;
  /**
   * Scenes where a character in the scene speaks — on camera or heard off-screen (O.S.) — read from the cues. The
   * frozen cast is those physically present, so a voice-over (V.O.) is not counted, and a cue with only a
   * parenthetical under it is not speech.
   */
  scenesWithCast: number;
  /** Scenes somebody added by hand (a:) or made by merging (m:). */
  addedByHand: number;
  mergedByHand: number;
  /** Scenes whose heading a person corrected (INT/EXT, place or time). The script's own heading is printed beside each. */
  headingsCorrected: number;
  storyDays: { observed: number; assumed: number; chosen: number; none: number };
  /** Elements a person tagged, and the scenes carrying at least one. */
  taggedElements: number;
  taggedScenes: number;
  /** Attributes a designer chose, and condition states built, over distinct costumes. */
  chosenAttributes: number;
  states: number;
  /** Distinct costumes (by key), and how many have a garment list a model wrote. */
  costumes: number;
  costumesDescribed: number;
  /** Scenes with a costume brief a model wrote, of those analysed. */
  briefs: number;
  analysed: number;
}

export function documentProvenance(doc: Pick<FrozenBreakdown, 'scenes'>): DocumentProvenance {
  /* A costume spans scenes and is repeated on each; it is counted ONCE, by key. */
  const costumes = new Map<string, ExportCostume>();
  for (const scene of doc.scenes) {
    for (const c of scene.costumes) if (!costumes.has(c.key)) costumes.set(c.key, c);
  }
  const garments = [...costumes.values()].flatMap((c) => c.garments);
  const days = { observed: 0, assumed: 0, chosen: 0, none: 0 };
  for (const s of doc.scenes) {
    if (s.storyDay === null) days.none += 1;
    else days[s.storyDay.provenance] += 1;
  }
  return {
    scenes: doc.scenes.length,
    numbersPrinted: doc.scenes.filter((s) => s.key.startsWith('p:') && s.identifierFrom === 'printed').length,
    pagesPrinted: doc.scenes.filter((s) => s.pageFrom === 'printed').length,
    scenesWithCast: doc.scenes.filter((s) => s.cast.some((c) => c.speaking)).length,
    addedByHand: doc.scenes.filter((s) => s.key.startsWith('a:')).length,
    mergedByHand: doc.scenes.filter((s) => s.key.startsWith('m:')).length,
    headingsCorrected: doc.scenes.filter((s) => (s.headingCorrection ?? null) !== null).length,
    storyDays: days,
    taggedElements: doc.scenes.reduce((n, s) => n + s.elements.reduce((m, g) => m + g.items.length, 0), 0),
    taggedScenes: doc.scenes.filter((s) => s.elements.some((g) => g.items.length > 0)).length,
    chosenAttributes: garments.reduce((n, g) => n + g.chosen.length, 0),
    states: garments.reduce((n, g) => n + g.states.length, 0),
    costumes: costumes.size,
    costumesDescribed: [...costumes.values()].filter((c) => c.described).length,
    briefs: doc.scenes.filter((s) => s.brief !== null).length,
    analysed: doc.scenes.filter((s) => s.analysed).length,
  };
}

/** What a scene's row can differ in between two versions. */
/**
 * Does the breakdown print a number for any scene? The send preview's answer, read from every frozen scene — never
 * from the few a change list names, which can all be unprinted in a numbered script (web lib/format.ts
 * `numbersAnyScene` reads the sent document the same way).
 */
export function numbersAnyScene(doc: { scenes: readonly { identifierFrom: 'printed' | 'position' }[] }): boolean {
  return doc.scenes.some((s) => s.identifierFrom === 'printed');
}

/**
 * A PARSE THAT SAYS IT IS NOT A BREAKDOWN IS NOT SENT AS ONE. Keyed by the parser's own warning codes, as stored on
 * the script. The whole document returned as one scene would freeze as one row covering every page and speaker,
 * under a provenance line saying its scenes were found by fixed rules; the three not-a-screenplay readings took no
 * scenes at all, and are refused here in words rather than as an empty breakdown.
 */
type UnsendableCode = 'whole_document_one_scene' | 'two_column_av_script' | 'stage_play_script' | 'inline_speech_no_headings';
const UNSENDABLE: Readonly<Record<UnsendableCode, string>> = {
  whole_document_one_scene:
    'This script was read as one scene covering the whole document, because no line in it could be confirmed as the '
    + 'start of a scene. One scene with every page and every speaker in it is not a breakdown, so it cannot be sent '
    + 'for approval. If this is a screenplay, choosing its heading format in Scene Studio may let its scenes be found.',
  two_column_av_script:
    'This script was read as a two-column audio/visual script, so no scenes or cast were taken from it and there is '
    + 'no breakdown to send. If it is a screenplay, choose its heading format in Scene Studio and it will be read as one.',
  stage_play_script:
    'This script was read as a stage play, so no scenes or cast were taken from it and there is no breakdown to send. '
    + 'If it is a screenplay, choose its heading format in Scene Studio and it will be read as one.',
  inline_speech_no_headings:
    'This document has no scene headings and its speech is typed after each name on the same line, so it was not read '
    + 'as a screenplay: no scenes or cast were taken from it and there is no breakdown to send. If it is a screenplay, '
    + 'choose its heading format in Scene Studio and it will be read as one.',
};

/** Why this script's breakdown may not be sent, from its stored parse warnings; null when nothing in them refuses. */
export function sendRefusal(warnings: unknown): string | null {
  if (!Array.isArray(warnings)) return null;
  for (const w of warnings) {
    const code: unknown = typeof w === 'object' && w !== null ? (w as { code?: unknown }).code : undefined;
    if (
      code === 'whole_document_one_scene' || code === 'two_column_av_script' || code === 'stage_play_script'
      || code === 'inline_speech_no_headings'
    ) return UNSENDABLE[code];
  }
  return null;
}

export const CHANGE_PARTS = ['number', 'heading', 'length', 'cast', 'story day', 'elements', 'costumes', 'brief', 'omitted'] as const;
export type ChangePart = (typeof CHANGE_PARTS)[number];

/** A scene as a change list names it: by its key, with the identifier the row prints and where that came from. */
export interface SceneRef { key: string; identifier: string; identifierFrom: 'printed' | 'position' }

export interface BreakdownChanges {
  added: SceneRef[];
  removed: SceneRef[];
  changed: (SceneRef & { parts: ChangePart[] })[];
  unchanged: number;
}

const ref = (s: FrozenScene): SceneRef => ({ key: s.key, identifier: s.identifier, identifierFrom: s.identifierFrom });

/**
 * A costume as it is compared. The reading aids that shift when something ELSE
 * changes — its ordinal, how many the character has, the scene it continues
 * from — are left out, so adding one scene at the top does not report every
 * costume below it as changed.
 */
const costumeFacts = (c: ExportCostume): unknown => [
  c.key, c.character, c.isFirstScene, c.sceneCount, c.described, c.note,
  c.question === null ? null : [c.question.fromDay, c.question.toDay, c.question.boundary],
  c.garments.map((g) => [g.item, g.specified.map((a) => `${a.kind}:${a.word}`), g.chosen.map((a) => `${a.kind}:${a.word}`), g.states, g.contingent]),
];

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function partsChanged(older: FrozenScene, newer: FrozenScene): ChangePart[] {
  const parts: ChangePart[] = [];
  // A position shifts whenever a scene is added above, so only a number the script PRINTS is compared.
  const printed = older.identifierFrom === 'printed' || newer.identifierFrom === 'printed';
  if (printed && (older.identifier !== newer.identifier || older.identifierFrom !== newer.identifierFrom)) parts.push('number');
  // A person's correction to the heading is a change to the heading a director reads. Absent on an older version = none.
  const corrected = (s: FrozenScene): string | null => s.headingCorrection?.heading ?? null;
  if (!same([older.slug, older.intExt, older.location, older.timeOfDayRaw, corrected(older)], [newer.slug, newer.intExt, newer.location, newer.timeOfDayRaw, corrected(newer)])) parts.push('heading');
  if (!same([older.eighths, older.pageStart, older.printedPageStart], [newer.eighths, newer.pageStart, newer.printedPageStart])) parts.push('length');
  if (!same(older.cast, newer.cast)) parts.push('cast');
  if (!same(older.storyDay === null ? null : [older.storyDay.index, older.storyDay.provenance], newer.storyDay === null ? null : [newer.storyDay.index, newer.storyDay.provenance])) parts.push('story day');
  const elements = (s: FrozenScene): string[] => s.elements.flatMap((g) => g.items.map((i) => `${g.category}\u0000${i.text}`)).sort();
  if (!same(elements(older), elements(newer))) parts.push('elements');
  const costumes = (s: FrozenScene): unknown[] => [...s.costumes].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)).map(costumeFacts);
  if (!same(costumes(older), costumes(newer))) parts.push('costumes');
  if (older.brief !== newer.brief) parts.push('brief');
  if (older.omitted !== newer.omitted) parts.push('omitted');
  return parts;
}

function byKey(scenes: readonly FrozenScene[], which: string): Map<string, FrozenScene> {
  const out = new Map<string, FrozenScene>();
  for (const s of scenes) {
    if (out.has(s.key)) throw new Error(`impossible: the ${which} version names the scene ${s.key} twice; a frozen version holds each key once.`);
    out.set(s.key, s);
  }
  return out;
}

/** What changed from one version to the next, scene by scene, matched on the scene's key and nothing else. */
export function changesBetween(older: Pick<FrozenBreakdown, 'scenes'>, newer: Pick<FrozenBreakdown, 'scenes'>): BreakdownChanges {
  const before = byKey(older.scenes, 'older');
  const after = byKey(newer.scenes, 'newer');
  const added = newer.scenes.filter((s) => !before.has(s.key)).map(ref);
  const removed = older.scenes.filter((s) => !after.has(s.key)).map(ref);
  const changed: BreakdownChanges['changed'] = [];
  let unchanged = 0;
  for (const s of newer.scenes) {
    const was = before.get(s.key);
    if (was === undefined) continue;
    const parts = partsChanged(was, s);
    if (parts.length === 0) unchanged += 1;
    else changed.push({ ...ref(s), parts });
  }
  // The rule's own impossibility: a key cannot be both new and gone.
  const gone = new Set(removed.map((r) => r.key));
  const both = added.find((a) => gone.has(a.key));
  if (both !== undefined) throw new Error(`impossible: ${both.key} is both added and removed`);
  if (added.length + changed.length + unchanged !== newer.scenes.length) {
    throw new Error('impossible: the change list does not account for every scene of the newer version');
  }
  return { added, removed, changed, unchanged };
}

export type ApprovalState = 'waiting' | 'approved' | 'changes';

/**
 * A version's state, from its NEWEST decision — newest by (created_at, id),
 * computed here, never by the order the rows arrived in.
 */
export function decisionState(decisions: readonly { kind: string; at: string; id: string }[]): ApprovalState {
  let newest: { kind: string; at: string; id: string } | null = null;
  for (const d of decisions) {
    const t = Date.parse(d.at);
    if (Number.isNaN(t)) throw new Error(`impossible: decision ${d.id} has no time`);
    if (newest === null) { newest = d; continue; }
    const n = Date.parse(newest.at);
    if (t > n || (t === n && d.id > newest.id)) newest = d;
  }
  if (newest === null) return 'waiting';
  if (newest.kind === 'approved') return 'approved';
  if (newest.kind === 'changes') return 'changes';
  throw new Error(`impossible: a decision of kind ${newest.kind}`);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The most people one version goes to, and the longest message or comment. */
export const MAX_RECIPIENTS = 20;
export const MAX_WORDS = 2000;

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

/** Trimmed text, null when blank, an error when too long. */
function words(raw: unknown, what: string): Checked<string | null> {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false, error: `${what} must be text.` };
  const t = raw.trim();
  if (t.length > MAX_WORDS) return { ok: false, error: `${what} holds up to 2,000 characters.` };
  return { ok: true, value: t === '' ? null : t };
}

/**
 * The body of a send: which script, to whom, and an optional message. "To whom" is the production's directors with an
 * account, a director's link (`link`, for a director without one), or both — never nobody.
 */
export function checkSend(body: unknown): Checked<{ scriptId: string; to: string[]; message: string | null; link: { name: string; email: string } | null }> {
  const b = (typeof body === 'object' && body !== null ? body : {}) as { scriptId?: unknown; to?: unknown; message?: unknown; link?: unknown };
  if (typeof b.scriptId !== 'string' || !UUID.test(b.scriptId)) return { ok: false, error: 'Choose the script whose breakdown to send.' };
  const rawTo = b.to === undefined || b.to === null ? [] : b.to;
  if (!Array.isArray(rawTo)) return { ok: false, error: 'Choose the director to send it to.' };
  if (!rawTo.every((x): x is string => typeof x === 'string' && UUID.test(x))) return { ok: false, error: 'Each person it goes to must be a member of this production.' };
  const to = [...new Set(rawTo.map((x) => x.toLowerCase()))];
  if (to.length > MAX_RECIPIENTS) return { ok: false, error: `One version goes to at most ${MAX_RECIPIENTS} people.` };
  let link: { name: string; email: string } | null = null;
  if (b.link !== undefined && b.link !== null) {
    const checked = checkLink(b.link);
    if (!checked.ok) return checked;
    link = checked.value;
  }
  if (to.length === 0 && link === null) return { ok: false, error: 'Choose the director to send it to, or send it by link to a director without an account.' };
  const message = words(b.message, 'A message');
  if (!message.ok) return message;
  return { ok: true, value: { scriptId: b.scriptId.toLowerCase(), to, message: message.value, link } };
}

/** The body of a decision: approved, or changes with a comment saying what. */
export function checkDecision(body: unknown): Checked<{ kind: 'approved' | 'changes'; comment: string | null }> {
  const b = (typeof body === 'object' && body !== null ? body : {}) as { kind?: unknown; comment?: unknown };
  if (b.kind !== 'approved' && b.kind !== 'changes') return { ok: false, error: 'A decision is approved or changes.' };
  const comment = words(b.comment, 'A comment');
  if (!comment.ok) return comment;
  if (b.kind === 'changes' && comment.value === null) return { ok: false, error: 'Say what should change.' };
  return { ok: true, value: { kind: b.kind, comment: comment.value } };
}

/** How long a director's link lives (0233 allows at most thirty days): an invitation's fourteen. */
export const LINK_DAYS = 14;
/** The same shape the database's `breakdown_approval_links_email_shape` admits. */
const LINK_EMAIL = /^[^@\s]+@[^@\s]+[.][^@\s]+$/;

/**
 * The body of a director's link: the name of the director it is for, and the address it is mailed to. The name is
 * printed on every decision the link makes, so it is required; the address is lower-cased, as accounts' are.
 */
export function checkLink(body: unknown): Checked<{ name: string; email: string }> {
  const b = (typeof body === 'object' && body !== null ? body : {}) as { name?: unknown; email?: unknown };
  const name = typeof b.name === 'string' ? b.name.trim().replace(/\s+/g, ' ') : '';
  if (name === '') return { ok: false, error: 'Enter the name of the director the link is for.' };
  if (name.length > 120) return { ok: false, error: 'A name holds up to 120 characters.' };
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  if (email.length > 320 || !LINK_EMAIL.test(email)) return { ok: false, error: 'Enter the email address to send the link to.' };
  return { ok: true, value: { name, email } };
}
