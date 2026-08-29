import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/measurement-categories');
  return NextResponse.json(result.body, { status: result.status });
}

export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const body = await request.json();
  const result = await apiFetch<unknown>(session, '/v1/measurement-categories', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return NextResponse.json(result.body, { status: result.status });
}
