import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

/** The teacher's Payments tab: a house's standing invoices. A thin proxy. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, `/v1/production-houses/${encodeURIComponent(id)}/payments`);
  return NextResponse.json(result.body, { status: result.status });
}
