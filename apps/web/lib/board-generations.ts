/**
 * PICTURES FROM A MOOD BOARD'S NOTES, AS THE BOARD SHOWS THEM (0234) — the pure half: types, the framings a click
 * uses, and every sentence a person reads, so the unit test can read them too.
 *
 * The API builds the prompt from the board's notes and draws one picture a request; a click that asks for two
 * makes two requests, one per framing, in this order. Every picture is labelled with what made it — the model the
 * receipt records, never the service configured now — and carries the sentence saying what the image service chose
 * on its own. Its alt text is the same words as its visible caption: one fact, one spelling.
 *
 * POINTS (sir, 20 December; 0239): each line of the prompt is a point — the note as written, built by the API's
 * rule — and a person may change any of them before generating. A changed point is sent by its key
 * (`note:<picture>`, `change:<picture>`, `pin:<pin>`), never by its place in the list, and the API builds the prompt
 * from the points inside its own fixed words. Under the picture, how many points a person changed.
 */

/** The four framings, in the order a click uses them (apps/api/src/images/board-prompt.ts FRAMINGS). */
export const FRAMINGS = ['whole', 'detail', 'cloth', 'form'] as const;
export type Framing = (typeof FRAMINGS)[number];

/** The most pictures one click makes, and how many it makes unless a person chooses otherwise (sir's v3: 2). */
export const MAX_PER_CLICK = FRAMINGS.length;
export const DEFAULT_PER_CLICK = 2;

/** What the image service did not get from the notes, said under every picture. */
export const CHOSEN_BY_THE_SERVICE = 'Anything your notes do not state — colour, cloth, cut — was chosen by the image service.';

/** The model id the fake records (apps/api/src/images/fake-image.ts). */
export const FAKE_IMAGE_MODEL = 'fake-image';

export interface GeneratedPicture {
  generationId: string;
  fileId: string;
  model: string;
  modelLabel: string;
  framing: string;
  framingLabel: string;
  prompt: string;
  createdAt: string;
  notesUsed: number;
  notesOmitted: number;
  notesRepeated: number;
  /** How many points a person changed before it was drawn. Absent from an answer that predates 0239. */
  pointsChanged?: number;
  costUsd: number | null;
}

/** One point of the prompt (apps/api/src/images/board-prompt.ts BoardPromptLine): its key, the suggestion, the words. */
export interface PromptLine {
  pictureId: string;
  source: 'note' | 'change' | 'pin';
  sourceId: string;
  /** The point's identity, `source:sourceId`: what a changed point is sent under, and the React key. */
  key: string;
  /** The words as built from the board's notes. */
  suggested: string;
  text: string;
}

export interface ImageServiceState { ready: boolean; fake: boolean; model: string | null; label: string | null; message: string | null }

/** Who draws, said under the prompt: a sample server says no model runs, and a server with none says so. */
export function serviceLine(s: ImageServiceState): string {
  if (!s.ready) return s.message ?? 'Image generation is not set up for this studio yet.';
  if (s.fake) return 'No model runs here: each picture is a labelled sample.';
  return `Pictures are drawn by ${s.label ?? 'the image service'}.`;
}

export type PromptPreview =
  | {
    prompt: string; framing: Framing; framingLabel: string; lines: PromptLine[];
    /** The fixed words around the points, exactly as sent: never editable. */
    frame: { before: string; after: string };
    /** The most characters one point may hold. */
    pointMax: number;
    omitted: number; repeated: number; imageService: ImageServiceState;
  }
  | { prompt: null; reason: string; message: string; imageService: ImageServiceState };

/** The framings for a click of `count` pictures: 1 to 4, in order. */
export function framingsFor(count: number): Framing[] {
  const n = Number.isFinite(count) ? Math.min(MAX_PER_CLICK, Math.max(1, Math.floor(count))) : DEFAULT_PER_CLICK;
  return FRAMINGS.slice(0, n);
}

export const perClickLabel = (n: number): string => `${n} ${n === 1 ? 'picture' : 'pictures'} per click`;

