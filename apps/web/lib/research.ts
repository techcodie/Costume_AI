/**
 * COSTUME AI RESEARCH, WITHOUT THE AI (preview36 layer 31, `crRun`): a
 * question matched, word by word, against what you already keep — your
 * glossary, your knowledge base, your saved links, your research notes and
 * your inspiration board — with every point citing where it came from.
 *
 * The design's research did the same search and called the result a "preview
 * answer". This module is that search and nothing more: no point is written,
 * only found, and a question nothing matches gets no answer. Writing an answer
 * from these sources is the AI half (decision D13) and is not connected.
 *
 * No React here.
 */

export interface ResearchSource {
  /** Stable: the kind and the item's own id or key. */
  key: string;
  kind: 'Glossary' | 'Knowledge base' | 'Saved link' | 'Research note' | 'Inspiration';
  title: string;
  text: string;
  /** Where the item lives in the app, or an outside link it saved. */
  href: string;
}

/**
 * Words of four letters or more that name nothing. The design matched every
 * word over three letters, so "what" and "with" matched nearly every glossary
 * term; these are left out of the match.
 */
const COMMON = new Set([
  'what', 'which', 'when', 'where', 'while', 'whom', 'whose', 'with', 'within', 'without', 'from', 'that', 'this',
  'these', 'those', 'there', 'their', 'theirs', 'they', 'them', 'then', 'than', 'have', 'having', 'does', 'doing',
  'done', 'were', 'been', 'being', 'about', 'into', 'onto', 'upon', 'over', 'under', 'would', 'could', 'should',
  'will', 'shall', 'your', 'yours', 'ours', 'some', 'such', 'very', 'also', 'just', 'more', 'most', 'much', 'many',
  'each', 'like', 'want', 'need', 'know', 'tell', 'show', 'give', 'please', 'other', 'another', 'only', 'even',
  'here', 'because', 'before', 'after', 'again', 'same',
]);

/**
 * The words of a question worth matching: four letters or more, lower case,
 * each once, common words left out. A word of five letters or more loses a
 * final "s", so "sarees" also finds "saree" (the match is by containment, so
 * "saree" still finds "sarees").
 */
export function wordsOf(question: string): string[] {
  const words = question.toLowerCase().split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4 && !COMMON.has(w))
    .map((w) => (w.length >= 5 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
  return [...new Set(words)];
}

/**
 * The sources that match, most matching words first; ties keep the order the
 * sources came in. A source matches when any word appears in its title or text.
 */
export function search(question: string, sources: readonly ResearchSource[]): { source: ResearchSource; hits: number }[] {
  const words = wordsOf(question);
  if (words.length === 0) return [];
  return sources
    .map((source, order) => {
      const hay = `${source.title} ${source.text}`.toLowerCase();
      return { source, hits: words.filter((w) => hay.includes(w)).length, order };
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.order - b.order)
    .map(({ source, hits }) => ({ source, hits }));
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

/**
 * The results as one document, for printing, a web page or Word. Every item is
 * named with its kind, and an outside link is written out so it survives on
 * paper. It says, as the page does, that no AI wrote it.
 */
export function researchDocument(question: string, found: readonly ResearchSource[], at: Date): string {
  const outside = (href: string): boolean => /^https?:\/\//i.test(href);
  return `<!doctype html><html><head><meta charset="utf-8"><title>Costume AI Research</title></head>
<body style="font-family:Georgia,serif;max-width:760px;margin:30px auto;line-height:1.5">
<h1>Costume AI Research</h1><h2>${escapeHtml(question)}</h2>
<p>Found in the team's own library by the words of the question. No AI wrote this.</p>
<ol>${found.map((s) => `<li><b>${escapeHtml(s.title)}</b> (${escapeHtml(s.kind)}): ${escapeHtml(s.text.trim().slice(0, 600))}</li>`).join('')}</ol>
<h3>Sources</h3><ul>${found.map((s) => `<li>${escapeHtml(s.kind)} — ${escapeHtml(s.title)}${outside(s.href) ? ` (${escapeHtml(s.href)})` : ''}</li>`).join('')}</ul>
<p><small>Prepared ${escapeHtml(at.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }))}</small></p></body></html>`;
}
