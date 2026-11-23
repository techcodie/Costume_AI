-- 0135 · Preview36 completion, Design Studio (23 November 2026).
--
-- ── 1. Made to measure: the order of a person's pinned references ──
--
-- preview36's Made to Measure board (8441–8485) says "drag to reorder". The
-- order is ONE ROW PER PERSON holding the pins' ids in the order a designer
-- arranged them — identities, never positions: a client sends the ids it shows,
-- in order, and nothing anywhere stores "the third one".
--
-- A person is a character, an actor (`performers`) or a personal client,
-- exactly one. Their pins are, as 0106 already decided, the character's
-- moodboard images (a character is not an owner of `m2m` library items) or the
-- actor's or client's `m2m` library items. Which table a pin id names follows
-- from the person's kind; the API checks every id is one of that person's own
-- pins before it writes.
--
-- Every id here names a row nothing regenerates: library items and moodboard
-- images are written by people, and a character row survives a re-parse (it
-- is upserted on `(project_id, normalized)`). A pin deleted later leaves its id
-- behind, and the read drops it, because that pin is gone — an absence that is
-- true. A pin not in the list (added after the arranging) reads first, the way
-- an unarranged board reads newest-first.
--
-- Deleting the person deletes their order (cascade): the order has no meaning
-- without them.
CREATE TABLE "m2m_pin_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"character_id" uuid,
	"performer_id" uuid,
	"personal_client_id" uuid,
	"pin_ids" uuid[] NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Total predicates only (IS [NOT] NULL), so no arm can go UNKNOWN.
	CONSTRAINT "m2m_pin_orders_one_person" CHECK (
	  ("character_id" IS NOT NULL AND "performer_id" IS NULL AND "personal_client_id" IS NULL)
	  OR ("character_id" IS NULL AND "performer_id" IS NOT NULL AND "personal_client_id" IS NULL)
	  OR ("character_id" IS NULL AND "performer_id" IS NULL AND "personal_client_id" IS NOT NULL)
	),
	-- NULL decided first; `array_position(…, NULL)` finds a NULL element (it
	-- compares IS NOT DISTINCT FROM) and returns NULL when there is none.
	CONSTRAINT "m2m_pin_orders_pins_usable" CHECK (
	  "pin_ids" IS NOT NULL AND cardinality("pin_ids") <= 500 AND array_position("pin_ids", NULL) IS NULL
	)
);--> statement-breakpoint
ALTER TABLE "m2m_pin_orders" ADD CONSTRAINT "m2m_pin_orders_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "m2m_pin_orders" ADD CONSTRAINT "m2m_pin_orders_character_id_fk"
  FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "m2m_pin_orders" ADD CONSTRAINT "m2m_pin_orders_performer_id_fk"
  FOREIGN KEY ("performer_id") REFERENCES "performers"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "m2m_pin_orders" ADD CONSTRAINT "m2m_pin_orders_personal_client_id_fk"
  FOREIGN KEY ("personal_client_id") REFERENCES "personal_clients"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "m2m_pin_orders" ADD CONSTRAINT "m2m_pin_orders_updated_by_users_id_fk"
  FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "m2m_pin_orders_character_once" ON "m2m_pin_orders" ("character_id") WHERE "character_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "m2m_pin_orders_performer_once" ON "m2m_pin_orders" ("performer_id") WHERE "performer_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "m2m_pin_orders_client_once" ON "m2m_pin_orders" ("personal_client_id") WHERE "personal_client_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "m2m_pin_orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "m2m_pin_orders" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "m2m_pin_orders_org_isolation" ON "m2m_pin_orders" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

-- ── 2. Movie Merchandise: caps, mugs and posters ──
--
-- preview36's merchandise studio (17928–17975) lists six categories; the app
-- had T-shirt, hoodie, sweatshirt, pyjama and bag. Caps, mugs and posters join
-- them, each drawn in `apps/web/lib/merch-garments.ts` like the others. The
-- five stay. A styling save's garment (0106, `library_items_styling_is_whole`)
-- is NOT widened: a try-on dresses a person, and a mug or a poster is not worn.
ALTER TABLE "merchandise_products" DROP CONSTRAINT "merchandise_products_type_valid";--> statement-breakpoint
ALTER TABLE "merchandise_products" ADD CONSTRAINT "merchandise_products_type_valid" CHECK (
  "product_type" IS NOT NULL
  AND "product_type" IN ('tshirt', 'hoodie', 'sweatshirt', 'pyjama', 'bag', 'cap', 'mug', 'poster')
);
