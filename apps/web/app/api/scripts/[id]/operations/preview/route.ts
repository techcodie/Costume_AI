import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/**
 * The number an added scene would get — 47A — before committing to it.
 *
 * Answered by the API simulating the add, so the preview and the real thing
 * come from one implementation of the numbering rule.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const after = new URL(request.url).searchParams.get('afterSceneId') ?? '';
  const result = await apiFetch<unknown>(
    session,
    `/v1/scripts/${id}/operations/preview?projectId=${session.projectId}`
    + `&afterSceneId=${encodeURIComponent(after)}`,
  );
  return NextResponse.json(result.body, { status: result.status });
}
