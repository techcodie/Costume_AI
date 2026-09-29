import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * The estimate against what was invoiced. PROPOSAL, see
 * `docs/wardrobe-spend.md`.
 *
 * Reads `wardrobe_spend` and the rate card. It never touches `usage_events`,
 * which is USD and org-wide — the two kinds of money do not meet, and they do
 * not meet at this layer either.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/variance`);
  return NextResponse.json(result.body, { status: result.status });
}
