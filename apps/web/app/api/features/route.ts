/** The seven feature switches' states (Update 5, Prompt 16e). Public: the sign-up page reads them before anyone has a session. */
import { NextResponse } from 'next/server';

import { API_BASE } from '../../../lib/api';

export async function GET(): Promise<Response> {
  const r = await fetch(`${API_BASE}/v1/features`, { cache: 'no-store' }).catch(() => null);
  if (r === null) return NextResponse.json({ error: 'The switches could not be read.' }, { status: 502 });
  return NextResponse.json(await r.json().catch(() => ({ error: 'The switches could not be read.' })), { status: r.status });
}
