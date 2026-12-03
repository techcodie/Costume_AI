/**
 * COSTUME AI RESEARCH (preview36 layer 31, `crRun`): a question searched
 * through what the team keeps, and an answer written from what it finds.
 *
 * THE SEARCH RUNS ON THE SERVER since Update 5, Prompt 10
 * (`apps/api/src/research/search.ts`): the glossary and its starter terms,
 * the knowledge base, saved links, the person's own research notes, the
 * inspiration board and every production's glossary, ranked by how well each
 * holds the question's words. The rule for which words count (four letters or
 * more, common words left out) moved there with it.
 *
 * AN ANSWER is written by `research.answer` (Claude Sonnet 5.5) from at most
 * twelve of those sources, and every paragraph cites the sources it rests on.
 * It always carries the line saying which model wrote it and from how many
 * sources — on the page, in every export and in the saved article.
 *
 * No React here.
 */
import type { DocxParagraph } from './docx';
import type { Deck, DeckLine } from './pptx';

export type ResearchKind = 'Glossary' | 'Knowledge base' | 'Saved link' | 'Research note' | 'Inspiration' | 'Production glossary'
  /* The research box's own (sir's 30 November file; apps/api/src/research/sources.ts). */
  | 'Attachment' | 'Book' | 'YouTube transcript' | 'Web';

/** Kinds that are not the studio's own library: what was attached, the shelf, a video's transcript, the web. */
const NOT_LIBRARY: readonly ResearchKind[] = ['Attachment', 'Book', 'YouTube transcript', 'Web'];

export interface ResearchSource {
  kind: ResearchKind;
  /** Stable: the kind and the item's own id or key. */
  id: string;
  title: string;
  excerpt: string;
  /** Where the item lives in the app, or an outside link it saved. */
  href: string;
  /** How many of the question's words it holds. */
  hits: number;
}

/** How the web search went for a question (the server's `WebState`). */
export type WebState =
  | { state: 'unasked' }
  | { state: 'not_offered'; message: string }
  | { state: 'ok'; provider: string; count: number }
  | { state: 'failed'; provider: string; message: string };

export interface YouTubeState {
  videoId: string; url: string; title: string | null; author: string | null;
  oembed: 'ok' | 'not_found' | 'unavailable';
  transcripts: { id: string; clientId: string; title: string; lines: number }[];
}

export interface AttachedDocument { id: string; title: string; textState: 'text' | 'no_text' | 'unreadable'; passages: number }

export interface SearchResult {
  question: string; words: string[]; sources: ResearchSource[];
  /** The research box's own parts, present when the question carried them. */
  web?: WebState; youtube?: YouTubeState | null; books?: { count: number } | null; attachments?: AttachedDocument[];
}