/** While a click runs: which picture is being drawn. */
export const progressSentence = (drawing: number, total: number): string => `Generating ${drawing} of ${total}…`;

/** Is this a sample from the fake, not a picture any model drew? */
export const isSample = (p: Pick<GeneratedPicture, 'model'>): boolean => p.model === FAKE_IMAGE_MODEL;

/** The day a picture was made, in India's time, so the server's first frame and the browser's agree. */
export function madeOn(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(d);
}

/** The badge: what kind of picture this is. */
export const kindBadge = (p: Pick<GeneratedPicture, 'model'>): string => (isSample(p) ? 'Sample picture' : 'AI-generated');

/** Under a sample instead: its bands take their colour from a digest of the prompt, so nothing in it was chosen. */
export const SAMPLE_NOTE = 'A sample: no model drew it, and its colours come from nothing your notes say.';

/** The sentence under a picture: what the image service chose, or, for a sample, that nothing was chosen. */
export const pictureNote = (p: Pick<GeneratedPicture, 'model'>): string => (isSample(p) ? SAMPLE_NOTE : CHOSEN_BY_THE_SERVICE);

/** The help line above the button: a sample server says so before anybody clicks. */
export const helpLine = (fake: boolean): string => (fake
  ? 'No image service runs here, so each click makes a labelled sample — not a photograph.'
  : 'Each click asks the image service for photographs, not graphics.');

/** What made it, when, and how it is framed: the caption after its badge. */
export function madeLine(p: Pick<GeneratedPicture, 'modelLabel' | 'createdAt' | 'framingLabel'>): string {
  return [`made by ${p.modelLabel}`, madeOn(p.createdAt), p.framingLabel].filter((s) => s !== '').join(' · ');
}

/**
 * The whole caption — the badge, then `madeLine` — which is also the picture's alt text: the screen shows the badge
 * and the line side by side, and a screen reader hears the same words in the same order.
 */
export function captionFor(p: Pick<GeneratedPicture, 'model' | 'modelLabel' | 'createdAt' | 'framingLabel'>): string {
  return `${kindBadge(p)} · ${madeLine(p)}`;
}

/** "Built from your notes — no model wrote these points · 4 notes used · 1 left out". Counts come from the API. */
export function promptSummary(preview: { lines: readonly unknown[]; omitted: number; repeated: number }): string {
  const parts = [
    'Built from your notes — no model wrote these points',
    `${preview.lines.length} ${preview.lines.length === 1 ? 'note' : 'notes'} used`,
  ];
  if (preview.omitted > 0) parts.push(`${preview.omitted} left out (too long to send)`);
  if (preview.repeated > 0) parts.push(`${preview.repeated} repeated, sent once`);
  return parts.join(' · ');
}

/** What a picture was built from, under its prompt — and how many of its points a person changed. */
export function notesSummary(p: Pick<GeneratedPicture, 'notesUsed' | 'notesOmitted' | 'notesRepeated' | 'pointsChanged'>): string {
  const parts = [`From ${p.notesUsed} ${p.notesUsed === 1 ? 'note' : 'notes'}`];
  if ((p.pointsChanged ?? 0) > 0) parts.push(`${p.pointsChanged} changed by hand`);
  if (p.notesOmitted > 0) parts.push(`${p.notesOmitted} left out (too long to send)`);
  if (p.notesRepeated > 0) parts.push(`${p.notesRepeated} repeated, sent once`);
  return parts.join(' · ');
}

/* ── points a person may change ─────────────────────────────────────────── */

/** Where a point's words came from, as its label says. Built by code from the board — never "AI". */
export function pointLabel(line: Pick<PromptLine, 'source'>): string {
  if (line.source === 'note') return 'From a note';
  if (line.source === 'change') return 'From a “what needs to change” note';
  return 'From a pin';
}

export { changedPointsLine, isChanged, pointEdits, pointProblem, tidyPoint } from './prompt-points';

