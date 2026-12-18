/**
 * SAVING THE LAW LIBRARY'S DRAFTS AS THEY ARE TYPED (PUT /v1/fashion-law/drafts/:kind).
 *
 * Three drafts are kept, each its own object: the dossier, the notice letter and the "If someone copies you"
 * checks. Each kind is saved after a pause in its own typing, and ONLY its own: every kind has its own pause,
 * its own waiting body and its own request.
 *
 * ── WHY ONE LANE PER KIND ──
 *
 * The app's shared autosave once kept one timer for everything, so a second edit REPLACED the first one's pending
 * save outright: the first change was not delayed, it was cancelled, and no amount of waiting brought it back
 * (CLAUDE.md, "a fix that removes a race"). Here a letter typed straight after a dossier edit restarts the
 * letter's pause and leaves the dossier's alone.
 *
 * ── WHY ONE REQUEST AT A TIME PER KIND ──
 *
 * Two saves of one kind in flight at once can land in either order, and an older body landing last puts the
 * newer one back. So a kind's next save waits for its last to answer, and then sends whatever is newest: the
 * last edit of a kind always lands, and lands last.
 *
 * ── WHY EVERY SAVE NAMES A VERSION ──
 *
 * A second tab or device holds its own copy. Each save names the version of the stored draft this page's copy is
 * based on (`basedOn`): the one the page read, then the one each save answered. When the stored draft has moved on
 * the API refuses (409) and names the stored version; the kind then stops — nothing of it is sent again, its edits
 * are kept here — until the person chooses: the stored one (`replaced`, after the page reads it again) or what they
 * typed here (`keepMine`, which bases this copy on the stored version and sends it).
 *
 * Pure: no React and no fetch. The page gives it the request (`send`) and, in the unit tests, the clock.
 */
import type { Checks, Dossier, Letter } from './contract';

export type DraftKind = 'dossier' | 'letter' | 'checks';
export const DRAFT_KINDS: readonly DraftKind[] = ['dossier', 'letter', 'checks'];

export interface DraftBodies {
  dossier: Dossier;
  letter: Letter;
  checks: Checks;
}

export type DraftSendResult =
  | { readonly outcome: 'saved'; readonly version: string }
  | { readonly outcome: 'refused'; readonly status: number | null; readonly error: string }
  /** The stored draft is not the one this copy was based on (409); `version` is the stored one's, null when none is. */
  | { readonly outcome: 'conflict'; readonly version: string | null; readonly error: string };

/** What the page can say about one kind's draft. */
export type DraftSaveState =
  | { readonly status: 'saved'; readonly version: string | null }
  | { readonly status: 'waiting' }
  | { readonly status: 'saving' }
  | { readonly status: 'failed'; readonly error: string }
  | { readonly status: 'conflict'; readonly error: string };

/** Where a kind's newest body stands: stored, not yet known to be stored, or refused as based on an older copy. */
export type DraftStanding = 'stored' | 'unsaved' | 'conflict';

