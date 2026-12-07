'use client';

/**
 * The CMS talks to /api/admin/… (forwarded to /v1/admin/…). A read that does
 * not come back is a refusal with the server's sentence, never an empty list:
 * "the query returned nothing" and "the query did not return" are different
 * facts, and a page must not print the first when the second happened.
 */
import { useCallback, useEffect, useState } from 'react';

export type Load<T> = { state: 'loading' } | { state: 'refused'; error: string } | { state: 'ok'; value: T };

export async function getJson<T>(path: string): Promise<Load<T>> {
  const r = await fetch(path, { cache: 'no-store' }).catch(() => null);
  const body = (await r?.json().catch(() => null)) as (T & { error?: string }) | null;
  if (r === null || r === undefined || !r.ok || body === null) {
    return { state: 'refused', error: body?.error ?? 'This could not be read. Refresh to try again.' };
  }
  return { state: 'ok', value: body };
}

/** A write. Null when it worked; otherwise the server's sentence. */
export async function send<T = unknown>(path: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: unknown): Promise<{ error: string | null; value: T | null }> {
  const r = await fetch(path, {
    method,
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(() => null);
  const answer = r === null ? null : ((await r.json().catch(() => null)) as (T & { error?: string }) | null);
  if (r !== null && r.ok) return { error: null, value: answer };
  return { error: answer?.error ?? 'Nothing was changed.', value: null };
}

/** Upload one file to the CMS's own image store; answers the stored key or the server's sentence. */
export async function uploadImage(file: File, purpose: string): Promise<{ error: string | null; key: string | null; url: string | null }> {
  const form = new FormData();
  form.set('purpose', purpose);
  form.set('file', file);
  const r = await fetch('/api/admin/cms/images', { method: 'POST', body: form }).catch(() => null);
  const answer = r === null ? null : ((await r.json().catch(() => null)) as { key?: string; url?: string; error?: string } | null);
  if (r !== null && r.ok && typeof answer?.key === 'string') return { error: null, key: answer.key, url: answer.url ?? null };
  return { error: answer?.error ?? 'The image was not stored.', key: null, url: null };
}

/** Read `path` now and again whenever `reload` is called. */
export function useRead<T>(path: string | null): [Load<T>, () => void] {
  const [load, setLoad] = useState<Load<T>>({ state: 'loading' });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (path === null) return undefined;
    let live = true;
    void getJson<T>(path).then((l) => { if (live) setLoad(l); });
    return () => { live = false; };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return [load, reload];
}
