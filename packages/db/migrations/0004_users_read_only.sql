-- `users` becomes READ-ONLY to the application role.
--
-- WHAT WAS WRONG
--
--   CREATE POLICY "users_via_membership" ON "users" FOR ALL
--     USING (<shares a membership with the current org>)
--     WITH CHECK (true);
--
--   USING controls which rows you may TARGET. WITH CHECK controls what those
--   rows may BECOME. `true` therefore left the resulting values unrestricted:
--   any member of an org could target any colleague's row — USING permitted it,
--   they do share a membership — and rewrite it to anything at all.
--
--   Today `users` holds an email and a display name, so the worst case is
--   defacement. That is not the shape to reason from. This table will grow an
--   auth identity, and on the day it does, "any colleague may rewrite any
--   colleague's row" is account takeover WITHIN an organisation — from an
--   ordinary designer login, with no cross-tenant boundary crossed and nothing
--   in the audit trail that looks unusual.
--
-- WHY READ-ONLY RATHER THAN A MIRRORED WITH CHECK
--
--   Mirroring the predicate would fix the immediate hole: you could then only
--   write rows that remain visible to you. It would still leave every
--   tenant-scoped handler able to write to `users`, and that permission has no
--   legitimate caller. User records belong to authentication — created at
--   sign-up, updated by the account owner through an identity flow, deleted by
--   a deletion request. A project handler has no business writing one, so the
--   narrowest correct grant is none.
--
--   Two independent things now refuse a write, for different reasons and with
--   different error codes:
--
--     1. No policy exists for INSERT, UPDATE or DELETE. Under RLS, an operation
--        with no permissive policy is denied — the default is closed.
--     2. The table privileges are revoked outright, so the attempt fails before
--        policies are even consulted.
--
--   Either alone would do. Both, because the first is easy to reintroduce by
--   adding a FOR ALL policy without noticing, and the second makes that
--   mistake inert.
--
--   When a user-management path is built it gets its OWN role and its own
--   policies. It must not inherit them from the role that serves project
--   traffic.

-- 1. Privileges. The blanket grant in 0001 included users; take it back.
REVOKE INSERT, UPDATE, DELETE ON "users" FROM costume_app;--> statement-breakpoint

-- 2. Policy. FOR SELECT only — the same membership predicate, and no write
--    policy of any kind, so writes have nothing permissive to match.
DROP POLICY IF EXISTS "users_via_membership" ON "users";--> statement-breakpoint
CREATE POLICY "users_visible_via_membership" ON "users" FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM memberships m
      WHERE m.user_id = users.id AND m.org_id = app.current_org()
    )
  );
