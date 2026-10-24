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
 * ── THERE IS NO ESCAPE HATCH ANY MORE ──
 *
 * There used to be one. `DEMO_MODE=1` alongside `DEV_LOGIN=1` let the shim run
 * under NODE_ENV=production, and it was justified by a premise that was true
 * when it was written: a hosted demo has to sign in, and the shim is the only
 * login there is.
 *
 * There is a real login now — `POST /v1/auth/login`, one credential, argon2id,
 * `AUTH_EMAIL` and `AUTH_PASSWORD_HASH`. That falsifies the premise, and what
 * is left of DEMO_MODE is a documented way to run a passwordless login in
 * production. So it is gone, and `DEMO_MODE` being SET now throws at boot
 * rather than being ignored: a flag that silently stops working leaves a
 * deployment looking configured for a demo with no way in.
 *
 * A demo signs in with the credential, like anybody else.
 */
import { createHmac } from 'node:crypto';

export const DEV_LOGIN_ENABLED =
  process.env['DEV_LOGIN'] === '1' && process.env['NODE_ENV'] !== 'production';

/**
 * The exact condition that must never reach production, named once.
 *
 * No second variable widens it any more. `DEV_LOGIN` under production is a
 * misconfiguration full stop — there is nothing it can be paired with that
 * makes it acceptable.
 */
export function devLoginMisconfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return env['DEV_LOGIN'] === '1' && env['NODE_ENV'] === 'production';
}

/**
 * DEMO_MODE is retired. Set, it is a boot failure rather than a no-op.
 *
 * Separate from `devLoginMisconfigured` on purpose: this fires whether or not
 * DEV_LOGIN is also set, because the message somebody needs is "this flag no
 * longer exists and here is what replaced it", not "your shim is misconfigured".
 */
export function demoModeRetired(env: NodeJS.ProcessEnv = process.env): boolean {
  return env['DEMO_MODE'] !== undefined;
}

export const DEMO_MODE_RETIRED_MESSAGE =
  'DEMO_MODE is set and no longer exists.\n\n'
  + '  It was the documented escape hatch that let the development login shim run\n'
  + '  under NODE_ENV=production, and it existed only because there was no real\n'
  + '  login. There is one now: POST /v1/auth/login, configured with AUTH_EMAIL and\n'
  + '  AUTH_PASSWORD_HASH. A hosted demo signs in with that credential like anybody\n'
  + '  else.\n\n'
  + '  Refusing to start rather than ignoring the variable is deliberate. A flag that\n'
  + '  silently stopped working would leave a deployment that looks configured for a\n'
  + '  demo and has no way in.\n\n'
  + '  Unset DEMO_MODE.';

export const MISCONFIGURED_MESSAGE =
  'DEV_LOGIN is set while NODE_ENV=production.\n\n' +
  '  The development login shim mints a token for a seeded user with no password and\n' +
  '  no check of any kind. It exists so the app can be used in a browser before the\n' +
  '  auth service is built, and it must never run anywhere real.\n\n' +
  '  Refusing to start is deliberate: a warning would be ignored, and a silent no-op\n' +
  '  would leave a production deploy looking healthy while its login did nothing.\n\n' +
  '  Unset DEV_LOGIN.\n\n' +
  '  There is no flag that makes this acceptable. A hosted demo signs in through\n' +
  '  POST /v1/auth/login with the configured credential, the same as anybody else.';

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
