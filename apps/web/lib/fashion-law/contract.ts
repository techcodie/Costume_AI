/**
 * The Fashion Law Library's API, as the page reads and writes it (sir, 16 December 2026).
 *
 * The API (apps/api/src/routes/fashion-law.ts) answers exactly these shapes; the page proxies them under
 * /api/fashion-law/*. Everything a person keeps is theirs alone, in their studio (0229).
 *
 *   GET    /v1/fashion-law/library             LibraryIndex: every book, its chapters' titles, summaries, keywords
 *   GET    /v1/fashion-law/chapters/:code      ChapterRead: one chapter whole, where it sits, three to check also
 *   GET    /v1/fashion-law/books/:id           BookRead: one book whole, for its PDF, Word and HTML
 *   POST   /v1/fashion-law/ask                 AskRequest → AskAnswer
 *   GET    /v1/fashion-law/state               LawStateRead: the drafts, matters put aside, saved answers, reviews, versions
 *   PUT    /v1/fashion-law/drafts/:kind        {body, basedOn} → {version}; kind is dossier | letter | checks
 *                                              409 {error, version, body}: the stored draft is not the one basedOn names
 *                                              400: no basedOn (a page from before versions), so nothing is written
 *   POST   /v1/fashion-law/dossier/new         puts the matter aside (when named) → {dossier, matters, version}
 *   POST   /v1/fashion-law/answers             SavedAnswerInput → 201 {answer}; the same id again → 200, unchanged
 *   DELETE /v1/fashion-law/answers/:id         204
 *   POST   /v1/fashion-law/images              {dataUrl (JPEG), width, height} → {sha, w, h}
 *   GET    /v1/fashion-law/images/:sha         the picture's bytes (image/jpeg), only one of the person's own
 *   POST   /v1/fashion-law/reviews             {recipient, note} → 201 {review}; the stored dossier, as it is now
 *
 *   Sir's CMS, Consult us ▸ Design reviews (Leads):
 *   GET    /v1/admin/cms/consult/law-reviews                 {reviews: AdminReview[]}
 *   GET    /v1/admin/cms/consult/law-reviews/:id             {review: AdminReviewRead}
 *   GET    /v1/admin/cms/consult/law-reviews/:id/images/:sha the picture's bytes, only one that dossier shows
 *   POST   /v1/admin/cms/consult/law-reviews/:id/move        {status: in_review | reviewed, reply?} → {id, status}
 *
 * A refusal is {error: string} with a 4xx status, in words a person can act on.
 */

/* ── the library ─────────────────────────────────────────────────────────── */

export interface IndexChapter {
  readonly code: string;
  readonly title: string;
  readonly summary: string;
  /** Space-separated. */
  readonly keywords: string;
  readonly source: string;
}

export interface IndexBook {
  readonly id: string;
  readonly cat: string;
  /** Statute, Guide or Cases. */
  readonly kind: string;
  readonly name: string;
  readonly scope: string;
  readonly blurb: string;
  readonly chapters: readonly IndexChapter[];
}

export interface LibraryIndex { readonly books: readonly IndexBook[] }

export interface Chapter extends IndexChapter {
  readonly body: readonly string[];
  readonly points: readonly string[];
}

export interface BookRef { readonly id: string; readonly name: string; readonly kind: string; readonly cat: string; readonly scope: string }
export interface ChapterRef { readonly code: string; readonly title: string }

export interface ChapterRead {
  readonly chapter: Chapter;
  readonly book: BookRef;
  /** 0-based place in its book, and the book's chapter count. */
  readonly index: number;
  readonly count: number;
  readonly prev: ChapterRef | null;
  readonly next: ChapterRef | null;
  /** "Check also": the three other chapters this one's title and keywords are most about. */
  readonly related: readonly (ChapterRef & { readonly book: string; readonly cat: string })[];
}

export interface BookRead { readonly book: Omit<IndexBook, 'chapters'> & { readonly chapters: readonly Chapter[] } }

/* ── asking ──────────────────────────────────────────────────────────────── */

export interface AskRequest {
  readonly question: string;
  /** Chapter codes the person tagged; at most eight are read. Empty: the library finds them. */
  readonly tags: readonly string[];
  /** The open book's id: searched first when nothing is tagged. */
  readonly book: string;
  /** Search every book, not only the open one. */
  readonly everyBook: boolean;
  /** The matter the question is about (the dossier's or one put aside), or null. */
  readonly matterId: string | null;
}

