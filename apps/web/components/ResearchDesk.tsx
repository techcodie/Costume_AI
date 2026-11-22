'use client';

/**
 * COSTUME AI RESEARCH (preview36 layer 31's research panel): a question
 * searched through everything the team keeps — the glossary, the knowledge
 * base, saved links, your research notes, the inspiration board and every
 * production's glossary — each match shown with a link to where it lives.
 *
 * THE SEARCH RUNS ON THE SERVER (Update 5, Prompt 10a), and what it finds is
 * labelled as found, not written: no AI chose or worded any of it.
 *
 * AN ANSWER IS WRITTEN ON REQUEST. "Write an answer with Costume AI" sends the
 * question and the twelve best sources to Claude Sonnet 5.5 (`research.answer`);
 * the answer is shown under "Written by <model> from N of your sources", every
 * paragraph with chips naming the sources it rests on, and those sources below.
 * An answer that cites anything else is refused on the server and never shown.
 * When the library does not answer the question, the page says so and offers
 * the web searches — never a made-up approach. When the month's AI budget is
 * used, it says when it renews.
 *
 * The results can be printed or saved as a PDF, downloaded as a web page or
 * for Word, searched on the web, or saved into a knowledge base folder
 * (chosen by id; the one last used is remembered, by id) with tags — an answer
 * with them, under its label.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { EMPTY_BASE, KNOWLEDGE_COLLECTIONS, type KnowledgeBaseDoc } from '../lib/knowledge';
import { newId } from '../lib/preview-store';
import {
  RESEARCH_FOLDER_NAME, RESEARCH_PREFERENCE, answerText, researchDocument, researchTags, writtenBy,
  type ResearchAnswer, type ResearchKept, type ResearchSource, type SearchResult,
} from '../lib/research';
import { useKnowledge, usePreference } from '../lib/use-knowledge';
import { toast } from './Preview';
import { RecordNote } from './RecordNote';

const NEW_FOLDER = '__new';
const SHOWN_AT_FIRST = 12;
/** The pack's "top 12": what an answer is written from. */
const ANSWER_SOURCES = 12;

