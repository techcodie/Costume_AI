import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * THE TIMEOUT THAT BITES IS ON THIS HOP, NOT ON THE API HOST.
 *
 * The browser calls this route; this route holds the connection open for the
 * whole upstream call. So it is a serverless function on the WEB host that
 * decides how long an analysis may take, and giving the API host a generous
 * limit does nothing on its own — the proxy in front of it gives up first.
 * Platform defaults here are on the order of ten seconds, which a model call
 * clears only sometimes.
 *
 * 60 is deliberate rather than maximal: it is within the cap of the most
 * restrictive tier these hosts offer, so raising it does not quietly require a
 * paid plan to deploy at all. It buys the case docs/deploy-plan.md §1.8 says
 * has to work live — single-scene Re-analyze, which is seconds.
 *
 * IT DOES NOT MAKE A WHOLE-SCRIPT RUN SURVIVE, and no value here would.
 * `scope=all` on a feature-length script runs for minutes. When this hop gives
 * up, the run does NOT stop — it continues on the API host and completes; the
 * browser simply loses the response and shows an error. Pre-analyse out of
 * band rather than relying on this number.
 */
export const maxDuration = 60;

/**
 * What a run would cost, and over how many scenes — BEFORE it runs.
 *
 * `scope=missing` is the ungenerated and invalidated scenes; `scope=all` is
 * every scene in the current breakdown. Both counts come back either way so
 * the UI can offer the choice without a second round trip.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const q = new URL(request.url).searchParams;
  const scope = q.get('scope') ?? 'missing';
  const scene = q.get('scene') ?? '';
  const limit = q.get('limit') ?? '';
  const result = await apiFetch<unknown>(
    session,
    `/v1/scripts/${id}/analyse/estimate?projectId=${session.projectId}&scope=${encodeURIComponent(scope)}`
    + (scene === '' ? '' : `&scene=${encodeURIComponent(scene)}`)
    + (limit === '' ? '' : `&limit=${encodeURIComponent(limit)}`),
  );
  return NextResponse.json(result.body, { status: result.status });
}

/** Run it. Spends money; the caller has already been shown how much. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const q = new URL(request.url).searchParams;
  const scope = q.get('scope') ?? 'missing';
  const scene = q.get('scene') ?? '';
  const limit = q.get('limit') ?? '';
  const result = await apiFetch<unknown>(
    session,
    `/v1/scripts/${id}/analyse?projectId=${session.projectId}&scope=${encodeURIComponent(scope)}`
    + (scene === '' ? '' : `&scene=${encodeURIComponent(scene)}`)
    + (limit === '' ? '' : `&limit=${encodeURIComponent(limit)}`),
    { method: 'POST' },
  );
  return NextResponse.json(result.body, { status: result.status });
}
