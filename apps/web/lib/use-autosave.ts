/**
 * Debounced autosave, with a save state the UI can render and a guard against
 * a slow earlier request clobbering a faster later one.
 *
 * ONE HOOK INSTANCE PER FIELD. Each has its own debounce timer and its own
 * sequence counter, so two fields saving independently never interfere — and
 * within one field, only the response to the MOST RECENTLY triggered save is
 * ever applied. An in-flight request whose result arrives after a newer one
 * has already been triggered is discarded rather than allowed to overwrite
 * what the user has since typed.
 *
 * Deliberately not a queue, a WebSocket, or an optimistic-locking version
 * number: a debounced HTTP PATCH per field is the whole mechanism this
 * product needs, and every one of those would be solving a problem this
 * screen does not have.
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const DEFAULT_DELAY_MS = 700;

export function useAutosave<R>(delayMs: number = DEFAULT_DELAY_MS): {
  state: SaveState;
  /** Schedule `run` after the debounce settles; apply `onSuccess` only if
   * nothing newer has been triggered in the meantime. */
  trigger: (run: () => Promise<R>, onSuccess?: (result: R) => void) => void;
  /**
   * Send a pending save NOW instead of waiting out its debounce.
   *
   * For `onBlur`: leaving a field is the user finishing with it, and there is
   * nothing left to coalesce. It is also what makes a link click safe — the
   * blur fires before navigation, so the save is already on the wire.
   *
   * A no-op when nothing is pending, so it is always safe to call.
   */
  flush: () => void;
  /** Fire immediately, bypassing the debounce — for discrete actions (a
   * toggle, a selection) rather than continuous typing. */
  triggerNow: (run: () => Promise<R>, onSuccess?: (result: R) => void) => void;
} {
  const [state, setState] = useState<SaveState>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqRef = useRef(0);
  /**
   * The task waiting on the timer, so `flush` can send it.
   *
   * Held separately from the timer because clearing a timeout discards the
   * callback with it — without this, "fire the pending save now" would have
   * nothing to fire.
   */
  const pendingRef = useRef<{ task: () => Promise<R>; onSuccess?: (r: R) => void } | null>(null);

  const run = useCallback((task: () => Promise<R>, onSuccess?: (result: R) => void) => {
    const mySeq = ++seqRef.current;
    setState('saving');
    task().then(
      (result) => {
        if (seqRef.current !== mySeq) return; // superseded by a later save
        setState('saved');
        onSuccess?.(result);
      },
      () => {
        if (seqRef.current !== mySeq) return;
        setState('error');
      },
    );
  }, []);

  const trigger = useCallback((task: () => Promise<R>, onSuccess?: (result: R) => void) => {
    setState('dirty');
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    pendingRef.current = onSuccess === undefined ? { task } : { task, onSuccess };
    timerRef.current = setTimeout(() => {
      pendingRef.current = null;
      run(task, onSuccess);
    }, delayMs);
  }, [delayMs, run]);

  const flush = useCallback(() => {
    const pending = pendingRef.current;
    if (pending === null) return;
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    pendingRef.current = null;
    run(pending.task, pending.onSuccess);
  }, [run]);

  const triggerNow = useCallback((task: () => Promise<R>, onSuccess?: (result: R) => void) => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    pendingRef.current = null;
    run(task, onSuccess);
  }, [run]);

  /*
   * LEAVING WITH UNSENT EDITS ASKS FIRST (Update 5, Prompt 15g).
   *
   * While an edit is unsent (`dirty`) or on the wire (`saving`), closing or
   * reloading the page asks first — the browser's own question — and the
   * pending edit is sent at once. A link inside the app sends the pending edit
   * before the router moves: a fetch already on the wire completes across an
   * in-app navigation, so the edit arrives and nothing is asked that would only
   * interrupt a save that is going to land.
   */
  useEffect(() => {
    if (state !== 'dirty' && state !== 'saving') return undefined;
    const onUnload = (e: BeforeUnloadEvent): void => {
      flush();
      e.preventDefault();
      e.returnValue = '';
    };
    const onClick = (e: MouseEvent): void => {
      const target = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (target !== null) flush();
    };
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [state, flush]);

  return { state, trigger, flush, triggerNow };
}
