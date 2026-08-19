import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../lib/proxy';

/** The tagging vocabulary. Disabled categories are returned too — the UI shows
    them greyed out, and filtering here would be a lie by omission. */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/element-categories');
  return NextResponse.json(result.body, { status: result.status });
}
