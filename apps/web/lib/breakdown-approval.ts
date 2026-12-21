/**
 * THE BREAKDOWN SENT TO THE DIRECTOR FOR APPROVAL — the web's half (0233).
 *
 * Types mirroring `apps/api/src/routes/breakdown-approvals.ts` and
 * `apps/api/src/breakdown/approval-document.ts`, and the words every surface
 * uses for a version's state, a scene's label and what changed — one helper
 * each, so the card in Scene Studio, the production's history, the director's
 * list and the document itself cannot say one fact two ways.
 */
import { NO_NUMBER, OUR_COUNT_MARK, paperSceneText, sceneOriginLabel, utcDateTime } from './format';
import { MODEL_BRIEF, MODEL_GARMENTS } from './model-marks';
import type { ExportElementCategory, ExportScene, BreakdownExport } from './breakdown-export';

export type ApprovalState = 'waiting' | 'approved' | 'changes';

export interface ApprovalPerson { userId: string; name: string }
/**
 * Who decided. `userId` is null for a decision made through a director's link (`viaLink`), and for a person no
 * longer in the studio; the decision is printed either way.
 */
export interface ApprovalDecision {
  id: string; kind: 'approved' | 'changes'; by: { userId: string | null; name: string }; viaLink: boolean; asRole: string; comment: string | null; at: string;
}
/** A director's link to a version (a director without an account): for whom, until when, opened or withdrawn. */
export interface ApprovalLink { id: string; name: string; expiresAt: string; firstOpenedAt: string | null; revokedAt: string | null }
export interface ApprovalSummary {
  id: string;
  projectId: string;
  projectTitle: string;
  version: number;
  scriptId: string | null;
  scriptDeleted: boolean;
  scriptFilename: string | null;
  sceneCount: number;
  sentAt: string;
  sentBy: ApprovalPerson;
  message: string | null;
  to: (ApprovalPerson & { firstOpenedAt: string | null })[];
  /** The director's links made for this version, oldest first. */
  links: ApprovalLink[];
  decisions: ApprovalDecision[];
  state: ApprovalState;
  newer: { id: string; version: number } | null;
}

/** GET /v1/breakdown-approvals — the studio's view of one production. */
export interface StudioApprovals {
  canSend: boolean;
  directors: (ApprovalPerson & { email: string })[];
  versions: ApprovalSummary[];
}

/** A scene as a version holds it: no row id. */
export type FrozenScene = Omit<ExportScene, 'id'>;

export interface FrozenBreakdown {
  schema: number;
  studioName: string;
  sample: boolean;
  projectTitle: string;
  scriptFilename: string | null;
  parserVersion: string | null;
  builtAt: string;
  headingsTimed: BreakdownExport['headingsTimed'];
  storyDayCount: number | null;
  scenesNotAnalysed: number;
  unresolvableSpanKeys: number;
  allEighthsMeasured: boolean;
  elementCategories: ExportElementCategory[];
  scenes: FrozenScene[];
}

export interface DocumentProvenance {
  scenes: number;
  /** Scenes read from the script (p:) whose number the script prints; a hand-made scene's number is ours. */
  numbersPrinted: number;
  pagesPrinted: number;
  scenesWithCast: number;
  addedByHand: number;
  mergedByHand: number;
  /**
   * Scenes whose heading a person corrected. Absent from a version made before
   * corrections existed — and such a version has none, so it reads as 0.
   */
  headingsCorrected?: number;
  storyDays: { observed: number; assumed: number; chosen: number; none: number };
  taggedElements: number;
  taggedScenes: number;
  chosenAttributes: number;
  states: number;
  costumes: number;
  costumesDescribed: number;
  briefs: number;
  analysed: number;
}

export interface SceneRef { key: string; identifier: string; identifierFrom: 'printed' | 'position' }
export interface BreakdownChanges {
  added: SceneRef[];
  removed: SceneRef[];
  changed: (SceneRef & { parts: string[] })[];
  unchanged: number;
}

