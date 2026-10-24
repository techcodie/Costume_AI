import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

/**
 * The content-type vocabulary. PROPOSAL — migration 0074.
 *
 * READ ONLY, and there is no POST here because there is none upstream: a sixth
 * content type arrives by migration, which is the right amount of friction for
 * changing everyone's terms. `0020_element_tags` makes the same argument for
 * element categories and that table carries no write grant either.
 */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/content-types');
  return NextResponse.json(result.body, { status: result.status });
}
