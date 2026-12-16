'use client';

/**
 * THE LAW LIBRARY'S DATA, FOR EVERY TAB (sir's Fashion Law Library, 16 December 2026; lib/fashion-law/contract.ts).
 *
 * Two reads, once, when the page opens: the library's index (GET /library: every book, its chapters' titles,
 * summaries and keywords) and what this person keeps (GET /state: the drafts, matters put aside, saved answers and
 * reviews). Each read is its own state, and a read that failed SAYS it failed — the page never draws an empty
 * library or "nothing saved yet" for a read that did not come back (components/StatePanels.tsx, ApiUnreachable).
 *
 * Writes:
 *   saveDraft(kind, body)   the dossier, the letter or the checks, kept here at once and sent after a pause in that
 *                           kind's own typing (lib/fashion-law/draft-saver.ts): one kind's edit never cancels
 *                           another's waiting save, and a kind's last edit always lands. What is waiting is sent
 *                           when the tab changes, the page is hidden or left, and before a review or a new design.
 *   saveAnswer, removeAnswer, uploadImage, sendReview, newDossier
 *                           plain calls; each returns what the server answered and keeps the new pieces here.
 *
 * Hooks, for the tabs:
 *   useLawLibrary(): LawRead<LawLibrary>      the index, and a chapter by its code, or how the read went
 *   useLawState():   LawRead<LawState>        what this person keeps, as edited here
 *   useLibrary():    LawLibrary               inside <LawGate needs="library" | "both">: ready, or it throws
 *   useKept():       LawState                 inside <LawGate needs="state" | "both">: ready, or it throws
 *   useLawActions(): LawActions               the writes above, the drafts' save states, and reload()
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import type {
  Dossier, IndexBook, IndexChapter, LawState, LibraryIndex, Matter, Review, ReviewRecipient, SavedAnswer, SavedAnswerInput,
} from '../../lib/fashion-law/contract';
import {
  createDraftSaver, type DraftBodies, type DraftKind, type DraftSaveState, type DraftSaver, type DraftSendResult,
} from '../../lib/fashion-law/draft-saver';
import { LAW_API } from '../../lib/fashion-law/paths';

/** How a read went. A failed read keeps the server's own words and its status, when there was one. */
export type LawRead<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly value: T }
  | { readonly status: 'failed'; readonly error: string; readonly httpStatus: number | null };

/** How a write went: the server's answer, or its refusal in words a person can act on. */
export type LawResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string; readonly httpStatus: number | null };

export interface IndexedChapter extends IndexChapter { readonly book: IndexBook }

export interface LawLibrary {
  readonly index: LibraryIndex;
  readonly books: readonly IndexBook[];
  readonly chapterCount: number;
  book(id: string): IndexBook | undefined;
  /** A chapter by its code (DA-2a), the library's own identity, with the book it is in. */
  chapter(code: string): IndexedChapter | undefined;
}

export interface LawActions {
  /** The drafts' save states, per kind. */
  readonly drafts: Readonly<Record<DraftKind, DraftSaveState>>;
  saveDraft<K extends DraftKind>(kind: K, body: DraftBodies[K]): void;
  /** Send every waiting draft now; resolves once each has been answered. */
  flushDrafts(): Promise<void>;
  saveAnswer(input: SavedAnswerInput): Promise<LawResult<SavedAnswer>>;
  removeAnswer(id: string): Promise<LawResult<null>>;
  /** A JPEG as a data URL (the page shrinks a picture before it is sent). */
  uploadImage(input: { dataUrl: string; width: number; height: number }): Promise<LawResult<{ sha: string; w: number; h: number }>>;
  /** Sends the stored dossier, as it is now: waiting dossier edits are sent first. */
  sendReview(input: { recipient: ReviewRecipient; note: string }): Promise<LawResult<Review>>;
  /** "Start a new design": the dossier's matter is put aside (when named) and a blank dossier comes back. */
  newDossier(): Promise<LawResult<{ dossier: Dossier; matters: readonly Matter[] }>>;
  /** Read the library and the kept state again (after a failed read). */
  reload(): void;
}

