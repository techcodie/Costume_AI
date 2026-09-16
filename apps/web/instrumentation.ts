/**
 * Boot-time guard. Runs once, before the server accepts a request.
 *
 * Two things must never happen: the development login shim being live in
 * production, and a retired flag being silently ignored. Both are caught here,
 * by refusing to start, rather than at request time by a check somebody could
 * remove.
 */
import {
  DEMO_MODE_RETIRED_MESSAGE, MISCONFIGURED_MESSAGE, demoModeRetired, devLoginMisconfigured,
} from './lib/dev-login';

export function register(): void {
  /*
   * DEMO_MODE FIRST. Somebody who set it is most likely ALSO setting DEV_LOGIN
   * under production, so both conditions fire — and the message that helps is
   * "this flag no longer exists and here is the login that replaced it",
   * not "your shim is misconfigured".
   */
  if (demoModeRetired()) throw new Error(DEMO_MODE_RETIRED_MESSAGE);
  if (devLoginMisconfigured()) throw new Error(MISCONFIGURED_MESSAGE);
}
