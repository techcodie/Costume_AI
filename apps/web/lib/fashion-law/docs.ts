/**
 * THE LAW LIBRARY'S DOCUMENTS: what each export holds, before it is a PDF, a Word file or a page (sir, 16 December 2026).
 *
 * Sir's document model, typed: a title, a line under it, and blocks. The builders are his ansDoc, savedDoc, lettDoc,
 * chDoc, bookDoc and dosDoc, with his words. They are pure: no clock unless one is passed, no network, no pictures. A
 * picture is carried by its KEY (the stored picture's sha) with its size and caption; the bytes are handed to the
 * writer at export time (export.ts), never put inside a document.
 *
 * Where this differs from his file, on purpose:
 *   - An answer says who wrote it: the library's text, or the model by name.
 *   - Markdown bold (**…**) is taken off an answer's lines; the document has no inline bold, and the stars printed.
 *   - A blank date in a letter reads [date], his own placeholder, rather than leaving "created on" hanging.
 *   - A date that does not exist (30 February) prints as typed rather than rolling into March.
 *   - The dossier's checks carry an id, so a row is found by what it is, not by where it sits.
 */
import { HOUR_PHASES } from './contract';
import type { BookRead, ChapterRead, Dossier, Letter, LibraryIndex, MatterFile, SavedAnswerInput } from './contract';
import { DOSSIER_STEPS, LAW_DISCLAIMER } from './design-data';

/* ── the model ───────────────────────────────────────────────────────────── */

/** A picture in a document: the stored picture's sha, its pixel size, and its caption. */
export interface DocImage { readonly key: string; readonly w: number; readonly h: number; readonly c: string }

export type DocBlock =
  | { readonly t: 'h2'; readonly x: string }
  | { readonly t: 'p'; readonly x: string }
  | { readonly t: 'li'; readonly x: string }
  | { readonly t: 'note'; readonly x: string }
  | { readonly t: 'kv'; readonly k: string; readonly v: string }
  /** `w`: relative column widths; absent, the columns share the width equally. */
  | { readonly t: 'tbl'; readonly head: readonly string[]; readonly rows: readonly (readonly string[])[]; readonly w?: readonly number[] }
  | { readonly t: 'imgs'; readonly list: readonly DocImage[] };

export interface LawDoc {
  readonly title: string;
  /** The line under the title; '' for none. */
  readonly sub: string;
  readonly blocks: readonly DocBlock[];
}

/** Every picture a document shows, each once, in the order it first appears: what the writer needs handed to it. */
export function imageKeys(doc: LawDoc): string[] {
  const keys: string[] = [];
  for (const b of doc.blocks) if (b.t === 'imgs') for (const m of b.list) if (!keys.includes(m.key)) keys.push(m.key);
  return keys;
}

/* ── dates and money ─────────────────────────────────────────────────────── */

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Sir's fdate: '' for nothing, "16 Dec 2026" for 2026-12-16, and anything that is not a day, as it was typed. Read and
 * written in UTC, so the day printed is the day stored whatever the machine's timezone.
 */