/**
 * A version's summary as the document prints it. A director's link carries a narrower one than the studio's, because
 * a link can be forwarded: no account ids (`sentBy` is a name, every decision's `by.userId` is null), nobody else it
 * went to (`to` is empty), and of the links only its own (apps/api/src/breakdown/approval-link-view.ts).
 */
export type DocumentSummary = Omit<ApprovalSummary, 'sentBy'> & { sentBy: { name: string } };

/** GET /v1/portal/breakdown-approvals/:id, and GET /v1/breakdown-links/:token for a director's link. */
export interface OneVersion {
  summary: DocumentSummary;
  /** Unknown until `readDocument` says it is a format this page prints. */
  document: unknown;
  provenance: DocumentProvenance | null;
  changesSincePrevious: BreakdownChanges | null;
  previous: { id: string; version: number } | null;
  viewer: 'director' | 'producer' | 'studio' | 'link';
  /** Only on a director's link: the name it was made for, and when it ends. */
  link?: { name: string; expiresAt: string };
  canDecide: boolean;
  decideRefusal: string | null;
}

/** POST /v1/breakdown-approvals/:id/links — the link, answered once (only its secret's hash is kept). */
export interface MadeLink { id: string; path: string; expiresAt: string; mailId: string }

/**
 * A director's link token, `<org id>.<secret>`, exactly as the API mints it (a lowercase org id, then 32 random
 * bytes in base64url: apps/api/src/tailor/desk-context.ts). The proxies answer anything else as a link nobody holds,
 * without asking the API.
 */
export const LINK_TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[A-Za-z0-9_-]{43}$/;

/**
 * WHETHER THE COSTUME TEAM, NOT THE DIRECTOR, HOLDS THIS BROWSER: a session for the studio that made the link (the
 * org id is the token's first half, matched with its dot so no prefix of it counts). Decided where the session
 * cookies arrive. They are sameSite strict, so a page reached from a mail or chat site renders WITHOUT them, while the
 * page's own report of the opening — a same-origin fetch — carries them: the report's route decides, never the render.
 */
export function teamHoldsLink(session: { token: string | undefined; org: string | undefined }, linkToken: string): boolean {
  return session.token !== undefined && session.token !== '' && session.org !== undefined && session.org !== ''
    && linkToken.startsWith(`${session.org}.`);
}

/** The format this page prints. A newer one is refused in words, never guessed at. */
export const DOCUMENT_SCHEMA = 1;

/** The frozen document, when it is the format this page prints; null otherwise. */
export function readDocument(value: unknown): FrozenBreakdown | null {
  if (typeof value !== 'object' || value === null) return null;
  const doc = value as { schema?: unknown; scenes?: unknown };
  if (doc.schema !== DOCUMENT_SCHEMA || !Array.isArray(doc.scenes)) return null;
  return value as FrozenBreakdown;
}

/** A version's state in sir's words — the same on every surface. */
export function stateWords(state: ApprovalState): string {
  if (state === 'approved') return 'Approved';
  if (state === 'changes') return 'Changes requested';
  return 'Waiting for the director’s decision';
}

/**
 * HOW A SCENE IS NAMED IN A LIST OF CHANGES, and in any accessible name that
 * names one. The number the script prints, or our position MARKED as ours —
 * exactly as the table's Scene cell marks it — and how a hand-made scene came
 * to be. One helper, so the visible text and the accessible name are one string.
 */
export function changeSceneLabel(ref: SceneRef, numbered: boolean): string {
  const origin = sceneOriginLabel(ref.key);
  return `Scene ${paperSceneText(ref, numbered)}${origin === null ? '' : ` (${origin})`}`;
}

