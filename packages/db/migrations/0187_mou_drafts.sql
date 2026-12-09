-- 0187 · sir's 7 December MOU: "describe the deal in your own words. The
-- studio drafts the MOU clause by clause for you to review."
--
-- A draft is one agreement a studio is writing: which kind it is, the terms a
-- person gave, and the five clauses drawn from them. The clauses are drafted
-- by the API from fixed templates in code (apps/api/src/mou/draft.ts), the
-- same terms giving the same words every time. No model writes them.
--
--   mou_drafts    kind      designer_house | tailor_designer | vendor_supply:
--                           his three agreements
--                 title     what the person calls it
--                 terms     the deal as typed: the parties, the work, the fee,
--                           the dates, the delivery and what happens if it
--                           slips. A JSON object; the API reads it, checks it
--                           and is the only writer
--   mou_clauses   one row per clause, his five in his order: parties, scope,
--                 fee, timeline, confidentiality. `position` is the order and
--                 is unique in a draft, so the document reads the same way
--                 every time it is opened.
--                 edited    false while the body is the drafted text; true
--                           once a person changed it, with who and when. A
--                           change of terms redrafts only the clauses nobody
--                           edited — a person's words are never overwritten
--   mou_shares    the team members a draft was shared with, once each. A
--                 share sends the studio's notification (notifyUsers); the
--                 person shared with reads the draft.
--
-- No production column: an MOU names its parties and work in its own terms,
-- and nothing here is read by a production's pages.
--
-- No column has a DEFAULT a write path relies on except the times. Every CHECK
-- decides its NULL first.

CREATE TABLE "mou_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"terms" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mou_drafts_kind_valid" CHECK ("kind" IS NOT NULL AND "kind" IN ('designer_house', 'tailor_designer', 'vendor_supply')),
	CONSTRAINT "mou_drafts_title_usable" CHECK ("title" IS NOT NULL AND btrim("title") <> '' AND length("title") <= 160),
	CONSTRAINT "mou_drafts_terms_object" CHECK ("terms" IS NOT NULL AND jsonb_typeof("terms") = 'object')
);--> statement-breakpoint
CREATE TABLE "mou_clauses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"draft_id" uuid NOT NULL,
	"key" text NOT NULL,
	"position" integer NOT NULL,
	"heading" text NOT NULL,
	"body" text NOT NULL,
	"edited" boolean NOT NULL,
	"edited_by" uuid,
	"edited_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mou_clauses_key_valid" CHECK ("key" IS NOT NULL AND "key" IN ('parties', 'scope', 'fee', 'timeline', 'confidentiality')),
	CONSTRAINT "mou_clauses_position_valid" CHECK ("position" IS NOT NULL AND "position" BETWEEN 0 AND 4),
	CONSTRAINT "mou_clauses_heading_usable" CHECK ("heading" IS NOT NULL AND btrim("heading") <> '' AND length("heading") <= 120),
	CONSTRAINT "mou_clauses_body_usable" CHECK ("body" IS NOT NULL AND btrim("body") <> '' AND length("body") <= 6000),
	-- Edited says who and when; drafted text names nobody. Both arms decide every NULL.
	CONSTRAINT "mou_clauses_edit_whole" CHECK (
		("edited" IS NOT NULL AND "edited" = false AND "edited_by" IS NULL AND "edited_at" IS NULL)
		OR ("edited" IS NOT NULL AND "edited" = true AND "edited_by" IS NOT NULL AND "edited_at" IS NOT NULL)
	)
);--> statement-breakpoint
CREATE TABLE "mou_shares" (
	"draft_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"shared_by" uuid NOT NULL,
	"shared_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mou_shares_pk" PRIMARY KEY ("draft_id", "user_id")
);--> statement-breakpoint
ALTER TABLE "mou_drafts" ADD CONSTRAINT "mou_drafts_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "mou_drafts" ADD CONSTRAINT "mou_drafts_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "mou_clauses" ADD CONSTRAINT "mou_clauses_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "mou_clauses" ADD CONSTRAINT "mou_clauses_draft_id_fk" FOREIGN KEY ("draft_id") REFERENCES "mou_drafts"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "mou_clauses" ADD CONSTRAINT "mou_clauses_edited_by_fk" FOREIGN KEY ("edited_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "mou_shares" ADD CONSTRAINT "mou_shares_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "mou_shares" ADD CONSTRAINT "mou_shares_draft_id_fk" FOREIGN KEY ("draft_id") REFERENCES "mou_drafts"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "mou_shares" ADD CONSTRAINT "mou_shares_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "mou_shares" ADD CONSTRAINT "mou_shares_shared_by_fk" FOREIGN KEY ("shared_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "mou_clauses_one_key" ON "mou_clauses" USING btree ("draft_id", "key");--> statement-breakpoint
CREATE UNIQUE INDEX "mou_clauses_one_position" ON "mou_clauses" USING btree ("draft_id", "position");--> statement-breakpoint
CREATE INDEX "mou_drafts_org_idx" ON "mou_drafts" USING btree ("org_id", "updated_at" DESC);--> statement-breakpoint
CREATE INDEX "mou_shares_user_idx" ON "mou_shares" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "mou_drafts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "mou_drafts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "mou_drafts_org_isolation" ON "mou_drafts" FOR ALL
	USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint
ALTER TABLE "mou_clauses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "mou_clauses" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "mou_clauses_org_isolation" ON "mou_clauses" FOR ALL
	USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint
ALTER TABLE "mou_shares" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "mou_shares" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "mou_shares_org_isolation" ON "mou_shares" FOR ALL
	USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());
