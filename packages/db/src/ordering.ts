/**
 * Allocating an order key against a live script, including the rebalance.
 *
 * The pure arithmetic is in order-key.ts. This is the part that has to touch
 * the database, because the thing being guarded against — precision exhaustion
 * — is only observable once the value has been through `numeric(30,15)`.
 */
import { sql, type SQL } from 'drizzle-orm';

import { orderKeyAfter, orderKeyBefore, orderKeyBetween, initialOrderKeys } from './order-key.js';

/**
 * Anything that can run SQL: a Database, or a transaction handle.
 *
 * Non-generic on purpose. Drizzle's own `execute` is generic with its own
 * default, and a generic here fails to unify with it — the fix for that is
 * either `any` or narrowing the rows at the two places that read them. Two
 * casts in this file are cheaper than one `any` in the interface everything
 * else passes through.
 */
export interface Executor {
  execute(query: SQL): Promise<Record<string, unknown>[]>;
}

export interface Allocation {
  key: string;
  /** True when the gap was exhausted and every key in the script was rewritten. */
  rebalanced: boolean;
}

async function keyOf(tx: Executor, sceneId: string): Promise<string> {
  const rows = await tx.execute(sql`select order_key from scenes where id = ${sceneId}::uuid`);
  const key = rows[0]?.['order_key'] as string | undefined;
  if (key === undefined) throw new Error(`scene ${sceneId} not found, or not visible to this org`);
  return key;
}

/**
 * Rewrite every key in a script as 1, 2, 3, … preserving current order.
 *
 * The write amplification fractional ordering exists to avoid, so it runs only
 * when a gap is genuinely spent — amortised, one full rewrite per ~50 inserts
 * at a single position. The alternative is not "no rewrite"; it is a silent
 * ordering bug.
 *
 * SET CONSTRAINTS DEFERRED is required: the renumber transiently collides while
 * it runs, and the invariant only needs to hold at COMMIT. See
 * migrations/0002_deferrable_order.sql.
 */
export async function rebalanceScript(tx: Executor, scriptId: string): Promise<number> {
  await tx.execute(sql`set constraints "scenes_script_order_key" deferred`);
  const rows = await tx.execute(sql`
    with ordered as (
      select id, row_number() over (order by order_key) as rn
      from scenes where script_id = ${scriptId}::uuid
    )
    update scenes s set order_key = ordered.rn, updated_at = now()
    from ordered where s.id = ordered.id
    returning 1 as n`);
  return rows.length;
}

/**
 * A key for a new scene between two existing ones, rebalancing if the gap is
 * spent.
 *
 * Neighbours are identified by ID rather than by key on purpose: a rebalance
 * changes every key, so a caller holding key values would be holding stale ones
 * the moment it became necessary. IDs survive it.
 *
 * `null` for either side means "at the start" or "at the end", where there is
 * always room.
 */
export async function allocateOrderKey(
  tx: Executor,
  scriptId: string,
  afterSceneId: string | null,
  beforeSceneId: string | null,
): Promise<Allocation> {
  const attempt = async (): Promise<string | null> => {
    if (afterSceneId === null && beforeSceneId === null) {
      const rows = await tx.execute(
        sql`select max(order_key)::text as k from scenes where script_id = ${scriptId}::uuid`,
      );
      const max = rows[0]?.['k'] as string | null | undefined;
      return max === null || max === undefined ? (initialOrderKeys(1)[0] as string) : orderKeyAfter(max);
    }
    if (afterSceneId === null) return orderKeyBefore(await keyOf(tx, beforeSceneId as string));
    if (beforeSceneId === null) return orderKeyAfter(await keyOf(tx, afterSceneId));
    return orderKeyBetween(await keyOf(tx, afterSceneId), await keyOf(tx, beforeSceneId));
  };

  const first = await attempt();
  if (first !== null) return { key: first, rebalanced: false };

  // Gap spent. Rewrite the script's keys, then ask again — after a rebalance
  // every gap is a whole unit, so the retry cannot fail for the same reason.
  await rebalanceScript(tx, scriptId);
  const second = await attempt();
  if (second === null) {
    throw new Error(
      `order key still unallocatable after a rebalance of script ${scriptId}. ` +
        'This should be impossible: a rebalance leaves a gap of 1 between neighbours.',
    );
  }
  return { key: second, rebalanced: true };
}