interface LawContextValue {
  library: LawRead<LawLibrary>;
  state: LawRead<LawState>;
  actions: LawActions;
}

const LawContext = createContext<LawContextValue | null>(null);

/** The pause after a draft's last edit before it is sent. */
export const DRAFT_PAUSE_MS = 800;
/** Browsers refuse a keepalive request whose body is over 64 KiB; a larger draft goes as an ordinary request. */
const KEEPALIVE_MAX = 60_000;

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** The server's own words for a refusal, or what happened when it gave none. */
function refusal(body: unknown, status: number): string {
  if (isObject(body) && typeof body['error'] === 'string' && body['error'].trim() !== '') return body['error'];
  return `The server answered ${status}.`;
}

const UNREACHABLE = 'The law library could not be reached. Check the connection, then try again.';

async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, keepalive = false): Promise<LawResult<unknown>> {
  let response: Response;
  try {
    response = await fetch(`${LAW_API}${path}`, {
      method,
      cache: 'no-store',
      keepalive,
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    return { ok: false, error: UNREACHABLE, httpStatus: null };
  }
  if (response.status === 204) return { ok: true, value: null };
  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }
  if (!response.ok) return { ok: false, error: refusal(parsed, response.status), httpStatus: response.status };
  return { ok: true, value: parsed };
}

/** A read or write whose answer is not the shape this page reads is a failure, said as one — never half-drawn. */
const UNSHAPED = 'The server’s answer was not in the shape this page reads.';

function asIndex(x: unknown): LibraryIndex | null {
  if (!isObject(x) || !Array.isArray(x['books'])) return null;
  const books = x['books'] as unknown[];
  const ok = books.every((b) => isObject(b) && typeof b['id'] === 'string' && typeof b['name'] === 'string' && Array.isArray(b['chapters'])
    && (b['chapters'] as unknown[]).every((c) => isObject(c) && typeof c['code'] === 'string' && typeof c['title'] === 'string'));
  return ok ? (x as unknown as LibraryIndex) : null;
}

function asState(x: unknown): LawState | null {
  if (!isObject(x)) return null;
  const ok = isObject(x['dossier']) && isObject(x['letter']) && isObject(x['checks'])
    && Array.isArray(x['matters']) && Array.isArray(x['answers']) && Array.isArray(x['reviews']);
  return ok ? (x as unknown as LawState) : null;
}

function libraryOf(index: LibraryIndex): LawLibrary {
  const books = new Map<string, IndexBook>();
  const chapters = new Map<string, IndexedChapter>();
  for (const book of index.books) {
    books.set(book.id, book);
    for (const chapter of book.chapters) chapters.set(chapter.code, { ...chapter, book });
  }
  return {
    index,
    books: index.books,
    chapterCount: chapters.size,
    book: (id) => books.get(id),
    chapter: (code) => chapters.get(code),
  };
}

const SAVED: DraftSaveState = { status: 'saved', updatedAt: null };

export function LawProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [library, setLibrary] = useState<LawRead<LawLibrary>>({ status: 'loading' });
  const [state, setState] = useState<LawRead<LawState>>({ status: 'loading' });
  const [drafts, setDrafts] = useState<Record<DraftKind, DraftSaveState>>({ dossier: SAVED, letter: SAVED, checks: SAVED });
  const saverRef = useRef<DraftSaver | null>(null);
  const [reads, setReads] = useState(0);

  useEffect(() => {
    let live = true;
    setLibrary({ status: 'loading' });
    setState({ status: 'loading' });
    void call('GET', '/library').then((r) => {
      if (!live) return;
      if (!r.ok) { setLibrary({ status: 'failed', error: r.error, httpStatus: r.httpStatus }); return; }
      const index = asIndex(r.value);
      setLibrary(index === null ? { status: 'failed', error: UNSHAPED, httpStatus: null } : { status: 'ready', value: libraryOf(index) });
    });
    void call('GET', '/state').then((r) => {
      if (!live) return;
      if (!r.ok) { setState({ status: 'failed', error: r.error, httpStatus: r.httpStatus }); return; }
      const kept = asState(r.value);
      setState(kept === null ? { status: 'failed', error: UNSHAPED, httpStatus: null } : { status: 'ready', value: kept });
    });
    return () => { live = false; };
  }, [reads]);

  useEffect(() => {
    const send = async <K extends DraftKind>(kind: K, body: DraftBodies[K], o: { keepalive: boolean }): Promise<DraftSendResult> => {
      const keepalive = o.keepalive && JSON.stringify(body).length < KEEPALIVE_MAX;
      const r = await call('PUT', `/drafts/${kind}`, { body }, keepalive);
      if (!r.ok) return { ok: false, status: r.httpStatus, error: r.error };
      const at = isObject(r.value) && typeof r.value['updatedAt'] === 'string' ? r.value['updatedAt'] : null;
      return at === null ? { ok: false, status: null, error: UNSHAPED } : { ok: true, updatedAt: at };
    };
    const saver = createDraftSaver({
      delayMs: DRAFT_PAUSE_MS,
      send,
      onState: (kind, s) => setDrafts((d) => ({ ...d, [kind]: s })),
    });
    saverRef.current = saver;
    const onExit = (): void => saver.flushOnExit();
    const onHidden = (): void => { if (document.visibilityState === 'hidden') void saver.flush(); };
    window.addEventListener('pagehide', onExit);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('pagehide', onExit);
      document.removeEventListener('visibilitychange', onHidden);
      if (saverRef.current === saver) saverRef.current = null;
      // Leaving the page inside the app: what is waiting is sent, then the saver stops speaking.
      void saver.flush().finally(() => saver.dispose());
    };
  }, []);

  /** Change the kept state in place, once it has been read. */
  const patch = useCallback((change: (s: LawState) => LawState): void => {
    setState((prev) => (prev.status === 'ready' ? { status: 'ready', value: change(prev.value) } : prev));
  }, []);

  const flushDrafts = useCallback(async (): Promise<void> => {
    await saverRef.current?.flush();
  }, []);

  const actions = useMemo((): LawActions => ({
    drafts,
    saveDraft(kind, body) {
      patch((s) => ({ ...s, [kind]: body }));
      saverRef.current?.edit(kind, body);
    },
    flushDrafts,
    async saveAnswer(input) {
      const r = await call('POST', '/answers', input);
      if (!r.ok) return r;
      const answer = isObject(r.value) && isObject(r.value['answer']) && typeof r.value['answer']['id'] === 'string'
        ? (r.value['answer'] as unknown as SavedAnswer) : null;
      if (answer === null) return { ok: false, error: UNSHAPED, httpStatus: null };
      patch((s) => ({ ...s, answers: [answer, ...s.answers.filter((a) => a.id !== answer.id)] }));
      return { ok: true, value: answer };
    },
    async removeAnswer(id) {
      const r = await call('DELETE', `/answers/${encodeURIComponent(id)}`);
      if (!r.ok) return r;
      patch((s) => ({ ...s, answers: s.answers.filter((a) => a.id !== id) }));
      return { ok: true, value: null };
    },
    async uploadImage(input) {
      const r = await call('POST', '/images', input);
      if (!r.ok) return r;
      const v = r.value;
      if (!isObject(v) || typeof v['sha'] !== 'string' || typeof v['w'] !== 'number' || typeof v['h'] !== 'number') {
        return { ok: false, error: UNSHAPED, httpStatus: null };
      }
      return { ok: true, value: { sha: v['sha'], w: v['w'], h: v['h'] } };
    },
    async sendReview(input) {
      await flushDrafts();
      const r = await call('POST', '/reviews', input);
      if (!r.ok) return r;
      const review = isObject(r.value) && isObject(r.value['review']) && typeof r.value['review']['id'] === 'string'
        ? (r.value['review'] as unknown as Review) : null;
      if (review === null) return { ok: false, error: UNSHAPED, httpStatus: null };
      patch((s) => ({ ...s, reviews: [review, ...s.reviews.filter((x) => x.id !== review.id)] }));
      return { ok: true, value: review };
    },
    async newDossier() {
      await flushDrafts();
      const r = await call('POST', '/dossier/new', {});
      if (!r.ok) return r;
      const v = r.value;
      if (!isObject(v) || !isObject(v['dossier']) || !Array.isArray(v['matters'])) return { ok: false, error: UNSHAPED, httpStatus: null };
      const dossier = v['dossier'] as unknown as Dossier;
      const matters = v['matters'] as unknown as readonly Matter[];
      // The server's blank dossier replaces this one: an edit still waiting was typed on the one put aside.
      saverRef.current?.discard('dossier');
      patch((s) => ({ ...s, dossier, matters }));
      return { ok: true, value: { dossier, matters } };
    },
    reload() {
      setReads((n) => n + 1);
    },
  }), [drafts, flushDrafts, patch]);

  const value = useMemo(() => ({ library, state, actions }), [library, state, actions]);
  return <LawContext.Provider value={value}>{children}</LawContext.Provider>;
}

