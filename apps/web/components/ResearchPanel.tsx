'use client';

/**
 * COSTUME AI RESEARCH (preview36 `crBtn`, `crPanel`, `crRender`, `crRun`,
 * `crSave`) — the panel the centre pill of the Menu bar opens under the menu,
 * and, at full size, the `/research` page. One component, so the two cannot
 * drift apart.
 *
 * ── WHAT IT SEARCHES AND WHO WROTE WHAT ──
 *
 * The search runs on the server (Update 5, Prompt 10a) through everything the
 * team keeps — the glossary, the knowledge base, saved links, your own
 * research notes, the inspiration board and every production's glossary —
 * and what it finds is labelled as found, not written: no AI chose or worded
 * it. "Write an answer with Costume AI" sends the question and the twelve best
 * sources to the studio's text model (`research.answer`; claude-sonnet-5-5 on
 * Anthropic, LLM_MODEL under LLM_PROVIDER=compat); the answer is shown under
 * "Written by <model> from N of your sources", every paragraph with chips
 * naming the sources it rests on. When the library does not answer the
 * question the panel says so and offers the web searches — never a made-up
 * approach.
 *
 * ── THE HTML'S TOOLS ──
 *
 * 🌐 Web sources shows the web searches (always shown when the library does
 * not answer). 📚 Citations shows the citation lists. 🏷 Tag opens the tag
 * tray: the left menu, the top menus and every production, searchable
 * (lib/research-tags.ts). The chips under the box are your own recent
 * questions, or — until you have asked one — the HTML's four, labelled
 * "Examples" (D30).
 *
 * ── SAVE & TAG ──
 *
 * The HTML's rule: research is saved only with at least one tag. It goes into
 * your "Costume AI Research" folder, which the server finds by the id your
 * preference holds (never by name), with `research, <tags>` and one
 * `research_tags` row per place (apps/api/src/routes/research-tags.ts). A
 * production's profile then reads "Research · N", and a page's guide band
 * shows the research tagged to it.
 *
 * Output as PDF (printed from a frame of its own, so the page around the
 * panel is not printed), a web page, a Word file, or PowerPoint (13d: a
 * title slide, the answer with its citations and a sources slide, under the
 * same labels, built by `pptxgenjs` from the app's own bundle).
 */
import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { DOCX_MIME, docxBytes } from '../lib/docx';
import { uploadFile } from '../lib/files';
import { newId } from '../lib/new-id';
import { downloadDeck } from '../lib/pptx';
import {
  RESEARCH_EXAMPLES, RESEARCH_RECENT_PREFERENCE, allOwn, foundWhere, rememberQuestion, researchDeck, researchDocument, researchDocx, savedBody, writtenBy,
  type AttachedDocument, type ResearchAnswer, type ResearchSource, type SearchResult,
} from '../lib/research';
import { EMPTY_REQUEST, searchQuery, type ResearchOutput, type ResearchRequest } from '../lib/research-request';
import { PICK_A_TAG, placeKey, placeLabel, samePlace, togglePlace, trayGroups, type Place } from '../lib/research-tags';
import { usePreference } from '../lib/use-knowledge';
import { W, useWordOf } from './site/Words';
import { toast } from './Toast';

const SHOWN_AT_FIRST = 12;
/** The pack's "top 12": what an answer is written from. */
const ANSWER_SOURCES = 12;

