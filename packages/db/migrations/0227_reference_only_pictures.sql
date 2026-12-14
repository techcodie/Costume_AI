-- 0227: Reference-only pictures, the consent form, and Pinterest shown by Pinterest (sir, 14 December 2026).
--
-- Sir's rule: "any image they work on moodboard with our features they can't publish it online on our web portal",
-- with a consent form, and Pinterest without an app of ours (nothing asked of Pinterest, nothing copied from it).
--
--   1. reference_only_pictures — every picture that has been on a mood board or in the Image workspace, and every
--      picture the studio's AI made from one, by its sha256. Filled by TRIGGERS on the tables those pictures live in,
--      so a writer that forgets cannot leave one out, and APPEND-ONLY, so a picture taken off a board stays marked:
--      "it was on a mood board" is a fact about the picture, not about where it is now. Global, not per studio: the
--      same bytes uploaded again, in this studio or another, are the same picture.
--   2. The portal refuses one. A trigger on each table a public page is built from (the Community's portfolios and
--      portraits, gig pictures, Marketplace listing and portfolio pictures, the CMS's pictures) raises before the row
--      is written, so no route — today's or a later one — can publish one.
--   3. reference_consents — the consent form, once per person and studio and per version of its words.
--   4. pinterest_links — a Pinterest pin, board or profile link a person keeps; the page shows it with Pinterest's own
--      embed, so nothing from Pinterest is stored here but the address.

-- ── 1. THE REGISTER ─────────────────────────────────────────────────────────
CREATE TABLE "reference_only_pictures" (
	"sha256" text PRIMARY KEY NOT NULL,
	-- Where it was first seen: for whoever has to explain a refusal, never shown as a reason to publish.
	"origin" text NOT NULL,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reference_only_pictures_sha256_shape" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "reference_only_pictures_origin_valid" CHECK ("origin" IN (
		'moodboard', 'moodboard_edited', 'moodboard_ai_edit', 'workspace_reference', 'workspace_ai',
		'reference_board', 'reference_board_ai', 'personal_board', 'design_concept'))
);--> statement-breakpoint
ALTER TABLE "reference_only_pictures" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reference_only_pictures" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a sha256 is 64 hex digits, never an organisation's id, so the application role sees no row.
CREATE POLICY "reference_only_pictures_functions_only" ON "reference_only_pictures" FOR SELECT USING ("sha256" = app.current_org()::text);--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "reference_only_pictures" FROM costume_app;--> statement-breakpoint

-- A design concept drawn from a mood board picture's notes is stored under a nonce key (0081), so it had no hash to
-- match on. From here its bytes' sha256 is kept beside it. Concepts drawn before this have none and are not matched.
ALTER TABLE "design_request_concepts" ADD COLUMN "sha256" text;--> statement-breakpoint
-- NULL first, as its own arm: a concept drawn before 0227.
ALTER TABLE "design_request_concepts" ADD CONSTRAINT "design_request_concepts_sha256_shape" CHECK ("sha256" IS NULL OR "sha256" ~ '^[0-9a-f]{64}$');--> statement-breakpoint

