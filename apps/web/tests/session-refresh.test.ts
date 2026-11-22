/**
 * THE SESSION REFRESH ENDS A SESSION ONLY WHEN THE TOKEN IS NO GOOD — Update 5,
 * Prompt 19.
 *
 * middleware.ts trades the refresh cookie for a token at /v1/auth/refresh
 * through lib/session-refresh.ts, and clears the cookie when the answer is
 * `refused`. It used to treat ANY failed answer as refused, so a 429 or a 5xx
 * signed the visitor out of a 30-day session. And since the refresh carried
 * no forwarded address, every visitor shared the web server's place in the
 * API's per-source backoff: a few expired sessions could have signed
 * everybody out.
 *
 * This calls the function the middleware calls, with the API's answer
 * stubbed. Each case first checks the refresh was asked at all, so a version
 * that skipped it could not pass the "kept" cases.
 */
import { expect, test } from '@playwright/test';

import { refreshSession, type Refreshed } from '../lib/session-refresh';

interface Asked { url: string; headers: Record<string, string> }

async function refreshAnswered(status: number, body: unknown = {}): Promise<{ outcome: Refreshed; asked: Asked[] }> {
  const asked: Asked[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    asked.push({ url: String(input), headers: Object.fromEntries(new Headers(init?.headers).entries()) });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  try {
    const outcome = await refreshSession({
      apiBase: 'http://api.internal',
      token: undefined,
      refresh: 'sid.secret',
      headers: new Headers({ 'x-forwarded-for': '203.0.113.7', 'x-forwarded-proto': 'https', cookie: 'costume_refresh=sid.secret' }),
      requestId: 'req-test',
    });
    return { outcome, asked };
  } finally {
    globalThis.fetch = real;
  }
}

test('a 401 is a refusal: the middleware clears the refresh cookie', async () => {
  const { outcome, asked } = await refreshAnswered(401, { error: 'unauthenticated' });
  expect(asked.map((a) => a.url)).toEqual(['http://api.internal/v1/auth/refresh']);
  expect(outcome).toEqual({ kind: 'refused' });
});

for (const status of [429, 500, 502, 503]) {
  test(`a ${status} is not a refusal: the cookie stays for the next request`, async () => {
    const { outcome, asked } = await refreshAnswered(status, { error: 'not now' });
    expect(asked, 'the refresh was never asked, so this case checked nothing').toHaveLength(1);
    expect(outcome).toBeNull();
  });
}

test('a renewed token comes back with its lifetime', async () => {
  const { outcome, asked } = await refreshAnswered(200, { token: 'header.payload.signature', expiresInSeconds: 3600 });
  expect(asked).toHaveLength(1);
  expect(outcome).toEqual({ kind: 'token', token: 'header.payload.signature', maxAge: 3600 });
});

test('the visitor’s forwarded address and the request id travel with the refresh', async () => {
  const { asked } = await refreshAnswered(401);
  expect(asked).toHaveLength(1);
  expect(asked[0]?.headers['x-forwarded-for']).toBe('203.0.113.7');
  expect(asked[0]?.headers['x-forwarded-proto']).toBe('https');
  expect(asked[0]?.headers['x-request-id']).toBe('req-test');
  // The cookie header is the visitor's, not the API's business: only the token travels, in the body.
  expect(asked[0]?.headers['cookie']).toBeUndefined();
});

test('with a token already there, nothing is asked', async () => {
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => { calls += 1; return new Response('{}'); }) as typeof fetch;
  try {
    const outcome = await refreshSession({ apiBase: 'http://api.internal', token: 'already', refresh: 'sid.secret', headers: new Headers(), requestId: 'r' });
    expect(outcome).toBeNull();
    expect(calls).toBe(0);
  } finally {
    globalThis.fetch = real;
  }
});
