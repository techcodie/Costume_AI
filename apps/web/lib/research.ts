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

/** "Written by Claude Sonnet 5.5 from 4 of your sources": the line every answer carries. */
export function writtenBy(answer: Pick<ResearchAnswer, 'modelLabel' | 'sources'>): string {
  const n = answer.sources.length;
  return `Written by ${answer.modelLabel ?? 'no model'} from ${n} of your source${n === 1 ? '' : 's'}`;
}

/**
 * Words of four letters or more that name nothing — the same list the server
 * search uses (`apps/api/src/research/search.ts`). This copy serves only the
 * helper's guide matcher (`lib/ask.ts`); the research search does not read it.
 */
const COMMON = new Set([
  'what', 'which', 'when', 'where', 'while', 'whom', 'whose', 'with', 'within', 'without', 'from', 'that', 'this',
  'these', 'those', 'there', 'their', 'theirs', 'they', 'them', 'then', 'than', 'have', 'having', 'does', 'doing',
  'done', 'were', 'been', 'being', 'about', 'into', 'onto', 'upon', 'over', 'under', 'would', 'could', 'should',
  'will', 'shall', 'your', 'yours', 'ours', 'some', 'such', 'very', 'also', 'just', 'more', 'most', 'much', 'many',
  'each', 'like', 'want', 'need', 'know', 'tell', 'show', 'give', 'please', 'other', 'another', 'only', 'even',
  'here', 'because', 'before', 'after', 'again', 'same',
]);

/** The words of a question worth matching: four letters or more, lower case, each once, common words left out. */
export function wordsOf(question: string): string[] {
  const words = question.toLowerCase().split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4 && !COMMON.has(w))
    .map((w) => (w.length >= 5 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
  return [...new Set(words)];
}

/** Plain-text escaping for a document written out by hand. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** What the research page remembers for each person (a preference, Update 5 Prompt 4): the folder last saved to, by id. */
export const RESEARCH_PREFERENCE = 'research.folder';
export interface ResearchKept { folderId: string }
/** The name a new folder is given; the folder is found again by its id, never by this. */
export const RESEARCH_FOLDER_NAME = 'Costume AI Research';

/** The tags typed, each once (any case), with "research" first as the design tags it. */
export function researchTags(typed: string): string {
  const out: string[] = ['research'];
  for (const t of typed.split(',').map((x) => x.trim()).filter((x) => x !== '')) {
    if (!out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out.join(', ');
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