export interface AskAnswer {
  readonly question: string;
  /** Plain text: paragraphs and "- " bullets, **bold**, and chapter codes in square brackets, e.g. [DA-4]. */
  readonly answer: string;
  /** The chapters it was written from, in the order they were given. */
  readonly chapters: readonly string[];
  /** Who wrote the words: the library's own text, or a model from those chapters. */
  readonly writtenBy: 'library' | 'model';
  /** The model's name when a model wrote it, else null. */
  readonly modelLabel: string | null;
  /** True when the chapters were the ones the person tagged. */
  readonly tagged: boolean;
  /** Why the library answered when a model could not (switched off, budget used, answer refused), else null. */
  readonly note: string | null;
  /** The matter's name it was asked about, or ''. */
  readonly matter: string;
  /** YYYY-MM-DD. */
  readonly askedOn: string;
}

/* ── what a person keeps ─────────────────────────────────────────────────── */

/**
 * The most characters the API keeps of each piece of words (apps/api/src/fashion-law/drafts.ts TEXT_MAX, which cuts
 * the rest without a word). Every field that types into one has it as its maxLength, so nothing typed or pasted is
 * longer than what is kept: a field that took more would say "Saved" and lose its tail on the next read. A unit
 * test holds this to the API's, limit for limit. maxLength counts UTF-16 units and the API code points, so a field
 * never takes more than is kept.
 */
export const LAW_TEXT_MAX = {
  matter: { name: 200, event: 200, notes: 4000 },
  file: { name: 200, type: 100 },
  dossier: { title: 200, applicant: 200, creators: 400, venue: 200, volume: 40, story: 4000, novel: 4000, wearer: 400, tools: 1000, team: 1000 },
  hours: 12,
  caption: 300,
  material: { m: 200, s: 200, q: 60, c: 60 },
  logLine: 1000,
  letter: { me: 200, them: 200, product: 300, url: 500, regno: 100, days: 4 },
} as const;

/** The most characters a review's note takes: the API refuses more (POST /v1/fashion-law/reviews), so the box stops there. */
export const REVIEW_NOTE_MAX = 2000;

export interface MatterFile {
  /** The file's name as it was attached. Only the name is kept, and a small picture for an image. */
  readonly n: string;
  readonly type: string;
  readonly size: number;
  /** An image's 320px picture (POST images), else null. */
  readonly sha: string | null;
  readonly w: number | null;
  readonly h: number | null;
}

export interface Matter {
  /** A uuid minted when the matter was started. */
  readonly id: string;
  readonly name: string;
  /** '' or YYYY-MM-DD. */
  readonly date: string;
  readonly event: string;
  readonly notes: string;
  readonly files: readonly MatterFile[];
}

export interface DossierView {
  readonly sha: string;
  readonly w: number;
  readonly h: number;
  /** One of DOSSIER_VIEW_LABELS. */
  readonly label: string;
  readonly cap: string;
}

export const HOUR_PHASES = ['Research', 'Sketching', 'Patternmaking', 'Sampling', 'Print or embroidery', 'Finishing'] as const;
export type HourPhase = (typeof HOUR_PHASES)[number];

export interface Dossier {
  readonly matter: Matter;
  readonly title: string;
  readonly applicant: string;
  readonly creators: string;
  /** One of LAW_ARTICLES' names. */
  readonly article: string;
  /** Locarno class, two digits. */
  readonly cls: string;
  /** '' or YYYY-MM-DD, each. */
  readonly started: string;
  readonly completed: string;
  readonly disclosed: string;
  readonly venue: string;
  /** Planned pieces, as typed. */
  readonly volume: string;
  readonly logo: boolean;
  /** At most twelve. */
  readonly views: readonly DossierView[];
  readonly story: string;
  readonly novel: string;
  readonly wearer: string;
  /** Hours as typed, per phase. */
  readonly hours: Readonly<Record<HourPhase, string>>;
  readonly mats: readonly { readonly m: string; readonly s: string; readonly q: string; readonly c: string }[];
  readonly tools: string;
  readonly team: string;
  readonly log: readonly { readonly d: string; readonly t: string }[];
}

export const LETTER_RIGHTS = ['cp', 'rd', 'tm', 'un'] as const;
export type LetterRight = (typeof LETTER_RIGHTS)[number];