function useLawContext(): LawContextValue {
  const v = useContext(LawContext);
  if (v === null) throw new Error('A law library part was drawn outside <LawProvider>.');
  return v;
}

export function useLawLibrary(): LawRead<LawLibrary> {
  return useLawContext().library;
}

export function useLawState(): LawRead<LawState> {
  return useLawContext().state;
}

export function useLawActions(): LawActions {
  return useLawContext().actions;
}

/** The library, inside a <LawGate> that needs it. Anywhere else it throws: a tab must never draw a library it has not got. */
export function useLibrary(): LawLibrary {
  const l = useLawContext().library;
  if (l.status !== 'ready') throw new Error('useLibrary() was called outside a <LawGate> that needs the library.');
  return l.value;
}

/** What this person keeps, inside a <LawGate> that needs it. Anywhere else it throws. */
export function useKept(): LawState {
  const s = useLawContext().state;
  if (s.status !== 'ready') throw new Error('useKept() was called outside a <LawGate> that needs the kept state.');
  return s.value;
}

/** What each read is, in words, for the panel that says it failed. */
const READ_WORDS = {
  library: { what: 'The law library could not be read', instead: 'Nothing is shown rather than an empty library.' },
  state: { what: 'What you keep here could not be read', instead: 'Your drafts, matters, saved answers and reviews are not shown rather than shown as none.' },
} as const;

