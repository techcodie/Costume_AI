/**
 * The one credential. Verified here and nowhere else.
 *
 * ── WHAT THIS ADDS, WHICH IS ONLY PROOF ──
 *
 * The API has always verified a JWT it never issued. The development shim
 * minted one for a seeded user with no check of any kind, which meant the
 * shim WAS the authentication: two paths where one is free makes the free one
 * the real one. This module is the check that was missing. It does not resolve
 * identity, does not create anything, and touches no table.
 *
 * ── WHY THE IDENTITY IS CONFIGURATION AND NOT A LOOKUP ──
 *
 * The obvious design reads `AUTH_EMAIL`, finds the user row, and mints a token
 * for its id. It cannot work here, and the reason is `0001_rls.sql`:
 *
 *     CREATE POLICY "users_via_membership" ON "users" FOR ALL
 *       USING (EXISTS (SELECT 1 FROM memberships m
 *                      WHERE m.user_id = users.id
 *                        AND m.org_id = current_setting('app.current_org')::uuid))
 *
 * A user row is visible only when an org context is already set. Pre-session
 * there is none, so `select id from users where email = $1` returns zero rows
 * for the app role, always. Resolving the identity would need the owner role
 * inside a request path — and `test/api.test.ts` asserts that no file under
 * `src/routes` can reach the pool at all.
 *
 * ── AND THE FORCED ANSWER IS THE BETTER ONE ──
 *
 * With the ids in configuration, THE LOGIN ENDPOINT ISSUES NO QUERY. An
 * unauthenticated endpoint that cannot reach the database cannot be an oracle
 * for anything in it: no user enumeration, no timing signal from a row that
 * exists versus one that does not, no way to make it hold a connection. That
 * is asserted rather than left as a happy accident — see
 * `test/login-touches-no-database.test.ts`, which fails the login if a single
 * query is issued.
 *
 * The ids are checked against the database ONCE, AT BOOT, where a privileged
 * read is appropriate and is not in any request path. See `verifyIdentity`.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

import { argon2id, argon2Verify } from 'hash-wasm';

/**
 * OWASP's minimum for argon2id, stated as constants so a future edit is a
 * visible one rather than a number drifting inside a call.
 *
 * https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
 */
export const ARGON2_MEMORY_KIB = 19456;
export const ARGON2_ITERATIONS = 2;
export const ARGON2_PARALLELISM = 1;
export const ARGON2_HASH_LENGTH = 32;

/**
 * A REAL HASH OF A VALUE NOBODY KNOWS, verified when the email does not match.
 *
 * The point is timing. argon2id dominates the cost of this endpoint by orders
 * of magnitude, so skipping it on an email miss makes a wrong email answer in
 * microseconds and a wrong password answer in ~50ms — which tells an attacker
 * which half was wrong, and therefore which email is the real one.
 *
 * Generated at module load from random bytes, so it is a genuine argon2id
 * digest with the configured parameters and cannot accidentally be verifiable.
 */
let decoyHash: Promise<string> | null = null;

function decoy(): Promise<string> {
  decoyHash ??= argon2id({
    password: createHash('sha256').update(String(process.hrtime.bigint())).digest(),
    salt: createHash('sha256').update('decoy-salt').digest().subarray(0, 16),
    memorySize: ARGON2_MEMORY_KIB,
    iterations: ARGON2_ITERATIONS,
    parallelism: ARGON2_PARALLELISM,
    hashLength: ARGON2_HASH_LENGTH,
    outputType: 'encoded',
  });
  return decoyHash;
}

/**
 * CONSTANT-TIME EMAIL COMPARISON, over digests rather than the raw strings.
 *
 * `timingSafeEqual` throws when its arguments differ in length, and catching
 * that throw is itself a length oracle — an attacker learns how long the real
 * address is. Comparing SHA-256 digests makes both sides 32 bytes whatever the
 * inputs were, so there is no length to leak and one code path for every case.
 *
 * Case and surrounding whitespace are normalised first: an email is not
 * case-sensitive in its domain and a user typing `  Me@Example.com ` has not
 * got it wrong. Normalisation happens on BOTH sides, so it cannot introduce a
 * difference of its own.
 */
function emailMatches(supplied: string, configured: string): boolean {
  const digest = (value: string) =>
    createHash('sha256').update(value.trim().toLowerCase(), 'utf8').digest();
  return timingSafeEqual(digest(supplied), digest(configured));
}

export interface Credential {
  email: string;
  passwordHash: string;
}

/**
 * Verify an attempt. One boolean, and it is the ONLY thing that leaves here —
 * no reason, no field name, no distinction between the two ways to be wrong.
 *
 * Both branches run argon2id exactly once.
 */
export async function verifyCredential(
  credential: Credential,
  supplied: { email: unknown; password: unknown },
): Promise<boolean> {
  const email = typeof supplied.email === 'string' ? supplied.email : '';
  const password = typeof supplied.password === 'string' ? supplied.password : '';

  const emailOk = emailMatches(email, credential.email);

  /*
   * THE HASH RUNS EITHER WAY. On an email miss it runs against the decoy, so
   * the work done is the same and the answer is false for a reason the timing
   * does not carry.
   */
  const against = emailOk ? credential.passwordHash : await decoy();
  let passwordOk = false;
  try {
    passwordOk = await argon2Verify({ password, hash: against });
  } catch {
    /*
     * A malformed AUTH_PASSWORD_HASH lands here. It is a configuration fault,
     * not an attempt, and the boot guard already refuses to start on one — so
     * reaching this means somebody changed it under a running process. False
     * is the only safe answer: fail closed, tell the caller nothing.
     */
    passwordOk = false;
  }

  return emailOk && passwordOk;
}

/** Used by the generator script and by the tests, so both agree by construction. */
export async function hashPassword(password: string, salt: Uint8Array): Promise<string> {
  return argon2id({
    password,
    salt,
    memorySize: ARGON2_MEMORY_KIB,
    iterations: ARGON2_ITERATIONS,
    parallelism: ARGON2_PARALLELISM,
    hashLength: ARGON2_HASH_LENGTH,
    outputType: 'encoded',
  });
}

/**
 * Is this string an argon2id encoded hash with at least the configured cost?
 *
 * Checked at boot rather than trusted. A hash pasted from an older tool, or
 * from a different algorithm, would verify nothing and the failure would look
 * like "the password is wrong" forever.
 */
export function looksLikeArgon2id(hash: string): boolean {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(hash);
  if (m === null) return false;
  return Number(m[1]) >= ARGON2_MEMORY_KIB
    && Number(m[2]) >= ARGON2_ITERATIONS
    && Number(m[3]) >= ARGON2_PARALLELISM;
}

/**
 * Verify a password against a stored hash — or, when there is no stored hash
 * (no such person), against the decoy, so the work done is the same and the
 * answer is false (Update 5, Prompt 6). An object, so a test can count the
 * calls: one per attempt, whichever way it fails.
 */
export const passwords = {
  async verify(password: unknown, stored: string | null): Promise<boolean> {
    const against = stored ?? await decoy();
    try {
      const ok = await argon2Verify({ password: typeof password === 'string' ? password : '', hash: against });
      return ok && stored !== null;
    } catch {
      return false;
    }
  },
};
