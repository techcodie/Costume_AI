-- RLS WAS ENABLED AND NOT FORCED, WHICH IS NOT ISOLATION.
--
-- `ENABLE ROW LEVEL SECURITY` does not apply to the table's OWNER, and the
-- application connects as the owner. So 0042 created a table whose policy
-- existed and never fired: a contextless read returned rows, across orgs.
--
-- Caught by `rls.test.ts` — "garment_states does not FORCE RLS" and
-- "garment_states allowed a contextless read" — in the same run it was
-- written. Every other tenant table in this schema is FORCED, which is why
-- the test knew to look.
--
-- Appended rather than editing 0042: a migration that has run is a record of
-- what happened, and rewriting it would make the history disagree with the
-- database it produced.

ALTER TABLE "garment_states" FORCE ROW LEVEL SECURITY;
