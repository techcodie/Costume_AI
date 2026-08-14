import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

/**
 * Create the script. The Idempotency-Key comes FROM THE CLIENT and is passed
 * through unchanged — minting one here would defeat it, because a retry would
 * arrive with a fresh key and produce a second breakdown.
 */
export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });

  const key = request.headers.get('idempotency-key');
  if (key === null || key === '') {
    return NextResponse.json({ error: 'Idempotency-Key header is required' }, { status: 400 });
  }
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/projects/${session.projectId}/scripts`,
    { method: 'POST', body: JSON.stringify(body), headers: { 'idempotency-key': key } },
  );
  return NextResponse.json(result.body, { status: result.status });
}
