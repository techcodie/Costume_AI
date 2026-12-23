/**
 * Forwards GET /api/human-assistant to /v1/human-assistant: the human assistant's settings (her name, her lines, how
 * she sounds, what she may do; 0243), which the chat corner reads for everybody, signed in or not. No session is
 * needed and none is sent, like the assistant's own config (app/api/assistant/[[...rest]]/route.ts).
 */
import { NextResponse } from 'next/server';

import { API_BASE } from '../../../lib/api';
import { forwardedHeaders } from '../../../lib/session-cookies';

export async function GET(request: Request): Promise<Response> {
  const upstream = await fetch(`${API_BASE}/v1/human-assistant`, { headers: forwardedHeaders(request), cache: 'no-store' }).catch(() => null);
  if (upstream === null) return NextResponse.json({ error: 'The assistant could not be reached. Try again.' }, { status: 503 });
  const answer: unknown = await upstream.json().catch(() => ({ error: 'The assistant answered with something that could not be read.' }));
  return NextResponse.json(answer, { status: upstream.status, headers: { 'cache-control': 'no-store' } });
}