function download(name: string, type: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** An outside link opens in a new tab; a page of this app is a Link; anything else is not a link at all. */
function SourceLink({ href, title }: { href: string; title: string }): React.ReactElement {
  if (/^https?:\/\//i.test(href)) return <a href={href} target="_blank" rel="noopener noreferrer"><b>{title}</b> ↗</a>;
  if (href.startsWith('/')) return <Link href={href}><b>{title}</b></Link>;
  return <b>{title}</b>;
}

type Writing =
  | { status: 'idle' }
  | { status: 'writing' }
  | { status: 'done'; answer: ResearchAnswer }
  | { status: 'stopped'; message: string; testid: string };

const errorOf = (body: unknown, fallback: string): string => {
  const b = body as { message?: unknown; error?: unknown } | null;
  if (typeof b?.message === 'string') return b.message;
  if (typeof b?.error === 'string') return b.error;
  return fallback;
};

export function ResearchDesk(): React.ReactElement {
  const base = useKnowledge<KnowledgeBaseDoc>(KNOWLEDGE_COLLECTIONS.base, EMPTY_BASE);
  const kept = usePreference<ResearchKept>(RESEARCH_PREFERENCE, { folderId: '' });
  const [question, setQuestion] = useState('');
  /** What was asked and what it found, as it stood when asked: saving it does not then find itself. */
  const [result, setResult] = useState<(SearchResult & { asked: string }) | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchProblem, setSearchProblem] = useState<string | null>(null);
  const [writing, setWriting] = useState<Writing>({ status: 'idle' });
  const [showAll, setShowAll] = useState(false);
  /** Null until chosen on this visit: then the folder last saved to, while it still exists. */
  const [folder, setFolder] = useState<string | null>(null);
  const [tags, setTags] = useState('');
  const [saved, setSaved] = useState<{ folderId: string; articleId: string } | null>(null);
  const ready = base.state === 'ready' && kept.state === 'ready';

  useEffect(() => {
    const done = (): void => document.body.classList.remove('rsch-printing');
    window.addEventListener('afterprint', done);
    return () => window.removeEventListener('afterprint', done);
  }, []);

  const asked = result?.asked ?? null;
  const found: ResearchSource[] = result?.sources ?? [];
  const words = result?.words ?? [];
  const shown = showAll ? found : found.slice(0, SHOWN_AT_FIRST);
  const answer = writing.status === 'done' ? writing.answer : null;

  const rememberedFolder = base.value.folders.some((f) => f.id === kept.value.folderId) ? kept.value.folderId : NEW_FOLDER;
  const chosenFolder = folder !== null && (folder === NEW_FOLDER || base.value.folders.some((f) => f.id === folder)) ? folder : rememberedFolder;

  const ask = async (): Promise<void> => {
    const q = question.trim();
    if (q === '' || searching) return;
    setSearching(true); setSearchProblem(null);
    try {
      const r = await fetch(`/api/research/search?q=${encodeURIComponent(q)}`);
      const body = await r.json().catch(() => null) as unknown;
      if (!r.ok) { setSearchProblem(errorOf(body, 'The search could not be run. Try again.')); return; }
      setResult({ ...(body as SearchResult), asked: q });
      setWriting({ status: 'idle' });
      setShowAll(false); setSaved(null);
    } catch {
      setSearchProblem('The search could not be run. Try again.');
    } finally {
      setSearching(false);
    }
  };

  const write = async (): Promise<void> => {
    if (asked === null || found.length === 0 || writing.status === 'writing') return;
    setWriting({ status: 'writing' });
    try {
      const r = await fetch('/api/research/answer', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question: asked, sourceIds: found.slice(0, ANSWER_SOURCES).map((s) => s.id) }),
      });
      const body = await r.json().catch(() => null) as unknown;
      if (r.ok) { setWriting({ status: 'done', answer: body as ResearchAnswer }); setSaved(null); return; }
      const testid = r.status === 429 ? 'research-budget-used' : r.status === 503 ? 'research-unavailable' : 'research-answer-refused';
      setWriting({ status: 'stopped', message: errorOf(body, 'The answer could not be written. Try again.'), testid });
    } catch {
      setWriting({ status: 'stopped', message: 'The answer could not be written. Try again.', testid: 'research-answer-refused' });
    }
  };

  const saveToBase = (): void => {
    if (asked === null || found.length === 0 || !ready) return;
    const at = new Date().toISOString();
    const folderId = chosenFolder === NEW_FOLDER ? newId() : chosenFolder;
    const folders = chosenFolder === NEW_FOLDER
      ? [...base.value.folders, { id: folderId, name: RESEARCH_FOLDER_NAME, category: 'Research', updatedAt: at }]
      : base.value.folders;
    const articleId = newId();
    const list = found.map((s) => `• ${s.kind} — ${s.title}: ${s.excerpt}${/^https?:\/\//i.test(s.href) ? ` (${s.href})` : ''}`);
    const body = answer === null
      ? ['Found in your library by the words of the question. No AI wrote this.', ...list].join('\n\n')
      : [answerText(answer), 'Everything the search found in your library, by the words of the question:', ...list].join('\n\n');
    void base.save({
      folders: folders.map((f) => (f.id === folderId ? { ...f, updatedAt: at } : f)),
      articles: [...base.value.articles, { id: articleId, folderId, title: asked.slice(0, 200), tags: researchTags(tags), body, updatedAt: at }],
    });
    void kept.save({ folderId });
    setFolder(folderId);
    setSaved({ folderId, articleId });
    toast('Saved to the knowledge base, for your team.');
  };

  const doc = (): string => researchDocument(asked ?? '', found, new Date(), answer);
  const bySourceId = new Map((answer?.sources ?? []).map((s) => [s.label, s]));

  return (
    <div className="rsch" data-testid="research">
      <RecordNote
        state={base.state === 'unavailable' || kept.state === 'unavailable' ? 'unavailable' : ready ? 'ready' : 'loading'}
        what="Your knowledge base folders or last folder"
      />
      <div className="rsch__ask">
        <textarea
          className="phx__input rsch__question"
          aria-label="Your question"
          rows={2}
          placeholder="A period, a fabric, a technique… for example: how is khadi aged for screen?"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void ask(); } }}
          data-testid="research-question"
        />
        <button type="button" className="button button--primary" disabled={searching || question.trim() === ''} onClick={() => { void ask(); }} data-testid="research-search">
          {searching ? 'Searching…' : 'Search your library'}
        </button>
      </div>
      {searchProblem === null ? null : <p className="tlib__error" role="alert" data-testid="research-search-problem">{searchProblem}</p>}

      {asked === null ? null : (
        <section className="rsch__result" aria-label="What your library holds" data-testid="research-result">
          <h3 className="rsch__asked">{asked}</h3>

          {answer === null ? null : answer.unanswerable ? (
            <p className="prj__note" data-testid="research-unanswerable"><b>Your library does not answer this.</b> Try the web searches below, or add what you find to your knowledge base.</p>
          ) : (
            <section className="rsch__answer" aria-label="The answer" data-testid="research-answer">
              <p className="rsch__by" data-testid="research-answer-by">{writtenBy(answer)}</p>
              {answer.paragraphs.map((p, i) => (
                <p key={`${i}-${p.sources.join('')}`} className="rsch__para" data-testid="research-answer-paragraph">
                  {p.text}{' '}
                  {p.sources.map((label) => {
                    const s = bySourceId.get(label);
                    return s === undefined ? null : (
                      <a key={label} className="rsch__cite" href={s.href} title={`${s.kind} — ${s.title}`} data-testid="research-cite" data-source={s.id}
                        {...(/^https?:\/\//i.test(s.href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{label}</a>
                    );
                  })}
                </p>
              ))}
              <ol className="rsch__sources" aria-label="Written from" data-testid="research-answer-sources">
                {answer.sources.map((s) => (
                  <li key={s.id} data-testid="research-answer-source" data-source={s.id}>
                    <span className="rsch__cite">{s.label}</span> <span className="know__badge">{s.kind}</span> <SourceLink href={s.href} title={s.title} />
                  </li>
                ))}
              </ol>
            </section>
          )}

          <p className="rsch__said" data-testid="research-no-ai">
            <b>Found in your own library</b>, by the words of your question. No AI chose or wrote this list.
          </p>
          {words.length === 0 ? (
            <p className="know__hint" data-testid="research-no-words">Ask with words that name something, of four letters or more: those are what the search matches. Common words such as &ldquo;what&rdquo; and &ldquo;with&rdquo; are left out.</p>
          ) : found.length === 0 ? (
            <p className="know__hint" data-testid="research-nothing">Nothing you keep matches &ldquo;{asked}&rdquo;, so your library does not answer this.</p>
          ) : (
            <>
              <p className="know__hint" data-testid="research-count">
                {found.length === 1 ? 'One thing you keep matches' : `${found.length} things you keep match`}, the closest first.
              </p>
              <ol className="rsch__points" data-testid="research-points">
                {shown.map((s) => (
                  <li key={s.id} className="rsch__point" data-testid="research-point" data-source={s.id}>
                    <span className="know__badge">{s.kind}</span>
                    <SourceLink href={s.href} title={s.title} />
                    <p>{s.excerpt}</p>
                    <small>{s.hits} of your {words.length} word{words.length === 1 ? '' : 's'}</small>
                  </li>
                ))}
              </ol>
              {shown.length < found.length ? (
                <button type="button" className="button button--ghost button--sm no-print" onClick={() => setShowAll(true)} data-testid="research-show-all">
                  Show all {found.length}
                </button>
              ) : null}
            </>
          )}

          {found.length === 0 ? null : (
            <div className="rsch__ai no-print" data-testid="research-ai">
              <button type="button" className="button button--primary button--sm" disabled={writing.status === 'writing'} onClick={() => { void write(); }} data-testid="research-write">
                {writing.status === 'writing' ? 'Writing…' : answer === null ? 'Write an answer with Costume AI' : 'Write it again'}
              </button>
              <span className="know__hint">
                {writing.status === 'writing'
                  ? `Claude Sonnet 5.5 is writing from ${Math.min(found.length, ANSWER_SOURCES)} of your sources…`
                  : `An answer written by Claude Sonnet 5.5 from the ${Math.min(found.length, ANSWER_SOURCES)} closest of these, citing each one it uses.`}
              </span>
              {writing.status === 'stopped' ? <p className="tlib__error" role="alert" data-testid={writing.testid}>{writing.message}</p> : null}
            </div>
          )}

          <div className="rsch__web no-print">
            <span className="know__hint">Search the web for it:</span>
            <a href={`https://www.google.com/search?q=${encodeURIComponent(asked)}`} target="_blank" rel="noopener noreferrer" data-testid="research-web-google">Google ↗</a>
            <a href={`https://scholar.google.com/scholar?q=${encodeURIComponent(asked)}`} target="_blank" rel="noopener noreferrer">Google Scholar ↗</a>
            <a href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(asked)}`} target="_blank" rel="noopener noreferrer">Google Images ↗</a>
          </div>

          {found.length === 0 ? null : (
            <div className="rsch__out no-print">
              <div className="rsch__exports">
                <button type="button" className="button button--ghost button--sm" onClick={() => { document.body.classList.add('rsch-printing'); window.print(); }} data-testid="research-print">Print or save as PDF</button>
                <button type="button" className="button button--ghost button--sm" onClick={() => download('costume-research.html', 'text/html', doc())} data-testid="research-html">Download as a web page</button>
                <button type="button" className="button button--ghost button--sm" onClick={() => download('costume-research.doc', 'application/msword', doc())} data-testid="research-doc">Download for Word</button>
              </div>
              <div className="rsch__save">
                <label className="gig__field"><span>Knowledge base folder</span>
                  <select className="phx__input" value={chosenFolder} onChange={(e) => setFolder(e.target.value)} disabled={!ready} data-testid="research-folder">
                    <option value={NEW_FOLDER}>A new folder, {RESEARCH_FOLDER_NAME}</option>
                    {base.value.folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select></label>
                <label className="gig__field"><span>Tags</span>
                  <input className="phx__input" placeholder="Separated by commas" value={tags} onChange={(e) => setTags(e.target.value)} data-testid="research-tags" /></label>
                <button type="button" className="button button--primary button--sm" disabled={!ready} onClick={saveToBase} data-testid="research-save">Save to the knowledge base</button>
              </div>
              {saved === null ? null : (
                <p className="know__hint" data-testid="research-saved">
                  Saved. <Link href={`/designer/articles?folder=${encodeURIComponent(saved.folderId)}&article=${encodeURIComponent(saved.articleId)}`} data-testid="research-saved-open">Open it in the knowledge base</Link>
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
