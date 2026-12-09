/**
 * One call to the API's Video Analysis routes, through /api/video-analyses (a thin proxy, lib/forward.ts):
 * the body, or the sentence the API gave for refusing — a run's refusals carry one for a person in
 * `message` (the month's AI budget, a provider that is not switched on, an answer that could not be used),
 * the rest say it in `error`. Never a made-up success: a failed read says it failed.
 */
export type Answer<T> = { ok: true; body: T } | { ok: false; status: number; message: string };

export async function call<T>(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', body?: unknown): Promise<Answer<T>> {
  try {
    const r = await fetch(`/api/video-analyses${path}`, method === 'GET' ? undefined : {
      method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (r.status === 204) return { ok: true, body: null as T };
    const b = await r.json().catch(() => null) as Record<string, unknown> | null;
    if (r.ok && b !== null) return { ok: true, body: b as T };
    const said = typeof b?.['message'] === 'string' ? b['message'] : typeof b?.['error'] === 'string' ? b['error'] : null;
    return { ok: false, status: r.status, message: said ?? `The studio answered ${r.status}.` };
  } catch {
    return { ok: false, status: 0, message: 'The studio could not be reached. Nothing was saved.' };
  }
}