export function formatDate(d: string): string {
  if (!d) return '';
  const m = ISO_DAY.exec(d);
  if (m === null) return d;
  const x = new Date(`${d}T00:00:00Z`);
  if (Number.isNaN(x.getTime())) return d;
  // 2026-02-30 parses as 2 March: a day that does not exist prints as typed, never as a different day.
  if (x.getUTCFullYear() !== Number(m[1]) || x.getUTCMonth() + 1 !== Number(m[2]) || x.getUTCDate() !== Number(m[3])) return d;
  return x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Today as YYYY-MM-DD, on the person's own calendar. */
export function todayIso(now: Date = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Sir's rupee: ₹ and Indian grouping, whole rupees. */
export function rupee(n: number): string {
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

/** The dossier's hours, as typed per phase; what is not a number counts as nothing. */
export function sumHours(d: Dossier): number {
  return HOUR_PHASES.reduce((a, k) => a + (Number.parseFloat(d.hours[k]) || 0), 0);
}

/** The dossier's material cost: each row's cost with everything but digits and the point taken off. */
export function sumCost(d: Dossier): number {
  return d.mats.reduce((a, x) => a + (Number.parseFloat(x.c.replace(/[^\d.]/g, '')) || 0), 0);
}

/* ── answers ─────────────────────────────────────────────────────────────── */

export interface SourceInfo { readonly title: string; readonly book: string }
/** A chapter's title and its book's name, or null for a code the library does not hold. */
export type SourceLookup = (code: string) => SourceInfo | null;

/** The lookup over the library's index. */
export function sourceLookup(index: LibraryIndex): SourceLookup {
  const by = new Map<string, SourceInfo>();
  for (const b of index.books) for (const c of b.chapters) by.set(c.code, { title: c.title, book: b.name });
  return (code) => by.get(code) ?? null;
}

/** What an answer's documents read: an AskAnswer and a SavedAnswer both carry these. */
export type AnswerFields = Pick<SavedAnswerInput, 'question' | 'answer' | 'chapters' | 'matter' | 'askedOn' | 'writtenBy' | 'modelLabel'>;

/** Who wrote the words, as the page says it: the library's own text, or the model by its name. */
export function answeredBy(a: Pick<SavedAnswerInput, 'writtenBy' | 'modelLabel'>): string {
  return a.writtenBy === 'library' ? 'The library text' : `${a.modelLabel ?? 'A model'}, from the sources used`;
}

/** An answer's lines: "- " or "• " starts a bullet, anything else is a paragraph. **Bold** is taken off. */
function answerBlocks(text: string): DocBlock[] {
  const out: DocBlock[] = [];
  for (const raw of text.split(/\n+/)) {
    const l = raw.trim().replace(/\*\*(.+?)\*\*/g, '$1');
    if (!l) continue;
    if (/^[-•]\s+/.test(l)) out.push({ t: 'li', x: l.replace(/^[-•]\s+/, '') });
    else out.push({ t: 'p', x: l });
  }
  return out;
}

/** Sir's ansDoc: one answer, its question, when it was asked, and the chapters it came from. */
export function answerDoc(it: AnswerFields, lookup: SourceLookup): LawDoc {
  const b: DocBlock[] = [{ t: 'kv', k: 'Question', v: it.question }];
  if (it.matter) b.push({ t: 'kv', k: 'Matter', v: it.matter });
  b.push({ t: 'kv', k: 'Asked on', v: formatDate(it.askedOn) });
  b.push({ t: 'kv', k: 'Answered by', v: answeredBy(it) });
  b.push({ t: 'h2', x: 'Answer' });
  b.push(...answerBlocks(it.answer));
  b.push({ t: 'h2', x: 'Sources used' });
  for (const c of it.chapters) {
    const s = lookup(c);
    if (s !== null) b.push({ t: 'li', x: `${c}  ${s.title} (${s.book})` });
  }
  b.push({ t: 'note', x: LAW_DISCLAIMER });
  return { title: 'Fashion law answer', sub: it.question, blocks: b };
}

/** Sir's savedDoc: every saved answer, numbered in the order given, each with its sources' codes. */
export function savedDoc(list: readonly AnswerFields[], lookup: SourceLookup): LawDoc {
  const b: DocBlock[] = [];
  list.forEach((it, i) => {
    b.push({ t: 'h2', x: `${i + 1}. ${it.question}` });
    if (it.matter) b.push({ t: 'kv', k: 'Matter', v: it.matter });
    b.push({ t: 'kv', k: 'Answered by', v: answeredBy(it) });
    b.push(...answerBlocks(it.answer));
    b.push({ t: 'p', x: `Sources: ${it.chapters.filter((c) => lookup(c) !== null).join(', ')}` });
  });
  b.push({ t: 'note', x: LAW_DISCLAIMER });
  return { title: 'Saved fashion law answers', sub: `${list.length} answers`, blocks: b };
}

/* ── the notice ──────────────────────────────────────────────────────────── */

/** Sir's lettDoc: the notice of design infringement, every blank as his [placeholder]. `today` is YYYY-MM-DD. */
export function letterDoc(L: Letter, today: string = todayIso()): LawDoc {
  const days = L.days.trim() || '10';
  const p = (x: string): DocBlock => ({ t: 'p', x });
  const li = (x: string): DocBlock => ({ t: 'li', x });
  const date = (d: string): string => formatDate(d) || '[date]';
  const right = {
    rd: `registered design no. ${L.regno || '[number]'}`,
    cp: `copyright in the original artwork, created on ${date(L.created)}`,
    tm: `registered trade mark no. ${L.regno || '[number]'}`,
    un: `the original design, first created on ${date(L.created)} and first sold or shown on ${date(L.first)}`,
  }[L.right];
  const blocks: DocBlock[] = [
    p(formatDate(today)),
    p(`To: ${L.them || '[Name of the other party]'}`),
    p(`From: ${L.me || '[Your name or company]'}`),
    { t: 'h2', x: `Subject: Notice of infringement of ${L.product || '[product name]'}` },
    p(`We write on behalf of ${L.me || '[your name or company]'} about the product at ${L.url || '[link or description of the copied product]'}.`),
    p(`Our client owns ${right}, and has used the design on genuine goods since ${date(L.first)}.`),
    p('Your product copies, or is a fraudulent or obvious imitation of, our client\'s design. Selling, offering for sale or importing it without permission infringes our client\'s rights and exposes you to civil and criminal liability, including an injunction, damages and an account of profits.'),
    p(`We require that, within ${days} days of this notice, you:`),
    li('stop making, selling, advertising and importing the product and any similar product'),
    li('remove all listings and posts that show the product'),
    li('give a written account of the quantities made and sold, and the suppliers used'),
    li('withdraw unsold stock and sign a written undertaking not to repeat the conduct'),
    p('If we do not receive a satisfactory reply, our client will take the action it is advised to take, at your cost and risk, without further notice.'),
    p('This notice is without prejudice to all of our client\'s rights and remedies.'),
    p('Yours faithfully,'),
    p(L.me || '[Name and signature]'),
    { t: 'note', x: 'Template for discussion with your IP lawyer. A notice should be reviewed by a lawyer before it is sent, because the facts and the rights you hold change what you should claim.' },
  ];
  return { title: 'Notice of design infringement', sub: L.product || 'Draft', blocks };
}

/* ── chapters and books ──────────────────────────────────────────────────── */

type ChapterBody = BookRead['book']['chapters'][number];

/** Sir's chBlocks without the Book and Source rows: the summary, the body, the key points. */
function chapterText(c: ChapterBody): DocBlock[] {
  const b: DocBlock[] = [{ t: 'p', x: c.summary }];
  for (const x of c.body) b.push({ t: 'p', x });
  if (c.points.length > 0) {
    b.push({ t: 'h2', x: 'Key points' });
    for (const x of c.points) b.push({ t: 'li', x });
  }
  return b;
}

/** Sir's chDoc: one chapter, its book and source, its text. */
export function chapterDoc(read: ChapterRead): LawDoc {
  const c = read.chapter;
  const b: DocBlock[] = [{ t: 'kv', k: 'Book', v: `${read.book.name} (${read.book.kind})` }];
  if (c.source) b.push({ t: 'kv', k: 'Source', v: c.source });
  b.push(...chapterText(c));
  b.push({ t: 'note', x: LAW_DISCLAIMER });
  return { title: c.title, sub: `${c.code}  |  ${read.book.name}`, blocks: b };
}

/** Sir's bookDoc: the blurb, the contents, then every chapter. */
export function bookDoc(read: BookRead): LawDoc {
  const bk = read.book;
  const b: DocBlock[] = [];
  if (bk.blurb) b.push({ t: 'p', x: bk.blurb });
  b.push({ t: 'h2', x: 'Contents' });
  for (const c of bk.chapters) b.push({ t: 'li', x: `${c.code}  ${c.title}` });
  for (const c of bk.chapters) {
    b.push({ t: 'h2', x: `${c.code}  ${c.title}` });
    b.push(...chapterText(c));
  }
  b.push({ t: 'note', x: LAW_DISCLAIMER });
  return { title: bk.name, sub: `${bk.chapters.length} chapters  |  ${bk.kind}  |  ${bk.scope}`, blocks: b };
}

/* ── the dossier ─────────────────────────────────────────────────────────── */

export type DossierCheckId = 'matter' | 'basics' | 'article' | 'views' | 'images' | 'novelty' | 'disclosure' | 'hours' | 'materials' | 'evidence';

export interface DossierCheck {
  readonly id: DossierCheckId;
  /** Sir's words. */
  readonly label: string;
  readonly done: boolean;
  /** The step that fixes it, as its index in DOSSIER_STEPS (sir's "Fix" button). */
  readonly step: number;
}

/** The step's index in DOSSIER_STEPS, found by its name so a reordered list cannot send "Fix" to the wrong step. */
function stepOf(name: string): number {
  const i = DOSSIER_STEPS.indexOf(name);
  if (i < 0) throw new Error(`The dossier has no step called "${name}".`);
  return i;
}

/** Sir's checks: his ten, in his order, each with an id. */
export function checks(d: Dossier): DossierCheck[] {
  const labels = d.views.map((v) => v.label);
  const row = (id: DossierCheckId, label: string, done: boolean, step: string): DossierCheck => ({ id, label, done, step: stepOf(step) });
  return [
    row('matter', 'Matter named and dated', d.matter.name.trim() !== '' && d.matter.date !== '', 'Your matter'),
    row('basics', 'Design title and applicant named', d.title.trim() !== '' && d.applicant.trim() !== '', 'Basics'),
    row('article', 'Article and class chosen', d.article !== '' && d.cls !== '', 'Basics'),
    row('views', 'Front and back views added', labels.includes('Front') && labels.includes('Back'), 'Images'),
    row('images', 'At least four images', d.views.length >= 4, 'Images'),
    row('novelty', 'Statement of novelty written', d.novel.trim().length > 20, 'Concept'),
    row('disclosure', 'First disclosure date recorded or marked not shown', true, 'Basics'),
    row('hours', 'Creation hours entered', sumHours(d) > 0, 'Creation record'),
    row('materials', 'Materials listed', d.mats.some((x) => x.m.trim() !== ''), 'Creation record'),
    row('evidence', 'Dated evidence logged', d.log.filter((x) => x.d !== '' && x.t.trim() !== '').length >= 2, 'Creation record'),
  ];
}

/** Sir's pct: the share of checks done, as a whole percent. */
export function readinessPercent(d: Dossier): number {
  const c = checks(d);
  return Math.round((c.filter((x) => x.done).length / c.length) * 100);
}

export type RouteId = 'design' | 'copyright' | 'trademark' | 'ownership' | 'abroad';

export interface Route {
  readonly id: RouteId;
  /** Sir's k. */
  readonly name: string;
  /** Sir's lv: Best fit, Optional, Automatic, Do this now, Check, Plan. */
  readonly level: string;
  /** Sir's cls: warn draws amber, go draws green. */
  readonly tone: 'warn' | 'go';
  readonly text: string;
  /** The chapters it rests on. */
  readonly chapters: readonly string[];
}

/** Sir's routes: the five ways to protect this design, in his order and his words. */
export function routes(d: Dossier): Route[] {
  const vol = Number.parseFloat(d.volume) || 0;
  const dis = d.disclosed !== '';
  const many = (d.creators.match(/[,&]| and /g) ?? []).length > 0 || d.team.trim() !== '';
  return [
    {
      id: 'design', name: 'Registered design', level: vol > 50 || !vol ? 'Best fit' : 'Optional', tone: dis ? 'warn' : 'go',
      text: dis
        ? `You first showed this on ${formatDate(d.disclosed)}${d.venue ? ` (${d.venue})` : ''}. A publication before filing can block registration under DA-4. Stop further disclosure and speak to a design attorney this week about whether you can still file.`
        : `Not shown yet, so novelty is intact. File before launch, and before any show, post or buyer preview (FD-1). Class ${d.cls}.`,
      chapters: ['FD-1', 'FD-3', 'DA-4', 'DA-11'],
    },
    {
      id: 'copyright', name: 'Copyright', level: 'Automatic', tone: vol > 50 ? 'warn' : 'go',
      text: vol > 50
        ? 'Your artwork is protected from creation, but making more than 50 articles by an industrial process without a design registration can end copyright in the design (OV-2). Keep your dated records and register the key artwork (CA-45).'
        : 'Your sketches and artwork are protected from the day you create them. Keep dated evidence and consider registering the key artwork (CA-45).',
      chapters: ['CA-13', 'CA-45', 'OV-2'],
    },
    {
      id: 'trademark', name: 'Trade mark', level: d.logo ? 'Best fit' : 'Optional', tone: 'go',
      text: d.logo
        ? 'This design carries a logo or brand name, which is protected as a trade mark and not as a design. File in class 25 for clothing, class 18 for bags or class 24 for fabric (TM-18).'
        : 'If a name, logo or label will appear on the product, file it as a trade mark separately (TM-18).',
      chapters: ['TM-2', 'TM-18'],
    },
    {
      id: 'ownership', name: 'Ownership paperwork', level: many ? 'Do this now' : 'Check', tone: many ? 'warn' : 'go',
      text: many
        ? 'More than one person worked on this. Get a signed assignment from every contributor before filing, with work, rights, period and territory (OC-2).'
        : 'If anyone outside your payroll drew, printed or made patterns for this, get a signed assignment (OC-2).',
      chapters: ['OC-1', 'OC-2', 'OC-4'],
    },
    {
      id: 'abroad', name: 'Protecting abroad', level: 'Plan', tone: 'go',
      text: 'If you will sell abroad, file in those countries within six months of your first filing to keep the same date (IN-2).',
      chapters: ['IN-2', 'IN-3'],
    },
  ];
}

/**
 * A MATTER'S FILE LISTED BY NAME ONLY. "Attach files" uploads a picture of an image; any other file — a PDF, a note —
 * and an image whose picture could not be made keep only their name, type and size. Wherever a matter's files are
 * listed or counted, such a file SAYS so: a list that marked some and not others would teach a reader that an
 * unmarked name was uploaded (a marker applied in some places and not others teaches the opposite). The API says the same to a model
 * (routes/fashion-law.ts matterLine).
 */
export const NAME_ONLY = 'listed by name only, not uploaded';
export const nameOnly = (f: MatterFile): boolean => f.sha === null;
export const fileLabel = (f: MatterFile): string => (nameOnly(f) ? `${f.n} (${NAME_ONLY})` : f.n);

const DECLARATION = 'I declare that I am the creator or proprietor of this design, that it is new and original, and that it has not been published or disclosed before the date stated above.';
const SIGN_LINE = '______________________';

/** Sir's dosDoc: the filing dossier, section by section, ending in the declaration. */
export function dossierDoc(d: Dossier): LawDoc {
  const T = sumHours(d);
  const C = sumCost(d);
  const M = d.matter;
  const b: DocBlock[] = [];
  const kvs = (rows: readonly (readonly [string, string])[]): void => { for (const [k, v] of rows) b.push({ t: 'kv', k, v: v || '-' }); };

  b.push({ t: 'h2', x: 'Matter' });
  kvs([['Subject', M.name], ['Date', formatDate(M.date)], ['Event or collection', M.event], ['Notes', M.notes],
    ['Attached files', M.files.map(fileLabel).join(', ')]]);

  b.push({ t: 'h2', x: 'Design details' });
  kvs([['Design title', d.title], ['Applicant', d.applicant], ['Creator or creators', d.creators], ['Article', d.article],
    ['Locarno class', d.cls], ['Planned volume', d.volume ? `${d.volume} pieces` : 'Not stated'],
    ['Concept started', formatDate(d.started)], ['Design completed', formatDate(d.completed)],
    ['First public disclosure', d.disclosed ? formatDate(d.disclosed) + (d.venue ? ` (${d.venue})` : '') : 'Not yet shown']]);

  b.push({ t: 'h2', x: 'Design images' });
  if (d.views.length > 0) b.push({ t: 'imgs', list: d.views.map((v) => ({ key: v.sha, w: v.w, h: v.h, c: v.label + (v.cap ? `: ${v.cap}` : '') })) });
  else b.push({ t: 'p', x: 'No images added yet.' });

  b.push({ t: 'h2', x: 'Concept' });
  b.push({ t: 'p', x: d.story || '-' });
  if (d.wearer) b.push({ t: 'kv', k: 'Intended use', v: d.wearer });

  b.push({ t: 'h2', x: 'Statement of novelty' });
  b.push({ t: 'p', x: d.novel || '-' });

  b.push({ t: 'h2', x: 'Creation record' });
  b.push({ t: 'tbl', head: ['Phase', 'Hours'], w: [3, 1],
    rows: [...HOUR_PHASES.map((k) => [k, d.hours[k] || '0']), ['Total', String(Math.round(T * 10) / 10)]] });
  b.push({ t: 'tbl', head: ['Material', 'Supplier', 'Quantity', 'Cost'], w: [3, 2, 1.5, 1.5],
    rows: [...d.mats.filter((x) => x.m.trim() !== '').map((x) => [x.m, x.s, x.q, x.c]), ['Total material cost', '', '', rupee(C)]] });
  if (d.tools) b.push({ t: 'kv', k: 'Tools and methods', v: d.tools });
  if (d.team) b.push({ t: 'kv', k: 'Team', v: d.team });

  const lg = d.log.filter((x) => x.d !== '' || x.t.trim() !== '');
  if (lg.length > 0) {
    b.push({ t: 'h2', x: 'Dated evidence log' });
    b.push({ t: 'tbl', head: ['Date', 'What happened'], w: [1.2, 4], rows: lg.map((x) => [formatDate(x.d), x.t]) });
  }

  b.push({ t: 'h2', x: 'Recommended protection route' });
  for (const r of routes(d)) b.push({ t: 'li', x: `${r.name} (${r.level}): ${r.text}` });

  b.push({ t: 'h2', x: 'Filing readiness' });
  for (const c of checks(d)) b.push({ t: 'li', x: (c.done ? 'Done: ' : 'Missing: ') + c.label });

  b.push({ t: 'h2', x: 'Declaration' });
  b.push({ t: 'p', x: DECLARATION });
  b.push({ t: 'kv', k: 'Name', v: SIGN_LINE }, { t: 'kv', k: 'Signature', v: SIGN_LINE }, { t: 'kv', k: 'Date', v: SIGN_LINE });
  b.push({ t: 'note', x: LAW_DISCLAIMER });
  return { title: 'Design filing dossier', sub: d.title || 'Untitled design', blocks: b };
}

/* ── which fits me ───────────────────────────────────────────────────────── */

/** What it is (t), how many (v), shown yet (s): values from FIT_CHOICES. */
export interface FitPick { readonly t: string; readonly v: string; readonly s: string }

export interface FitRow {
  /** Sir's lv: Best fit, Also useful, Always on, Weak, Optional, Careful. */
  readonly level: string;
  /** Sir's k; unique within one result. */
  readonly name: string;
  readonly text: string;
  readonly chapters: readonly string[];
}

/** Sir's fitRes: which protections fit this kind of design, this volume, shown or not. */
export function fitResult(f: FitPick): FitRow[] {
  const r: FitRow[] = [];
  const big = f.v === 'big';
  const yes = f.s === 'yes';
  const add = (level: string, name: string, text: string, chapters: readonly string[]): void => { r.push({ level, name, text, chapters }); };
  if (f.t === 'print') {
    add(big ? 'Best fit' : 'Also useful', 'Registered design', `A print applied to garments or fabric by an industrial process is what the Designs Act is built for. ${big ? 'At this volume, copyright in the design can end under the fifty-article rule if you do not register.' : 'Register before you scale up.'}`, ['DA-2d', 'OV-2', 'FD-3']);
    add('Always on', 'Copyright', 'The artwork is protected from creation. Keep the original files with dates.', ['CA-13', 'CA-45']);
  }
  if (f.t === 'cut') {
    add('Best fit', 'Registered design', 'The shape and configuration of a garment can be registered if it is new. Functional features are excluded.', ['DA-2d', 'FD-2']);
    add('Weak', 'Copyright', 'A functional garment shape is not a copyright work. Pattern drawings and sketches are protected.', ['CA-13']);
  }
  if (f.t === 'emb') {
    add('Best fit', 'Registered design', 'Buckles, trims, embroidery layouts and motifs applied to goods can be designs. Jewellery goes in class 11.', ['DA-2d', 'FD-3']);
    add('Also useful', 'Copyright', 'The embroidery artwork or drawing is protected from creation.', ['CA-13']);
  }
  if (f.t === 'logo') {
    add('Best fit', 'Trade mark', 'Names, logos, monograms and labels are protected as trade marks, not as designs. File in the class of your goods.', ['TM-2', 'TM-18', 'TM-9']);
    add('Also useful', 'Copyright', 'The logo artwork is also a copyright work. Make sure the designer assigned it to you.', ['CA-13', 'OC-2']);
  }
  if (f.t === 'craft') {
    add('Best fit', 'Geographical indication', 'A GI belongs to the producer group, not to one brand. You can sell as an authorised user or credit the cluster.', ['GI-1', 'GI-2']);
    add('Also useful', 'Contracts with artisans', 'Agree credit, motifs and ownership of new patterns in writing.', ['GI-3', 'OC-5']);
  }
  if (f.t === 'art') {
    add('Best fit', 'Copyright', 'Sketches, illustrations and photographs are protected automatically. Register your key pieces for stronger evidence.', ['CA-13', 'CA-45', 'CA-17']);
    add(big ? 'Also useful' : 'Optional', 'Registered design', 'If the artwork will be applied to goods in volume, file a design before launch.', ['OV-2', 'OV-3b']);
  }
  if (yes && f.t !== 'logo' && f.t !== 'craft') {
    add('Careful', 'Novelty already at risk', 'Showing or selling a design before filing can block registration. Stop further disclosure and ask an attorney whether you can still file.', ['DA-4', 'FD-1']);
  }
  if (f.v === 'one' && !yes && ['print', 'cut', 'emb'].includes(f.t)) {
    add('Optional', 'One-off pieces', 'For a single couture piece, copyright and dated evidence may be enough. File a design only if you plan to reproduce it.', ['OV-3b']);
  }
  return r;
}