export type ClickFailure =
  | { kind: 'off'; feature: 'aiImages' | 'aiBoardImages' }
  /** The API's own sentence only: a `reason` beside it would be the platform's words, and is never shown. */
  | { kind: 'not_set_up'; message: string }
  | { kind: 'failed'; message: string }
  /** No answer, or only a gateway's: the picture may have been kept, so the board is read again. */
  | { kind: 'unknown'; message: string };

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

/**
 * No answer came back, or only a gateway's (a proxy that stopped waiting, or the web app failing to reach the API).
 * The request may have reached the API and the picture been kept, so this never says the request did not arrive or
 * the picture was not made: the board is read again, and a kept picture shows.
 */
export const NO_ANSWER = 'No answer came back, so whether this picture was made is not known. The board is read again to show it if it was.';

/** One refused or failed request, as a plain sentence a person can act on. */
export function failureOf(status: number, body: unknown): ClickFailure {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  if (status === 503 && (b['feature'] === 'aiImages' || b['feature'] === 'aiBoardImages')) return { kind: 'off', feature: b['feature'] };
  if (status === 503 && b['error'] === 'image_provider_unavailable') {
    return { kind: 'not_set_up', message: text(b['message']) ?? 'Image generation is not set up for this studio yet.' };
  }
  // Busy is one 409 of several (an archived production is another), so it is read from its code, never the status.
  if (status === 409 && b['error'] === 'generation_in_progress') {
    return { kind: 'failed', message: text(b['message']) ?? 'A picture for this board is already being drawn. Try again when it finishes.' };
  }
  if (status === 403) return { kind: 'failed', message: text(b['message']) ?? 'Only the studio’s team can generate pictures here.' };
  const said = text(b['message']) ?? text(b['error']);
  if (said !== null) return { kind: 'failed', message: said };
  // A server error with none of the API's own words is a gateway's: what happened behind it is not known.
  if (status >= 500) return { kind: 'unknown', message: NO_ANSWER };
  return { kind: 'failed', message: `The picture could not be made (the server answered ${status}).` };
}

/** After a click: how many were kept of how many asked, and why it stopped. */
export function clickSummary(kept: number, asked: number, failure: ClickFailure | null): string {
  const keptWords = `${kept} of ${asked} ${asked === 1 ? 'picture' : 'pictures'} made`;
  if (failure === null) return keptWords;
  const why = failure.kind === 'off' ? 'This is turned off for now.' : failure.message;
  return kept === 0 ? why : `${keptWords}. Then: ${why}`;
}

/** The pictures to show: this click's first (newest first), then the board's, each once by its generation id. */
export function mergePictures(fresh: readonly GeneratedPicture[], listed: readonly GeneratedPicture[]): GeneratedPicture[] {
  const seen = new Set<string>();
  const out: GeneratedPicture[] = [];
  for (const p of [...fresh, ...listed]) {
    if (seen.has(p.generationId)) continue;
    seen.add(p.generationId);
    out.push(p);
  }
  return out;
}

/**
 * The count to show. Each of the three is a number of pictures the board is KNOWN to have at least: the board list's
 * count; the count the last kept picture's answer gave, read in the transaction that kept it (null when no answer
 * carried one); and the distinct pictures on screen. A board's pictures are never removed while it exists (0234 is
 * append-only), so a count only grows and the largest of the three is the newest.
 *
 * Never "the list's count plus this visit's pictures the list does not show": once the list has caught up, a picture
 * that dropped off its newest 12 is already in its count, and adding it again prints pictures that do not exist.
 */
export function shownTotal(
  listedTotal: number, fresh: readonly GeneratedPicture[], listed: readonly GeneratedPicture[], keptTotal: number | null = null,
): number {
  return Math.max(listedTotal, keptTotal ?? 0, mergePictures(fresh, listed).length);
}

/** The board's count in a kept picture's answer, or null when the answer carries none. */
export function keptTotalOf(body: unknown): number | null {
  const t = typeof body === 'object' && body !== null ? (body as Record<string, unknown>)['generatedTotal'] : undefined;
  return typeof t === 'number' && Number.isInteger(t) && t >= 0 ? t : null;
}
