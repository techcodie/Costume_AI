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
 *
 * ── DEMO_MODE: THE ONE WAY PAST GUARD 2, AND WHY IT IS SHAPED LIKE THIS ──
 *
 * A hosted demo needs the shim, and a host sets NODE_ENV=production for us. So
 * guard 2 has to be openable. The question is only whether it opens by
 * accident.
 *
 * It takes TWO variables, set together and independently: DEV_LOGIN=1 says
 * "run the shim", DEMO_MODE=1 says "yes, on a production build, I mean it".
 * Neither alone does anything — DEMO_MODE without DEV_LOGIN enables nothing at
 * all, and DEV_LOGIN without DEMO_MODE still refuses to boot exactly as before.
 *
 * That is the property worth having: the DEFAULT POSTURE IS UNCHANGED. A real
 * deployment that forgets to unset DEV_LOGIN still fails loudly at boot, which
 * is the case guard 2 was written for. Only a deployment that asks for the
 * demo, in a second variable that exists for no other purpose, gets it — and
 * guards 3, 4 and 5 are untouched, so the orange banner is still across the top
 * of every screen saying what this is.
 */
import { createHmac } from 'node:crypto';

/** Named once, read twice. `DEMO_MODE=1` and nothing else counts. */
const demoModeRequested = (env: NodeJS.ProcessEnv): boolean => env['DEMO_MODE'] === '1';

export const DEV_LOGIN_ENABLED =
  process.env['DEV_LOGIN'] === '1'
  && (process.env['NODE_ENV'] !== 'production' || demoModeRequested(process.env));

/** The exact condition that must never reach production, named once. */
export function devLoginMisconfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return env['DEV_LOGIN'] === '1'
    && env['NODE_ENV'] === 'production'
    && !demoModeRequested(env);
}

export const MISCONFIGURED_MESSAGE =
  'DEV_LOGIN is set while NODE_ENV=production.\n\n' +
  '  The development login shim mints a token for a seeded user with no password and\n' +
  '  no check of any kind. It exists so the app can be used in a browser before the\n' +
  '  auth service is built, and it must never run anywhere real.\n\n' +
  '  Refusing to start is deliberate: a warning would be ignored, and a silent no-op\n' +
  '  would leave a production deploy looking healthy while its login did nothing.\n\n' +
  '  Unset DEV_LOGIN.\n\n' +
  '  If this IS a demo box and you meant it, set DEMO_MODE=1 as well. It exists for\n' +
  '  nothing else, so setting it is a statement rather than an accident — and the\n' +
  '  orange banner stays across the top of every screen either way.';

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
