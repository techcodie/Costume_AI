/**
 * The per-request organisation context. The single most important file here.
 *
 * The most dangerous bug this product can have is one production house seeing
 * another's unreleased screenplay, and the entire defence is a Postgres session
 * variable being set correctly on a POOLED connection, every time, and gone
 * afterwards. Everything below exists to make that structural rather than
 * remembered.
 *
 * ── FOUR LAYERS, AND ONLY THE FIRST IS IN THIS FILE ──
 *
 *  1. The context is transaction-local. `set_config(..., true)` reverts at
 *     COMMIT or ROLLBACK, so it cannot travel with a connection back into the
 *     pool. A session-local setting here would be a cross-tenant leak in which
 *     every policy works perfectly and still serves the wrong org's rows —
 *     under load, intermittently, and only in production, because a pool with
 *     no contention never reuses a connection.
 *
 *  2. There is no way to obtain a query handle outside the transaction. Route
 *     handlers are given `tx` by {@link orgRoute} and the pool is not exported.
 *     A handler cannot forget, because there is nothing to forget with.
 *
 *  3. The database refuses anyway. Every RLS policy calls `app.current_org()`,
 *     which RAISES when the setting is absent rather than filtering to zero
 *     rows. See packages/db/migrations/0003_org_context_required.sql. This is
 *     the layer that holds for code that has never read this file — a future
 *     service, a psql session, an ORM somebody adds next year.
 *
 *  4. Membership is checked THROUGH the context rather than beside it. The
 *     lookup runs inside the transaction, so RLS itself restricts it to the
 *     claimed org: a forged org id returns no membership row and the request is
 *     403. There is no separate authorisation query that could disagree with
 *     the policy.
 *
 * Layer 2 is a convenience. Layer 3 is the guarantee. Neither is a substitute
 * for the other: 2 gives a good error at the right place, 3 is what makes the
 * property true.
 */
import postgres from 'postgres';

/** A transaction that already carries an org context. The only query handle handlers get. */
export type OrgTx = postgres.TransactionSql<Record<string, never>>;

/**
 * The GUC name. One constant, referenced by the SQL below and by the migration
 * that reads it — a second spelling of this string is a silent no-op.
 */
export const ORG_SETTING = 'app.current_org';

/** Postgres error code raised by `app.current_org()` when no context is set. */
export const NO_ORG_CONTEXT = 'no organisation context is set';

export interface Membership {
  userId: string;
  orgId: string;
  role: 'owner' | 'admin' | 'designer' | 'viewer' | 'guest';
}

export class NoMembershipError extends Error {
  constructor(userId: string, orgId: string) {
    super(`user ${userId} has no membership in org ${orgId}`);
    this.name = 'NoMembershipError';
  }
}

/**
 * Open a transaction, set the org context, resolve membership, run the body.
 *
 * The order matters and is not negotiable: the context is set FIRST, so the
 * membership lookup is itself filtered by the policy. Checking membership on an
 * unscoped connection and then setting the context would be two sources of
 * truth about who may see what, and they would eventually disagree.
 *
 * A rejected membership rolls the transaction back rather than committing an
 * empty one, so a 403 leaves no trace of the attempt in the connection's state.
 */
export async function withOrgContext<T>(
  sql: postgres.Sql,
  userId: string,
  orgId: string,
  body: (tx: OrgTx, membership: Membership) => Promise<T>,
): Promise<T> {
  return sql.begin(async (tx) => {
    // THE LINE. Third argument true = transaction-local.
    await tx`select set_config(${ORG_SETTING}, ${orgId}, true)`;

    const rows = await tx<{ role: Membership['role'] }[]>`
      select role from memberships where user_id = ${userId}::uuid`;
    const role = rows[0]?.role;
    if (role === undefined) throw new NoMembershipError(userId, orgId);
    // The acting user, for the SECURITY DEFINER functions that write across
    // studios (0126, app.actor()). Set only now that the membership is real.
    await tx`select set_config('app.current_user', ${userId}, true)`;

    return body(tx as OrgTx, { userId, orgId, role });
  }) as T;
}

/** True when the error is Postgres telling us a query ran with no org context. */
export function isMissingOrgContext(error: unknown): boolean {
  for (let e: unknown = error; e instanceof Error; e = (e as { cause?: unknown }).cause) {
    if (e.message.includes(NO_ORG_CONTEXT)) return true;
    const code = (e as { code?: string }).code;
    // 42501 = insufficient_privilege, the code the function raises with.
    if (code === '42501' && e.message.includes('organisation')) return true;
  }
  return false;
}
