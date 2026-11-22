/**
 * Boot-time guard. Runs once, before the server accepts a request.
 *
 * Two things must never happen: the development login shim being live in
 * production, and a retired flag being silently ignored. Both are caught here,
 * by refusing to start, rather than at request time by a check somebody could
 * remove.
 *
 * A third (Update 5, Prompt 19.2): the Content-Security-Policy's configuration
 * (lib/csp.ts). A storage domain that is missing in production, or a test
 * origin that is not a loopback address, stops the server here rather than
 * quietly breaking or widening every page's policy.
 */
import {
  DEMO_MODE_RETIRED_MESSAGE, MISCONFIGURED_MESSAGE, demoModeRetired, devLoginMisconfigured,
} from './lib/dev-login';
import { readCspConfig } from './lib/csp';

export function register(): void {
  /*
   * DEMO_MODE FIRST. Somebody who set it is most likely ALSO setting DEV_LOGIN
   * under production, so both conditions fire — and the message that helps is
   * "this flag no longer exists and here is the login that replaced it",
   * not "your shim is misconfigured".
   */
  if (demoModeRetired()) throw new Error(DEMO_MODE_RETIRED_MESSAGE);
  if (devLoginMisconfigured()) throw new Error(MISCONFIGURED_MESSAGE);
  // Throws CspConfigError, whose message names the variable and what to set.
  const csp = readCspConfig(process.env);
  if (csp.storageOrigin === null) {
    console.warn('S3_ENDPOINT is not set on the web server: the Content-Security-Policy names no storage domain, so studio files will not load in the browser.');
  }
}
