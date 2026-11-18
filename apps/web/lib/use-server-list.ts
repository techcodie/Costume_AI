'use client';

/**
 * READING AND WRITING A SCREEN'S DATA ON THE SERVER — Update 5, Prompt 2d.
 *
 * Replaces `usePreviewDoc` in every screen Prompts 3–9 move off the browser.
 *
 *   useServerList(listUrl, itemUrl)  a collection of rows ({items, count} /
 *                                     {item}), the shape `registerLibrary`
 *                                     serves
 *   useServerDoc(url)                 one record (a production's details, a
 *                                     proposal): GET it, PUT changes
 *
 * ── HONEST WRITES ──
 *
 * A change shows at once (optimistic) and is sent after a short debounce, the
 * latest edit winning — the same rule `use-autosave.ts` applies per field:
 * an earlier request whose answer arrives after a newer edit is ignored. A
 * write the server refuses puts the row back as the server has it and keeps
 * the server's sentence in `error`; it is never shown as saved. A failed read
 * is `state: 'failed'`, never an empty list.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export type ServerState = 'loading' | 'ready' | 'failed';
export type WriteState = 'idle' | 'saving' | 'saved' | 'error';
const DEBOUNCE_MS = 700;

async function sentence(r: Response, fallback: string): Promise<string> {
  try {
    const body = await r.json() as { error?: unknown };
    return typeof body.error === 'string' ? body.error : fallback;
  } catch {
    return fallback;
  }
}

export interface ServerList<T extends { id: string }> {
  rows: T[];
  state: ServerState;
  write: WriteState;
  /** The last refusal or failure, in the server's words. */
  error: string | null;
  reload: () => Promise<void>;
  create: (input: Record<string, unknown>) => Promise<T | null>;
  /** Optimistic; debounced per row; the latest edit wins. */
  update: (id: string, patch: Partial<T>) => void;
  /** Send any pending edit to this row now (on blur, before navigating). */
  flush: (id: string) => void;
  remove: (id: string) => Promise<boolean>;
}

export function useServerList<T extends { id: string }>(listUrl: string, itemUrl: (id: string) => string): ServerList<T> {
  const [rows, setRows] = useState<T[]>([]);
  const [state, setState] = useState<ServerState>('loading');
  const [write, setWrite] = useState<WriteState>('idle');
  const [error, setError] = useState<string | null>(null);
  const confirmed = useRef(new Map<string, T>());
  const pending = useRef(new Map<string, { patch: Partial<T>; timer: ReturnType<typeof setTimeout> | null; seq: number }>());

  const reload = useCallback(async () => {
    try {
      const r = await fetch(listUrl, { cache: 'no-store' });
      if (!r.ok) { setState('failed'); setError(await sentence(r, 'The list could not be read.')); return; }
      const items = (await r.json() as { items?: T[] }).items ?? [];
      confirmed.current = new Map(items.map((i) => [i.id, i]));
      setRows(items);
      setState('ready');
    } catch {
      setState('failed');
      setError('The studio could not be reached.');
    }
  }, [listUrl]);

  useEffect(() => { void reload(); }, [reload]);

  const send = useCallback(async (id: string) => {
    const entry = pending.current.get(id);
    if (entry === undefined) return;
    const { patch, seq } = entry;
    entry.timer = null;
    setWrite('saving');
    try {
      const r = await fetch(itemUrl(id), { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) });
      const latest = pending.current.get(id);
      if (latest !== undefined && latest.seq !== seq) return; // a newer edit is on its way; its answer decides
      pending.current.delete(id);
      if (!r.ok) {
        const reason = await sentence(r, 'The change was not saved.');
        const back = confirmed.current.get(id);
        setRows((now) => now.map((row) => (row.id === id && back !== undefined ? back : row)));
        setError(reason);
        setWrite('error');
        return;
      }
      const saved = (await r.json() as { item?: T }).item;
      if (saved !== undefined) {
        confirmed.current.set(id, saved);
        setRows((now) => now.map((row) => (row.id === id ? saved : row)));
      }
      setError(null);
      setWrite('saved');
    } catch {
      pending.current.delete(id);
      const back = confirmed.current.get(id);
      setRows((now) => now.map((row) => (row.id === id && back !== undefined ? back : row)));
      setError('The change was not saved — the studio could not be reached.');
      setWrite('error');
    }
  }, [itemUrl]);

  const update = useCallback((id: string, patch: Partial<T>) => {
    setRows((now) => now.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    const was = pending.current.get(id);
    if (was?.timer != null) clearTimeout(was.timer);
    const entry = { patch: { ...(was?.patch ?? {}), ...patch }, seq: (was?.seq ?? 0) + 1, timer: null as ReturnType<typeof setTimeout> | null };
    entry.timer = setTimeout(() => { void send(id); }, DEBOUNCE_MS);
    pending.current.set(id, entry);
    setWrite('saving');
  }, [send]);

  const flush = useCallback((id: string) => {
    const entry = pending.current.get(id);
    if (entry?.timer == null) return;
    clearTimeout(entry.timer);
    void send(id);
  }, [send]);

  const create = useCallback(async (input: Record<string, unknown>): Promise<T | null> => {
    setWrite('saving');
    try {
      const r = await fetch(listUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) });
      if (!r.ok) { setError(await sentence(r, 'It was not added.')); setWrite('error'); return null; }
      const item = (await r.json() as { item: T }).item;
      confirmed.current.set(item.id, item);
      setRows((now) => [...now, item]);
      setError(null);
      setWrite('saved');
      return item;
    } catch {
      setError('It was not added — the studio could not be reached.');
      setWrite('error');
      return null;
    }
  }, [listUrl]);

  const remove = useCallback(async (id: string): Promise<boolean> => {
    const entry = pending.current.get(id);
    if (entry?.timer != null) clearTimeout(entry.timer);
    pending.current.delete(id);
    try {
      const r = await fetch(itemUrl(id), { method: 'DELETE' });
      if (!r.ok && r.status !== 404) { setError(await sentence(r, 'It was not deleted.')); setWrite('error'); return false; }
      confirmed.current.delete(id);
      setRows((now) => now.filter((row) => row.id !== id));
      setError(null);
      setWrite('saved');
      return true;
    } catch {
      setError('It was not deleted — the studio could not be reached.');
      setWrite('error');
      return false;
    }
  }, [itemUrl]);

  return { rows, state, write, error, reload, create, update, flush, remove };
}

