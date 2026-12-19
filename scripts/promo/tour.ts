/**
 * THE TOUR FORMAT: a promo video written as data.
 *
 * A tour says what to click, what to type and what to caption, in order. The
 * recorder (record.mts) plays it against a running copy of the app and films
 * it; nothing here touches a browser, so every rule about a tour can be checked
 * by a unit test before anything is recorded (validate.ts).
 *
 * TARGETS ARE IDENTITIES, NEVER POSITIONS. A target names a test id, the
 * app's own data- or aria- attributes, an accessible role and name, or a
 * label. There is no "nth", no "first", and no raw CSS: a list somebody else
 * sorts is a list whose third row is somebody else's choice. And Playwright's
 * strict mode stays on, so a target that matches two elements fails loudly
 * instead of filming whichever came first.
 *
 * `hasText` is allowed only for text the tour itself put on the page (a typed
 * value, an uploaded file's name). Screenplay text never identifies anything:
 * cues and sluglines repeat by design.
 */

export type FormatId = 'reel' | 'landscape';
export const FORMAT_IDS: readonly FormatId[] = ['reel', 'landscape'];

/** The ARIA roles a tour may target by. Kept short on purpose: add one when a tour needs it. */
export type Role = 'button' | 'link' | 'option' | 'checkbox' | 'textbox' | 'heading' | 'tab' | 'combobox';

/** An element found by its test id and/or the app's own data-/aria- attributes. */
export interface ElementTarget {
  readonly by: 'element';
  readonly testId?: string;
  /** Exact attribute values. A value may hold `{{name}}`, filled from an earlier `remember` step. */
  readonly attr?: Readonly<Record<string, string>>;
  /** Attribute values that must START with this. Same placeholder rule. */
  readonly attrPrefix?: Readonly<Record<string, string>>;
  /** Only text this tour entered itself — see the header. */
  readonly hasText?: string;
  readonly within?: Target;
}

export interface RoleTarget {
  readonly by: 'role';
  readonly role: Role;
  readonly name: string;
  readonly within?: Target;
}

export interface LabelTarget {
  readonly by: 'label';
  readonly label: string;
  readonly within?: Target;
}

export type Target = ElementTarget | RoleTarget | LabelTarget;

/** A drawn picture from scripts/demo-art.mts. Names mirror its exported types; record.mts checks they still fit. */
export type ArtWeave = 'plain' | 'twill' | 'velvet' | 'silk' | 'linen' | 'knit' | 'check' | 'zari';
export type ArtMotif = 'butti' | 'lattice' | 'dots' | 'border' | 'vine' | 'stripe' | 'mesh';
export type ArtGarment =
  | 'coat' | 'greatcoat' | 'dress' | 'gown' | 'jacket' | 'waistcoat' | 'kurta' | 'cape' | 'trousers'
  | 'blouse' | 'tunic' | 'tee' | 'suit' | 'sweater' | 'raincoat' | 'spencer' | 'sherwani' | 'shirt';
export interface ArtLook { readonly garment: ArtGarment; readonly cloth: string; readonly trim?: string; readonly weave?: ArtWeave }

export type ArtSpec =
  | { readonly draw: 'garmentCard'; readonly look: ArtLook }
  | { readonly draw: 'fabricCard'; readonly cloth: string; readonly weave: ArtWeave }
  | { readonly draw: 'patternCard'; readonly ground: string; readonly ink: string; readonly motif: ArtMotif }
  | { readonly draw: 'moodTile'; readonly palette: readonly string[]; readonly look: ArtLook };

/**
 * A file a tour uploads. Described, not embedded, so tour data stays pure:
 * record.mts turns each into bytes.
 *
 * - `fixture`: a file in scripts/promo/fixtures (invented scripts only).
 * - `book`: a small PDF written by book.ts from these pages of text.
 * - `art`: a PNG drawn by scripts/demo-art.mts. Plainly an illustration.
 */
export type FileSpec =
  | { readonly kind: 'fixture'; readonly name: string }
  | { readonly kind: 'book'; readonly fileName: string; readonly pages: readonly string[] }
  | { readonly kind: 'art'; readonly fileName: string; readonly art: ArtSpec };

export type WaitState = 'visible' | 'attached' | 'hidden' | 'detached';
export type ScrollBlock = 'start' | 'center' | 'end';

interface StepBase {
  /** Only in this format — e.g. a scroll the phone layout needs and the wide one does not. */
  readonly only?: FormatId;
}

