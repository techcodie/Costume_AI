/**
 * One request from sir's Operations pages to the API, through the app's
 * proxies (/api/catalogue, /api/ledger). Every failure comes back as the
 * API's own sentence where it gave one, never swallowed into "saved".
 */
export type Sent<T> =
  | { ok: true; status: number; body: T }
  | { ok: false; status: number; error: string; body: Record<string, unknown> };

export async function send<T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown): Promise<Sent<T>> {
  try {
    const r = await fetch(url, {
      method,
      headers: payload === undefined ? {} : { 'content-type': 'application/json' },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
    const text = await r.text();
    let body: unknown = null;
    try { body = text === '' ? null : JSON.parse(text); } catch { body = null; }
    if (r.ok) return { ok: true, status: r.status, body: body as T };
    const b = (body !== null && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const error = typeof b['error'] === 'string' ? b['error'] : r.status === 401 ? 'You are signed out. Sign in again.' : 'That did not save. Try again.';
    return { ok: false, status: r.status, error, body: b };
  } catch {
    return { ok: false, status: 0, error: 'The studio could not be reached. Check the connection and try again.', body: {} };
  }
}