export interface ServerDoc<T> {
  doc: T | null;
  state: ServerState;
  write: WriteState;
  error: string | null;
  reload: () => Promise<void>;
  /** Optimistic; debounced; the latest edit wins; refused edits revert. */
  change: (patch: Partial<T>) => void;
  flush: () => void;
}

/** One record: GET `url` answers the record (or `{ <key>: record }` via `pick`), PUT `url` with the whole record saves it. */
export function useServerDoc<T extends object>(url: string, pick: (body: unknown) => T | null = (b) => b as T): ServerDoc<T> {
  const [doc, setDoc] = useState<T | null>(null);
  const [state, setState] = useState<ServerState>('loading');
  const [write, setWrite] = useState<WriteState>('idle');
  const [error, setError] = useState<string | null>(null);
  const confirmed = useRef<T | null>(null);
  const draft = useRef<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  const pickRef = useRef(pick);
  pickRef.current = pick;

  const reload = useCallback(async () => {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) { setState('failed'); setError(await sentence(r, 'It could not be read.')); return; }
      const value = pickRef.current(await r.json());
      confirmed.current = value;
      draft.current = value;
      setDoc(value);
      setState('ready');
    } catch {
      setState('failed');
      setError('The studio could not be reached.');
    }
  }, [url]);

  useEffect(() => { void reload(); }, [reload]);

  const send = useCallback(async () => {
    timer.current = null;
    const mine = seq.current;
    const body = draft.current;
    setWrite('saving');
    try {
      const r = await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (mine !== seq.current) return;
      if (!r.ok) {
        setError(await sentence(r, 'The change was not saved.'));
        draft.current = confirmed.current;
        setDoc(confirmed.current);
        setWrite('error');
        return;
      }
      const saved = pickRef.current(await r.json());
      confirmed.current = saved;
      draft.current = saved;
      setDoc(saved);
      setError(null);
      setWrite('saved');
    } catch {
      if (mine !== seq.current) return;
      setError('The change was not saved — the studio could not be reached.');
      draft.current = confirmed.current;
      setDoc(confirmed.current);
      setWrite('error');
    }
  }, [url]);

  const change = useCallback((patch: Partial<T>) => {
    if (draft.current === null) return;
    draft.current = { ...draft.current, ...patch };
    setDoc(draft.current);
    seq.current += 1;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void send(); }, DEBOUNCE_MS);
    setWrite('saving');
  }, [send]);

  const flush = useCallback(() => {
    if (timer.current === null) return;
    clearTimeout(timer.current);
    void send();
  }, [send]);

  return { doc, state, write, error, reload, change, flush };
}
