/**
 * THE ONE-TIME YOUTUBE SIGN-IN, the parts that need no browser and no network.
 * youtube-signin.mts wires them to a local listener and the real network.
 *
 * Google's flow for a desktop app, read 19 Dec 2026 at
 * https://developers.google.com/identity/protocols/oauth2/native-app :
 * - an OAuth client of type "Desktop app";
 * - the browser comes back to a loopback address, `http://127.0.0.1:<port>`,
 *   on "a random available port";
 * - PKCE: a code_verifier of 43 to 128 unreserved characters, sent hashed as
 *   code_challenge with method S256; `state` guards against a forged reply;
 * - "refresh tokens are always returned for installed applications".
 *
 * The refresh token is what publish.mts needs as YOUTUBE_REFRESH_TOKEN. It is
 * written to a file outside the repository, readable by its owner only, and
 * printed as its last four characters and nothing more.
 */
import { createHash } from 'node:crypto';

import { PlatformError, expectStatus, jsonOf, stringField, type HttpRequest, type HttpResponse } from './http';
import { YOUTUBE, YOUTUBE_TOKEN_URL } from './youtube';

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const YOUTUBE_UPLOAD_SCOPE = 'https://www.googleapis.com/auth/youtube.upload';

/** base64url without padding, as PKCE spells it. */
export function base64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** S256: the challenge is the verifier's SHA-256, base64url-encoded. */
export function codeChallenge(verifier: string): string {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) throw new Error('a PKCE code_verifier is 43 to 128 unreserved characters');
  return base64url(createHash('sha256').update(verifier).digest());
}

/** A verifier from 32 random bytes: 43 characters, the shortest the rule allows with full entropy. */
export function codeVerifier(random: (n: number) => Uint8Array): string {
  return base64url(random(32));
}

export interface ConsentRequest {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly challenge: string;
  readonly state: string;
}

export function consentUrl(c: ConsentRequest): string {
  const q = new URLSearchParams({
    client_id: c.clientId,
    redirect_uri: c.redirectUri,
    response_type: 'code',
    scope: YOUTUBE_UPLOAD_SCOPE,
    code_challenge: c.challenge,
    code_challenge_method: 'S256',
    state: c.state,
  });
  return `${GOOGLE_AUTH_URL}?${q.toString()}`;
}

/**
 * What the browser brought back to the loopback address: the code, or why
 * there is none — or null for a request that is not this sign-in's reply at
 * all (its `state` is missing or different: a favicon fetch, a stale tab, a
 * forgery). Null is ignored and keeps the listener waiting.
 */
export function callbackResult(requestPath: string, expectedState: string): { readonly code: string } | { readonly error: string } | null {
  const url = new URL(requestPath, 'http://127.0.0.1');
  const q = url.searchParams;
  if (q.get('state') !== expectedState) return null;
  const error = q.get('error');
  if (error !== null) return { error: `Google said: ${error}` };
  const code = q.get('code');
  if (code === null || code === '') return { error: 'the reply carried no code' };
  return { code };
}

export interface CodeExchange {
  readonly code: string;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
  readonly verifier: string;
}

export function codeExchangeRequest(x: CodeExchange): HttpRequest {
  const form = new URLSearchParams({
    code: x.code,
    client_id: x.clientId,
    client_secret: x.clientSecret,
    redirect_uri: x.redirectUri,
    grant_type: 'authorization_code',
    code_verifier: x.verifier,
  });
  return { method: 'POST', url: YOUTUBE_TOKEN_URL, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() };
}

/** The refresh token in Google's reply, or a PlatformError that says what came back instead. */
export function refreshTokenOf(res: HttpResponse, secrets: readonly string[]): string {
  expectStatus(res, [200], YOUTUBE, 'trading the sign-in code', secrets);
  return stringField(jsonOf(res, YOUTUBE, 'trading the sign-in code'), 'refresh_token', YOUTUBE, 'trading the sign-in code');
}

/** One `NAME='value'` line per entry, single-quoted so a shell reads every value literally. */
export function envFileText(values: Readonly<Record<string, string>>): string {
  return Object.entries(values).map(([k, v]) => {
    if (!/^[A-Z][A-Z0-9_]*$/.test(k)) throw new PlatformError(YOUTUBE, 'saving', `not a variable name: ${k}`);
    if (/[\r\n]/.test(v)) throw new PlatformError(YOUTUBE, 'saving', `${k} holds a line break`);
    return `${k}='${v.replace(/'/g, `'\\''`)}'\n`;
  }).join('');
}
