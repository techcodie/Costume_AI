/**
 * Connections, and the org scoping that RLS reads.
 *
 * TWO ROLES, AND THE DIFFERENCE IS THE WHOLE SECURITY MODEL.
 *
 *   OWNER (`costume`) runs migrations. It owns the tables.
 *   APP   (`costume_app`) is what the application connects as. It owns nothing.
 *
 * This split is not tidiness. In Postgres, a table's OWNER bypasses that
 * table's row-level security policies by default — so an application connecting
 * as the owner has RLS enabled, policies defined, and no isolation whatsoever,
 * while every `\d` and every migration says it is protected. That is the exact
 * shape of failure this project keeps finding: a guard that reads as protection
 * and applies to nothing.
 *
 * Two things close it, and both are in 0001_rls.sql: the app connects as a
 * non-owner, and every table is additionally set to FORCE ROW LEVEL SECURITY so
 * even the owner is subject to its own policies.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';

import * as schema from './schema.js';

export type Database = ReturnType<typeof drizzle<typeof schema>>;

export interface ConnectionOptions {
  url: string;
  /** Keep at 1 for tests: a pooled connection can hand back a session that still carries another org's GUC. */
  max?: number;
}

export function connect(options: ConnectionOptions): { db: Database; close: () => Promise<void> } {
  const client = postgres(options.url, { max: options.max ?? 10, onnotice: () => {} });
  const db = drizzle(client, { schema });
  return { db, close: () => client.end({ timeout: 5 }) };
}

/**
 * The GUC the RLS policies read. Namespaced, because a bare name collides with
 * Postgres's own settings and fails at runtime rather than at review.
 */
export const ORG_SETTING = 'app.current_org';

/**
 * Run a callback with the org context set, inside ONE transaction.
 *
 * `set_config(..., true)` makes the setting transaction-local, so it cannot
 * leak to the next borrower of a pooled connection. A session-local setting
 * here would be a cross-tenant leak with a pool in front of it — the policy
 * would work perfectly and still serve the wrong org's rows.
 *
 * There is deliberately no "run without an org" helper. Every policy predicate
 * evaluates to NULL without a context, and Postgres treats NULL as false: no
 * context means no rows, rather than all rows. Failing closed is the only
 * acceptable default here.
 *
 * The policies wrap the lookup in `nullif(..., '')` for a reason worth knowing
 * from this side too: once a transaction-local setting is rolled back, the
 * value reverts to the EMPTY STRING rather than to unset, so the naive
 * `current_setting(...)::uuid` throws on the second use of a pooled
 * connection. See migrations/0001_rls.sql.
 */
export async function withOrg<T>(
  db: Database,
  orgId: string,
  fn: (tx: Parameters<Parameters<Database['transaction']>[0]>[0]) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config(${ORG_SETTING}, ${orgId}, true)`);
    return fn(tx);
  });
}

export { schema };