function ReadFailed({ read, error, httpStatus, onRetry }: {
  read: 'library' | 'state'; error: string; httpStatus: number | null; onRetry: () => void;
}): React.ReactElement {
  const words = READ_WORDS[read];
  return (
    <section className="fl-panel" role="alert" data-testid="fl-read-failed" data-read={read} data-http={httpStatus ?? ''}>
      <h3>{words.what}</h3>
      <p className="fl-hint">{words.instead} {error}{httpStatus === null ? '' : ` (${httpStatus})`}</p>
      <div className="fl-acts"><button type="button" className="fl-btn" data-testid="fl-read-retry" onClick={onRetry}>Try again</button></div>
    </section>
  );
}

/**
 * Draws its children only once the reads they need have come back. While a read is on its way it says so; a read
 * that failed is said, with the server's words and a way to try again — never an empty tab.
 */
export function LawGate({ needs, children }: { needs: 'library' | 'state' | 'both'; children: React.ReactNode }): React.ReactElement {
  const { library, state, actions } = useLawContext();
  const wanted: { read: 'library' | 'state'; r: LawRead<unknown> }[] = [];
  if (needs !== 'state') wanted.push({ read: 'library', r: library });
  if (needs !== 'library') wanted.push({ read: 'state', r: state });
  for (const { read, r } of wanted) {
    if (r.status === 'failed') return <ReadFailed read={read} error={r.error} httpStatus={r.httpStatus} onRetry={actions.reload} />;
  }
  if (wanted.some(({ r }) => r.status === 'loading')) {
    return <p className="fl-hint" aria-busy="true" data-testid="fl-loading">Reading the library…</p>;
  }
  return <>{children}</>;
}
