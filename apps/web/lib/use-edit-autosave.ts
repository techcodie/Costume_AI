'use client';

/**
 * AUTOSAVE WHERE "SAVED" MEANS THE LAST EDIT IS SAVED — for the Tailor tabs,
 * whose saves replace a whole row or a whole table.
 *
 * `useAutosave` says 'saved' when the save it most recently SENT comes back.
 * Leaving a field sends that field's save at once (`onBlur` → `flush`), and the
 * next field is typed into before it returns — so the save that comes back is
 * the one from before the typing, while the typing still waits out the
 * debounce. The page said "Saved", a reload then dropped the edit, and the e2e
 * run that found it lost a whole budget line that way.
 *
 * So every edit is numbered, every save records the number it read, and the
 * label says "Saved" only when the two match. Saves also run one after another:
 * each replaces the whole row or table, so the last one sent has to be the last
 * one applied, and two in flight at once could land in either order.
 *
 * `useAutosave` itself is left as it is — other screens render its state, some
 * of them in another contributor's active work.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAutosave } from './use-autosave';

export function useEditAutosave(save: () => Promise<void>): {
  /** 'Saving…', 'Saved', 'Not saved', or '' before the first edit. */
  label: string;
  /** Call after every edit, once the edit is in the ref `save` reads. */
  edited: () => void;
  /** For `onBlur`: send a pending save now. */
  flush: () => void;
  /** Save the page as it stands, after any save in flight — for a send that must carry the last edit. */
  saveNow: () => Promise<void>;
} {
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; }, [save]);
  const { state, trigger, flush } = useAutosave<number>();
  const editRef = useRef(0);
  const [edit, setEdit] = useState(0);
  const [savedEdit, setSavedEdit] = useState(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  /** One save, started when the one before it has finished; it resolves to the edit number it read. */
  const queued = useCallback((): Promise<number> => {
    const next = chain.current.catch(() => undefined).then(async () => {
      const covered = editRef.current;
      await saveRef.current();
      return covered;
    });
    chain.current = next;
    return next;
  }, []);

  const saved = useCallback((covered: number) => { setSavedEdit((s) => Math.max(s, covered)); }, []);

  const edited = useCallback(() => {
    editRef.current += 1;
    setEdit(editRef.current);
    trigger(queued, saved);
  }, [trigger, queued, saved]);

  const saveNow = useCallback(async (): Promise<void> => { saved(await queued()); }, [queued, saved]);

  const label = state === 'error' ? 'Not saved'
    : state === 'idle' ? ''
      : state === 'saved' && savedEdit === edit ? 'Saved'
        : 'Saving…';
  return { label, edited, flush, saveNow };
}
