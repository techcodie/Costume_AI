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
  | { readonly ok: true; readonly updatedAt: string }
  | { readonly ok: false; readonly status: number | null; readonly error: string };

/** What the page can say about one kind's draft. */
export type DraftSaveState =
  | { readonly status: 'saved'; readonly updatedAt: string | null }
  | { readonly status: 'waiting' }
  | { readonly status: 'saving' }
  | { readonly status: 'failed'; readonly error: string };

export interface DraftTimers {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface DraftSaverOptions {
  /** One PUT. `keepalive` is asked for when the page is going away (pagehide). */
  send: <K extends DraftKind>(kind: K, body: DraftBodies[K], options: { keepalive: boolean }) => Promise<DraftSendResult>;
  /** The pause after a kind's last edit before it is sent. */
  delayMs: number;
  timers?: DraftTimers;
  onState?: (kind: DraftKind, state: DraftSaveState) => void;
}

export interface DraftSaver {
  /** A kind's newest body. Its own pause restarts; no other kind's is touched. */
  edit<K extends DraftKind>(kind: K, body: DraftBodies[K]): void;
  /** Send every waiting body now. Resolves once each kind's newest body has been answered (saved or refused). */
  flush(): Promise<void>;
  /** The page is going away: send every waiting body at once, with keepalive, without waiting for an answer. */
  flushOnExit(): void;
  /** Forget a kind's waiting body (its draft was replaced by the server's, e.g. "Start a new design"). */
  discard(kind: DraftKind): void;
  /** Whether any kind has a body waiting or on its way. */
  busy(): boolean;
  dispose(): void;
}

interface Lane {
  timer: unknown;
  /** The newest body not yet sent; null when there is none. Boxed, so a body is never confused with "none". */
  waiting: { readonly body: DraftBodies[DraftKind] } | null;
  inFlight: Promise<void> | null;
}

const BROWSER_TIMERS: DraftTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function createDraftSaver(options: DraftSaverOptions): DraftSaver {
  const timers = options.timers ?? BROWSER_TIMERS;
  const lanes: Record<DraftKind, Lane> = {
    dossier: { timer: null, waiting: null, inFlight: null },
    letter: { timer: null, waiting: null, inFlight: null },
    checks: { timer: null, waiting: null, inFlight: null },
  };
  let disposed = false;
  const say = (kind: DraftKind, state: DraftSaveState): void => { if (!disposed) options.onState?.(kind, state); };

  const stopTimer = (lane: Lane): void => {
    if (lane.timer !== null) timers.clear(lane.timer);
    lane.timer = null;
  };

  /** Send this kind's newest waiting body, after its last request has answered. */
  const run = async (kind: DraftKind): Promise<void> => {
    const lane = lanes[kind];
    while (lane.inFlight !== null) await lane.inFlight;
    const next = lane.waiting;
    if (next === null) return;
    lane.waiting = null;
    say(kind, { status: 'saving' });
    const request = (async (): Promise<void> => {
      let result: DraftSendResult;
      try {
        // Through a resolved promise, so even a send that throws at once answers here, never in the caller.
        result = await Promise.resolve().then(() => options.send(kind, next.body, { keepalive: false }));
      } catch (error) {
        result = { ok: false, status: null, error: error instanceof Error ? error.message : 'The draft could not be sent.' };
      }
      if (result.ok) {
        // Said saved only when nothing newer is waiting; a newer body says its own state.
        if (lane.waiting === null && lane.timer === null) say(kind, { status: 'saved', updatedAt: result.updatedAt });
      } else {
        // Kept, unless a newer edit replaced it, so the next flush or edit sends it again.
        if (lane.waiting === null) lane.waiting = next;
        say(kind, { status: 'failed', error: result.error });
      }
    })();
    lane.inFlight = request;
    try {
      await request;
    } finally {
      if (lane.inFlight === request) lane.inFlight = null;
    }
  };

  return {
    edit(kind, body) {
      if (disposed) return;
      const lane = lanes[kind];
      lane.waiting = { body };
      stopTimer(lane);
      lane.timer = timers.set(() => {
        lane.timer = null;
        void run(kind);
      }, options.delayMs);
      say(kind, { status: 'waiting' });
    },
    async flush() {
      await Promise.all(DRAFT_KINDS.map((kind) => {
        stopTimer(lanes[kind]);
        return run(kind);
      }));
    },
    flushOnExit() {
      for (const kind of DRAFT_KINDS) {
        const lane = lanes[kind];
        stopTimer(lane);
        const next = lane.waiting;
        if (next === null) continue;
        lane.waiting = null;
        void Promise.resolve()
          .then(() => options.send(kind, next.body, { keepalive: true }))
          .catch(() => undefined);
      }
    },
    discard(kind) {
      const lane = lanes[kind];
      stopTimer(lane);
      lane.waiting = null;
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
