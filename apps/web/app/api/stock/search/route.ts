import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

/** Search Pexels through the API (the key never reaches the browser). */
export async function GET(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const q = params.get('q') ?? '';
  const page = params.get('page') ?? '1';
  const result = await apiFetch<unknown>(session, `/v1/stock/search?q=${encodeURIComponent(q)}&page=${encodeURIComponent(page)}`);
  return NextResponse.json(result.body, { status: result.status });
}
