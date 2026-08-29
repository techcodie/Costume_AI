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

import { useCallback, useRef, useState } from 'react';

export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const DEFAULT_DELAY_MS = 700;

export function useAutosave<R>(delayMs: number = DEFAULT_DELAY_MS): {
  state: SaveState;
  /** Schedule `run` after the debounce settles; apply `onSuccess` only if
   * nothing newer has been triggered in the meantime. */
  trigger: (run: () => Promise<R>, onSuccess?: (result: R) => void) => void;
  /** Fire immediately, bypassing the debounce — for discrete actions (a
   * toggle, a selection) rather than continuous typing. */
  triggerNow: (run: () => Promise<R>, onSuccess?: (result: R) => void) => void;
} {
  const [state, setState] = useState<SaveState>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqRef = useRef(0);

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
    timerRef.current = setTimeout(() => run(task, onSuccess), delayMs);
  }, [delayMs, run]);

  const triggerNow = useCallback((task: () => Promise<R>, onSuccess?: (result: R) => void) => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    run(task, onSuccess);
  }, [run]);

  return { state, trigger, triggerNow };
}
