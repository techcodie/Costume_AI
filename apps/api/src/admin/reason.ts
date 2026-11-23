/**
 * THE PLATFORM CONSOLE'S RULES — Update 5, Prompt 16 (D58).
 *
 *   - Every /v1/admin route answers 403 to anyone who is not a platform
 *     administrator, before it reads a body (app.ts's hook, CONSOLE_REFUSED).
 *   - Every platform action carries a reason of three characters or more,
 *     kept in `admin_audit` with what the target was before and after. The
 *     friendly 400 is here; 0133's `admin_audit_reason_given` is the floor.
 *   - There is no "sign in as this user" (D58), and none is ever added here.
 */
import type { FastifyRequest } from 'fastify';

import type { DeferredReply } from '../app.js';
import type { OrgTx } from '../org-context.js';

export const CONSOLE_REFUSED = 'The platform console is for the platform’s administrators.';
export const REASON_REQUIRED = 'Give a reason — it is kept in the audit log.';
export const REASON_MAX = 1000;

/**
 * The reason, trimmed, from the body's `reason` or — for a DELETE, whose
 * body the web's proxy does not carry — the query's. Null when it is
 * missing, shorter than three characters after trimming, or too long.
 */
export function readReason(request: FastifyRequest): string | null {
  const body = request.body;
  const fromBody = typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>)['reason'] : undefined;
  const fromQuery = (request.query as Record<string, unknown> | undefined)?.['reason'];
  const raw = typeof fromBody === 'string' ? fromBody : typeof fromQuery === 'string' ? fromQuery : null;
  if (raw === null) return null;
  const reason = raw.trim();
  return reason.length >= 3 && reason.length <= REASON_MAX ? reason : null;
}

/** The body without its `reason`, for a route that checks the rest field by field. */
export function withoutReason(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return {};
  const { reason: _reason, ...rest } = body as Record<string, unknown>;
  return rest;
}

/**
 * Run a SECURITY DEFINER call in a savepoint, its refusals mapped to statuses:
 * 42501 → 403, P0002 → 404, 22023 and 23514 → 400 with the database's own
 * sentence. Anything else is a fault and is thrown.
 */
export async function viaAdmin<T>(tx: OrgTx, reply: DeferredReply, run: (sp: OrgTx) => Promise<T>): Promise<T | DeferredReply> {
  try {
    return await tx.savepoint((sp) => run(sp as unknown as OrgTx)) as T;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    const status = e.code === '42501' ? 403 : e.code === 'P0002' ? 404 : e.code === '23514' || e.code === '22023' ? 400 : 0;
    if (status === 0) throw error;
    return reply.code(status).send({ error: e.message ?? 'refused' });
  }
}

/** Is this the console (`/v1/admin` and everything under it)? */
export function isConsolePath(path: string): boolean {
  return path === '/v1/admin' || path.startsWith('/v1/admin/');
}
