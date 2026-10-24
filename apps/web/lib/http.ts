'use client';

/**
 * A JSON round trip that throws what the server said.
 *
 * Lifted out of `MeasurementSpecEditor` when the workspace beside it needed
 * the same behaviour: two spellings of "fetch, parse, throw on failure" drift,
 * and the half that drifts is always the error path, which is the half nobody
 * exercises until something is already wrong.
 *
 * The thrown message is the server's `error` when it sent one. Callers that
 * put it on a panel are responsible for deciding what a person should read —
 * see `lib/costume-errors.ts` for why that is not the same string.
 */
export async function json<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'save failed');
  return body as T;
}
