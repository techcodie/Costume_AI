import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

/** The organisation's members for @mentions: id, display name and role — never an email. */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/org/members');
  return NextResponse.json(result.body, { status: result.status });
}