const and = (xs: readonly string[]): string => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1] ?? ''}`);

/**
 * Where a list of sources came from, in words: "your library", or "the files
 * you attached, your books and the web" — so nothing found on the web is ever
 * called the studio's own.
 */
export function foundWhere(sources: readonly Pick<ResearchSource, 'kind'>[]): string {
  const kinds = new Set(sources.map((s) => s.kind));
  const places = [
    kinds.has('Attachment') ? 'the files you attached' : null,
    kinds.has('YouTube transcript') ? 'your transcript of the video' : null,
    kinds.has('Book') ? 'your books' : null,
    sources.some((s) => !NOT_LIBRARY.includes(s.kind)) || sources.length === 0 ? 'your library' : null,
    kinds.has('Web') ? 'the web' : null,
  ].filter((x): x is string => x !== null);
  return and(places);
}

/** Whether every source is the studio's own (nothing found on the web). */
export const allOwn = (sources: readonly Pick<ResearchSource, 'kind'>[]): boolean => sources.every((s) => s.kind !== 'Web');

/** A source's line for anything kept or exported: a web page by its title and link only — its text is never kept. */
export function keptLine(s: ResearchSource): string {
  const link = /^https?:\/\//i.test(s.href) ? ` (${s.href})` : '';
  return s.kind === 'Web' ? `${s.kind} — ${s.title}${link}` : `${s.kind} — ${s.title}: ${s.excerpt}${link}`;
}

export interface ResearchAnswer {
  question: string;
  unanswerable: boolean;
  paragraphs: { text: string; sources: string[] }[];
  /** What the answer was written from, each with its label (S1…). */
  sources: (ResearchSource & { label: string })[];
  /** Null when nothing matched and no model was asked. */
  model: string | null;
  modelLabel: string | null;
  provider: string | null;
}

/**
 * "Written by Claude Sonnet 5.5 from 4 of your sources": the line every answer
 * carries (Appendix D). "1 of your sources", not "1 of your source": it counts
 * how many of your sources it used.
 */
export function writtenBy(answer: Pick<ResearchAnswer, 'modelLabel' | 'sources'>): string {
  // "of your sources" only when they all are: a page found on the web is not the studio's.
  return `Written by ${answer.modelLabel ?? 'no model'} from ${answer.sources.length} ${allOwn(answer.sources) ? 'of your sources' : 'sources'}`;
}

/** Plain-text escaping for a document written out by hand. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * The name a new research folder is given. Saving finds the person's folder
 * again by the id their `research.folder` preference holds, never by this
 * name (apps/api/src/routes/research-tags.ts).
 */
export const RESEARCH_FOLDER_NAME = 'Costume AI Research';

/* ── the panel under the Menu bar (Update 5, Prompt 13a: preview36 `crRender`) ── */

/** The panel's heading and line, the HTML's words. */
export const RESEARCH_TITLE = '✦ Costume AI Research';
export const RESEARCH_LINE = 'Period accuracy, fabric science, fashion history, cultural sensitivity — from your knowledge base and glossary. Private to you.';

/**
 * The HTML's four example questions (`crRender`'s `sugg`). D30: shown only to
 * somebody who has asked nothing yet, and labelled "Examples"; after that the
 * chips are the person's own recent questions.
 */
export const RESEARCH_EXAMPLES: readonly string[] = [
  'Napoleonic naval insignia', '1920s Indian textile mills', 'Aging wool fabric naturally', 'Modern saree drape variations',
];
/** The person's own recent questions, newest first (a preference, never shared). */
export const RESEARCH_RECENT_PREFERENCE = 'research.recent';
export const RECENT_KEPT = 4;

/** The recent questions with this one first: each once whatever its case, at most four. */
export function rememberQuestion(recent: readonly string[], question: string): string[] {
  const q = question.trim();
  if (q === '') return [...recent];
  return [q, ...recent.filter((x) => x.trim().toLowerCase() !== q.toLowerCase())].slice(0, RECENT_KEPT);
}

/** What a saved piece of research holds: the answer under its label (when one was written), what was found, and where it is tagged. */
export function savedBody(answer: ResearchAnswer | null, found: readonly ResearchSource[], tagLabels: readonly string[]): string {
  // A web page is kept by its title and link only: the search provider's terms allow no stored copy of its text.
  const list = found.map((s) => `• ${keptLine(s)}`);
  const where = foundWhere(found);
  const head = answer === null
    ? [`Found in ${where} by the words of the question. No AI wrote this.`, ...list]
    : [answerText(answer), `Everything the search found in ${where}, by the words of the question:`, ...list];
  return [...head, `Tagged to: ${tagLabels.join(', ')}`].join('\n\n');
}

const outside = (href: string): boolean => /^https?:\/\//i.test(href);

/** An answer as plain text, for a saved article: the label, the paragraphs with their citations, then the sources. */
export function answerText(answer: ResearchAnswer): string {
  if (answer.unanswerable) return 'Your library does not answer this.';
  return [
    `${writtenBy(answer)}.`,
    ...answer.paragraphs.map((p) => `${p.text} [${p.sources.join(', ')}]`),
    'Sources:',
    ...answer.sources.map((s) => `${s.label}. ${s.kind} — ${s.title}${outside(s.href) ? ` (${s.href})` : ''}`),
  ].join('\n\n');
}

/**
 * The results as one document, for printing, a web page or Word. With an
 * answer, the answer comes first under its label, then what was found; without
 * one, it says, as the page does, that no AI wrote it.
 */
export function researchDocument(question: string, found: readonly ResearchSource[], at: Date, answer: ResearchAnswer | null = null): string {
  const where = allOwn(found) ? 'the team\'s own library' : foundWhere(found);
  const answered = answer !== null && !answer.unanswerable
    ? `<h3>${escapeHtml(writtenBy(answer))}</h3>${answer.paragraphs.map((p) => `<p>${escapeHtml(p.text)} <small>[${escapeHtml(p.sources.join(', '))}]</small></p>`).join('')}
<ol>${answer.sources.map((s) => `<li value="${escapeHtml(s.label.slice(1))}"><b>${escapeHtml(s.label)}</b> ${escapeHtml(s.kind)} — ${escapeHtml(s.title)}${outside(s.href) ? ` (${escapeHtml(s.href)})` : ''}</li>`).join('')}</ol>
<h3>Everything found in ${escapeHtml(where)}</h3>`
    : answer?.unanswerable === true ? '<p><b>Your library does not answer this.</b></p>' : '';
  const intro = answer !== null && !answer.unanswerable
    ? `<p>The list below was found in ${escapeHtml(where)} by the words of the question.</p>`
    : `<p>Found in ${escapeHtml(where)} by the words of the question. No AI wrote this.</p>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Costume AI Research</title></head>