/** What changed since the previous version, one line per scene, keyed by scene key. */
export function changeLines(
  changes: BreakdownChanges,
  /** Does this breakdown print a number for any scene? (lib/format.ts `numbersAnyScene`) */
  numbered: boolean,
): { key: string; kind: 'added' | 'removed' | 'changed'; text: string }[] {
  return [
    ...changes.added.map((s) => ({ key: `added:${s.key}`, kind: 'added' as const, text: `${changeSceneLabel(s, numbered)} — new in this version` })),
    ...changes.removed.map((s) => ({ key: `removed:${s.key}`, kind: 'removed' as const, text: `${changeSceneLabel(s, numbered)} — no longer in the breakdown` })),
    ...changes.changed.map((s) => ({ key: `changed:${s.key}`, kind: 'changed' as const, text: `${changeSceneLabel(s, numbered)} — ${s.parts.join(', ')} changed` })),
  ];
}

/** GET /v1/breakdown-approvals/preview — what a send would change, before anything is saved. */
export interface SendPreview {
  sceneCount: number;
  /**
   * Does the breakdown print a number for any scene? Read by the server from every scene a send would freeze, as the
   * sent document reads it — never guessed from the few scenes a change list happens to name.
   */
  numbered: boolean;
  previous: { id: string; version: number } | null;
  changes: BreakdownChanges | null;
}

/** The most scene lines the send form lists; the document, once sent, lists every one. */
export const PREVIEW_LINES = 8;

/**
 * WHAT A SEND WOULD CHANGE, IN WORDS. Only the version it is compared with is
 * named — that one exists. The number the send will get is never promised
 * here: it is counted when the send is saved, and two people may send at once.
 */
export function previewWords(p: SendPreview): {
  headline: string;
  lines: ReturnType<typeof changeLines>;
  more: number;
} {
  if (p.previous === null) {
    return { headline: `Nothing has been sent for approval yet: this sends all ${p.sceneCount} scenes.`, lines: [], more: 0 };
  }
  const since = p.previous.version;
  if (p.changes === null) {
    return { headline: `Version ${since} was saved in another format, so what changed since it is not worked out here.`, lines: [], more: 0 };
  }
  // Labelled as the sent document labels them: the script-level fact, so an unprinted scene in a numbered script
  // says "no number" here too, even when it is the only scene listed.
  const all = changeLines(p.changes, p.numbered);
  if (all.length === 0) {
    return { headline: `No scene has changed since version ${since}: all ${p.changes.unchanged} scenes read as they did.`, lines: [], more: 0 };
  }
  // Every scene in either version, once: those on screen, and those only the earlier one had.
  const total = p.sceneCount + p.changes.removed.length;
  return {
    headline: `Since version ${since}, ${all.length} of ${total} scenes differ; ${p.changes.unchanged} are as they were.`,
    lines: all.slice(0, PREVIEW_LINES),
    more: Math.max(0, all.length - PREVIEW_LINES),
  };
}

/** POST /v1/breakdown-approvals/:id/remind: who was reminded, and who was told too recently to be told again. */
export interface RemindResult { reminded: ApprovalPerson[]; toldRecently: ApprovalPerson[] }

/** What the card says after Remind, naming each person once, in the order the server sent them. */
export function remindWords(r: RemindResult, version: number): string {
  const names = (people: readonly ApprovalPerson[]): string => people.map((p) => p.name).join(', ');
  const parts: string[] = [];
  if (r.reminded.length > 0) parts.push(`Reminded ${names(r.reminded)} about version ${version}.`);
  if (r.toldRecently.length > 0) {
    parts.push(`${names(r.toldRecently)} ${r.toldRecently.length === 1 ? 'was' : 'were'} told about version ${version} less than a day ago; a reminder can go a day after that.`);
  }
  return parts.join(' ');
}