export type Step =
  | StepBase & { readonly kind: 'card'; readonly title: string; readonly subtitle?: string; readonly ms: number }
  | StepBase & { readonly kind: 'caption'; readonly text: string; readonly provenance?: 'model' }
  | StepBase & { readonly kind: 'clearCaption' }
  | StepBase & { readonly kind: 'goto'; readonly path: string }
  | StepBase & { readonly kind: 'waitFor'; readonly target: Target; readonly state: WaitState; readonly timeoutMs: number }
  | StepBase & { readonly kind: 'waitCount'; readonly target: Target; readonly count: number; readonly timeoutMs: number }
  | StepBase & { readonly kind: 'click'; readonly target: Target }
  | StepBase & { readonly kind: 'type'; readonly target: Target; readonly text: string }
  | StepBase & { readonly kind: 'press'; readonly target: Target; readonly key: string }
  | StepBase & { readonly kind: 'select'; readonly target: Target; readonly label: string }
  | StepBase & { readonly kind: 'upload'; readonly target: Target; readonly file: FileSpec }
  | StepBase & { readonly kind: 'scrollTo'; readonly target: Target; readonly block: ScrollBlock }
  | StepBase & { readonly kind: 'scrollBy'; readonly px: number }
  | StepBase & { readonly kind: 'highlight'; readonly target: Target; readonly label?: string; readonly ms: number }
  | StepBase & { readonly kind: 'pause'; readonly ms: number }
  | StepBase & { readonly kind: 'remember'; readonly target: Target; readonly attribute: string; readonly as: string };

export type StepKind = Step['kind'];

/**
 * What must already be true before anything is filmed, checked after sign-in.
 * A failed requirement refuses the recording with `why`, which says what to
 * set up — a video of a tour that cannot work is worse than no video.
 *
 * `absent` cannot be a one-shot read on its own (the page renders after its
 * fetches), so it first waits for `once` — any of those targets visible means
 * the content it is about has loaded — and then the target must stay absent
 * for a short settle. So `once` must come from the SAME load as the target: a
 * server-rendered list says nothing about a dialog the page fetches its state
 * for after hydration.
 *
 * `answer` is for that case: it asks the app itself, a GET of an /api/ path
 * through the signed-in session, and the JSON must hold every `expect` value
 * exactly. It tests the state directly instead of a stand-in on the page.
 */
export type Requirement =
  | { readonly kind: 'present'; readonly target: Target; readonly state: 'visible' | 'attached'; readonly timeoutMs: number; readonly why: string }
  | { readonly kind: 'absent'; readonly target: Target; readonly once: readonly Target[]; readonly timeoutMs: number; readonly why: string }
  | {
    readonly kind: 'answer'; readonly path: string; readonly expect: Readonly<Record<string, string | number | boolean>>;
    readonly timeoutMs: number; readonly why: string;
  };

/** Why an answer from the app does not hold the expected values, or null when it does: each field present, each value strictly equal. */
export function answerMismatch(body: unknown, expected: Readonly<Record<string, string | number | boolean>>): string | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return 'the answer is not a JSON object';
  const o = body as Record<string, unknown>;
  for (const [key, want] of Object.entries(expected)) {
    if (!Object.hasOwn(o, key)) return `${key} is missing, not ${JSON.stringify(want)}`;
    if (o[key] !== want) return `${key} is ${JSON.stringify(o[key])}, not ${JSON.stringify(want)}`;
  }
  return null;
}

export interface EndCard {
  readonly title: string;
  readonly tagline: string;
  readonly ms: number;
}

export interface Tour {
  /** File-name safe: [a-z0-9-]. */
  readonly id: string;
  readonly title: string;
  /** Where the tour starts, a path on the base URL. */
  readonly start: string;
  readonly formats: readonly FormatId[];
  readonly requires: readonly Requirement[];
  /** Run before filming starts; not recorded. */
  readonly setup: readonly Step[];
  /** Filmed. The first must be a title card. */
  readonly steps: readonly Step[];
  /** Run after filming stops; not recorded. A failure here is counted and printed, never silent. */
  readonly cleanup: readonly Step[];
  readonly endCard: EndCard;
  /**
   * What a take leaves in the account that this tour cannot undo, and what
   * resets it; null when the tour cleans up after itself. Such a tour refuses
   * to start while its sample is there, so a run films it in ONE format: a
   * second take on the same account could only be refused (validate.ts
   * runProblems).
   */
  readonly leavesBehind: string | null;
}

/**
 * The format a run records when none is named. One shape, so that every tour
 * can be filmed in a single run on a fresh promo account; landscape first,
 * because the reel is the phone layout, where controls move.
 */
export const DEFAULT_RUN_FORMAT: FormatId = 'landscape';

/** The takes a run films, in tour order, each tour in the asked formats it records. */
export function takesFor(tours: readonly Tour[], formats: readonly FormatId[]): { readonly tour: Tour; readonly format: FormatId }[] {
  return tours.flatMap((tour) => formats.filter((f) => tour.formats.includes(f)).map((format) => ({ tour, format })));
}

/* ── helpers, so a tour reads as a list of plain lines ── */

export interface ElementOptions {
  readonly attr?: Readonly<Record<string, string>>;
  readonly attrPrefix?: Readonly<Record<string, string>>;
  readonly hasText?: string;
  readonly within?: Target;
}

