'use client';

/**
 * COSTUME AI RESEARCH (preview36 layer 31's research panel), as far as it can
 * go without an AI: a question searched, word by word, through everything you
 * keep — the glossary, your knowledge base, saved links, research notes and
 * the inspiration board — and every match shown with a link to where it lives.
 *
 * NO AI WROTE ANY OF IT, and the page says so where the results start. Writing
 * an answer from these sources is the AI half: its button is there, says it is
 * not connected (decision D13), and does nothing. The design's canned
 * "working approach" for a question nothing matched, and its suggested
 * questions, are not copied: a question nothing matches gets no answer.
 *
 * The results can be printed or saved as a PDF, downloaded as a web page or for
 * Word, searched on the web, or saved into a knowledge base folder (chosen by
 * id; the one last used is remembered, by id) with tags. The design's PPT
 * export loaded a library from a CDN at the moment of use, and is not built.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { STARTER_TERMS } from '../lib/costume-glossary';
import {
  EMPTY_BASE, EMPTY_GLOSSARY, KNOWLEDGE_COLLECTIONS,
  type GlossaryDoc, type InspirationItem, type KnowledgeBaseDoc,
} from '../lib/knowledge';
import { newId, orgKey } from '../lib/preview-store';
import {
  RESEARCH_FOLDER_NAME, RESEARCH_KEPT, researchDocument, researchTags, search, wordsOf,
  type ResearchKept, type ResearchSource,
} from '../lib/research';
import { usePreviewDoc } from '../lib/use-preview-doc';
import { PreviewNote, toast } from './Preview';

const NEW_FOLDER = '__new';
const SHOWN_AT_FIRST = 12;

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

export interface SavedLinkItem { id: string; title: string; url: string; note: string | null; publisher: string | null; tags: string[] }
export interface ResearchNoteItem { id: string; title: string; body: string | null; tags: string[] }

export function ResearchDesk({ orgId, savedLinks, notes }: {
  orgId: string;
  /** Null when they could not be read: said on the page, never searched as though empty. */
  savedLinks: SavedLinkItem[] | null;
  notes: ResearchNoteItem[] | null;
}): React.ReactElement {
  const base = usePreviewDoc<KnowledgeBaseDoc>(orgKey(orgId, KNOWLEDGE_COLLECTIONS.base), EMPTY_BASE);
  const glossary = usePreviewDoc<GlossaryDoc>(orgKey(orgId, KNOWLEDGE_COLLECTIONS.glossary), EMPTY_GLOSSARY);
  const inspiration = usePreviewDoc<InspirationItem[]>(orgKey(orgId, KNOWLEDGE_COLLECTIONS.inspiration), []);
  const kept = usePreviewDoc<ResearchKept>(orgKey(orgId, RESEARCH_KEPT), { folderId: '' });
  const [question, setQuestion] = useState('');
  /** What was asked and what it found, as it stood when asked: saving it does not then find itself. */
  const [result, setResult] = useState<{ asked: string; words: string[]; found: { source: ResearchSource; hits: number }[] } | null>(null);
  const [showAll, setShowAll] = useState(false);
  /** Null until chosen on this visit: then the folder last saved to, while it still exists. */
  const [folder, setFolder] = useState<string | null>(null);
  const [tags, setTags] = useState('');
  const [saved, setSaved] = useState<{ folderId: string; articleId: string } | null>(null);
  const states = [base.state, glossary.state, inspiration.state, kept.state];
  const ready = states.every((s) => s === 'ready');

  useEffect(() => {
    const done = (): void => document.body.classList.remove('rsch-printing');
    window.addEventListener('afterprint', done);
    return () => window.removeEventListener('afterprint', done);
  }, []);

  const sources: ResearchSource[] = [
    ...STARTER_TERMS.map((t): ResearchSource => ({ key: `g:s:${t.key}`, kind: 'Glossary', title: t.term, text: `${t.definition} ${t.onSet} ${t.detail}`, href: `/designer/articles?tab=glossary&term=${encodeURIComponent(`s:${t.key}`)}` })),
    ...glossary.value.own.map((t): ResearchSource => ({ key: `g:o:${t.id}`, kind: 'Glossary', title: t.term, text: `${t.definition} ${t.onSet}`, href: `/designer/articles?tab=glossary&term=${encodeURIComponent(`o:${t.id}`)}` })),
    ...base.value.articles.map((a): ResearchSource => ({ key: `kb:${a.id}`, kind: 'Knowledge base', title: a.title, text: `${a.body} ${a.tags}`, href: `/designer/articles?folder=${encodeURIComponent(a.folderId)}&article=${encodeURIComponent(a.id)}` })),
    ...(savedLinks ?? []).map((l): ResearchSource => ({ key: `link:${l.id}`, kind: 'Saved link', title: l.title, text: [l.note ?? '', l.publisher ?? '', ...l.tags].join(' '), href: l.url })),
    ...(notes ?? []).map((n): ResearchSource => ({ key: `note:${n.id}`, kind: 'Research note', title: n.title, text: [n.body ?? '', ...n.tags].join(' '), href: '/designer/research' })),
    ...inspiration.value.map((i): ResearchSource => ({ key: `insp:${i.id}`, kind: 'Inspiration', title: i.caption === '' ? i.url : i.caption, text: i.category, href: i.url === '' ? '/content?tab=inspiration' : i.url })),
  ];
  const asked = result?.asked ?? null;
  const found = result?.found ?? [];
  const words = result?.words ?? [];
  const shown = showAll ? found : found.slice(0, SHOWN_AT_FIRST);
  const unread = [savedLinks === null ? 'saved links' : null, notes === null ? 'research notes' : null].filter((x): x is string => x !== null);

  const rememberedFolder = base.value.folders.some((f) => f.id === kept.value.folderId) ? kept.value.folderId : NEW_FOLDER;
  const chosenFolder = folder !== null && (folder === NEW_FOLDER || base.value.folders.some((f) => f.id === folder)) ? folder : rememberedFolder;

  const ask = (): void => {
    const q = question.trim();
    if (!ready || q === '') return;
    setResult({ asked: q, words: wordsOf(q), found: search(q, sources) });
    setShowAll(false); setSaved(null);
  };

  const saveToBase = (): void => {
    if (asked === null || found.length === 0 || !ready) return;
    const at = new Date().toISOString();
    const folderId = chosenFolder === NEW_FOLDER ? newId() : chosenFolder;
    const folders = chosenFolder === NEW_FOLDER
      ? [...base.value.folders, { id: folderId, name: RESEARCH_FOLDER_NAME, category: 'Research', updatedAt: at }]
      : base.value.folders;
    const articleId = newId();
    const body = [
      'Found in your library by the words of the question. No AI wrote this.',
      ...found.map(({ source: s }) => `• ${s.kind} — ${s.title}: ${s.text.trim().slice(0, 400)}${/^https?:\/\//i.test(s.href) ? ` (${s.href})` : ''}`),
    ].join('\n\n');
    void base.save({
      folders: folders.map((f) => (f.id === folderId ? { ...f, updatedAt: at } : f)),
      articles: [...base.value.articles, { id: articleId, folderId, title: asked.slice(0, 200), tags: researchTags(tags), body, updatedAt: at }],
    });
    void kept.save({ folderId });
    setFolder(folderId);
    setSaved({ folderId, articleId });
    toast('Saved to the knowledge base, kept in this browser.');
  };

  const doc = (): string => researchDocument(asked ?? '', found.map((f) => f.source), new Date());

  return (
    <div className="rsch" data-testid="research">
      <PreviewNote
        state={states.includes('unavailable') ? 'unavailable' : ready ? 'ready' : 'loading'}
        what="Your knowledge base, glossary terms and inspiration board"
      />
      {unread.length === 0 ? null : (
        <p className="prj__note" role="alert" data-testid="research-unread">
          Your {unread.join(' and ')} could not be read, so they are not searched this time.
        </p>
      )}
      <div className="rsch__ask">
        <textarea
          className="phx__input rsch__question"
          aria-label="Your question"
          rows={2}
          placeholder="A period, a fabric, a technique… for example: how is khadi aged for screen?"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(); } }}
          data-testid="research-question"
        />
        <button type="button" className="button button--primary" disabled={!ready || question.trim() === ''} onClick={ask} data-testid="research-search">
          Search your library
        </button>
      </div>

      {asked === null ? null : (
        <section className="rsch__result" aria-label="What your library holds" data-testid="research-result">
          <h3 className="rsch__asked">{asked}</h3>
          <p className="rsch__said" data-testid="research-no-ai">
            <b>Found in your own library</b>, by the words of your question. No AI wrote any of this.
          </p>
          {words.length === 0 ? (
            <p className="know__hint" data-testid="research-no-words">Ask with words that name something, of four letters or more: those are what the search matches. Common words such as &ldquo;what&rdquo; and &ldquo;with&rdquo; are left out.</p>
          ) : found.length === 0 ? (
            <p className="know__hint" data-testid="research-nothing">Nothing you keep matches &ldquo;{asked}&rdquo;.</p>
          ) : (
            <>
              <p className="know__hint" data-testid="research-count">
                {found.length === 1 ? 'One thing you keep matches' : `${found.length} things you keep match`}, most of your words first.
              </p>
              <ol className="rsch__points" data-testid="research-points">
                {shown.map(({ source: s, hits }) => (
                  <li key={s.key} className="rsch__point" data-testid="research-point" data-source={s.key}>
                    <span className="know__badge">{s.kind}</span>
                    <SourceLink href={s.href} title={s.title} />
                    <p>{s.text.trim().length > 260 ? `${s.text.trim().slice(0, 260)}…` : s.text.trim()}</p>
                    <small>{hits} of your {words.length} word{words.length === 1 ? '' : 's'}</small>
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

          <div className="rsch__ai no-print" data-testid="research-ai">
            <button type="button" className="button button--ghost button--sm" disabled aria-describedby="research-ai-why">Write an answer with Costume AI</button>
            <span id="research-ai-why" className="know__hint">Not connected yet: an answer written from these sources, naming the AI that wrote it, comes once a provider is chosen (D13).</span>
          </div>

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