/**
 * THE BREAKDOWN ON SCREEN AGAINST THE NEWEST VERSION SENT, for Scene Studio's card. "Approved" is about a version as
 * it was read; this says whether the breakdown has moved on since. The comparison is the send preview's (by scene key,
 * frozen document against frozen document), and when it was made against any other version than the newest — one was
 * sent meanwhile — it says nothing rather than something about the wrong version.
 */
export function driftWords(p: SendPreview, newest: { id: string; version: number }): { state: 'same' | 'changed' | 'unknown'; text: string } | null {
  if (p.previous === null || p.previous.id !== newest.id) return null;
  const v = newest.version;
  if (p.changes === null) {
    return { state: 'unknown', text: `Version ${v} was saved in another format, so whether the breakdown has changed since is not worked out here.` };
  }
  const differ = p.changes.added.length + p.changes.removed.length + p.changes.changed.length;
  if (differ === 0) return { state: 'same', text: `The breakdown on screen reads as version ${v} did.` };
  // Every scene in either version, once: those on screen, and those only version v had.
  const total = p.sceneCount + p.changes.removed.length;
  return {
    state: 'changed',
    text: `The breakdown on screen has changed since version ${v}: ${differ} of ${total} scenes differ. Version ${v} does not have these changes; send a new version for the director to see them.`,
  };
}

/**
 * "Approved by Asha (director) on 2026-12-19 08:40 UTC". A decision made through a director's link says so: the name
 * is the one the costume team typed when it made the link, not an account's.
 */
export function decisionLine(d: ApprovalDecision): string {
  const what = d.kind === 'approved' ? 'Approved' : 'Changes requested';
  return `${what} by ${d.by.name} (${d.asRole}${d.viaLink ? ', through the link sent to them' : ''}) on ${utcDateTime(d.at)}`;
}

/** Where a director's link stands: withdrawn and expired first, because either means it opens nothing now. */
export function linkStanding(l: ApprovalLink, now: number = Date.now()): 'withdrawn' | 'expired' | 'opened' | 'not opened yet' {
  if (l.revokedAt !== null) return 'withdrawn';
  if (Date.parse(l.expiresAt) <= now) return 'expired';
  return l.firstOpenedAt === null ? 'not opened yet' : 'opened';
}

/**
 * WHO A VERSION WENT TO, ONE LINE: each person, then each director's link, with whether it has been opened (and, for
 * a link, whether it still opens anything). The card and the production's history print exactly this; the document
 * prints the same facts with the times.
 */
export function sentToWords(s: Pick<ApprovalSummary, 'to' | 'links'>, now: number = Date.now()): string {
  const people = s.to.map((t) => `${t.name}${t.firstOpenedAt === null ? ' (not opened yet)' : ' (opened)'}`);
  const links = s.links.map((l) => `${l.name}, by link (${linkStanding(l, now)})`);
  return [...people, ...links].join(', ');
}

/**
 * WHO A VERSION WENT TO, WITH THE TIMES: one entry per person, then per director's link, as the document prints
 * them (the HTML joins them with "; ", and so does the PDF). `id` is the person's or the link's, so the page can
 * mark each entry by identity.
 */
export function recipientEntries(s: Pick<DocumentSummary, 'to' | 'links'>): { kind: 'person' | 'link'; id: string; text: string }[] {
  return [
    ...s.to.map((t) => ({
      kind: 'person' as const, id: t.userId,
      text: `${t.name}${t.firstOpenedAt === null ? ' (not opened yet)' : ` (opened ${utcDateTime(t.firstOpenedAt)})`}`,
    })),
    ...s.links.map((l) => ({
      kind: 'link' as const, id: l.id,
      text: `${l.name}, by link${l.firstOpenedAt === null ? ' (not opened yet)' : ` (opened ${utcDateTime(l.firstOpenedAt)})`}${l.revokedAt === null ? '' : ` (withdrawn ${utcDateTime(l.revokedAt)})`}`,
    })),
  ];
}

