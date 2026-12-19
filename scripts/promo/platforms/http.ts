/**
 * THE ONE DOOR EVERY POSTING CALL GOES THROUGH.
 *
 * Each platform module takes a `Transport` rather than calling `fetch` itself,
 * so a unit test can hand it a scripted fake and check the order of the
 * requests, their headers and their bodies without touching a network or an
 * account. publish.mts passes `fetchTransport`, and only with `--post`.
 *
 * Secrets travel in headers, never in a URL, so a URL can be printed. Anything
 * a platform sends back is scrubbed of every secret before it reaches an error
 * message, in case a platform ever echoes one.
 */
import { redact } from '../guards';

export type Method = 'GET' | 'POST' | 'PUT';

export interface HttpRequest {
  readonly method: Method;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string | Uint8Array;
  /**
   * Follow a redirect. Only for a request with no secret ANYWHERE in it — not a
   * header, not the body, not the URL. One request sets it: the download of the
   * public copy Instagram will fetch (publish.mts).
   */
  readonly followRedirects?: true;
}

export interface HttpResponse {
  readonly status: number;
  /** Header names in lower case. */
  readonly headers: Readonly<Record<string, string>>;
  readonly body: Uint8Array;
}

export type Transport = (req: HttpRequest) => Promise<HttpResponse>;
export type Sleep = (ms: number) => Promise<void>;

export const realSleep: Sleep = (ms) => new Promise((r) => { setTimeout(r, Math.max(0, ms)); });

/**
 * The real network. A body is copied into a fresh buffer because fetch accepts
 * only one backed by a plain ArrayBuffer.
 *
 * NO REDIRECT IS FOLLOWED unless the request opts in. A redirect re-sends the
 * request wherever it points, and a secret is not only an Authorization header:
 * Google's token calls carry the client secret and the refresh token (or the
 * sign-in code and its verifier) in a form body, and a pre-signed upload address
 * carries its signature in the URL. The Fetch rules drop only an Authorization
 * header on a cross-origin redirect, so keying this on that header left exactly
 * those open. A redirect here comes back as its own 3xx and fails loudly.
 */
export const fetchTransport: Transport = async (req) => {
  const body = req.body === undefined ? undefined : typeof req.body === 'string' ? req.body : new Uint8Array(req.body);
  const res = await fetch(req.url, { method: req.method, headers: req.headers, body, redirect: req.followRedirects === true ? 'follow' : 'manual' });
  const headers: Record<string, string> = {};
  res.headers.forEach((value, name) => { headers[name.toLowerCase()] = value; });
  return { status: res.status, headers, body: new Uint8Array(await res.arrayBuffer()) };
};

export function textOf(res: HttpResponse): string {
  return new TextDecoder().decode(res.body);
}

export function headerOf(res: HttpResponse, name: string): string | null {
  return res.headers[name.toLowerCase()] ?? null;
}

/**
 * Every secret in `text` shortened to its last four characters — as written,
 * and as a form body, a URL or JSON would spell it. A refresh token holds "/"
 * and a form body sends it as "%2F", so scrubbing only the raw spelling would
 * print the token in the one request that carries it.
 */
export function scrub(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const s of secrets) {
    if (s.length === 0) continue;
    const spellings = new Set([s, encodeURIComponent(s), new URLSearchParams({ s }).toString().slice(2), JSON.stringify(s).slice(1, -1)]);
    for (const spelled of spellings) out = out.split(spelled).join(redact(s));
  }
  return out;
}

/** A platform said no, or said something this code cannot read. Carries the step, so the report says how far it got. */
export class PlatformError extends Error {
  constructor(
    readonly platform: string,
    readonly step: string,
    message: string,
  ) {
    super(`${platform}, ${step}: ${message}`);
    this.name = 'PlatformError';
  }
}

/** Throws unless the status is one the step expects; the platform's own words go into the message, scrubbed and shortened. */
export function expectStatus(
  res: HttpResponse, ok: readonly number[], platform: string, step: string, secrets: readonly string[],
): void {
  if (ok.includes(res.status)) return;
  const said = scrub(textOf(res), secrets).replace(/\s+/g, ' ').trim().slice(0, 400);
  throw new PlatformError(platform, step, `HTTP ${res.status}${said === '' ? '' : ` — ${said}`}`);
}

/** The response body as a JSON object, or a PlatformError saying it was not one. */
export function jsonOf(res: HttpResponse, platform: string, step: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(textOf(res));
  } catch {
    throw new PlatformError(platform, step, 'the reply was not JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new PlatformError(platform, step, 'the reply was not a JSON object');
  }
  return parsed as Record<string, unknown>;
}

/**
 * The `id` in a reply, or null when there is none to read. For the step AFTER
 * which a post exists: there, an unreadable reply means "posted, id unknown",
 * never "failed" — a failure would invite a re-run that posts it twice.
 */
export function idOf(res: HttpResponse): string | null {
  try {
    const v = JSON.parse(textOf(res)) as unknown;
    if (typeof v !== 'object' || v === null) return null;
    const id = (v as Record<string, unknown>)['id'];
    return typeof id === 'string' && id !== '' ? id : null;
  } catch {
    return null;
  }
}

/** A non-empty string field, or a PlatformError naming the missing field. */
export function stringField(obj: Record<string, unknown>, key: string, platform: string, step: string): string {
  const v = obj[key];
  if (typeof v !== 'string' || v === '') throw new PlatformError(platform, step, `the reply has no "${key}"`);
  return v;
}

export function objectField(obj: Record<string, unknown>, key: string, platform: string, step: string): Record<string, unknown> {
  const v = obj[key];
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new PlatformError(platform, step, `the reply has no "${key}" object`);
  return v as Record<string, unknown>;
}

/**
 * A request as a person reads it in a dry run: secrets shortened, a video body
 * described rather than dumped. This is what publish.mts prints instead of
 * sending.
 */
export function describeRequest(req: HttpRequest, secrets: readonly string[]): string {
  const headers = Object.entries(req.headers).map(([k, v]) => `    ${k}: ${scrub(v, secrets)}`);
  const body = req.body === undefined
    ? []
    : typeof req.body === 'string'
      ? [`    ${scrub(req.body, secrets)}`]
      : [`    <${req.body.byteLength} bytes of video>`];
  return [`  ${req.method} ${scrub(req.url, secrets)}`, ...headers, ...body].join('\n');
}
