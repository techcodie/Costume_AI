import { NextResponse } from 'next/server';

import { apiFetch, readSession } from './proxy';
import type { Session } from './api';

/**
 * Forward one request to the API with the session attached, and hand back what
 * the API said. A thin proxy like every other route here: it validates nothing
 * and reshapes nothing, because the API owns the rules and a second copy here
 * would be free to disagree about them.
 *
 * `path` receives the session so a route can name the signed-in project — the
 * one value the browser does not send and the API requires.
 */
export async function forward(
  request: Request,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: (session: Session) => string,
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });

  let body: string | undefined;
  if (method !== 'GET' && method !== 'DELETE') {
    const text = await request.text();
    body = text === '' ? '{}' : text;
  }
  const result = await apiFetch<unknown>(session, path(session), {
    method,
    ...(body === undefined ? {} : { body }),
  });
  // A 204 carries no body; writing `null` into one is a protocol violation.
  if (result.status === 204) return new Response(null, { status: 204 });
  return NextResponse.json(result.body, { status: result.status });
}


/**
 * A catch-all proxy for one API prefix, for the prototype parity build's
 * screens, which have many small routes under a few prefixes.
 *
 * `/api/<web prefix>/<rest>?<query>` forwards to `<api prefix>/<rest>?<query>`
 * with the session's `projectId` added — the API checks it wherever a route is
 * production-scoped and ignores it elsewhere, so the browser never chooses which
 * production a request is about. Bodies and status codes pass through; a 204
 * stays empty.
 */
export function catchAll(apiPrefix: (session: Session) => string): Record<
  'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  (request: Request, context: { params: Promise<{ rest?: string[] }> }) => Promise<Response>
> {
  const handle = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE') =>
    async (request: Request, context: { params: Promise<{ rest?: string[] }> }): Promise<Response> => {
      const { rest = [] } = await context.params;
      const incoming = new URL(request.url);
      return forward(request, method, (session) => {
        const query = new URLSearchParams(incoming.search);
        query.set('projectId', session.projectId);
        const tail = rest.map((part) => encodeURIComponent(part)).join('/');
        return `${apiPrefix(session)}${tail === '' ? '' : `/${tail}`}?${query.toString()}`;
      });
    };
  return { GET: handle('GET'), POST: handle('POST'), PUT: handle('PUT'), PATCH: handle('PATCH'), DELETE: handle('DELETE') };
}
