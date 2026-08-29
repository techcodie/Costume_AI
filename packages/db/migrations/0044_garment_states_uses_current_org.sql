-- THE POLICY RETURNED NOTHING WHERE IT SHOULD HAVE RAISED.
--
-- 0042 wrote its policy as
--
--     USING ("org_id" = current_setting('app.org_id', true)::uuid)
--
-- With no org context, `current_setting(..., true)` returns NULL, so the
-- comparison is NULL, so the policy matches no rows and the query succeeds
-- with an empty result. Every other tenant table uses `app.current_org()`,
-- which RAISES instead.
--
-- The difference is the whole point. An empty result is indistinguishable from
-- "this org has no states", so a caller that forgot to set the context reads a
-- silent zero and carries on — the same shape as an unresolvable key returning
-- an absence rather than an error. Raising makes a missing context a bug at
-- the moment it happens.
--
-- Caught by `rls.test.ts`: "garment_states allowed a contextless read".

DROP POLICY "garment_states_org_isolation" ON "garment_states";--> statement-breakpoint

CREATE POLICY "garment_states_org_isolation" ON "garment_states"
  USING ("org_id" = app.current_org())
  WITH CHECK ("org_id" = app.current_org());
