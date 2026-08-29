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
 * ── DEMO_MODE, THE ONE DELIBERATE ESCAPE HATCH ──
 *
 * A hosted demo has to sign in, and rule 2 makes that impossible: the shim is
 * the only login there is, and production refuses to start with it enabled.
 * DEMO_MODE is the documented way through — see docs/deploy-plan.md §1.1.
 *
 * It takes TWO variables, and that is the entire design. DEV_LOGIN alone in
 * production still throws. DEMO_MODE alone does nothing at all — it is not a
 * switch that turns anything on, it only widens where DEV_LOGIN may apply.
 * Nobody reaches an open login by setting one variable, which is what makes
 * this different from simply deleting the guard.
 *
 * What it does NOT do, and must never do: it does not weaken RLS, does not
 * bypass the API's JWT verification, and does not invent a user. The token it
 * mints is for the SEEDED user and is signed with the same JWT_SECRET the API
 * verifies against. A demo sees exactly the org the seed created and nothing
 * else, because org scoping is enforced in the database, not here.
 */
import { createHmac } from 'node:crypto';

/**
 * The escape hatch, read in one place.
 *
 * Deliberately not exported: DEMO_MODE is meaningless on its own and reading
 * it anywhere else would invite a check that treats it as sufficient.
 */
const demoMode = (env: NodeJS.ProcessEnv): boolean => env['DEMO_MODE'] === '1';

export const DEV_LOGIN_ENABLED =
  process.env['DEV_LOGIN'] === '1'
  && (process.env['NODE_ENV'] !== 'production' || demoMode(process.env));

/** The exact condition that must never reach production, named once. */
export function devLoginMisconfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return env['DEV_LOGIN'] === '1' && env['NODE_ENV'] === 'production' && !demoMode(env);
}

export const MISCONFIGURED_MESSAGE =
  'DEV_LOGIN is set while NODE_ENV=production.\n\n' +
  '  The development login shim mints a token for a seeded user with no password and\n' +
  '  no check of any kind. It exists so the app can be used in a browser before the\n' +
  '  auth service is built, and it must never run anywhere real.\n\n' +
  '  Refusing to start is deliberate: a warning would be ignored, and a silent no-op\n' +
  '  would leave a production deploy looking healthy while its login did nothing.\n\n' +
  '  Unset DEV_LOGIN.\n\n' +
  '  If this IS the intended hosted demo, set DEMO_MODE=1 alongside it — the\n' +
  '  deliberate, documented escape hatch (docs/deploy-plan.md §1.1). Two variables,\n' +
  '  never one, so a demo is always something somebody asked for on purpose.';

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