/** An element by its test id, optionally narrowed by attributes, entered text or a container. */
export function testId(id: string, options: ElementOptions = {}): ElementTarget {
  return { by: 'element', testId: id, ...options };
}

/** An element by attributes alone, e.g. `{ 'data-page-hydrated': 'true' }`. */
export function withAttrs(attr: Readonly<Record<string, string>>, options: Omit<ElementOptions, 'attr'> = {}): ElementTarget {
  return { by: 'element', attr, ...options };
}

export function role(r: Role, name: string, within?: Target): RoleTarget {
  return within === undefined ? { by: 'role', role: r, name } : { by: 'role', role: r, name, within };
}

export function label(text: string, within?: Target): LabelTarget {
  return within === undefined ? { by: 'label', label: text } : { by: 'label', label: text, within };
}

export const card = (title: string, subtitle: string, ms = 2600): Step => ({ kind: 'card', title, subtitle, ms });
export const caption = (text: string, provenance?: 'model'): Step =>
  (provenance === undefined ? { kind: 'caption', text } : { kind: 'caption', text, provenance });
export const clearCaption = (): Step => ({ kind: 'clearCaption' });
export const goto = (path: string): Step => ({ kind: 'goto', path });
export const waitFor = (target: Target, state: WaitState = 'visible', timeoutMs = 20_000): Step =>
  ({ kind: 'waitFor', target, state, timeoutMs });
export const waitCount = (target: Target, count: number, timeoutMs = 20_000): Step =>
  ({ kind: 'waitCount', target, count, timeoutMs });
export const click = (target: Target): Step => ({ kind: 'click', target });
export const type = (target: Target, text: string): Step => ({ kind: 'type', target, text });
export const press = (target: Target, key: string): Step => ({ kind: 'press', target, key });
export const select = (target: Target, optionLabel: string): Step => ({ kind: 'select', target, label: optionLabel });
export const upload = (target: Target, file: FileSpec): Step => ({ kind: 'upload', target, file });
export const scrollTo = (target: Target, block: ScrollBlock = 'center'): Step => ({ kind: 'scrollTo', target, block });
export const scrollBy = (px: number): Step => ({ kind: 'scrollBy', px });
export const highlight = (target: Target, ms = 1800, text?: string): Step =>
  (text === undefined ? { kind: 'highlight', target, ms } : { kind: 'highlight', target, ms, label: text });
export const pause = (ms: number): Step => ({ kind: 'pause', ms });
export const remember = (target: Target, attribute: string, as: string): Step => ({ kind: 'remember', target, attribute, as });

/** The same step, in one format only. */
export function only(format: FormatId, step: Step): Step {
  return { ...step, only: format };
}

export const fixture = (name: string): FileSpec => ({ kind: 'fixture', name });
export const book = (fileName: string, pages: readonly string[]): FileSpec => ({ kind: 'book', fileName, pages });
export const art = (fileName: string, spec: ArtSpec): FileSpec => ({ kind: 'art', fileName, art: spec });

/** The file name an upload gives the browser. */
export function fileNameOf(file: FileSpec): string {
  switch (file.kind) {
    case 'fixture': return file.name;
    case 'book': return file.fileName;
    case 'art': return file.fileName;
  }
}

/** Steps for one format, in order: a step marked for the other format is left out. */
export function stepsFor(steps: readonly Step[], format: FormatId): Step[] {
  return steps.filter((s) => s.only === undefined || s.only === format);
}

/** The targets a step acts on, including any container they sit within. */
export function targetsOf(step: Step): Target[] {
  switch (step.kind) {
    case 'waitFor': case 'waitCount': case 'click': case 'type': case 'press': case 'select':
    case 'upload': case 'scrollTo': case 'highlight': case 'remember':
      return chain(step.target);
    default:
      return [];
  }
}

/** A target and every container above it. */
export function chain(target: Target): Target[] {
  const out: Target[] = [];
  let at: Target | undefined = target;
  while (at !== undefined) {
    out.push(at);
    at = at.within;
  }
  return out;
}

/**
 * Identity: a tour is only ever written as a literal, but `defineTour` fills
 * the optional parts so the recorder and the validator never meet `undefined`.
 */
export function defineTour(t: {
  id: string; title: string; start: string; formats?: readonly FormatId[];
  requires?: readonly Requirement[]; setup?: readonly Step[]; steps: readonly Step[];
  cleanup?: readonly Step[]; endCard: Omit<EndCard, 'ms'> & { ms?: number }; leavesBehind?: string;
}): Tour {
  return {
    id: t.id,
    title: t.title,
    start: t.start,
    formats: t.formats ?? FORMAT_IDS,
    requires: t.requires ?? [],
    setup: t.setup ?? [],
    steps: t.steps,
    cleanup: t.cleanup ?? [],
    endCard: { title: t.endCard.title, tagline: t.endCard.tagline, ms: t.endCard.ms ?? 3200 },
    leavesBehind: t.leavesBehind ?? null,
  };
}
