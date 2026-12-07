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

/**
 * Upload one picture to the CMS's own image store (0167's POST /v1/admin/cms/images, JSON) and answer its
 * PERMANENT address, /api/cms-image/<sha256> (0174) — the one a page may keep. A storage link lasts an hour.
 */
export async function uploadImage(file: File, purpose: string): Promise<{ error: string | null; key: string | null; url: string | null }> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return { error: 'Upload a JPG, PNG or WebP image.', key: null, url: null };
  const dataUrl = await new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
  if (dataUrl === null) return { error: 'That file could not be read.', key: null, url: null };
  const r = await fetch('/api/admin/cms/images', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dataUrl, purpose }) }).catch(() => null);
  const answer = r === null ? null : ((await r.json().catch(() => null)) as { sha?: string; error?: string } | null);
  if (r !== null && r.ok && typeof answer?.sha === 'string') return { error: null, key: `cms/${answer.sha}`, url: `/api/cms-image/${answer.sha}` };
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
