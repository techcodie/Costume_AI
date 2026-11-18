'use client';

/**
 * A PRODUCTION'S RECORDS, FROM THE SERVER — Update 5, Prompt 3.
 *
 * `useRecord(projectId, collection, empty)` has the contract `usePreviewDoc`
 * had — `{ state, value, save(next) }` — so a screen moves from the browser to
 * the team by changing which hook it calls. The data is the API's
 * (`/v1/projects/:id/records/:collection`), in the same shapes.
 *
 * A LIST SAVE SENDS WHAT WAS REMOVED, NEVER "THE LIST IS NOW THIS". `save`
 * compares `next` with what this page last read and sends the ids that went,
 * so a teammate's row added meanwhile is not deleted by this save.
 *
 * `state: 'unavailable'` now means the server could not be read — said as
 * that, never as an empty list. `error` holds the server's sentence for the
 * last refused save.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

// Writing the server's (trimmed) text back into a field being typed in would eat a trailing space
// and the next key would land in the wrong place, so a successful save updates the confirmed copy only.

import type { PreviewState } from './use-preview-doc';

export const DOC_COLLECTIONS = new Set(['details', 'proposal']);

export const recordUrl = (projectId: string, collection: string): string =>
  `/api/project-records/${encodeURIComponent(projectId)}/records/${encodeURIComponent(collection)}`;

function unwrap(collection: string, body: unknown): unknown {
  if (collection === 'proposal') return (body as { proposal?: unknown }).proposal ?? null;
  if (collection === 'details') return body ?? {};
  return (body as { items?: unknown[] }).items ?? [];
}

export type SaveResult = { ok: true; value: unknown } | { ok: false; error: string };

/** Save one collection. For a list, `previous` is what the page last read, so removals are explicit. */
export async function saveRecord(projectId: string, collection: string, next: unknown, previous: unknown): Promise<SaveResult> {
  let body: unknown = next;
  if (!DOC_COLLECTIONS.has(collection)) {
    const keep = new Set((next as { id: string }[]).map((r) => r.id));
    body = { items: next, removed: ((previous ?? []) as { id: string }[]).map((r) => r.id).filter((id) => !keep.has(id)) };
  }
  try {
    const r = await fetch(recordUrl(projectId, collection), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const answer = await r.json().catch(() => ({})) as { error?: string };
    if (!r.ok) return { ok: false, error: answer.error ?? `The server answered ${r.status}.` };
    return { ok: true, value: unwrap(collection, answer) };
  } catch {
    return { ok: false, error: 'The studio could not be reached — nothing was saved.' };
  }
}

export function useRecord<T>(projectId: string | null, collection: string, empty: T): {
  state: PreviewState;
  value: T;
  save: (next: T) => Promise<boolean>;
  error: string | null;
  reload: () => Promise<void>;
} {
  const [state, setState] = useState<PreviewState>(projectId === null ? 'ready' : 'loading');
  const [value, setValue] = useState<T>(empty);
  const [error, setError] = useState<string | null>(null);
  const emptyRef = useRef(empty);
  const last = useRef<T>(empty);

  const reload = useCallback(async () => {
    if (projectId === null) return;
    try {
      const r = await fetch(recordUrl(projectId, collection), { cache: 'no-store' });
      if (!r.ok) { setState('unavailable'); return; }
      const got = unwrap(collection, await r.json()) as T | null;
      const v = (got ?? emptyRef.current) as T;
      last.current = v;
      setValue(v);
      setState('ready');
    } catch {
      setState('unavailable');
    }
  }, [projectId, collection]);

  useEffect(() => { void reload(); }, [reload]);

  /*
   * ONE SAVE IN FLIGHT AT A TIME, THE LATEST VALUE WINS. Typing fires a save
   * per key; two saves of one record running at once can collide in the
   * database, and the loser's refusal would revert the field mid-word. So a
   * save waits for the one before it, and intermediate values are skipped:
   * when it is this save's turn it sends the newest value asked for.
   */
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const latest = useRef<{ value: T; n: number } | null>(null);
  const sent = useRef(0);
  const save = useCallback((next: T): Promise<boolean> => {
    if (projectId === null) return Promise.resolve(false);
    setValue(next);
    const n = (latest.current?.n ?? 0) + 1;
    latest.current = { value: next, n };
    const run = queue.current.then(async (): Promise<boolean> => {
      const want = latest.current;
      if (want === null || want.n <= sent.current) return true; // a later save already carried this value
      sent.current = want.n;
      const r = await saveRecord(projectId, collection, want.value, last.current);
      if (!r.ok) {
        setError(r.error);
        // Only the newest edit's refusal puts the screen back; an older one is superseded.
        if (latest.current?.n === want.n) setValue(last.current);
        return false;
      }
      // The server's copy is the confirmed one; the field keeps what the person typed (see below).
      last.current = (r.value ?? emptyRef.current) as T;
      setError(null);
      return true;
    });
    queue.current = run.catch(() => false);
    return run;
  }, [projectId, collection]);

  return { state, value, save, error, reload };
}
