import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * WARDROBE SPEND — what a production actually paid. PROPOSAL, see
 * `docs/wardrobe-spend.md`.
 *
 * A thin proxy, like every other route here: it attaches the session cookie and
 * passes the body through. It does NOT validate, default or reshape anything —
 * the API owns the rules, and a second copy of them here would be free to
 * disagree about what a valid invoice is.
 *
 * In particular it does not supply `kind`. V1 records invoices only, and a
 * value invented at this layer would be a claim the user never made.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/spend`);
  return NextResponse.json(result.body, { status: result.status });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/spend`, {
    method: 'POST',
    body: JSON.stringify(await request.json()),
    headers: { 'content-type': 'application/json' },
  });
  return NextResponse.json(result.body, { status: result.status });
}
