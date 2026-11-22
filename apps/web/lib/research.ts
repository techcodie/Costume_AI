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
import type { Deck, DeckLine } from './pptx';

export type ResearchKind = 'Glossary' | 'Knowledge base' | 'Saved link' | 'Research note' | 'Inspiration' | 'Production glossary';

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

export interface SearchResult { question: string; words: string[]; sources: ResearchSource[] }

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
  return `Written by ${answer.modelLabel ?? 'no model'} from ${answer.sources.length} of your sources`;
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
  const list = found.map((s) => `• ${s.kind} — ${s.title}: ${s.excerpt}${/^https?:\/\//i.test(s.href) ? ` (${s.href})` : ''}`);
  const head = answer === null
    ? ['Found in your library by the words of the question. No AI wrote this.', ...list]
    : [answerText(answer), 'Everything the search found in your library, by the words of the question:', ...list];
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
  const answered = answer !== null && !answer.unanswerable
    ? `<h3>${escapeHtml(writtenBy(answer))}</h3>${answer.paragraphs.map((p) => `<p>${escapeHtml(p.text)} <small>[${escapeHtml(p.sources.join(', '))}]</small></p>`).join('')}
<ol>${answer.sources.map((s) => `<li value="${escapeHtml(s.label.slice(1))}"><b>${escapeHtml(s.label)}</b> ${escapeHtml(s.kind)} — ${escapeHtml(s.title)}${outside(s.href) ? ` (${escapeHtml(s.href)})` : ''}</li>`).join('')}</ol>
<h3>Everything found in the team's library</h3>`
    : answer?.unanswerable === true ? '<p><b>Your library does not answer this.</b></p>' : '';
  const intro = answer !== null && !answer.unanswerable
    ? '<p>The list below was found in the team\'s own library by the words of the question.</p>'
    : '<p>Found in the team\'s own library by the words of the question. No AI wrote this.</p>';
  return `<!doctype html><html><head><meta charset="utf-8"><title>Costume AI Research</title></head>
<body style="font-family:Georgia,serif;max-width:760px;margin:30px auto;line-height:1.5">
<h1>Costume AI Research</h1><h2>${escapeHtml(question)}</h2>
${answered}${intro}
<ol>${found.map((s) => `<li><b>${escapeHtml(s.title)}</b> (${escapeHtml(s.kind)}): ${escapeHtml(s.excerpt)}</li>`).join('')}</ol>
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
        { text: 'What the answer was written from, all in your own library.', note: true },
        ...answer.sources.map((s) => sourceLine(s, s.label)),
      ],
    },
  ] : [
    {
      title: answer?.unanswerable === true ? 'Your library does not answer this' : 'What your library holds',
      lines: [
        { text: answer?.unanswerable === true ? 'Your library does not answer this.' : 'Found in your library by the words of the question. No AI wrote this.', note: true },
        ...found.map((s): DeckLine => ({ text: `${s.kind} — ${s.title}: ${s.excerpt}`, bullet: true })),
      ],
    },
    {
      title: 'Sources',
      lines: [{ text: 'Where each of these lives.', note: true }, ...found.map((s) => sourceLine(s))],
    },
  ];
  return { fileName: 'costume-ai-research.pptx', title: 'Costume AI Research', subtitle: question, foot: [`Prepared in CostumeAI Studio on ${day}`], slides };
}
