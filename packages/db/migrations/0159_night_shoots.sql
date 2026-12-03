-- 0159 — NIGHT SHOOTS: a shoot day can wrap after midnight.
--
-- 0151's schedule_events_times_ordered asked for `ends_at > starts_at` on two
-- `time` columns, so a night shoot — general call 18:00, wrap 02:00 — was
-- refused. A unit that works through the night is ordinary, and the time
-- columns carry no date of their own.
--
-- The rule now: an end EARLIER than the start is the next day. An end EQUAL to
-- the start stays refused: a zero-length booking and a 24-hour one read the same,
-- and neither is something anybody means. NULL is decided first, as before: an
-- end with no start is refused (`starts_at IS NOT NULL` is total), and with no
-- end there is nothing to compare.
ALTER TABLE "schedule_events" DROP CONSTRAINT "schedule_events_times_ordered";--> statement-breakpoint
ALTER TABLE "schedule_events" ADD CONSTRAINT "schedule_events_times_ordered"
  CHECK ("ends_at" IS NULL OR ("starts_at" IS NOT NULL AND "ends_at" <> "starts_at"));