export interface Letter {
  readonly me: string;
  readonly them: string;
  readonly product: string;
  readonly url: string;
  readonly right: LetterRight;
  readonly regno: string;
  /** '' or YYYY-MM-DD, each. */
  readonly created: string;
  readonly first: string;
  /** Days to reply, as typed; '' reads as 10. */
  readonly days: string;
}

/** "If someone copies you": done or not, keyed by each step's chapter code (EN-1 … EN-6), never by position. */
export type Checks = Readonly<Record<string, boolean>>;

export interface SavedAnswerInput {
  /** The thread item's id (a uuid), so Save and Remove find it. */
  readonly id: string;
  readonly question: string;
  readonly answer: string;
  readonly chapters: readonly string[];
  readonly matter: string;
  readonly writtenBy: 'library' | 'model';
  readonly modelLabel: string | null;
  readonly askedOn: string;
}
export interface SavedAnswer extends SavedAnswerInput { readonly savedAt: string }

export type ReviewRecipient = 'styleit' | 'admin' | 'lawyer';
export type ReviewStatus = 'sent' | 'in_review' | 'reviewed' | 'downloaded';

export interface Review {
  readonly id: string;
  readonly recipient: ReviewRecipient;
  readonly matterName: string;
  readonly title: string;
  readonly note: string;
  readonly status: ReviewStatus;
  readonly reply: string | null;
  readonly repliedAt: string | null;
  readonly sentAt: string;
}

/**
 * Each draft's version as GET /state read it: the stored row's updated_at to the microsecond ('2026-12-18T10:04:05.123456Z'),
 * or null when none is stored. A write names the one its copy is based on (PUT drafts `basedOn`). Read once: from then
 * on the page's draft saver (draft-saver.ts) keeps each one, so nothing else holds a copy that could go stale.
 */
export interface DraftVersions {
  readonly dossier: string | null;
  readonly letter: string | null;
  readonly checks: string | null;
}

export interface LawState {
  /** The stored drafts, or blank ones (a new matter id each) when none is stored. */
  readonly dossier: Dossier;
  readonly letter: Letter;
  readonly checks: Checks;
  /** Matters put aside by "Start a new design", newest first. */
  readonly matters: readonly Matter[];
  /** Newest first. */
  readonly answers: readonly SavedAnswer[];
  /** Newest first. */
  readonly reviews: readonly Review[];
}

/** GET /v1/fashion-law/state's answer: what is kept, and each draft's version. */
export interface LawStateRead extends LawState { readonly versions: DraftVersions }

/* ── the reviewer's side ─────────────────────────────────────────────────── */

export interface AdminReview {
  readonly id: string;
  /** LAW-XXXXXX, the CMS's reference. */
  readonly ref: string;
  readonly to: 'styleit' | 'admin';
  readonly matter: string;
  readonly title: string;
  readonly note: string;
  readonly status: Exclude<ReviewStatus, 'downloaded'>;
  readonly reply: string | null;
  readonly repliedAt: string | null;
  readonly at: string;
  readonly who: string;
  readonly email: string;
  readonly org: string;
  readonly images: number;
}

export interface AdminReviewRead {
  readonly id: string;
  readonly to: 'styleit' | 'admin';
  readonly matter: string;
  readonly title: string;
  readonly note: string;
  readonly status: Exclude<ReviewStatus, 'downloaded'>;
  readonly reply: string | null;
  readonly at: string;
  readonly who: string;
  readonly org: string;
  readonly dossier: Dossier;
}

/* ── blanks, as sir's page starts them ───────────────────────────────────── */

export function blankMatter(id: string): Matter {
  return { id, name: '', date: '', event: '', notes: '', files: [] };
}

export function blankDossier(matterId: string): Dossier {
  return {
    matter: blankMatter(matterId), title: '', applicant: '', creators: '', article: "Women's garment", cls: '02',
    started: '', completed: '', disclosed: '', venue: '', volume: '', logo: false, views: [], story: '', novel: '', wearer: '',
    hours: { Research: '', Sketching: '', Patternmaking: '', Sampling: '', 'Print or embroidery': '', Finishing: '' },
    mats: [{ m: '', s: '', q: '', c: '' }], tools: '', team: '', log: [{ d: '', t: '' }],
  };
}

export function blankLetter(): Letter {
  return { me: '', them: '', product: '', url: '', right: 'cp', regno: '', created: '', first: '', days: '' };
}
