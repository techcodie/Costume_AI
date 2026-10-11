import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * Same proxy-hop timeout the analyse route documents at length — POST here
 * loops LOOK_DRAWS draws per costume through the model, so it is model work
 * held open across this function, not a quick read. See that route for why 60
 * and why no value here rescues a whole-script run.
 */
export const maxDuration = 60;

/** What re-asking these costumes would cost. No API call is made to answer it. */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const costumes = new URL(request.url).searchParams.get('costumes') ?? '';
  const result = await apiFetch<unknown>(
    session,
    `/v1/scripts/${id}/looks?projectId=${session.projectId}`
    + (costumes === '' ? '' : `&costumes=${encodeURIComponent(costumes)}`),
  );
  return NextResponse.json(result.body, { status: result.status });
}

/** Ask. Spends money; the caller has already been shown how much. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const costumes = new URL(request.url).searchParams.get('costumes') ?? '';
  const result = await apiFetch<unknown>(
    session,
    `/v1/scripts/${id}/looks?projectId=${session.projectId}`
    + (costumes === '' ? '' : `&costumes=${encodeURIComponent(costumes)}`),
    { method: 'POST' },
  );
  return NextResponse.json(result.body, { status: result.status });
}