/** Said when a send names nobody: a record gone missing, never filled in (a send names at least one, checkSend). */
export const NOBODY_RECORDED = 'nobody is recorded';
/** A director's link is told of itself only, so the list says it is not everyone the version went to. */
export const LINK_ONLY_LISTED = ' — only this link is listed here, not anyone else it was sent to';

/** The newest decision by time, then id — never by the order the list arrived in. */
export function newestDecision(decisions: readonly ApprovalDecision[]): ApprovalDecision | null {
  let newest: ApprovalDecision | null = null;
  for (const d of decisions) {
    if (newest === null || d.at > newest.at || (d.at === newest.at && d.id > newest.id)) newest = d;
  }
  return newest;
}

/** "of 12" — a count is never printed without what it is a count of. */
const of = (n: number, total: number): string => `${n} of ${total}`;

/**
 * "HOW THIS BREAKDOWN WAS MADE" — three groups, each figure with its
 * denominator. The parser's facts, people's decisions, and a language model's
 * text, kept apart because they are different claims: a scene boundary is read
 * from the script, a costume brief is a model's suggestion.
 */
export function provenanceGroups(p: DocumentProvenance): { key: 'parser' | 'people' | 'model'; title: string; lines: string[] }[] {
  const days = p.storyDays;
  /*
   * The scenes the parser read (p: keys). A scene added (a:) or merged (m:) by hand is a person's decision, and the
   * number it carries — 47A, 12M, or our position — is one the product made, so neither is credited to the script.
   */
  const read = p.scenes - p.addedByHand - p.mergedByHand;
  return [
    {
      key: 'parser',
      title: 'Read from the script by the parser',
      lines: [
        `${of(read, p.scenes)} scenes, their headings, page lengths and speaking cast, found by fixed rules`,
        p.numbersPrinted === 0
          ? `Scene numbers printed in the script: 0 of the ${read} scenes read from it; the rest of those are our count, marked ${OUR_COUNT_MARK}`
          : `Scene numbers printed in the script: ${p.numbersPrinted} of the ${read} scenes read from it; the rest of those print none and say “${NO_NUMBER}”`,
        `Page numbers printed in the script: ${of(p.pagesPrinted, p.scenes)}; the rest are our count, marked ${OUR_COUNT_MARK}`,
        // Counted over the frozen cast, which is who is physically present: on camera, or heard off-screen (O.S.) from
        // inside the location. A voice-over is not in it.
        `Scenes where a character in the scene speaks, on camera or off-screen: ${of(p.scenesWithCast, p.scenes)}`,
        // The story-day rule is the parser's: a day it observed, a first day it assumed, a scene with no time signal.
        `Story days: ${of(days.observed, p.scenes)} scenes observed from the script, ${days.assumed} assumed where nothing marks a day’s start, ${days.none} with no time signal`,
      ],
    },
    {
      key: 'people',
      title: 'Decided by people on this production',
      lines: [
        `Scenes added by hand: ${p.addedByHand}; made by merging scenes by hand: ${p.mergedByHand}; the numbers these carry are ours, not the script’s`,
        `Scene headings corrected by hand: ${of(p.headingsCorrected ?? 0, p.scenes)} scenes; the script’s own words are printed beside each`,
        `Story days set by a person: ${of(days.chosen, p.scenes)} scenes`,
        `Breakdown elements tagged by people: ${p.taggedElements}, in ${of(p.taggedScenes, p.scenes)} scenes`,
        `Garment attributes chosen by a designer: ${p.chosenAttributes}; condition states built: ${p.states}`,
      ],
    },
    {
      key: 'model',
      title: 'Text from a language model, marked on every row',
      lines: [
        `Garment lists: ${of(p.costumesDescribed, p.costumes)} costumes have one, each marked (${MODEL_GARMENTS})`,
        `Costume briefs: ${of(p.briefs, p.analysed)} analysed scenes have one, each opening “${MODEL_BRIEF}”`,
      ],
    },
  ];
}
