'use client';

/**
 * "Your question" in the Law library (sir's libV question area, `ask`, `itemV`, 16 December 2026).
 *
 *   Matter     None, the stored dossier's matter when it is named, then the matters put aside, by id; "New matter"
 *              opens File a design at its first step. A chosen matter is attached to the question.
 *   Reading    the tagged chapters (each untags on a click, and Clear tags), or, with none, the open book or all
 *              books — a click switches between the two.
 *   The box    Enter asks, Shift+Enter is a new line, the box grows to 160px; while it asks, Stop.
 *   Questions  his suggested questions for the open book, then his general ones, six at most; a click asks it.
 *   The thread newest first, kept on the page and not stored, as his. Each answer says who wrote it: the library's
 *              own text, or the model by name and from which chapters. Never "AI" for the library's text.
 *              [CODE]s and the sources open the reader; Save answer keeps it (Saved removes it), Copy, and Export.
 *
 * Asking: POST /ask. The chapters are found by the library's own word match, never by a model; a model may then
 * write from them, and the answer says so. Stop aborts the request and the answer says it was stopped. A question
 * about a matter sends the waiting drafts first, because the server reads the matter it is asked about from what is
 * stored.
 */
import { useEffect, useRef, useState } from 'react';

import type { AskAnswer, IndexBook, Matter } from '../../lib/fashion-law/contract';
import { LAW_BOOK_QUESTIONS, LAW_DEFAULT_QUESTIONS } from '../../lib/fashion-law/design-data';
import { answerDoc, formatDate, nameOnly, sourceLookup } from '../../lib/fashion-law/docs';
import type { LawExportFormat } from '../../lib/fashion-law/exporting';
import { askLibrary } from '../../lib/fashion-law/reads';
import { W, useWordOf } from '../site/Words';
import { AnswerText } from './AnswerText';
import { useLawShell } from './FashionLawApp';
import { LawIcon } from './LawIcon';
import { useKept, useLawActions, useLibrary } from './LawProvider';
import { useLawTags } from './LawTags';
import { useLawExport } from './useLawExport';

/** The server reads at most eight tagged chapters (contract AskRequest); his page asked from the first eight. */
const TAGS_READ = 8;
/** His box grows with what is typed, to this height, then scrolls. */
const BOX_MAX_PX = 160;
/** His suggested questions: the open book's, then the general ones, this many at most. */
const QUESTIONS_SHOWN = 6;

type Turn =
  | { readonly id: string; readonly question: string; readonly state: 'asking' }
  | { readonly id: string; readonly question: string; readonly state: 'answered'; readonly answer: AskAnswer }
  | { readonly id: string; readonly question: string; readonly state: 'stopped' }
  | { readonly id: string; readonly question: string; readonly state: 'failed'; readonly error: string };

/** The matters a question can be about, by id: the stored dossier's when it is named, then those put aside. */
export function mattersToAsk(dossierMatter: Matter | undefined, aside: readonly Matter[]): Matter[] {
  const current = dossierMatter !== undefined && typeof dossierMatter.name === 'string' && dossierMatter.name.trim() !== '' ? [dossierMatter] : [];
  return [...current, ...aside.filter((m) => dossierMatter === undefined || m.id !== dossierMatter.id)];
}