function download(name: string, type: string, text: string | Uint8Array): void {
  const url = URL.createObjectURL(new Blob([typeof text === 'string' ? text : text.slice().buffer], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Print one document from a frame of its own: the panel sits inside a page,
 * and printing the window would print the page around it. The frame goes once
 * the print dialog closes.
 */
function printDocument(html: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  frame.srcdoc = html;
  frame.onload = () => {
    const w = frame.contentWindow;
    if (w === null) { frame.remove(); return; }
    w.addEventListener('afterprint', () => frame.remove());
    w.focus();
    w.print();
  };
  document.body.appendChild(frame);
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

type Productions = { state: 'loading' } | { state: 'unread' } | { state: 'ok'; list: { id: string; title: string }[] };

const errorOf = (body: unknown, fallback: string): string => {
  const b = body as { message?: unknown; error?: unknown } | null;
  if (typeof b?.message === 'string') return b.message;
  if (typeof b?.error === 'string') return b.error;
  return fallback;
};

/** What this server's research box can do (GET /v1/research/capabilities); null until read, and when it could not be. */
interface Capabilities { web: { offered: boolean; provider: string | null }; books: { count: number } }

interface ShelfBook { id: string; title: string; passages: number; textState: AttachedDocument['textState']; pagesKnown: boolean }
type Shelf = { state: 'loading' } | { state: 'unread' } | { state: 'ok'; books: ShelfBook[] };

const OUTPUT_NAMES: Record<ResearchOutput, string> = { pdf: 'a PDF report', word: 'a Word document', image: 'an image' };

/** What an attached file's reading came to, in a person's words. */
const readingOf = (d: AttachedDocument): string => (d.textState === 'text'
  ? `read — ${d.passages} passage${d.passages === 1 ? '' : 's'}`
  : d.textState === 'no_text' ? 'no text to read (a picture or a scan)' : 'could not be read');

export function ResearchPanel({ mode, persona, onClose, initialQuestion, request, named = false }: {
  /** `menu`: the panel under the Menu bar. `page`: the full-page form, /research. */
  mode: 'menu' | 'page';
  /** The account's role, so the tray offers only the pages this person can open (lib/role-nav.ts). */
  persona: string | null;
  onClose?: () => void;
  /**
   * A question to ask as the panel opens: Designer House's "Ask Costume AI"
   * bar sends one (the designer's pages as preview36, 24 November 2026).
   * Absent — every other place the panel opens — it opens empty, as before.
   */
  initialQuestion?: string;
  /**
   * What the top bar's research box handed over (sir's 30 November file): the
   * files attached, a YouTube link, the books and the web, and the output asked
   * for (lib/research-request.ts). Asked as the page opens.
   */
  request?: ResearchRequest;
  /**
   * The page's own head line already says Costume AI Research (/research), so the panel keeps its line and drops its
   * heading: a page names itself once (the client, 20 December 2026). Under the Menu bar and inside Private AI
   * Research the heading names the panel, and stays.
   */
  named?: boolean;
}): React.ReactElement {
  const ids = useId();
  const word = useWordOf();
  const recent = usePreference<string[]>(RESEARCH_RECENT_PREFERENCE, []);
  const [question, setQuestion] = useState(request?.q ?? initialQuestion ?? '');
  /* The box's choices, kept for every search and answer of this question: the books, the web, its files and its video. */
  const [opts, setOpts] = useState<ResearchRequest>(request ?? EMPTY_REQUEST);
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [shelf, setShelf] = useState<Shelf>({ state: 'loading' });
  const [shelfProblem, setShelfProblem] = useState<string | null>(null);
  const [shelfBusy, setShelfBusy] = useState(false);
  /** What was asked and what it found, as it stood when asked. */
  const [result, setResult] = useState<(SearchResult & { asked: string }) | null>(null);
  /** The id a save of what is on screen carries: a new one for each search and each answer, so saving twice is once. */
  const [saveId, setSaveId] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchProblem, setSearchProblem] = useState<string | null>(null);
  const [writing, setWriting] = useState<Writing>({ status: 'idle' });
  const [showAll, setShowAll] = useState(false);
  const [web, setWeb] = useState(false);
  const [cite, setCite] = useState(true);
  const [tray, setTray] = useState(false);
  const [trayQuery, setTrayQuery] = useState('');
  const [tags, setTags] = useState<Place[]>([]);
  const [productions, setProductions] = useState<Productions>({ state: 'loading' });
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ folderId: string; articleId: string; places: number } | null>(null);
  const [deckProblem, setDeckProblem] = useState<string | null>(null);

  /* Every production, every page of the list: the tray offers them all, and a chosen one is named by its title. */
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const r = await fetch('/api/projects', { cache: 'no-store' });
        const body = await r.json().catch(() => null) as { projects?: { id: string; title: string }[] } | null;
        if (!live) return;
        setProductions(r.ok && Array.isArray(body?.projects) ? { state: 'ok', list: body.projects.map((p) => ({ id: p.id, title: p.title })) } : { state: 'unread' });
      } catch {
        if (live) setProductions({ state: 'unread' });
      }
    })();
    return () => { live = false; };
  }, []);

  /* What this server can do: whether the web is offered, and how many books are on the shelf. */
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const r = await fetch('/api/research/capabilities', { cache: 'no-store' });
        const body = await r.json().catch(() => null) as Capabilities | null;
        if (live && r.ok && body !== null) setCaps(body);
      } catch { /* the toggles then say nothing about what the server offers */ }
    })();
    return () => { live = false; };
  }, []);

  /* The shelf: the studio's books, on the full page. */
  const readShelf = useCallback(async (): Promise<void> => {
    try {
      const r = await fetch('/api/research/documents?kind=book', { cache: 'no-store' });
      const body = await r.json().catch(() => null) as { documents?: ShelfBook[] } | null;
      setShelf(r.ok && Array.isArray(body?.documents) ? { state: 'ok', books: body.documents } : { state: 'unread' });
    } catch {
      setShelf({ state: 'unread' });
    }
  }, []);
  useEffect(() => { if (mode === 'page') void readShelf(); }, [mode, readShelf]);

  const addBook = async (file: File): Promise<void> => {
    setShelfBusy(true); setShelfProblem(null);
    try {
      const up = await uploadFile(file, { kind: 'document' });
      if (!up.ok) { setShelfProblem(up.error); return; }
      const r = await fetch('/api/research/documents', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fileId: up.file.id, kind: 'book' }) });
      const body = await r.json().catch(() => null) as { document?: ShelfBook; error?: string } | null;
      if (!r.ok || body?.document === undefined) { setShelfProblem(body?.error ?? 'The book could not be added. Try again.'); return; }
      const added = body.document;
      if (added.textState !== 'text') setShelfProblem(`${added.title} was kept, but ${added.textState === 'no_text' ? 'it has no text to search (a scan)' : 'its text could not be read'}.`);
      await readShelf();
      setCaps((c) => (c === null ? c : { ...c, books: { count: c.books.count + 1 } }));
    } finally {
      setShelfBusy(false);
    }
  };

  const removeBook = async (id: string): Promise<void> => {
    setShelfProblem(null);
    const r = await fetch(`/api/research/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!r.ok && r.status !== 404) { setShelfProblem('The book could not be removed. Try again.'); return; }
    await readShelf();
    setCaps((c) => (c === null ? c : { ...c, books: { count: Math.max(0, c.books.count - 1) } }));
  };

  const list = productions.state === 'ok' ? productions.list : [];
  const asked = result?.asked ?? null;
  const found: ResearchSource[] = result?.sources ?? [];
  const words = result?.words ?? [];
  const shown = showAll ? found : found.slice(0, SHOWN_AT_FIRST);
  const answer = writing.status === 'done' ? writing.answer : null;
  const bySourceId = new Map((answer?.sources ?? []).map((s) => [s.label, s]));
  const unanswered = asked !== null && (words.length === 0 || found.length === 0 || answer?.unanswerable === true);

  const ask = useCallback(async (typed?: string, with_?: ResearchRequest): Promise<void> => {
    const q = (typed ?? question).trim();
    if (q === '' || searching) return;
    const o = with_ ?? opts;
    setSearching(true); setSearchProblem(null); setNotice(null);
    try {
      const r = await fetch(`/api/research/search?${searchQuery({ ...o, q })}`);
      const body = await r.json().catch(() => null) as unknown;
      if (!r.ok) { setSearchProblem(errorOf(body, 'The search could not be run. Try again.')); return; }
      setResult({ ...(body as SearchResult), asked: q });
      setSaveId(newId());
      setWriting({ status: 'idle' });
      setShowAll(false); setSaved(null); setSaveProblem(null);
      // D30: the chips become this person's own questions — only once the old list was read, so a failed read is never overwritten.
      if (recent.state === 'ready') void recent.save(rememberQuestion(recent.value, q));
    } catch {
      setSearchProblem('The search could not be run. Try again.');
    } finally {
      setSearching(false);
    }
  }, [question, searching, recent, opts]);

  /* A question that came with the panel is asked once, as it opens — once your recent questions are read, so it
     joins them (asked while they load, it was answered and never remembered). */
  const askedFirst = useRef(false);
  const first = request?.q ?? initialQuestion;
  useEffect(() => {
    if (askedFirst.current || first === undefined || first.trim() === '' || recent.state === 'loading') return;
    askedFirst.current = true;
    void ask(first);
  }, [first, ask, recent.state]);

  /** Change one of the box's choices; a question already asked is asked again with it. */
  const choose = (next: Partial<ResearchRequest>): void => {
    const o = { ...opts, ...next };
    setOpts(o);
    if (asked !== null) void ask(asked, o);
  };

  const write = async (): Promise<void> => {
    if (asked === null || found.length === 0 || writing.status === 'writing') return;
    setWriting({ status: 'writing' });
    try {
      const r = await fetch('/api/research/answer', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          question: asked, sourceIds: found.slice(0, ANSWER_SOURCES).map((s) => s.id),
          books: opts.books, web: opts.web, attachments: opts.attachments, youtube: opts.youtube,
        }),
      });
      const body = await r.json().catch(() => null) as unknown;
      if (r.ok) {
        setWriting({ status: 'done', answer: body as ResearchAnswer });
        // A different piece of research now: saving it is a save of its own.
        setSaveId(newId()); setSaved(null);
        return;
      }
      // The AI service's own limit (a free plan's minute or day, or too long a request) is not the studio's budget.
      const serviceLimit = (body as { error?: unknown } | null)?.error === 'ai_service_limit';
      const testid = serviceLimit ? 'research-service-limit'
        : r.status === 429 ? 'research-budget-used' : r.status === 503 ? 'research-unavailable' : 'research-answer-refused';
      setWriting({ status: 'stopped', message: errorOf(body, 'The answer could not be written. Try again.'), testid });
    } catch {
      setWriting({ status: 'stopped', message: 'The answer could not be written. Try again.', testid: 'research-answer-refused' });
    }
  };

  const save = async (): Promise<void> => {
    if (asked === null || found.length === 0 || saving) return;
    if (tags.length === 0) { setTray(true); setNotice(PICK_A_TAG); return; }
    setSaving(true); setSaveProblem(null); setNotice(null);
    try {
      const labels = tags.map((t) => placeLabel(t, persona, list));
      const r = await fetch('/api/research/saved', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: saveId, question: asked, body: savedBody(answer, found, labels), tags: tags.map((t) => ({ kind: t.kind, ref: t.ref })) }),
      });
      const body = await r.json().catch(() => null) as { articleId?: string; folderId?: string; tags?: unknown[] } | null;
      if (!r.ok || typeof body?.articleId !== 'string' || typeof body.folderId !== 'string') {
        setSaveProblem(errorOf(body, 'It was not saved. Try again.'));
        return;
      }
      const n = Array.isArray(body.tags) ? body.tags.length : tags.length;
      setSaved({ folderId: body.folderId, articleId: body.articleId, places: n });
      toast(`Saved to Knowledge base · tagged to ${n} place${n === 1 ? '' : 's'}`);
    } catch {
      setSaveProblem('The studio could not be reached. Nothing was saved.');
    } finally {
      setSaving(false);
    }
  };

  const doc = (): string => researchDocument(asked ?? '', found, new Date(), answer);
  const chips = recent.state === 'ready' && recent.value.length > 0 ? recent.value : null;

  return (
    <section className={`crp crp--${mode}`} aria-label={word('costume-ai-research.panel', 'Costume AI Research')} data-testid="research-panel" data-mode={mode}>
      <header className="crp__head">
        <div>
          {/* The HTML's heading and line (preview36 `crRender`); the heading is left out where the page already says it. */}
          {named ? null : <h3 className="crp__title">✦ <W s="costume-ai-research.panel">Costume AI Research</W></h3>}
          <p className="crp__line"><W s="costume-ai-research.panel">Period accuracy, fabric science, fashion history, cultural sensitivity — from your knowledge base and glossary. Private to you.</W></p>
        </div>
        {mode === 'menu' ? (
          <button type="button" className="crp__close" onClick={onClose} data-testid="research-panel-close">▴ Close</button>
        ) : null}
      </header>

      <div className="crp__row">
        <textarea
          className="phx__input crp__question"
          aria-label="Your question"
          rows={2}
          placeholder='Ask anything — e.g. "What insignia did Russian generals wear in 1812?"'
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void ask(); } }}
          data-testid="research-question"
          autoFocus={mode === 'menu'}
        />
        <button type="button" className="button button--primary crp__go" disabled={searching || question.trim() === ''} onClick={() => { void ask(); }} data-testid="research-search">
          {searching ? 'Searching…' : <>🔍 <W s="costume-ai-research.search">Research</W></>}
        </button>
      </div>

      <div className="crp__tools">
        <button type="button" className={`crp__tool${web ? ' is-on' : ''}`} aria-pressed={web} onClick={() => setWeb(!web)} data-testid="research-web-toggle">🌐 <W s="costume-ai-research.tools">Web sources</W></button>
        <button type="button" className={`crp__tool${cite ? ' is-on' : ''}`} aria-pressed={cite} onClick={() => setCite(!cite)} data-testid="research-cite-toggle">📚 <W s="costume-ai-research.tools">Citations</W></button>
        {/* Sir's "Search books": the studio's own books, searched with the library when on. */}
        <button type="button" className={`crp__tool${opts.books ? ' is-on' : ''}`} aria-pressed={opts.books} onClick={() => choose({ books: !opts.books })} data-testid="research-books-toggle">
          📖 <W s="costume-ai-research.tools">Books</W>{caps === null ? '' : ` · ${caps.books.count}`}
        </button>
        <button data-w-view
          type="button"
          className={`crp__tool${tray ? ' is-on' : ''}`}
          aria-expanded={tray}
          aria-controls={`${ids}-tray`}
          onClick={() => setTray(!tray)}
          data-testid="research-tag-toggle"
        >
          🏷 <W s="costume-ai-research.tools">Tag</W>{tags.length === 0 ? '' : ` · ${tags.length}`}
        </button>
        {tags.map((t) => {
          const label = placeLabel(t, persona, list);
          return (
            <span key={placeKey(t)} className="crp__pill" data-testid="research-tag-pill" data-place={placeKey(t)}>
              {label}
              <button type="button" aria-label={`Remove the tag ${label}`} onClick={() => setTags(togglePlace(tags, t))}>✕</button>
            </span>
          );
        })}
        <span className="crp__spacer" aria-hidden="true" />
        {recent.state === 'unavailable' ? (
          <span className="crp__chips-label" role="status" data-testid="research-recent-unread">Your recent questions could not be read.</span>
        ) : recent.state === 'loading' ? null : (
          <span className="crp__chips" data-testid="research-chips" data-chips={chips === null ? 'examples' : 'recent'}>
            <span className="crp__chips-label">{chips === null ? <W s="costume-ai-research.chips">Examples</W> : <W s="costume-ai-research.chips">Your recent questions</W>}</span>
            {(chips ?? RESEARCH_EXAMPLES).map((q) => (
              <button key={q} type="button" className="crp__chip" onClick={() => { setQuestion(q); void ask(q); }} data-testid="research-chip">{q}</button>
            ))}
          </span>
        )}
      </div>

      {tray ? (
        <div className="crp__tray" id={`${ids}-tray`} data-testid="research-tray">
          <input
            className="phx__input crp__tray-search"
            aria-label="Search menus, sub-menus or projects"
            placeholder="Search menus, sub-menus or projects…"
            value={trayQuery}
            onChange={(e) => setTrayQuery(e.target.value)}
            data-testid="research-tray-search"
          />
          {productions.state === 'unread' ? (
            <p className="tlib__error" role="alert" data-testid="research-tray-unread">Your productions could not be read, so none can be tagged yet. Close the panel and open it again to retry.</p>
          ) : null}
          {trayGroups(persona, list, trayQuery).map((g) => (g.entries.length === 0 ? null : (
            <div key={g.name} className="crp__tray-group" data-testid="research-tray-group" data-group={g.name}>
              <b>{g.name}</b>
              <div className="crp__tray-entries">
                {g.entries.map((e) => {
                  const on = tags.some((t) => samePlace(t, e));
                  return (
                    <button
                      key={`${g.name}-${placeKey(e)}`}
                      type="button"
                      className={`crp__tray-entry${on ? ' is-on' : ''}`}
                      aria-pressed={on}
                      onClick={() => { setTags(togglePlace(tags, e)); setNotice(null); }}
                      data-testid="research-tray-entry"
                      data-place={placeKey(e)}
                    >
                      {on ? '✓ ' : ''}{e.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )))}
          {productions.state === 'loading' ? <p className="know__hint" aria-live="polite">Reading your productions…</p> : null}
        </div>
      ) : null}

      {/* What the box handed over with the question: its files, as their reading came out, and its video. */}
      {result?.attachments === undefined || result.attachments.length === 0 ? null : (
        <div className="crp__chips" data-testid="research-attachments">
          <span className="crp__chips-label"><W s="costume-ai-research.attached">Attached</W></span>
          {result.attachments.map((d) => (
            <span key={d.id} className="crp__pill" data-testid="research-attachment" data-document={d.id} data-state={d.textState}>
              📎 {d.title} — {readingOf(d)}
              <button type="button" aria-label={`Stop using ${d.title} for this question`} onClick={() => choose({ attachments: opts.attachments.filter((x) => x !== d.id) })}>✕</button>
            </span>
          ))}
        </div>
      )}
      {result?.youtube === undefined || result.youtube === null ? null : (
        <div className="crp__notice" data-testid="research-youtube" data-video={result.youtube.videoId}>
          <b>▶ {result.youtube.title ?? 'YouTube video'}</b>{result.youtube.author === null ? '' : ` · ${result.youtube.author}`}{' '}
          {result.youtube.oembed === 'not_found' ? <span>— YouTube has no public video at this link.</span> : null}
          {result.youtube.transcripts.length > 0 ? (
            <span data-testid="research-yt-transcripts">— its transcript on Video transcription ({result.youtube.transcripts.map((t) => `${t.title}, ${t.lines} line${t.lines === 1 ? '' : 's'}`).join('; ')}) is searched with your question.</span>
          ) : (
            <span>— no transcript of this video is kept yet, so nothing from it can be cited. <Link href={`/transcription?link=${encodeURIComponent(result.youtube.url)}`} data-testid="research-yt-start"><W s="costume-ai-research.youtube">Start one on Video transcription →</W></Link></span>
          )}
          <button type="button" className="button button--ghost button--sm" onClick={() => choose({ youtube: null })} data-testid="research-yt-remove"><W s="costume-ai-research.youtube">Leave the video out</W></button>
        </div>
      )}
      {opts.books && caps !== null && caps.books.count === 0 ? (
        <p className="crp__notice" role="status" data-testid="research-books-none">
          There are no books on your shelf yet, so only {foundWhere([])} was searched. {mode === 'page' ? 'Add a PDF or Word copy of a costume book under Your books below.' : 'Add one on the Research page.'}
        </p>
      ) : null}

      {notice === null ? null : <p className="crp__notice" role="status" data-testid="research-notice">{notice}</p>}
      {searchProblem === null ? null : <p className="tlib__error" role="alert" data-testid="research-search-problem">{searchProblem}</p>}

      {asked === null ? null : (
        <section className="rsch__result crp__result" aria-label="What your library holds" data-testid="research-result">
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
              {cite ? (
                <ol className="rsch__sources" aria-label="Written from" data-testid="research-answer-sources">
                  {answer.sources.map((s) => (
                    <li key={s.id} data-testid="research-answer-source" data-source={s.id}>
                      <span className="rsch__cite">{s.label}</span> <span className="know__badge">{s.kind}</span> <SourceLink href={s.href} title={s.title} />
                    </li>
                  ))}
                </ol>
              ) : null}
            </section>
          )}

          <p className="rsch__said" data-testid="research-no-ai">
            {/* Where it came from, said exactly: "your own library" only when it all is. */}
            <b>Found in {found.every((s) => !['Attachment', 'Book', 'YouTube transcript', 'Web'].includes(s.kind)) ? 'your own library' : foundWhere(found)}</b>, by the words of your question. No AI chose or wrote this list.
          </p>
          {words.length === 0 ? (
            <p className="know__hint" data-testid="research-no-words">Ask with words that name something, of four letters or more: those are what the search matches. Common words such as &ldquo;what&rdquo; and &ldquo;with&rdquo; are left out.</p>
          ) : found.length === 0 ? (
            <p className="know__hint" data-testid="research-nothing">Nothing you keep matches &ldquo;{asked}&rdquo;, so your library does not answer this.</p>
          ) : (
            <>
              <p className="know__hint" data-testid="research-count">
                {allOwn(found)
                  ? (found.length === 1 ? 'One thing you keep matches' : `${found.length} things you keep match`)
                  : (found.length === 1 ? 'One source matches' : `${found.length} sources match`)}, the closest first.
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
              {cite && answer === null ? (
                <div className="crp__citations" data-testid="research-citations">
                  <h5><W s="costume-ai-research.citations">Citations (from your library)</W></h5>
                  <ul>{found.map((s) => <li key={s.id} data-testid="research-citation" data-source={s.id}>{s.kind} — {s.title}</li>)}</ul>
                </div>
              ) : null}
            </>
          )}

          {found.length === 0 ? null : (
            <div className="rsch__ai no-print" data-testid="research-ai">
              <button type="button" className="button button--primary button--sm" disabled={writing.status === 'writing'} onClick={() => { void write(); }} data-testid="research-write">
                {writing.status === 'writing' ? 'Writing…' : answer === null ? <W s="costume-ai-research.write">Write an answer with Costume AI</W> : <W s="costume-ai-research.write">Write it again</W>}
              </button>
              <span className="know__hint">
                {writing.status === 'writing'
                  ? `The studio’s AI model is writing from ${Math.min(found.length, ANSWER_SOURCES)} of your sources…`
                  /* Not a model's name: the model is the server's setting (LLM_PROVIDER), and the answer names the one that wrote it. */
                  : `An answer written from the ${Math.min(found.length, ANSWER_SOURCES)} closest of these, citing each one it uses, and naming the model that wrote it.`}
              </span>
              {writing.status === 'stopped' ? <p className="tlib__error" role="alert" data-testid={writing.testid}>{writing.message}</p> : null}
            </div>
          )}

          {web || unanswered || opts.web ? (
            <div className="rsch__web no-print" data-testid="research-web">
              {/* Sir's "Web sources": a real search when this server has a web-search key; said plainly when it has none. */}
              {result?.web?.state === 'ok' ? (
                <span className="know__hint" role="status" data-testid="research-web-found">
                  {result.web.count} page{result.web.count === 1 ? '' : 's'} found on the web by {result.web.provider}, shown with their links. Their text is used for this answer and kept nowhere.
                </span>
              ) : result?.web?.state === 'failed' ? (
                <span className="tlib__error" role="alert" data-testid="research-web-failed">{result.web.message}</span>
              ) : caps !== null && !caps.web.offered ? (
                <span className="know__hint" role="status" data-testid="research-web-off">Web search is not switched on on this server.</span>
              ) : caps !== null && caps.web.offered && !opts.web ? (
                <button type="button" className="button button--ghost button--sm" onClick={() => choose({ web: true })} data-testid="research-web-search">
                  🌐 Search the web for this — {caps.web.provider}
                </button>
              ) : null}
              <span className="know__hint"><W s="costume-ai-research.web">Search the web yourself:</W></span>
              <a href={`https://www.google.com/search?q=${encodeURIComponent(asked)}`} target="_blank" rel="noopener noreferrer" data-testid="research-web-google"><W s="costume-ai-research.web">Google</W> ↗</a>
              <a href={`https://scholar.google.com/scholar?q=${encodeURIComponent(asked)}`} target="_blank" rel="noopener noreferrer"><W s="costume-ai-research.web">Google Scholar</W> ↗</a>
              <a href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(asked)}`} target="_blank" rel="noopener noreferrer"><W s="costume-ai-research.web">Google Images</W> ↗</a>
            </div>
          ) : null}

          {found.length === 0 ? null : (
            <div className="crp__out no-print" data-testid="research-out">
              <span className="crp__out-label"><W s="costume-ai-research.output">Output as</W></span>
              <button type="button" className={`button button--ghost button--sm${opts.out === 'pdf' ? ' is-on' : ''}`} onClick={() => printDocument(doc())} data-testid="research-pdf" data-asked={opts.out === 'pdf' || undefined}>📕 <W s="costume-ai-research.output">PDF</W></button>
              <button type="button" className="button button--ghost button--sm" onClick={() => download('costume-ai-research.html', 'text/html', doc())} data-testid="research-html">🌐 <W s="costume-ai-research.output">HTML</W></button>
              {/* A real Word document (lib/docx.ts), not a web page renamed .doc. */}
              <button type="button" className={`button button--ghost button--sm${opts.out === 'word' ? ' is-on' : ''}`} data-testid="research-docx" data-asked={opts.out === 'word' || undefined}
                onClick={() => download('costume-ai-research.docx', DOCX_MIME, docxBytes(researchDocx(asked, found, new Date(), answer)))}>📘 <W s="costume-ai-research.output">Word</W></button>
              {/* The Image workspace, holding this question as its prompt; making the picture is its own click, budget and refusals. */}
              <Link className={`button button--ghost button--sm${opts.out === 'image' ? ' is-on' : ''}`} href={`/image-workspace?prompt=${encodeURIComponent(asked)}`} data-testid="research-image" data-asked={opts.out === 'image' || undefined}>🖼 <W s="costume-ai-research.output">Image</W></Link>
              <button
                type="button"
                className="button button--ghost button--sm"
                onClick={() => {
                  setDeckProblem(null);
                  downloadDeck(researchDeck(asked, found, new Date(), answer)).catch(() => setDeckProblem('The PowerPoint could not be built. Try again.'));
                }}
                data-testid="research-ppt"
              >
                📙 <W s="costume-ai-research.output">PPT</W>
              </button>
              <span className="crp__spacer" aria-hidden="true" />
              <button type="button" className="button button--primary button--sm" disabled={saving} onClick={() => { void save(); }} data-testid="research-save">
                {saving ? 'Saving…' : `🏷 Save & tag${tags.length === 0 ? '' : ` (${tags.length})`}`}
              </button>
            </div>
          )}
          {opts.out === null || found.length === 0 ? null : (
            <p className="know__hint" data-testid="research-out-asked" data-out={opts.out}>You asked the research box for {OUTPUT_NAMES[opts.out]}: it is the marked button above.</p>
          )}
          {deckProblem === null ? null : <p className="tlib__error" role="alert" data-testid="research-ppt-problem">{deckProblem}</p>}
          {saveProblem === null ? null : <p className="tlib__error" role="alert" data-testid="research-save-problem">{saveProblem}</p>}
          {saved === null ? null : (
            <p className="know__hint" data-testid="research-saved">
              Saved to Knowledge base · tagged to {saved.places} place{saved.places === 1 ? '' : 's'}.{' '}
              <Link href={`/designer/articles?folder=${encodeURIComponent(saved.folderId)}&article=${encodeURIComponent(saved.articleId)}`} data-testid="research-saved-open"><W s="costume-ai-research.saved">Open it in the knowledge base</W></Link>
            </p>
          )}
        </section>
      )}

      {mode !== 'page' ? null : (
        <section className="rsch__result crp__result" aria-label={word('costume-ai-research.shelf', 'Your books')} data-testid="research-shelf">
          <h3 className="rsch__asked">📖 <W s="costume-ai-research.shelf">Your books</W></h3>
          <p className="know__hint"><W s="costume-ai-research.shelf">Costume books the studio keeps, searched when 📖 Books is on and cited by their page. Add a PDF or Word copy; a scan has no text to search, and says so.</W></p>
          {shelf.state === 'loading' ? <p className="know__hint" aria-live="polite">Reading your shelf…</p>
            : shelf.state === 'unread' ? <p className="tlib__error" role="alert" data-testid="research-shelf-unread">Your books could not be read just now.</p>
              : shelf.books.length === 0 ? <p className="know__hint" data-testid="research-shelf-empty">No books on the shelf yet.</p> : (
                <ul className="rsch__points">
                  {shelf.books.map((b) => (
                    <li key={b.id} className="rsch__point" data-testid="research-book" data-document={b.id} data-state={b.textState}>
                      <a href={`/research/documents/${b.id}`} target="_blank" rel="noopener noreferrer"><b>{b.title}</b></a>{' '}
                      <small>{b.textState === 'text' ? `${b.passages} passage${b.passages === 1 ? '' : 's'}${b.pagesKnown ? ', by page' : ''}` : b.textState === 'no_text' ? 'no text to search' : 'could not be read'}</small>{' '}
                      <button type="button" className="button button--ghost button--sm" onClick={() => { void removeBook(b.id); }} data-testid="research-book-remove"><W s="costume-ai-research.shelf">Remove</W></button>
                    </li>
                  ))}
                </ul>
              )}
          <label className="button button--ghost button--sm">
            {shelfBusy ? 'Adding…' : <>＋ <W s="costume-ai-research.shelf">Add a book</W></>}
            <input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden disabled={shelfBusy}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void addBook(f); }} data-testid="research-book-add" />
          </label>
          {shelfProblem === null ? null : <p className="tlib__error" role="alert" data-testid="research-shelf-problem">{shelfProblem}</p>}
        </section>
      )}
    </section>
  );
}
