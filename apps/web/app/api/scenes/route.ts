import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

export async function GET(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const incoming = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const key of ['limit', 'cursor']) {
    const value = incoming.get(key);
    if (value !== null) query.set(key, value);
  }
  const result = await apiFetch<unknown>(
    session,
    `/v1/projects/${session.projectId}/scenes?${query.toString()}`,
  );
  return NextResponse.json(result.body, { status: result.status });
}
