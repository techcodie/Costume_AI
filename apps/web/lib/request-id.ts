/**
 * ONE ID PER REQUEST, ACROSS THE WEB AND THE API — Update 5, Prompt 19.3.
 *
 * middleware.ts gives every request an id: the one nginx (or another proxy in
 * front) sent in `x-request-id` when it is usable, a fresh uuid otherwise. It
 * rides on the request, so route handlers and pages read it, and on the
 * response, so a person can quote it. `apiFetch` (lib/proxy.ts) sends it to
 * the API, which logs under it — one id finds a request in both tiers' logs.
 *
 * The same rule as apps/api/src/request-id.ts: letters, digits and hyphens,
 * 8 to 64 of them, so nothing can be written into a log through the header.
 * Edge-safe: middleware runs it.
 */

export const REQUEST_ID_HEADER = 'x-request-id';

const USABLE = /^[A-Za-z0-9-]{8,64}$/;

export function requestIdFor(header: string | null | undefined): string {
  return typeof header === 'string' && USABLE.test(header) ? header : crypto.randomUUID();
}
