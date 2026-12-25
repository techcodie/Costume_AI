/**
 * Forwards /api/assistant-chats/… to /v1/chats/… — saved chats, a visitor's files and the chat's look (0244,
 * lib/assistant-chats-contract.ts). For anybody, as the assistant's own routes are: the API decides whose chats are
 * whose.
 *
 * What it reads to decide goes along as it came: the visitor's random id (`x-assistant-visitor`), and Origin,
 * Referer and Sec-Fetch-Site, which say that the /embed window of a website is this app's own window. For this
 * app's own corner (`home`) only, a signed-in member's session goes too, so their chats follow them; a website's
 * window never sends one. "Get the text" comes back as the download the API made of it.
 */
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

import { API_BASE, SESSION_COOKIE } from '../../../../lib/api';
import { forwardedHeaders } from '../../../../lib/session-cookies';

type Context = { params: Promise<{ rest: string[] }> };
type Method = 'GET' | 'POST' | 'DELETE';

const ASKER = ['origin', 'referer', 'sec-fetch-site', 'x-assistant-visitor'] as const;
const DOWNLOAD = ['content-type', 'content-disposition'] as const;

async function pass(request: Request, method: Method, context: Context): Promise<Response> {
  const { rest } = await context.params;
  const tail = rest.map((part) => encodeURIComponent(part)).join('/');
  const headers: Record<string, string> = forwardedHeaders(request);
  if (method !== 'POST') delete headers['content-type'];
  for (const h of ASKER) {
    const v = request.headers.get(h);
    if (v !== null) headers[h] = v;
  }
  if (rest[0] === 'home') {
    const token = (await cookies()).get(SESSION_COOKIE.token)?.value;
    if (token !== undefined && token !== '') headers['authorization'] = `Bearer ${token}`;
  }
  let body: string | undefined;
  if (method === 'POST') {
    const text = await request.text();
    body = text === '' ? '{}' : text;
  }
  const upstream = await fetch(`${API_BASE}/v1/chats/${tail}${new URL(request.url).search}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body }),
    cache: 'no-store',
  }).catch(() => null);
  if (upstream === null) return NextResponse.json({ error: 'The chat could not be reached. Try again.' }, { status: 503 });
  if (upstream.status === 204) return new Response(null, { status: 204 });
  const type = upstream.headers.get('content-type') ?? '';
  if (upstream.ok && type.startsWith('text/plain')) {
    const out = new Headers();
    for (const h of DOWNLOAD) {
      const v = upstream.headers.get(h);
      if (v !== null) out.set(h, v);
    }
    return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers: out });
  }
  const text = await upstream.text();
  let answer: unknown;
  try {
    answer = text === '' ? null : JSON.parse(text);
  } catch {
    answer = { error: 'The chat answered with something that could not be read. Try again.' };
  }
  return NextResponse.json(answer, { status: upstream.status });
}

export const GET = (request: Request, context: Context): Promise<Response> => pass(request, 'GET', context);
export const POST = (request: Request, context: Context): Promise<Response> => pass(request, 'POST', context);
export const DELETE = (request: Request, context: Context): Promise<Response> => pass(request, 'DELETE', context);
