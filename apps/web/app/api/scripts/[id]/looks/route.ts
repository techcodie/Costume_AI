import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../lib/proxy';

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
    `/v1/scripts/${id}/looks${costumes === '' ? '' : `?costumes=${encodeURIComponent(costumes)}`}`,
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
    `/v1/scripts/${id}/looks${costumes === '' ? '' : `?costumes=${encodeURIComponent(costumes)}`}`,
    { method: 'POST' },
  );
  return NextResponse.json(result.body, { status: result.status });
}
