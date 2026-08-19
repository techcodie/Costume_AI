-- SHOOT TIME: eighths times a rate the production sets.
--
-- ── WHY PAGES PER DAY, AND NOT MINUTES PER EIGHTH ──
--
-- A 1st AD schedules in PAGES PER DAY. "That's a four-page day" is the unit a
-- production negotiates, argues about and plans against, and it is the number
-- somebody in that role can answer without converting anything.
--
-- Minutes per eighth is not a production input at all. The page-per-minute rule
-- is a rule of thumb about SCREEN time, it is roughly fixed, and nobody sets
-- it — asking a production to enter it would invite false precision on a
-- constant, and would quietly encourage reading a screen-time figure as a
-- shooting-time one. Those differ by more than an order of magnitude and the
-- ratio is not stable: a one-page dialogue scene can shoot in two hours and a
-- one-page action scene in two days.
--
-- Shoot time is also the quantity a costume department acts on: how many days a
-- location runs, how long a costume is in play, when a fitting has to happen.
--
-- ── STORED IN EIGHTHS PER DAY, INTEGER ──
--
-- Pages per day is what the UI asks for, because that is what people say. It is
-- stored multiplied by eight, because eighths are what the parser measures and
-- an integer here means the arithmetic is exact. Four pages a day is 32. Three
-- and a half is 28. Same discipline as the money columns: minor units, never a
-- float.
--
-- ── NULLABLE, AND THAT IS THE POINT ──
--
-- Every other rate column defaults to 0. This one must not, because 0 pages per
-- day is not a rate — it is a division by zero, and a default would make
-- "nobody has said" indistinguishable from a real answer. NULL means CANNOT
-- ESTIMATE, which is a thing the page says out loud.

ALTER TABLE "rate_cards"
  ADD COLUMN "shoot_eighths_per_day" integer;--> statement-breakpoint

-- Strictly positive when present. A zero or negative rate is not a slow shoot,
-- it is a broken input, and it would divide.
ALTER TABLE "rate_cards"
  ADD CONSTRAINT "rate_cards_shoot_rate_positive"
  CHECK ("shoot_eighths_per_day" IS NULL OR "shoot_eighths_per_day" > 0);--> statement-breakpoint

COMMENT ON COLUMN "rate_cards"."shoot_eighths_per_day" IS
  'Shooting pace in EIGHTHS per day; the UI asks for pages per day and multiplies by eight. NULL means nobody has set it, which renders as CANNOT ESTIMATE and never as zero.';