export function LibraryAsk({ book, everyBook, onScope, question, onQuestion, matterId, onMatter, focusAsk, active }: {
  book: IndexBook;
  everyBook: boolean;
  onScope: () => void;
  question: string;
  onQuestion: (q: string) => void;
  matterId: string | null;
  onMatter: (id: string | null) => void;
  /** Raised to put the cursor in the box (the Glossary's "Ask about this"), once the tab is shown. */
  focusAsk: number;
  active: boolean;
}): React.ReactElement {
  const library = useLibrary();
  const kept = useKept();
  const actions = useLawActions();
  const shell = useLawShell();
  const { tags, toggle, clear } = useLawTags();
  const word = useWordOf();
  const exportDoc = useLawExport();
  const [thread, setThread] = useState<readonly Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const stopper = useRef<AbortController | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const focused = useRef(0);
  const [scrollTo, setScrollTo] = useState<string | null>(null);

  // The dossier read is checked loosely (LawProvider), so its matter is not trusted to be there.
  const dossierMatter: Matter | undefined = kept.dossier.matter;
  const matters = mattersToAsk(dossierMatter, kept.matters);
  const matter = matters.find((m) => m.id === matterId) ?? null;
  const suggested = [...(LAW_BOOK_QUESTIONS[book.id] ?? []), ...LAW_DEFAULT_QUESTIONS].slice(0, QUESTIONS_SHOWN);

  /* The box grows with what is in it, his way; an emptied box is one line again. */
  useEffect(() => {
    const el = box.current;
    if (el === null) return;
    el.style.height = 'auto';
    if (question !== '') el.style.height = `${Math.min(BOX_MAX_PX, el.scrollHeight)}px`;
  }, [question]);

  /* "Ask about this": the cursor goes in the box once the tab is shown (after the frame takes the page to its top). */
  useEffect(() => {
    if (!active || focusAsk === focused.current) return;
    focused.current = focusAsk;
    const frame = requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [active, focusAsk]);

  /* A new question is brought into view, as his. */
  useEffect(() => {
    if (scrollTo === null) return;
    document.querySelector(`[data-testid="fl-turn"][data-id="${scrollTo}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setScrollTo(null);
  }, [scrollTo]);

  useEffect(() => () => stopper.current?.abort(), []);

  const settle = (id: string, turn: Turn): void => setThread((t) => t.map((x) => (x.id === id ? turn : x)));

  const ask = async (text: string): Promise<void> => {
    const q = text.trim();
    if (q === '' || busy) return;
    const id = crypto.randomUUID();
    const about = matter;
    const ctl = new AbortController();
    stopper.current = ctl;
    setBusy(true);
    setThread((t) => [...t, { id, question: q, state: 'asking' }]);
    setScrollTo(id);
    onQuestion('');
    try {
      // The server reads the matter from what is stored: a matter named a moment ago is sent first.
      if (about !== null) await actions.flushDrafts();
      if (ctl.signal.aborted) { settle(id, { id, question: q, state: 'stopped' }); return; }
      const r = await askLibrary({
        question: q, tags: tags.slice(0, TAGS_READ), book: book.id, everyBook, matterId: about === null ? null : about.id,
      }, ctl.signal);
      if (r.ok) settle(id, { id, question: q, state: 'answered', answer: r.value });
      else if (r.aborted || ctl.signal.aborted) settle(id, { id, question: q, state: 'stopped' });
      else settle(id, { id, question: q, state: 'failed', error: r.error });
    } finally {
      if (stopper.current === ctl) stopper.current = null;
      setBusy(false);
    }
  };

  const stop = (): void => stopper.current?.abort();

  const savedIds = new Set(kept.answers.map((a) => a.id));

  const toggleSaved = async (turn: Extract<Turn, { state: 'answered' }>): Promise<void> => {
    if (saving.has(turn.id)) return;
    setSaving((s) => new Set(s).add(turn.id));
    const a = turn.answer;
    try {
      if (savedIds.has(turn.id)) {
        const r = await actions.removeAnswer(turn.id);
        shell.toast(r.ok ? word('fashion-law.library.answer', 'Removed from saved') : r.error);
      } else {
        // The answer as the library gave it, unchanged: the server checks the library's own text against its chapters.
        const r = await actions.saveAnswer({
          id: turn.id, question: a.question, answer: a.answer, chapters: a.chapters, matter: a.matter,
          writtenBy: a.writtenBy, modelLabel: a.modelLabel, askedOn: a.askedOn,
        });
        shell.toast(r.ok ? word('fashion-law.library.answer', 'Saved') : r.error);
      }
    } finally {
      setSaving((s) => { const n = new Set(s); n.delete(turn.id); return n; });
    }
  };

  const copy = (a: AskAnswer): void => {
    const text = `${a.question}\n\n${a.answer}`;
    (navigator.clipboard === undefined ? Promise.reject(new Error('no clipboard')) : navigator.clipboard.writeText(text)).then(
      () => shell.toast(word('fashion-law.library.answer', 'Copied')),
      () => shell.toast(word('fashion-law.library.answer', 'Copy was blocked here. Select the text and copy it.')),
    );
  };

  const exportAnswer = (a: AskAnswer, format: LawExportFormat): void => {
    void exportDoc(answerDoc(a, sourceLookup(library.index)), format);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void ask(question);
    }
  };

  /** How many of a matter's files are listed by name only (lib/fashion-law/docs.ts NAME_ONLY), said beside the count. */
  const namedOnly = (m: Matter): string => {
    const n = m.files.filter(nameOnly).length;
    return n === 0 ? '' : ` (${n} ${word('fashion-law.library.matter', 'listed by name only, not uploaded')})`;
  };
  const matterLine = (m: Matter): string => [
    word('fashion-law.library.matter', 'Matter'),
    ...(m.date === '' ? [] : [formatDate(m.date)]),
    ...(m.event.trim() === '' ? [] : [m.event]),
    ...(m.files.length === 0 ? [] : [`${m.files.length} ${m.files.length === 1 ? word('fashion-law.library.matter', 'file') : word('fashion-law.library.matter', 'files')}${namedOnly(m)}`]),
  ].join(' · ');

  return (
    <>
      <h3 className="fl-st">
        <span><W s="fashion-law.library.ask">Your question</W></span>
        <em data-testid="fl-reading">
          {tags.length > 0
            ? <W s="fashion-law.library.ask">Reading the chapters you tagged</W>
            : <><W s="fashion-law.library.ask">Reading</W> {everyBook ? <W s="fashion-law.library.ask">all books</W> : book.name}</>}
        </em>
      </h3>

      <div className="fl-mrow2" data-testid="fl-matters">
        <span className="fl-lb"><W s="fashion-law.library.matter">Matter</W></span>
        <button type="button" className={`fl-mchip${matter === null ? ' fl-on' : ''}`} aria-pressed={matter === null}
          data-testid="fl-matter-chip" data-matter="" onClick={() => onMatter(null)}><W s="fashion-law.library.matter">None</W></button>
        {matters.map((m) => (
          <button key={m.id} type="button" className={`fl-mchip${matter !== null && matter.id === m.id ? ' fl-on' : ''}`}
            aria-pressed={matter !== null && matter.id === m.id} data-testid="fl-matter-chip" data-matter={m.id} onClick={() => onMatter(m.id)}>
            {m.name}{m.date === '' ? null : <> <small>{formatDate(m.date)}</small></>}
          </button>
        ))}
        <button type="button" className="fl-mchip fl-add" data-testid="fl-matter-new"
          onClick={() => shell.goTo('file', { to: 'file', kind: 'new-matter' })}>
          <LawIcon n="plus" s={13} w={2.4} /><W s="fashion-law.library.matter">New matter</W>
        </button>
      </div>

      <div className="fl-tagrow" data-testid="fl-tagrow">
        <span><W s="fashion-law.library.tags">Reading:</W></span>
        {tags.map((t) => (
          <button key={t} type="button" className="fl-tg" data-testid="fl-tag" data-code={t} title={word('fashion-law.library.tags', 'Remove from your question')} onClick={() => toggle(t)}>
            {t} <LawIcon n="x" s={11} w={2.6} />
          </button>
        ))}
        {tags.length === 0 ? (
          <button type="button" className="fl-tg fl-soft" data-testid="fl-scope" data-every={everyBook} onClick={onScope}>
            {everyBook ? <W s="fashion-law.library.tags">All books</W> : book.name} <LawIcon n="chev" s={11} w={2.4} />
          </button>
        ) : (
          <button type="button" className="fl-lk" data-testid="fl-tags-clear" onClick={clear}><W s="fashion-law.library.tags">Clear tags</W></button>
        )}
      </div>

      <form className="fl-comp" data-testid="fl-ask" onSubmit={(e) => { e.preventDefault(); void ask(question); }}>
        {matter === null ? null : (
          <div className="fl-att">
            <span className="fl-atc" data-testid="fl-ask-matter" data-matter={matter.id}>
              <LawIcon n="file" s={18} w={1.6} />
              <span><b>{matter.name}</b><small>{matterLine(matter)}</small></span>
              <button type="button" aria-label={word('fashion-law.library.matter', 'Remove attached matter')} data-testid="fl-ask-matter-remove" onClick={() => onMatter(null)}>
                <LawIcon n="x" s={12} w={2.6} />
              </button>
            </span>
          </div>
        )}
        <div className="fl-cin">
          <textarea ref={box} rows={1} value={question} onChange={(e) => onQuestion(e.target.value)} onKeyDown={onKeyDown} data-testid="fl-ask-input"
            aria-label={word('fashion-law.library.ask', 'Your question')}
            placeholder={matter === null ? `${word('fashion-law.library.ask', 'Ask a question about')} ${book.name}…` : word('fashion-law.library.ask', 'Ask about this matter…')} />
          {busy ? (
            <button type="button" className="fl-send fl-stop" aria-label={word('fashion-law.library.ask', 'Stop')} data-testid="fl-ask-stop" onClick={stop}>
              <LawIcon n="stop" s={16} w={0} />
            </button>
          ) : (
            <button type="submit" className="fl-send" aria-label={word('fashion-law.library.ask', 'Ask')} data-testid="fl-ask-send">
              <LawIcon n="r" s={18} w={2.4} />
            </button>
          )}
        </div>
      </form>

      <div className="fl-chips" data-testid="fl-suggestions">
        {suggested.map((s) => (
          <button key={s} type="button" data-testid="fl-suggestion" onClick={() => void ask(s)}>{s}</button>
        ))}
      </div>

      <div id="fl-thread" data-testid="fl-thread">
        {[...thread].reverse().map((turn) => (
          <div key={turn.id} className="fl-turn" data-testid="fl-turn" data-id={turn.id} data-state={turn.state}>
            <div className="fl-qb" data-testid="fl-turn-question">{turn.question}</div>
            <div className="fl-ans">
              {turn.state === 'answered' ? (
                <Answered turn={turn} saved={savedIds.has(turn.id)} saving={saving.has(turn.id)} onSave={() => void toggleSaved(turn)}
                  onCopy={() => copy(turn.answer)} onExport={(f) => exportAnswer(turn.answer, f)} onOpen={(c) => shell.openChapter(c)} />
              ) : (
                <div className="fl-ab" data-testid="fl-answer-body">
                  {turn.state === 'asking' ? (
                    <span className="fl-think" aria-busy="true"><i /><i /><i /> <W s="fashion-law.library.answer">Reading the sources…</W></span>
                  ) : turn.state === 'stopped' ? (
                    <p><W s="fashion-law.library.answer">Stopped before an answer was written.</W></p>
                  ) : (
                    <p role="alert"><W s="fashion-law.library.answer">The question could not be asked.</W> {turn.error}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/**
 * An answer as his `itemV` draws it, with an honest line about who wrote it: the library's own text, or the model by
 * name and whether it wrote from the chapters tagged or the ones the library found.
 */
function Answered({ turn, saved, saving, onSave, onCopy, onExport, onOpen }: {
  turn: Extract<Turn, { state: 'answered' }>; saved: boolean; saving: boolean;
  onSave: () => void; onCopy: () => void; onExport: (f: LawExportFormat) => void; onOpen: (code: string) => void;
}): React.ReactElement {
  const library = useLibrary();
  const a = turn.answer;
  const sources = a.chapters.flatMap((code) => {
    const c = library.chapter(code);
    return c === undefined ? [] : [c];
  });
  return (
    <>
      <div className="fl-am" data-testid="fl-answer-label" data-written-by={a.writtenBy}>
        {a.writtenBy === 'library' ? <W s="fashion-law.library.answer">From the library text</W> : (
          <>
            <W s="fashion-law.library.answer">Written by</W> {a.modelLabel}{' '}
            {a.tagged ? <W s="fashion-law.library.answer">from the sources you tagged</W> : <W s="fashion-law.library.answer">from the chapters the library found</W>}
          </>
        )}
        {a.matter === '' ? null : <> · {a.matter}</>}
      </div>
      <div className="fl-ab" data-testid="fl-answer-body"><AnswerText text={a.answer} /></div>
      {a.note === null || a.note === '' ? null : <p className="fl-nt" data-testid="fl-answer-note">{a.note}</p>}
      <div className="fl-srcs" data-testid="fl-sources">
        {sources.map((c) => (
          <button key={c.code} type="button" data-testid="fl-source" data-code={c.code} onClick={() => onOpen(c.code)}><code>{c.code}</code>{c.title}</button>
        ))}
      </div>
      <div className="fl-acts">
        <button type="button" className="fl-btn fl-o fl-s" aria-pressed={saved} disabled={saving} data-testid="fl-save" data-saved={saved} onClick={onSave}>
          <LawIcon n="mark" s={14} w={saved ? 0 : 1.8} />
          {saved ? <W s="fashion-law.library.answer">Saved</W> : <W s="fashion-law.library.answer">Save answer</W>}
        </button>
        <button type="button" className="fl-btn fl-o fl-s" data-testid="fl-copy" onClick={onCopy}>
          <LawIcon n="copy" s={14} /><W s="fashion-law.library.answer">Copy</W>
        </button>
        <span className="fl-exp">
          <b><W s="fashion-law.library.answer">Export</W></b>
          <button type="button" data-testid="fl-answer-export" data-format="pdf" onClick={() => onExport('pdf')}><W s="fashion-law.library.answer">PDF</W></button>
          <button type="button" data-testid="fl-answer-export" data-format="docx" onClick={() => onExport('docx')}><W s="fashion-law.library.answer">Word</W></button>
          <button type="button" data-testid="fl-answer-export" data-format="html" onClick={() => onExport('html')}><W s="fashion-law.library.answer">HTML viewer</W></button>
        </span>
      </div>
    </>
  );
}
