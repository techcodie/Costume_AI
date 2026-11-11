import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

/** The signed-in person's own boards, paged with Pinterest's bookmark. */
export async function GET(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const bookmark = new URL(request.url).searchParams.get('bookmark');
  const result = await apiFetch<unknown>(session, `/v1/pinterest/boards${bookmark === null ? '' : `?bookmark=${encodeURIComponent(bookmark)}`}`);
  return NextResponse.json(result.body, { status: result.status });
}
