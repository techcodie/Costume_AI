import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/**
 * The teacher's Budgeting (2 December 2026): one thin proxy for the budget
 * workspace's routes, `/v1/projects/:id/budget-<what>[/...]`.
 *
 * Like every proxy here it attaches the session and passes the body through:
 * it validates, defaults and computes nothing — the API owns every rule and
 * every figure. It reaches ONLY the workspace's own paths, named below; any
 * other path is a 404 here, so a catch-all cannot become a way round a route.
 */
const WHAT = new Set(['workspace', 'target', 'settings', 'buffers', 'lock', 'costumes', 'lines', 'team', 'misc', 'levers', 'apply']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Params = { params: Promise<{ projectId: string; rest: string[] }> };

async function pass(request: Request, { params }: Params): Promise<Response> {
  const { projectId, rest } = await params;
  const [what, ...tail] = rest;
  if (!UUID.test(projectId) || what === undefined || !WHAT.has(what) || tail.length > 1) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const path = `/v1/projects/${projectId}/budget-${what}${tail.length === 0 ? '' : `/${encodeURIComponent(tail[0] ?? '')}`}`;
  const hasBody = request.method !== 'GET' && request.method !== 'DELETE';
  const result = await apiFetch<unknown>(session, path, {
    method: request.method,
    ...(hasBody ? { body: await request.text(), headers: { 'content-type': 'application/json' } } : {}),
  });
  return NextResponse.json(result.body, { status: result.status });
}

export const GET = pass;
export const POST = pass;
export const PUT = pass;
export const PATCH = pass;
export const DELETE = pass;
