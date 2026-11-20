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
/** A list save: the items, and the ids that were in what this page last read and are not in `next`. */
export function listBody(next: { id: string }[], previous: { id: string }[]): { items: { id: string }[]; removed: string[] } {
  const keep = new Set(next.map((r) => r.id));
  return { items: next, removed: previous.map((r) => r.id).filter((id) => !keep.has(id)) };
}

/** Save one collection. For a list, `previous` is what the page last read, so removals are explicit. */
export async function saveRecord(projectId: string, collection: string, next: unknown, previous: unknown): Promise<SaveResult> {
  const body = DOC_COLLECTIONS.has(collection) ? next : listBody(next as { id: string }[], (previous ?? []) as { id: string }[]);
  const r = await saveKept(recordUrl(projectId, collection), body, (b) => unwrap(collection, b));
  return r.ok ? { ok: true, value: r.value } : r;
}

/**
 * How a record travels: where it is read and saved, how a GET's body becomes
 * the screen's value, and how a save of `next` (given what this page last
 * read) becomes a request body. The answer to a save is decoded the same way.
 */
export interface KeptTransport<T> {
  url: string | null;
  decode: (body: unknown) => T | null;
  encode: (next: T, last: T) => unknown;
}

export async function saveKept<T>(url: string, body: unknown, decode: (b: unknown) => T | null): Promise<{ ok: true; value: T | null } | { ok: false; error: string }> {
  try {
    const r = await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const answer = await r.json().catch(() => ({})) as { error?: string };
    if (!r.ok) return { ok: false, error: answer.error ?? `The server answered ${r.status}.` };
    return { ok: true, value: decode(answer) };
  } catch {
    return { ok: false, error: 'The studio could not be reached — nothing was saved.' };
  }
}

export function useKept<T>(transport: KeptTransport<T>, empty: T): {
  state: PreviewState;
  value: T;
  save: (next: T) => Promise<boolean>;
  error: string | null;
  reload: () => Promise<void>;
} {
  const { url } = transport;
  const [state, setState] = useState<PreviewState>(url === null ? 'ready' : 'loading');
  const [value, setValue] = useState<T>(empty);
  const [error, setError] = useState<string | null>(null);
  const emptyRef = useRef(empty);
  const last = useRef<T>(empty);
  const codec = useRef(transport);
  codec.current = transport;

  const reload = useCallback(async () => {
    if (url === null) return;
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) { setState('unavailable'); return; }
      const v = (codec.current.decode(await r.json()) ?? emptyRef.current) as T;
      last.current = v;
      setValue(v);
      setState('ready');
    } catch {
      setState('unavailable');
    }
  }, [url]);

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
    if (url === null) return Promise.resolve(false);
    setValue(next);
    const n = (latest.current?.n ?? 0) + 1;
    latest.current = { value: next, n };
    const run = queue.current.then(async (): Promise<boolean> => {
      const want = latest.current;
      if (want === null || want.n <= sent.current) return true; // a later save already carried this value
      sent.current = want.n;
      const r = await saveKept(url, codec.current.encode(want.value, last.current), codec.current.decode);
      if (!r.ok) {
        setError(r.error);
        // Only the newest edit's refusal puts the screen back; an older one is superseded.
        if (latest.current?.n === want.n) setValue(last.current);
        return false;
      }
      // The server's copy is the confirmed one; the field keeps what the person typed (see above).
      last.current = (r.value ?? emptyRef.current) as T;
      setError(null);
      return true;
    });
    queue.current = run.catch(() => false);
    return run;
  }, [url]);

  return { state, value, save, error, reload };
}

/** A production's records (Prompt 3): one list or one document per collection. */
export function useRecord<T>(projectId: string | null, collection: string, empty: T): ReturnType<typeof useKept<T>> {
  return useKept<T>({
    url: projectId === null ? null : recordUrl(projectId, collection),
    decode: (body) => unwrap(collection, body) as T | null,
    encode: (next, last) => (DOC_COLLECTIONS.has(collection) ? next : listBody(next as { id: string }[], last as { id: string }[])),
  }, empty);
}
