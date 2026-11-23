/**
 * WHAT THE REQUEST LOG MAY SAY — Update 5, Prompt 19.2 (secrets are never logged).
 *
 * Fastify logs every request's method and URL. One route carries a secret IN
 * its URL: an invitation's token (`GET /v1/invitations/:token` and
 * `POST /v1/invitations/:token/accept`, routes/invitations.ts), which is all
 * anyone needs to read what an invitation is for. Its URL is logged with the
 * token replaced. Everything else is logged exactly as Fastify's own request
 * serializer does (fastify/lib/logger-pino.js, `asReqValue`).
 *
 * Every other secret travels in a body or a header, and neither is logged.
 * test/security-pass.test.ts drives each of them and reads the log.
 */
import type { FastifyRequest } from 'fastify';

const SECRET_IN_PATH = /^(\/v1\/invitations\/)[^/?#]+/;

export function urlForLog(url: string): string {
  return url.replace(SECRET_IN_PATH, '$1[redacted]');
}

/**
 * What a secret looks like in a log line, named. The sweeps read a log for
 * these (test/security-pass.test.ts here; apps/web/tests/global-teardown.ts
 * over a whole e2e run) and report the NAME of what matched, never the value.
 */
export const KEY_SHAPES: readonly (readonly [name: string, shape: RegExp])[] = [
  ['a JWT', /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
  ['a bearer header', /bearer\s+[A-Za-z0-9._-]{16,}/i],
  ['a refresh token (<session>.<secret>)', /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[A-Za-z0-9_-]{32,}/],
  ['an argon2 hash', /\$argon2(id|i|d)\$/],
  ['a secret-named field', /"[A-Za-z_]*(password|secret|token|apikey|api_key|authorization|cookie)[A-Za-z_]*"\s*:\s*"/i],
  ['an invitation token in a URL', /\/v1\/invitations\/(?!\[redacted\])[A-Za-z0-9_%-]{16,}/],
  ['a provider key', /\b(sk-[A-Za-z0-9_-]{16,}|rzp_(live|test)_[A-Za-z0-9]{8,}|AKIA[0-9A-Z]{16})\b/],
  ['a signed storage URL', /X-Amz-Signature=[0-9a-f]{16,}/],
];

export function requestForLog(req: FastifyRequest): {
  method: string; url: string; version: string | undefined; host: string; remoteAddress: string; remotePort: number | undefined;
} {
  const version = req.headers['accept-version'];
  return {
    method: req.method,
    url: urlForLog(req.url),
    version: typeof version === 'string' ? version : undefined,
    host: req.host,
    remoteAddress: req.ip,
    remotePort: req.socket?.remotePort,
  };
}
