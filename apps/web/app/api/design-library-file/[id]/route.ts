/**
 * A free design's file from the Design Studio library, passed through as an
 * ATTACHMENT with nosniff — the card's Download. The API counts the download
 * and refuses a paid or unpublished design with its sentence, which is passed
 * on as it came.
 */
import { NextResponse } from 'next/server';

import { API_BASE } from '../../../../lib/api';
import { readSession } from '../../../../lib/proxy';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const upstream = await fetch(`${API_BASE}/v1/design-library/${encodeURIComponent(id)}/file`, {
    headers: { authorization: `Bearer ${session.token}`, 'x-org-id': session.orgId },
    cache: 'no-store',
  }).catch(() => null);
  if (upstream === null) return NextResponse.json({ error: 'The design could not be read.' }, { status: 502 });
  if (!upstream.ok) return NextResponse.json(await upstream.json().catch(() => ({ error: 'The design could not be read.' })), { status: upstream.status });
  return new Response(await upstream.arrayBuffer(), {
    status: 200,
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      'content-security-policy': "default-src 'none'; sandbox",
      'content-disposition': upstream.headers.get('content-disposition') ?? 'attachment',
      'x-content-type-options': 'nosniff',
    },
  });
}
