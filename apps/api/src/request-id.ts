/**
 * ONE ID PER REQUEST, ACROSS THE WEB AND THE API — Update 5, Prompt 19.3.
 *
 * The web app gives every request an id (apps/web/middleware.ts) and sends it
 * on in `x-request-id` with each call it makes here (apps/web/lib/proxy.ts).
 * The API logs under that id (`reqId`, Fastify's label) and answers with it,
 * so one id finds a request in both tiers' logs.
 *
 * An id is taken only as letters, digits and hyphens, 8 to 64 of them — a
 * uuid, or nginx's `$request_id`. Anything else, or nothing, gets a fresh one,
 * so a caller cannot write into the log through this header. The web applies
 * the same rule (apps/web/lib/request-id.ts).
 */
import { randomUUID } from 'node:crypto';

export const REQUEST_ID_HEADER = 'x-request-id';

const USABLE = /^[A-Za-z0-9-]{8,64}$/;

export function requestIdFor(header: string | string[] | undefined): string {
  return typeof header === 'string' && USABLE.test(header) ? header : randomUUID();
}
