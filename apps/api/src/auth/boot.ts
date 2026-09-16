/**
 * What must be true before this process accepts a single request.
 *
 * Boot is where a privileged read belongs. It happens once, before the server
 * listens, on nobody's request — which is a different thing from the rule
 * `test/api.test.ts` enforces, that no file under `src/routes` may reach the
 * pool. That rule is about REQUEST HANDLING, where an org context must never
 * be optional. Nothing here serves a caller.
 */
import postgres from 'postgres';

import { looksLikeArgon2id } from './credential.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AuthConfig {
  email: string;
  passwordHash: string;
  userId: string;
  orgId: string;
  projectId: string;
}

export class AuthMisconfigured extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthMisconfigured';
  }
}

/**
 * Read the five variables, or say exactly which one is wrong.
 *
 * Under production a missing variable THROWS — same shape as the existing
 * DEV_LOGIN guard, and for the same reason: a warning is ignored and a silent
 * no-op leaves a deployment looking healthy with no way to sign in.
 */
export function readAuthConfig(env: NodeJS.ProcessEnv): AuthConfig | null {
  const email = env['AUTH_EMAIL']?.trim();
  const passwordHash = env['AUTH_PASSWORD_HASH']?.trim();
  const userId = env['AUTH_USER_ID']?.trim();
  const orgId = env['AUTH_ORG_ID']?.trim();
  const projectId = env['AUTH_PROJECT_ID']?.trim();

  const production = env['NODE_ENV'] === 'production';
  const anySet = [email, passwordHash, userId, orgId, projectId].some((v) => v !== undefined && v !== '');
  const allSet = [email, passwordHash, userId, orgId, projectId].every((v) => v !== undefined && v !== '');

  if (!allSet) {
    if (production) {
      throw new AuthMisconfigured(
        'The login is not configured, and this is a production build.\n\n'
        + '  AUTH_EMAIL, AUTH_PASSWORD_HASH, AUTH_USER_ID, AUTH_ORG_ID and\n'
        + '  AUTH_PROJECT_ID are all required. Refusing to start is deliberate:\n'
        + '  without them there is no way to sign in, and a server that came up\n'
        + '  anyway would look healthy while being unusable.\n\n'
        + '  Generate the hash with `pnpm auth:hash` — it reads the password from\n'
        + '  stdin without echoing and prints only the hash.',
      );
    }
    /*
     * PARTIAL IS ALWAYS AN ERROR, production or not. Three of five set means
     * somebody is midway through configuring it, and starting with the login
     * quietly disabled is how they find out much later.
     */
    if (anySet) {
      throw new AuthMisconfigured(
        'The login is half-configured. AUTH_EMAIL, AUTH_PASSWORD_HASH, '
        + 'AUTH_USER_ID, AUTH_ORG_ID and AUTH_PROJECT_ID must all be set or all be absent.',
      );
    }
    return null;
  }

  if (!looksLikeArgon2id(passwordHash as string)) {
    throw new AuthMisconfigured(
      'AUTH_PASSWORD_HASH is not an argon2id hash at or above the configured cost.\n\n'
      + '  Expected something beginning $argon2id$v=19$m=19456,t=2,p=1$\n'
      + '  Generate it with `pnpm auth:hash`. A hash from another algorithm, or at a\n'
      + '  lower cost, would verify nothing and read forever as "wrong password".',
    );
  }
  for (const [name, value] of [
    ['AUTH_USER_ID', userId], ['AUTH_ORG_ID', orgId], ['AUTH_PROJECT_ID', projectId],
  ] as const) {
    if (!UUID.test(value as string)) {
      throw new AuthMisconfigured(`${name} must be a uuid.`);
    }
  }

  return {
    email: email as string,
    passwordHash: passwordHash as string,
    userId: userId as string,
    orgId: orgId as string,
    projectId: projectId as string,
  };
}

/**
 * THE IDENTITY MUST EXIST, and this is checked once, here, against the
 * database.
 *
 * Without it a typo in `AUTH_ORG_ID` mints a perfectly valid JWT for an
 * identity that resolves to nothing, and every subsequent request 403s from
 * `withOrgContext` with a message about membership — which reads as a broken
 * authorisation layer rather than as a typo in a variable. The failure is
 * moved to the moment the variable is wrong.
 *
 * ── IT RUNS INSIDE AN ORG CONTEXT, LIKE EVERYTHING ELSE ──
 *
 * The first version queried on a bare connection and was refused by RLS:
 *
 *     code: '42501'
 *     Every query must run inside a transaction that has called
 *     set_config('app.current_org', $orgId, true).
 *
 * Which is the fail-closed guarantee working exactly as designed, on the one
 * caller that thought it was special. Setting the context is the right answer
 * rather than reaching for the owner role: the question being asked is "does
 * THIS org contain this user and this project", so asking it from inside that
 * org's own context is both sufficient and honest. A wrong `AUTH_ORG_ID` makes
 * every check return false and is named as such.
 *
 * It also means no owner credential is needed to boot, which matters — the e2e
 * suite gives the API only the app role.
 */
export async function verifyIdentity(
  config: AuthConfig, databaseUrl: string,
): Promise<void> {
  const sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql.begin(async (tx) => {
      await tx`select set_config('app.current_org', ${config.orgId}, true)`;
      return tx<{ user_ok: boolean; org_ok: boolean; member_ok: boolean; project_ok: boolean }[]>`
        select
          exists (select 1 from users       where id = ${config.userId}::uuid)      as user_ok,
          exists (select 1 from orgs        where id = ${config.orgId}::uuid)       as org_ok,
          exists (select 1 from memberships where user_id = ${config.userId}::uuid
                                              and org_id = ${config.orgId}::uuid)   as member_ok,
          exists (select 1 from projects    where id = ${config.projectId}::uuid
                                              and org_id = ${config.orgId}::uuid)   as project_ok`;
    }) as unknown as { user_ok: boolean; org_ok: boolean; member_ok: boolean; project_ok: boolean }[];

    const missing: string[] = [];
    if (row?.user_ok !== true) missing.push('AUTH_USER_ID names no user');
    if (row?.org_ok !== true) missing.push('AUTH_ORG_ID names no organisation');
    if (row?.member_ok !== true) missing.push('that user is not a member of that organisation');
    if (row?.project_ok !== true) missing.push('AUTH_PROJECT_ID names no project in that organisation');

    if (missing.length > 0) {
      throw new AuthMisconfigured(
        `The configured identity does not exist: ${missing.join('; ')}.\n\n`
        + '  A token would still be signed and would still verify, and every request\n'
        + '  made with it would then fail somewhere further in with a message about\n'
        + '  membership. Failing here instead points at the variable that is wrong.',
      );
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}
