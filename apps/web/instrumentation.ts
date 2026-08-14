/**
 * Boot-time guard. Runs once, before the server accepts a request.
 *
 * The one thing that must never happen is the development login shim being
 * live in production. This is where that is caught — at boot, by refusing to
 * start, rather than at request time by a check somebody could remove.
 */
import { MISCONFIGURED_MESSAGE, devLoginMisconfigured } from './lib/dev-login';

export function register(): void {
  if (devLoginMisconfigured()) throw new Error(MISCONFIGURED_MESSAGE);
}