<body style="font-family:Georgia,serif;max-width:760px;margin:30px auto;line-height:1.5">
<h1>Costume AI Research</h1><h2>${escapeHtml(question)}</h2>
${answered}${intro}
<ol>${found.map((s) => `<li><b>${escapeHtml(s.title)}</b> (${escapeHtml(s.kind)})${s.kind === 'Web' ? '' : `: ${escapeHtml(s.excerpt)}`}</li>`).join('')}</ol>
<h3>Sources</h3><ul>${found.map((s) => `<li>${escapeHtml(s.kind)} — ${escapeHtml(s.title)}${outside(s.href) ? ` (${escapeHtml(s.href)})` : ''}</li>`).join('')}</ul>
<p><small>Prepared ${escapeHtml(at.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }))}</small></p></body></html>`;
}

/**
 * The research as a PowerPoint deck (Update 5, Prompt 13d; preview36 `crExport('ppt')`):
 * a title slide, the answer with its citations, and a sources slide — under
 * the same labels as the page. With no answer written, the second slide is
 * what was found, said to be found and not written; a question the library
 * does not answer says so.
 */
export function researchDeck(question: string, found: readonly ResearchSource[], at: Date, answer: ResearchAnswer | null): Deck {
  const day = at.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const sourceLine = (s: ResearchSource, label?: string): DeckLine => ({
    text: `${label === undefined ? '' : `${label}. `}${s.kind} — ${s.title}${outside(s.href) ? ` (${s.href})` : ''}`, bullet: true,
  });
  const written = answer !== null && !answer.unanswerable;
  const slides = written ? [
    {
      title: 'The answer',
      lines: [
        { text: writtenBy(answer), note: true },
        ...answer.paragraphs.map((p): DeckLine => ({ text: `${p.text} [${p.sources.join(', ')}]`, bullet: true })),
      ],
    },
    {
      title: 'Sources',
      lines: [
        { text: allOwn(answer.sources) ? 'What the answer was written from, all in your own library.' : `What the answer was written from: ${foundWhere(answer.sources)}.`, note: true },
        ...answer.sources.map((s) => sourceLine(s, s.label)),
      ],
    },
  ] : [
    {
      title: answer?.unanswerable === true ? 'Your library does not answer this' : 'What your library holds',
      lines: [
        { text: answer?.unanswerable === true ? 'Your library does not answer this.' : `Found in ${foundWhere(found)} by the words of the question. No AI wrote this.`, note: true },
        ...found.map((s): DeckLine => ({ text: s.kind === 'Web' ? `${s.kind} — ${s.title}` : `${s.kind} — ${s.title}: ${s.excerpt}`, bullet: true })),
      ],
    },
    {
      title: 'Sources',
      lines: [{ text: 'Where each of these lives.', note: true }, ...found.map((s) => sourceLine(s))],
    },
  ];
  return { fileName: 'costume-ai-research.pptx', title: 'Costume AI Research', subtitle: question, foot: [`Prepared in CostumeAI Studio on ${day}`], slides };
}

/**
 * The research as a Word document's paragraphs (lib/docx.ts): the same parts
 * and labels as the page — the answer under the line saying who wrote it,
 * then what was found — and a web page by its title and link only.
 */
export function researchDocx(question: string, found: readonly ResearchSource[], at: Date, answer: ResearchAnswer | null): DocxParagraph[] {
  const day = at.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const link = (s: ResearchSource): string | undefined => (/^https?:\/\//i.test(s.href) ? s.href : undefined);
  const out: DocxParagraph[] = [{ text: 'Costume AI Research', heading: 1 }, { text: question, heading: 2 }];
  if (answer !== null && answer.unanswerable) out.push({ text: 'Your library does not answer this.' });
  if (answer !== null && !answer.unanswerable) {
    out.push({ text: writtenBy(answer), note: true });
    for (const p of answer.paragraphs) out.push({ text: `${p.text} [${p.sources.join(', ')}]` });
    out.push({ text: 'Sources', heading: 2 });
    for (const s of answer.sources) { const l = link(s); out.push({ text: `${s.label}. ${s.kind} — ${s.title}`, ...(l === undefined ? {} : { link: l }) }); }
  }
  out.push({ text: answer === null ? `Found in ${foundWhere(found)}` : `Everything found in ${foundWhere(found)}`, heading: 2 });
  out.push({ text: 'Found by the words of the question. No AI chose or wrote this list.', note: true });
  for (const s of found) { const l = link(s); out.push({ text: s.kind === 'Web' ? `${s.kind} — ${s.title}` : `${s.kind} — ${s.title}: ${s.excerpt}`, ...(l === undefined ? {} : { link: l }) }); }
  out.push({ text: `Prepared in CostumeAI Studio on ${day}`, note: true });
  return out;
}
