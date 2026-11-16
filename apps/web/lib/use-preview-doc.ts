'use client';

/**
 * A screen's hold on one preview collection (`lib/preview-store.ts`).
 *
 * `state` is `loading` until the first read answers, then `ready`, or
 * `unavailable` when the browser refused — and `unavailable` is never shown as
 * an empty collection: the screen says the browser could not keep it.
 *
 * A save updates the screen at once and writes behind it; if the write is
 * refused the state turns `unavailable`, so a change that was not kept never
 * looks kept. Another tab's write, or another reader's in this tab, is picked
 * up through `watchDoc`. This reader's own writes are not re-read: a field
 * saved on every key would otherwise have older text put back while it is
 * typed in.
 *
 * A null key is a collection that has no home yet — a production being
 * created, before it has an id. It is `ready` and empty at once, and a save to
 * it is refused, so nothing is written under a made-up key.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { newId, readDoc, watchDoc, writeDoc } from './preview-store';

export type PreviewState = 'loading' | 'ready' | 'unavailable';

export function usePreviewDoc<T>(key: string | null, empty: T): {
  state: PreviewState;
  value: T;
  save: (next: T) => Promise<boolean>;
} {
  const [state, setState] = useState<PreviewState>(key === null ? 'ready' : 'loading');
  const [value, setValue] = useState<T>(empty);
  /* The empty value a caller passes is usually a fresh literal each render;
     holding the first one keeps `load` from changing identity every render. */
  const emptyRef = useRef(empty);
  /* This reader's name on its own writes, so it does not re-read them. */
  const [self] = useState(newId);

  const load = useCallback(async () => {
    if (key === null) return;
    const read = await readDoc<T>(key);
    if (!read.ok) {
      setState('unavailable');
      return;
    }
    setValue(read.value ?? emptyRef.current);
    setState('ready');
  }, [key]);

  useEffect(() => {
    if (key === null) return undefined;
    void load();
    return watchDoc(key, () => { void load(); }, self);
  }, [key, load, self]);

  const save = useCallback(async (next: T) => {
    if (key === null) return false;
    setValue(next);
    const ok = await writeDoc(key, next, self);
    if (!ok) setState('unavailable');
    return ok;
  }, [key, self]);

  return { state, value, save };
}