export interface DraftTimers {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface DraftSaverOptions {
  /** One PUT, based on `basedOn`. `keepalive` is asked for when the page is hidden or going away. */
  send: <K extends DraftKind>(kind: K, body: DraftBodies[K], options: { keepalive: boolean; basedOn: string | null }) => Promise<DraftSendResult>;
  /** The pause after a kind's last edit before it is sent. */
  delayMs: number;
  timers?: DraftTimers;
  onState?: (kind: DraftKind, state: DraftSaveState) => void;
}

export interface DraftSaver {
  /** A kind's newest body. Its own pause restarts; no other kind's is touched. In a conflict it is kept, not sent. */
  edit<K extends DraftKind>(kind: K, body: DraftBodies[K]): void;
  /**
   * Send every waiting body now (a kind in a conflict sends nothing). Resolves once each kind's newest body has been
   * answered. `keepalive` when the page is being hidden: a hidden page can be unloaded before an ordinary request lands.
   */
  flush(options?: { keepalive?: boolean }): Promise<void>;
  /** The page is going away: send every waiting body at once, with keepalive, without waiting for an answer. */
  flushOnExit(): void;
  /**
   * This page's copy of a kind is now the stored one, at `version` (the page read it, or "Start a new design" wrote
   * it): what was waiting is dropped, a conflict is over, and an answer to a request sent before now is ignored.
   */
  replaced(kind: DraftKind, version: string | null): void;
  /** After a conflict: base this page's copy on the stored version the 409 named, and send it. */
  keepMine(kind: DraftKind): Promise<void>;
  standing(kind: DraftKind): DraftStanding;
  /** Whether any kind has a body waiting or on its way. */
  busy(): boolean;
  dispose(): void;
}

interface Lane {
  timer: unknown;
  /** The newest body not yet sent; null when there is none. Boxed, so a body is never confused with "none". */
  waiting: { readonly body: DraftBodies[DraftKind] } | null;
  inFlight: Promise<void> | null;
  /** The stored version this page's copy is based on: what the next save names. */
  version: string | null;
  /** A 409's stored version and words; while set, nothing of this kind is sent. */
  conflict: { readonly version: string | null; readonly error: string } | null;
  /** Counts `replaced`: an answer to a request sent under an older count is not about this copy. */
  copy: number;
}

const BROWSER_TIMERS: DraftTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

const lane = (): Lane => ({ timer: null, waiting: null, inFlight: null, version: null, conflict: null, copy: 0 });

export function createDraftSaver(options: DraftSaverOptions): DraftSaver {
  const timers = options.timers ?? BROWSER_TIMERS;
  const lanes: Record<DraftKind, Lane> = { dossier: lane(), letter: lane(), checks: lane() };
  let disposed = false;
  const say = (kind: DraftKind, state: DraftSaveState): void => { if (!disposed) options.onState?.(kind, state); };

  const stopTimer = (l: Lane): void => {
    if (l.timer !== null) timers.clear(l.timer);
    l.timer = null;
  };

  /** One request of a kind, based on its lane's version; its answer moves the lane on. */
  const dispatch = (kind: DraftKind, next: { readonly body: DraftBodies[DraftKind] }, keepalive: boolean): Promise<void> => {
    const l = lanes[kind];
    const copy = l.copy;
    const basedOn = l.version;
    say(kind, { status: 'saving' });
    const request = (async (): Promise<void> => {
      let result: DraftSendResult;
      try {
        // Through a resolved promise, so even a send that throws at once answers here, never in the caller.
        result = await Promise.resolve().then(() => options.send(kind, next.body, { keepalive, basedOn }));
      } catch (error) {
        result = { outcome: 'refused', status: null, error: error instanceof Error ? error.message : 'The draft could not be sent.' };
      }
      // The copy was replaced by the stored one while this was on its way: its answer is not about that copy.
      if (l.copy !== copy) return;
      if (result.outcome === 'saved') {
        l.version = result.version;
        // Said saved only when nothing newer is waiting; a newer body says its own state.
        if (l.waiting === null && l.timer === null && l.conflict === null) say(kind, { status: 'saved', version: result.version });
        return;
      }
      // Kept, unless a newer edit replaced it, so a later send has it.
      if (l.waiting === null) l.waiting = next;
      if (result.outcome === 'conflict') {
        stopTimer(l);
        l.conflict = { version: result.version, error: result.error };
        say(kind, { status: 'conflict', error: result.error });
      } else if (l.conflict === null) {
        say(kind, { status: 'failed', error: result.error });
      }
    })();
    l.inFlight = request;
    // Registered before anything else can wait on it, so a waiter finds the lane already clear.
    void request.then(() => { if (l.inFlight === request) l.inFlight = null; });
    return request;
  };

  /** Send this kind's newest waiting body, after its last request has answered; nothing while it is in a conflict. */
  const run = async (kind: DraftKind, keepalive: boolean): Promise<void> => {
    const l = lanes[kind];
    while (l.inFlight !== null) await l.inFlight;
    if (l.conflict !== null) return;
    const next = l.waiting;
    if (next === null) return;
    l.waiting = null;
    await dispatch(kind, next, keepalive);
  };

  return {
    edit(kind, body) {
      if (disposed) return;
      const l = lanes[kind];
      l.waiting = { body };
      stopTimer(l);
      if (l.conflict !== null) {
        say(kind, { status: 'conflict', error: l.conflict.error });
        return;
      }
      l.timer = timers.set(() => {
        l.timer = null;
        void run(kind, false);
      }, options.delayMs);
      say(kind, { status: 'waiting' });
    },
    async flush(o) {
      const keepalive = o?.keepalive === true;
      await Promise.all(DRAFT_KINDS.map((kind) => {
        stopTimer(lanes[kind]);
        return run(kind, keepalive);
      }));
    },
    flushOnExit() {
      for (const kind of DRAFT_KINDS) {
        const l = lanes[kind];
        stopTimer(l);
        const next = l.waiting;
        if (next === null || l.conflict !== null) continue;
        l.waiting = null;
        // Not after the last request: a page going away has no time to wait for an answer.
        void dispatch(kind, next, true);
      }
    },
    replaced(kind, version) {
      const l = lanes[kind];
      stopTimer(l);
      l.waiting = null;
      l.conflict = null;
      l.version = version;
      l.copy += 1;
      say(kind, { status: 'saved', version });
    },
    async keepMine(kind) {
      const l = lanes[kind];
      if (l.conflict === null) return;
      l.version = l.conflict.version;
      l.conflict = null;
      if (l.waiting === null) {
        say(kind, { status: 'saved', version: l.version });
        return;
      }
      await run(kind, false);
    },
    standing(kind) {
      const l = lanes[kind];
      if (l.conflict !== null) return 'conflict';
      return l.waiting !== null || l.inFlight !== null || l.timer !== null ? 'unsaved' : 'stored';
    },
    busy() {
      return DRAFT_KINDS.some((kind) => lanes[kind].waiting !== null || lanes[kind].inFlight !== null || lanes[kind].timer !== null);
    },
    dispose() {
      disposed = true;
      for (const kind of DRAFT_KINDS) stopTimer(lanes[kind]);
    },
  };
}
