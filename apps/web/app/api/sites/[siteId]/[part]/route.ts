/**
 * Forwards /api/sites/<siteId>/settings and …/messages to /v1/sites/… — a website's own assistant (0242,
 * lib/assistant-contract.ts). This is the address the world uses: the /embed window calls it, a website's page may
 * call it from the browser, and a website's server calls it with its secret key. The API itself is not public.
 *
 * A pass-through that decides nothing: the API owns who is answered. So what it reads to decide goes along as it
 * came — Origin, Referer and Sec-Fetch-Site (which browser asked, and whether it was this app's own window), the
 * Authorization header (a server's key), and the forwarded-for headers (which visitor) — and what it answers comes
 * back with the headers a browser reads for CORS. No session is sent: these routes are for anybody.
 */
import { NextResponse } from 'next/server';

import { API_BASE } from '../../../../../lib/api';
import { forwardedHeaders } from '../../../../../lib/session-cookies';

type Context = { params: Promise<{ siteId: string; part: string }> };

// 0245: `pdf`, a reply's answer as a PDF, passed as its bytes. 0247: `rules`, "How this chat works".
// 0248: `demo`, the website's demo page and its requests.
const PARTS = new Set(['settings', 'messages', 'pdf', 'rules', 'demo']);
/** What the API reads to decide who is asking; `x-assistant-visitor` is the visitor whose chat a question is saved in (0244). */
const ASKER = ['origin', 'referer', 'sec-fetch-site', 'authorization', 'x-assistant-visitor'] as const;
/** What a browser reads from the answer, and what a busy answer says. */
const ANSWER = [
  'access-control-allow-origin', 'access-control-allow-methods', 'access-control-allow-headers', 'access-control-max-age',
  'vary', 'retry-after', 'cache-control', 'content-disposition',
] as const;

async function pass(request: Request, method: 'GET' | 'POST' | 'OPTIONS', context: Context): Promise<Response> {
  const { siteId, part } = await context.params;
  if (!PARTS.has(part)) return NextResponse.json({ error: 'There is no such address.' }, { status: 404 });
  const headers: Record<string, string> = forwardedHeaders(request);
  // Only a question has a body; a read or a preflight that says it carries JSON would be asked to parse nothing.
  if (method !== 'POST') delete headers['content-type'];
  for (const h of ASKER) {
    const v = request.headers.get(h);
    if (v !== null) headers[h] = v;
  }
  if (method === 'OPTIONS') {
    // A preflight's own headers, for the API to answer it as a browser would be answered.
    for (const h of ['access-control-request-method', 'access-control-request-headers']) {
      const v = request.headers.get(h);
      if (v !== null) headers[h] = v;
    }
  }
  let body: string | undefined;
  if (method === 'POST') {
    const text = await request.text();
    body = text === '' ? '{}' : text;
  }
  const query = method === 'GET' ? new URL(request.url).search : '';
  const upstream = await fetch(`${API_BASE}/v1/sites/${encodeURIComponent(siteId)}/${part}${query}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body }),
    cache: 'no-store',
  }).catch(() => null);
  if (upstream === null) return NextResponse.json({ error: 'The assistant could not be reached. Try again.' }, { status: 503 });
  const out = new Headers();
  for (const h of ANSWER) {
    const v = upstream.headers.get(h);
    if (v !== null) out.set(h, v);
  }
  // A 204 (a preflight) carries no body; writing `null` into one is a protocol violation.
  if (upstream.status === 204 || method === 'OPTIONS') return new Response(null, { status: upstream.status, headers: out });
  if ((upstream.headers.get('content-type') ?? '').startsWith('application/pdf')) {
    out.set('content-type', 'application/pdf');
    return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers: out });
  }
  const text = await upstream.text();
  let answer: unknown;
  try {
    answer = text === '' ? null : JSON.parse(text);
  } catch {
    answer = { error: 'The assistant answered with something that could not be read. Try again.' };
  }
  return NextResponse.json(answer, { status: upstream.status, headers: out });
}

export const GET = (request: Request, context: Context): Promise<Response> => pass(request, 'GET', context);
export const POST = (request: Request, context: Context): Promise<Response> => pass(request, 'POST', context);
export const OPTIONS = (request: Request, context: Context): Promise<Response> => pass(request, 'OPTIONS', context);