-- Marks one picture. NULL is nothing to mark (an edited look not uploaded yet, a brief with no picture).
CREATE OR REPLACE FUNCTION app.mark_reference_only(p_sha text, p_origin text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO public.reference_only_pictures (sha256, origin)
  SELECT p_sha, p_origin WHERE p_sha IS NOT NULL
  ON CONFLICT (sha256) DO NOTHING
$$;--> statement-breakpoint

-- One trigger function for every table a reference picture lives in. AFTER the row is written: the row itself
-- decides what is marked, and a refused row marks nothing.
CREATE OR REPLACE FUNCTION app.reference_only_mark() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_TABLE_NAME = 'moodboard_images' THEN
    PERFORM app.mark_reference_only(NEW.content_hash, 'moodboard');
    PERFORM app.mark_reference_only(NEW.edited_sha256, 'moodboard_edited');
  ELSIF TG_TABLE_NAME = 'moodboard_image_edits' THEN
    PERFORM app.mark_reference_only(NEW.content_hash, 'moodboard_ai_edit');
  ELSIF TG_TABLE_NAME = 'image_briefs' THEN
    PERFORM app.mark_reference_only((SELECT f.sha256 FROM public.org_files f WHERE f.id = NEW.reference_file_id), 'workspace_reference');
  ELSIF TG_TABLE_NAME = 'image_generations' THEN
    -- Only a picture drawn in the Image workspace (from a brief). The Look studio's and hairstyles' text-only
    -- pictures are not mood board work; a Pinterest mood board's are marked through reference_board_generations.
    IF NEW.brief_id IS NOT NULL THEN
      PERFORM app.mark_reference_only((SELECT f.sha256 FROM public.org_files f WHERE f.id = NEW.file_id), 'workspace_ai');
    END IF;
  ELSIF TG_TABLE_NAME = 'reference_board_items' THEN
    PERFORM app.mark_reference_only((SELECT f.sha256 FROM public.org_files f WHERE f.id = NEW.file_id), 'reference_board');
  ELSIF TG_TABLE_NAME = 'reference_board_generations' THEN
    PERFORM app.mark_reference_only((SELECT f.sha256 FROM public.image_generations g JOIN public.org_files f ON f.id = g.file_id
      WHERE g.id = NEW.generation_id), 'reference_board_ai');
  ELSIF TG_TABLE_NAME = 'personal_board_images' THEN
    PERFORM app.mark_reference_only((SELECT f.sha256 FROM public.org_files f WHERE f.id = NEW.file_id), 'personal_board');
  ELSIF TG_TABLE_NAME = 'design_request_concepts' THEN
    PERFORM app.mark_reference_only(NEW.sha256, 'design_concept');
  ELSE
    -- A trigger attached to a table this function does not know is a mistake in a migration, not a picture to skip.
    RAISE EXCEPTION 'app.reference_only_mark() does not know the table %', TG_TABLE_NAME;
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint

CREATE TRIGGER "moodboard_images_reference_only_mark" AFTER INSERT OR UPDATE OF "content_hash", "edited_sha256" ON "moodboard_images"
  FOR EACH ROW EXECUTE FUNCTION app.reference_only_mark();--> statement-breakpoint
CREATE TRIGGER "moodboard_image_edits_reference_only_mark" AFTER INSERT ON "moodboard_image_edits"
  FOR EACH ROW EXECUTE FUNCTION app.reference_only_mark();--> statement-breakpoint
CREATE TRIGGER "image_briefs_reference_only_mark" AFTER INSERT OR UPDATE OF "reference_file_id" ON "image_briefs"
  FOR EACH ROW EXECUTE FUNCTION app.reference_only_mark();--> statement-breakpoint
CREATE TRIGGER "image_generations_reference_only_mark" AFTER INSERT ON "image_generations"
  FOR EACH ROW EXECUTE FUNCTION app.reference_only_mark();--> statement-breakpoint
CREATE TRIGGER "reference_board_items_reference_only_mark" AFTER INSERT OR UPDATE OF "file_id" ON "reference_board_items"
  FOR EACH ROW EXECUTE FUNCTION app.reference_only_mark();--> statement-breakpoint
CREATE TRIGGER "reference_board_generations_reference_only_mark" AFTER INSERT ON "reference_board_generations"
  FOR EACH ROW EXECUTE FUNCTION app.reference_only_mark();--> statement-breakpoint
CREATE TRIGGER "personal_board_images_reference_only_mark" AFTER INSERT OR UPDATE OF "file_id" ON "personal_board_images"
  FOR EACH ROW EXECUTE FUNCTION app.reference_only_mark();--> statement-breakpoint
CREATE TRIGGER "design_request_concepts_reference_only_mark" AFTER INSERT OR UPDATE OF "sha256" ON "design_request_concepts"
  FOR EACH ROW EXECUTE FUNCTION app.reference_only_mark();--> statement-breakpoint

-- What is already there. The same eight sources the triggers watch, so the register starts whole.
INSERT INTO "reference_only_pictures" ("sha256", "origin")
SELECT DISTINCT ON (sha) sha, origin FROM (
	SELECT "content_hash" AS sha, 'moodboard' AS origin, 1 AS rank FROM "moodboard_images"
	UNION ALL SELECT "edited_sha256", 'moodboard_edited', 2 FROM "moodboard_images" WHERE "edited_sha256" IS NOT NULL
	UNION ALL SELECT "content_hash", 'moodboard_ai_edit', 3 FROM "moodboard_image_edits"
	UNION ALL SELECT f."sha256", 'workspace_reference', 4 FROM "image_briefs" b JOIN "org_files" f ON f."id" = b."reference_file_id"
	UNION ALL SELECT f."sha256", 'workspace_ai', 5 FROM "image_generations" g JOIN "org_files" f ON f."id" = g."file_id" WHERE g."brief_id" IS NOT NULL
	UNION ALL SELECT f."sha256", 'reference_board', 6 FROM "reference_board_items" i JOIN "org_files" f ON f."id" = i."file_id"
	UNION ALL SELECT f."sha256", 'reference_board_ai', 7 FROM "reference_board_generations" r
		JOIN "image_generations" g ON g."id" = r."generation_id" JOIN "org_files" f ON f."id" = g."file_id"
	UNION ALL SELECT f."sha256", 'personal_board', 8 FROM "personal_board_images" p JOIN "org_files" f ON f."id" = p."file_id"
) s
ORDER BY sha, rank
ON CONFLICT ("sha256") DO NOTHING;--> statement-breakpoint

-- ── 2. THE PORTAL REFUSES ONE ───────────────────────────────────────────────
-- Raised as 0133's archived refusal is: a named state the API answers with its sentence (apps/api/src/app.ts).
CREATE OR REPLACE FUNCTION app.reference_only_refuses() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_sha text;
BEGIN
  IF TG_TABLE_NAME = 'portfolio_works' THEN
    SELECT f.sha256 INTO v_sha FROM public.org_files f WHERE f.id = NEW.file_id;
  ELSIF TG_TABLE_NAME = 'freelancer_portfolios' THEN
    SELECT f.sha256 INTO v_sha FROM public.org_files f WHERE f.id = NEW.portrait_file_id;
  ELSIF TG_TABLE_NAME = 'lead_pictures' THEN
    SELECT f.sha256 INTO v_sha FROM public.org_files f WHERE f.id = NEW.file_id;
  ELSIF TG_TABLE_NAME = 'library_items' OR TG_TABLE_NAME = 'cms_images' THEN
    v_sha := NEW.sha256;
  ELSE
    RAISE EXCEPTION 'app.reference_only_refuses() does not know the table %', TG_TABLE_NAME;
  END IF;
  IF v_sha IS NOT NULL AND EXISTS (SELECT 1 FROM public.reference_only_pictures r WHERE r.sha256 = v_sha) THEN
    RAISE EXCEPTION 'This picture has been on a mood board or in the Image workspace. Those pictures are for reference only and cannot be published on the portal.'
      USING ERRCODE = 'object_not_in_prerequisite_state', CONSTRAINT = 'reference_only_picture';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint

-- The Community: a portfolio's works and its portrait are copied to public_portfolio_works / public_portfolios.
CREATE TRIGGER "portfolio_works_reference_only" BEFORE INSERT OR UPDATE OF "file_id" ON "portfolio_works"
  FOR EACH ROW EXECUTE FUNCTION app.reference_only_refuses();--> statement-breakpoint
CREATE TRIGGER "freelancer_portfolios_reference_only" BEFORE INSERT OR UPDATE OF "portrait_file_id" ON "freelancer_portfolios"
  FOR EACH ROW WHEN (NEW."portrait_file_id" IS NOT NULL) EXECUTE FUNCTION app.reference_only_refuses();--> statement-breakpoint
-- Gigs: a lead's pictures are copied to public_leads.picture_keys.
CREATE TRIGGER "lead_pictures_reference_only" BEFORE INSERT OR UPDATE OF "file_id" ON "lead_pictures"
  FOR EACH ROW EXECUTE FUNCTION app.reference_only_refuses();--> statement-breakpoint
-- The Marketplace: a listing's pictures are read by app.public_listing_images; a talent portfolio's are shown to
-- other studios with the profile.
CREATE TRIGGER "library_items_reference_only" BEFORE INSERT OR UPDATE OF "sha256", "library" ON "library_items"
  FOR EACH ROW WHEN (NEW."library" IN ('listing', 'portfolio') AND NEW."sha256" IS NOT NULL) EXECUTE FUNCTION app.reference_only_refuses();--> statement-breakpoint
-- The CMS: every picture on the public site, the Shop, the Design Studio library and Merchandise is a cms_images row.
CREATE TRIGGER "cms_images_reference_only" BEFORE INSERT OR UPDATE OF "sha256" ON "cms_images"
  FOR EACH ROW EXECUTE FUNCTION app.reference_only_refuses();--> statement-breakpoint

-- Asked before a picture is chosen, so the person is told before they try: true when this picture is reference-only.
CREATE OR REPLACE FUNCTION app.is_reference_only(p_sha text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT p_sha IS NOT NULL AND EXISTS (SELECT 1 FROM public.reference_only_pictures r WHERE r.sha256 = p_sha)
$$;--> statement-breakpoint

-- ── 3. THE CONSENT FORM ─────────────────────────────────────────────────────
CREATE TABLE "reference_consents" (
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	-- The date its words were written, e.g. 2026-12-14. New words, a new version: everybody is asked again.
	"version" text NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reference_consents_pk" PRIMARY KEY ("org_id", "user_id", "version"),
	CONSTRAINT "reference_consents_version_shape" CHECK ("version" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
);--> statement-breakpoint
ALTER TABLE "reference_consents" ADD CONSTRAINT "reference_consents_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "reference_consents" ADD CONSTRAINT "reference_consents_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "reference_consents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reference_consents" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "reference_consents_org_isolation" ON "reference_consents" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
-- A consent is a record of what somebody agreed to and when: never edited, never taken back by the application.
REVOKE UPDATE, DELETE ON "reference_consents" FROM costume_app;--> statement-breakpoint

-- ── 4. PINTEREST, SHOWN BY PINTEREST ────────────────────────────────────────
CREATE TABLE "pinterest_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"added_by" uuid NOT NULL,
	-- The board on the Pinterest mood board page it is shown on; NULL is the person's own Pinterest tab on Moodboards.
	"reference_board_id" uuid,
	"kind" text NOT NULL,
	-- Always the canonical address the embed is drawn from (apps/api/src/moodboards/pinterest-url.ts).
	"url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pinterest_links_kind_valid" CHECK ("kind" IN ('pin', 'board', 'profile')),
	-- kind and url are NOT NULL, so every arm is total.
	CONSTRAINT "pinterest_links_url_canonical" CHECK (
		("kind" = 'pin' AND "url" ~ '^https://www\.pinterest\.com/pin/[0-9]{1,25}/$')
		OR ("kind" = 'board' AND "url" ~ '^https://www\.pinterest\.com/[A-Za-z0-9_]{3,30}/[A-Za-z0-9_%.-]{1,120}/$')
		OR ("kind" = 'profile' AND "url" ~ '^https://www\.pinterest\.com/[A-Za-z0-9_]{3,30}/$'))
);--> statement-breakpoint
ALTER TABLE "pinterest_links" ADD CONSTRAINT "pinterest_links_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "pinterest_links" ADD CONSTRAINT "pinterest_links_added_by_fk" FOREIGN KEY ("added_by") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "pinterest_links" ADD CONSTRAINT "pinterest_links_reference_board_id_fk" FOREIGN KEY ("reference_board_id") REFERENCES "reference_boards"("id") ON DELETE cascade;--> statement-breakpoint
-- The same link once in one place: once on a board, once on a person's own tab.
CREATE UNIQUE INDEX "pinterest_links_once_on_board" ON "pinterest_links" ("reference_board_id", "url") WHERE "reference_board_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "pinterest_links_once_for_person" ON "pinterest_links" ("org_id", "added_by", "url") WHERE "reference_board_id" IS NULL;--> statement-breakpoint
ALTER TABLE "pinterest_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pinterest_links" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "pinterest_links_org_isolation" ON "pinterest_links" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

REVOKE ALL ON FUNCTION app.mark_reference_only(text, text), app.reference_only_mark(), app.reference_only_refuses() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.is_reference_only(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.is_reference_only(text) TO costume_app;
