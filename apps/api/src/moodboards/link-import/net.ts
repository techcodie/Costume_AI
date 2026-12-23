/**
 * ONE GUARDED GET — the only way the link importer reaches the network.
 *
 * Written once, with the allowed hosts and the caps as parameters, so a second
 * importer (stock photos) reuses it with its own host instead of copying it.
 *
 * What it will not do, whatever the caller asks:
 *   - anything but https on port 443 to a host in `allowedHosts`;
 *   - follow a redirect (it returns the Location; the caller checks every hop);
 *   - connect to an address that is not public (see addresses.ts — checked
 *     before opening AND inside the `lookup` Node connects through);
 *   - send or keep cookies, or pretend to be a browser;
 *   - use a proxy from the environment: `agent: false` gives a fresh agent
 *     with no `proxyEnv`, so HTTP(S)_PROXY / NODE_USE_ENV_PROXY are ignored;
 *   - read past its byte cap.
 *
 * `node:https`, not global `fetch`: fetch has no `lookup` option, so the
 * address check could not be the address used.
 *
 * ── THE TEST ORIGIN ──
 *
 * With `testOrigin` set (MOODBOARD_FETCH_TEST_ORIGIN, refused in production),
 * a request for an allowed host goes to that origin over plain http with the
 * original path and an `X-Original-Host` header, and the private-address
 * refusal is skipped for that origin only. Every other rule still applies.
 */
import http from 'node:http';
import https from 'node:https';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import type { Readable } from 'node:stream';

import {
  BlockedAddressError, defaultDnsLookup, guardedLookup, type DnsLookupAll,
} from './addresses.js';

export const USER_AGENT = 'CostumeAI-LinkImport/1.0';

export interface FetchPolicy {
  allowedHosts: ReadonlySet<string>;
  maxBytes: number;
  /** What passing the cap means: a page is read up to it, an image is refused. */
  overCap: 'truncate' | 'fail';
  connectTimeoutMs: number;
  requestTimeoutMs: number;
  /** Extra request headers (an API key for stock search). Never logged. */
  headers?: Record<string, string>;
}

export interface NetDeps {
  dnsLookup: DnsLookupAll;
  /** Opens the real connection. Never reached when the address check refuses. */
  open: (options: https.RequestOptions) => http.ClientRequest;
  testOrigin: URL | null;
}

export const defaultNetDeps = (testOrigin: URL | null): NetDeps => ({
  dnsLookup: defaultDnsLookup,
  open: (options) => https.request(options),
  testOrigin,
});

export type FetchResult =
  /** `contentType` (0248): the response's Content-Type header, when it sent one; a pasted link is read only when it is a page. */
  | { kind: 'response'; status: number; location: string | null; body: Buffer; truncated: boolean; contentType?: string }
  | { kind: 'disallowed' }
  | { kind: 'blocked_address' }
  | { kind: 'too_large' }
  | { kind: 'timeout' }
  | { kind: 'network_error' };

function preflight(dnsLookup: DnsLookupAll, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    guardedLookup(dnsLookup)(host, { all: true }, (error) => resolve(error === null));
  });
}

function decoded(res: http.IncomingMessage): Readable {
  const encoding = String(res.headers['content-encoding'] ?? '').toLowerCase();
  if (encoding === 'gzip') return res.pipe(createGunzip());
  if (encoding === 'br') return res.pipe(createBrotliDecompress());
  if (encoding === 'deflate') return res.pipe(createInflate());
  return res;
}

export async function guardedGet(target: URL, policy: FetchPolicy, deps: NetDeps): Promise<FetchResult> {
  const host = target.hostname.toLowerCase();
  if (target.protocol !== 'https:' || target.port !== '' || target.username !== '' || target.password !== ''
    || !policy.allowedHosts.has(host)) {
    return { kind: 'disallowed' };
  }
  const path = `${target.pathname}${target.search}`;
  const headers: Record<string, string> = {
    'user-agent': USER_AGENT, accept: '*/*', 'accept-encoding': 'gzip, br, deflate', ...policy.headers,
  };

  let req: http.ClientRequest;
  if (deps.testOrigin !== null) {
    req = http.request({
      host: deps.testOrigin.hostname, port: deps.testOrigin.port, path, method: 'GET', agent: false,
      headers: { ...headers, 'x-original-host': host },
    });
  } else {
    // Refused here, before anything is opened. The same check runs again
    // inside `lookup` below, which is the one Node actually connects through.
    if (!(await preflight(deps.dnsLookup, host))) return { kind: 'blocked_address' };
    req = deps.open({
      host, servername: host, port: 443, path, method: 'GET', agent: false, headers,
      lookup: guardedLookup(deps.dnsLookup) as unknown as https.RequestOptions['lookup'],
    });
  }

  return new Promise<FetchResult>((resolve) => {
    let settled = false;
    const done = (result: FetchResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(overall);
      clearTimeout(connect);
      resolve(result);
    };
    const overall = setTimeout(() => { done({ kind: 'timeout' }); req.destroy(); }, policy.requestTimeoutMs);
    const connect = setTimeout(() => { done({ kind: 'timeout' }); req.destroy(); }, policy.connectTimeoutMs);
    req.on('socket', (socket) => {
      if (!socket.connecting) clearTimeout(connect);
      socket.once('connect', () => clearTimeout(connect));
    });
    req.on('error', (error) => {
      const blocked = error instanceof BlockedAddressError
        || (error as { cause?: unknown }).cause instanceof BlockedAddressError;
      done(blocked ? { kind: 'blocked_address' } : { kind: 'network_error' });
    });
    req.on('response', (res) => {
      const status = res.statusCode ?? 0;
      const location = typeof res.headers.location === 'string' ? res.headers.location : null;
      const type = typeof res.headers['content-type'] === 'string' ? { contentType: res.headers['content-type'] } : {};
      if (status >= 300 && status < 400) {
        res.destroy();
        done({ kind: 'response', status, location, body: Buffer.alloc(0), truncated: false });
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      const stream = decoded(res);
      stream.on('data', (chunk: Buffer) => {
        if (settled) return;
        const room = policy.maxBytes - size;
        if (chunk.length > room) {
          if (policy.overCap === 'fail') {
            done({ kind: 'too_large' });
          } else {
            chunks.push(chunk.subarray(0, room));
            done({ kind: 'response', status, location, body: Buffer.concat(chunks), truncated: true, ...type });
          }
          res.destroy();
          req.destroy();
          return;
        }
        size += chunk.length;
        chunks.push(chunk);
      });
      stream.on('end', () => done({ kind: 'response', status, location, body: Buffer.concat(chunks), truncated: false, ...type }));
      stream.on('error', () => done({ kind: 'network_error' }));
      res.on('error', () => done({ kind: 'network_error' }));
    });
    req.end();
  });
}
