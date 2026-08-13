-- Scene ordering is unique within a script, and the constraint must be
-- DEFERRABLE. Hand-written because drizzle-kit cannot express that.
--
-- WHY UNIQUE AT ALL
--
--   Fractional ordering exhausts. Repeatedly inserting between the same pair
--   halves the gap each time, and numeric(30,15) runs out after about fifty
--   operations — at which point the midpoint rounds onto an endpoint and two
--   scenes share a key. Their relative order is then whatever the planner
--   returns, which is not stable and not reproducible.
--
--   src/order-key.ts detects that in application code and rebalances. This
--   constraint is the backstop for every path that does not go through it: with
--   it, a duplicate key is a failed INSERT; without it, a duplicate key is a
--   scene list that is quietly in the wrong order, discovered by a costume
--   director rather than by us.
--
-- WHY DEFERRABLE
--
--   The rebalance rewrites every key in the script in ONE statement:
--
--     update scenes s set order_key = r.rn
--     from (select id, row_number() over (order by order_key) as rn ...) r
--
--   Postgres checks a non-deferrable unique constraint per ROW as the statement
--   executes, so a renumber transiently collides — scene 3 takes key 2 while
--   scene 2 still holds it — and the statement fails even though the final
--   state is perfectly unique. Deferring the check to COMMIT is exactly the
--   semantics wanted: the invariant must hold between transactions, not part
--   way through one.
--
--   INITIALLY IMMEDIATE, not INITIALLY DEFERRED. Ordinary inserts should still
--   fail at the offending statement, where the error names the row that caused
--   it. Only the rebalance opts in, with SET CONSTRAINTS ... DEFERRED, and it
--   does so for one transaction.

ALTER TABLE "scenes"
  ADD CONSTRAINT "scenes_script_order_key"
  UNIQUE ("script_id", "order_key")
  DEFERRABLE INITIALLY IMMEDIATE;
