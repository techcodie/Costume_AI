/**
 * The development login shim, and the gate that stops it becoming the login.
 *
 * The API verifies a JWT it never issues — there is no auth service yet — so
 * without something like this the app cannot be used in a browser at all.
 *
 * The hazard is well understood and is the reason for every line here: a stub
 * login that hands a token to anyone is INDISTINGUISHABLE from a real one in
 * every screenshot and every demo. It works, so nobody replaces it, and one day
 * it is in production. So this one is built to be impossible to mistake and
 * impossible to ship:
 *
 *   1. Opt-in via DEV_LOGIN. Absent, the route does not respond.
 *   2. NODE_ENV=production with DEV_LOGIN set THROWS AT BOOT — see
 *      instrumentation.ts. Not a warning, not a no-op: the server refuses to
 *      start, so a misconfigured deploy fails loudly at the earliest moment.
 *   3. Production without DEV_LOGIN: the route 404s like any unknown path.
 *   4. The UI says so, in the interface, permanently.
 *   5. A test asserts it is absent from a production build.
 */
import { createHmac } from 'node:crypto';

export const DEV_LOGIN_ENABLED =
  process.env['DEV_LOGIN'] === '1' && process.env['NODE_ENV'] !== 'production';

/** The exact condition that must never reach production, named once. */
export function devLoginMisconfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return env['DEV_LOGIN'] === '1' && env['NODE_ENV'] === 'production';
}

export const MISCONFIGURED_MESSAGE =
  'DEV_LOGIN is set while NODE_ENV=production.\n\n' +
  '  The development login shim mints a token for a seeded user with no password and\n' +
  '  no check of any kind. It exists so the app can be used in a browser before the\n' +
  '  auth service is built, and it must never run anywhere real.\n\n' +
  '  Refusing to start is deliberate: a warning would be ignored, and a silent no-op\n' +
  '  would leave a production deploy looking healthy while its login did nothing.\n\n' +
  '  Unset DEV_LOGIN.';

/*
 * mintDevToken lives in lib/dev-token.ts, NOT here.
 *
 * instrumentation.ts imports this module, and Next compiles instrumentation for
 * the EDGE runtime as well as node — where `node:crypto` does not exist:
 *
 *     Module build failed: UnhandledSchemeError: Reading from "node:crypto"
 *     is not handled by plugins
 *
 * Every page 500'd. The boot guard needs the flags and nothing else, so the
 * signing is one import away and the gate stays runtime-agnostic.
 */
