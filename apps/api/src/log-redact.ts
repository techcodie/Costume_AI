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
