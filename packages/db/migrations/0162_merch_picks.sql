-- 0162 — "MY SELECTED MOVIE MERCHANDISE" (the teacher's 4 December Movie
-- Merchandise tabs: "Your picks for the film").
--
-- A person's picks from the studio's merchandise designs, kept per person, as
-- his tab keeps them per viewer. A pick is the design itself, by its id; the
-- design removed takes its picks with it, and so does the person.
--
-- No CHECK: every column is a key or a time.

CREATE TABLE "merch_picks" (
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"design_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merch_picks_pkey" PRIMARY KEY ("user_id", "design_id")
);--> statement-breakpoint
ALTER TABLE "merch_picks" ADD CONSTRAINT "merch_picks_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "merch_picks" ADD CONSTRAINT "merch_picks_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "merch_picks" ADD CONSTRAINT "merch_picks_design_id_fk" FOREIGN KEY ("design_id") REFERENCES "merchandise_designs"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "merch_picks_org_idx" ON "merch_picks" ("org_id", "user_id", "created_at" DESC);--> statement-breakpoint
ALTER TABLE "merch_picks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "merch_picks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "merch_picks_org_isolation" ON "merch_picks" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
