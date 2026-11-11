import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/** One of the person's boards: its pins, paged with Pinterest's bookmark. */
export async function GET(request: Request, context: { params: Promise<{ boardId: string }> }): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { boardId } = await context.params;
  const bookmark = new URL(request.url).searchParams.get('bookmark');
  const result = await apiFetch<unknown>(
    session, `/v1/pinterest/boards/${encodeURIComponent(boardId)}/pins${bookmark === null ? '' : `?bookmark=${encodeURIComponent(bookmark)}`}`,
  );
  return NextResponse.json(result.body, { status: result.status });
}
