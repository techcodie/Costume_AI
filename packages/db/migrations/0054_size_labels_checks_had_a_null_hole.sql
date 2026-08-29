-- TWO CONSTRAINTS 0048 WROTE WERE SATISFIED BY UNKNOWN.
--
-- ── HOLE ONE: "nonempty" admitted the empty array ──
--
-- 0048 wrote:
--
--     CHECK (array_length("size_labels", 1) > 0)
--
-- `array_length` of an EMPTY array is NULL in Postgres, not 0 — the function
-- has no dimension to report. So for `size_labels = '{}'`:
--
--     array_length('{}', 1) > 0   ->   NULL > 0   ->   UNKNOWN
--
-- and a CHECK satisfied by UNKNOWN admits the row. The constraint named
-- "nonempty" did not refuse an empty array; `size_labels` is NOT NULL, which
-- says nothing about its length.
--
-- Fix: `cardinality()`, not `array_length()`. `cardinality` of an empty array
-- is 0, a real integer, so `cardinality(size_labels) > 0` is FALSE — not
-- UNKNOWN — on the row this exists to refuse.
--
-- ── HOLE TWO: "base is one of the sizes" admitted a base absent from the list ──
--
-- 0048 wrote:
--
--     CHECK ("base_size_label" = any("size_labels"))
--
-- `x = ANY(arr)` is `x = arr[1] OR x = arr[2] OR ...`. If `base_size_label`
-- matches none of them AND the array holds a NULL element, every disjunct is
-- FALSE or UNKNOWN and none is TRUE, so the OR is UNKNOWN rather than FALSE —
-- satisfied. `size_labels` being NOT NULL bounds the array, not its elements;
-- nothing stops `ARRAY['S', NULL]` from being written.
--
-- Fix, same shape as 0032's `costume_looks_scene_keys_are_derived` guard:
-- refuse a NULL element outright with a total, NULL-element-proof predicate
-- (`array_position(size_labels, NULL) IS NULL`) before the membership test —
-- a stray NULL in the list is not a label anybody chose, and the membership
-- check has no way to be honest while one is present.
--
-- Not caught by review. Caught by `constraints.test.ts`, which refuses to let
-- a new CHECK exist until somebody has audited it for this — the guard doing
-- the job it was written for.

ALTER TABLE "measurement_specifications"
  DROP CONSTRAINT "measurement_specifications_sizes_nonempty";--> statement-breakpoint

ALTER TABLE "measurement_specifications"
  ADD CONSTRAINT "measurement_specifications_sizes_nonempty"
  CHECK (cardinality("size_labels") > 0);--> statement-breakpoint

ALTER TABLE "measurement_specifications"
  DROP CONSTRAINT "measurement_specifications_base_in_sizes";--> statement-breakpoint

ALTER TABLE "measurement_specifications"
  ADD CONSTRAINT "measurement_specifications_base_in_sizes"
  CHECK (
    array_position("size_labels", NULL) IS NULL
    AND "base_size_label" = any("size_labels")
  );
