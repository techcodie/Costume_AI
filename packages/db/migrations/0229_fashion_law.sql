-- 0229: Sir's Fashion Law Library (16 December 2026): what a person keeps while they use it.
--
-- The library itself — eleven books, 202 chapters — is not stored here. It is sir's text, generated into the API
-- from his file (apps/api/src/fashion-law/library-data.ts). A chapter is named by its code (DA-2a), the library's
-- own identity, which nothing here can regenerate.
--
-- Everything below is ONE PERSON'S, in one studio. Each policy is the studio AND the acting user (app.actor(),
-- 0126), so a query that forgets `user_id =` still reads nothing of a colleague's.
--
--   1. law_drafts    the design being filed (the dossier, with its matter), the notice letter, and the
--                    "If someone copies you" checklist: one of each, kept as the page's own object.
--   2. law_matters   a matter put aside by "Start a new design": still a chip the questions can be about.
--   3. law_answers   an answer saved from the thread: the question, the answer, the chapters it was written from,
--                    and whether the library wrote it or a model did (and which).
--   4. law_images    a picture added to a dossier or a matter, by its bytes' sha256; the bytes are in storage under
--                    fashion-law/<org>/<sha256>. JPEG only: the PDF a dossier exports to embeds JPEG as it is.
--   5. law_reviews   a dossier sent for review — to the Styleit team or the Admin, who read it in Consult us
--                    ▸ Design reviews and answer it there — or downloaded to hand a lawyer, which is recorded only.

-- ── 1. DRAFTS ────────────────────────────────────────────────────────────────
CREATE TABLE "law_drafts" (
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"body" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "law_drafts_pk" PRIMARY KEY ("org_id", "user_id", "kind"),
	CONSTRAINT "law_drafts_kind_valid" CHECK ("kind" IN ('dossier', 'letter', 'checks')),
	CONSTRAINT "law_drafts_body_object" CHECK (jsonb_typeof("body") = 'object')
);--> statement-breakpoint

-- ── 2. MATTERS PUT ASIDE ─────────────────────────────────────────────────────
CREATE TABLE "law_matters" (
	-- The matter's own id, minted when it was started, so a chip keeps its identity when it is put aside.
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"matter" jsonb NOT NULL,
	"put_aside_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- coalesce makes each test total: a matter with no name key is FALSE, never UNKNOWN.
	CONSTRAINT "law_matters_matter_named" CHECK (jsonb_typeof("matter") = 'object'
		AND coalesce(jsonb_typeof("matter" -> 'name'), '') = 'string'
		AND btrim(coalesce("matter" ->> 'name', '')) <> '')
);--> statement-breakpoint

-- ── 3. SAVED ANSWERS ─────────────────────────────────────────────────────────
CREATE TABLE "law_answers" (
	-- The thread item's id, so the thread's Save button knows an answer is saved, and Remove finds it.
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"chapters" text[] NOT NULL,
	-- The matter's name when it was asked: words to show, not a reference.
	"matter" text DEFAULT '' NOT NULL,
	"written_by" text NOT NULL,
	"model_label" text,
	"asked_on" date NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "law_answers_question_usable" CHECK (btrim("question") <> '' AND length("question") <= 1000),
	CONSTRAINT "law_answers_answer_usable" CHECK (btrim("answer") <> '' AND length("answer") <= 8000),
	-- One to eight codes, one per element. The joined text alone is not enough: array_to_string skips a NULL element,
	-- and an element holding the separator ('DA-1|DA-2') joins into what reads as two codes. So the joined text must
	-- split back into exactly as many parts as the array has elements. One dimension: a nested array joins flat too.
	-- (array_position, which would find a NULL, raises on a nested array rather than refusing it by name.)
	CONSTRAINT "law_answers_chapters_are_codes" CHECK (cardinality("chapters") BETWEEN 1 AND 8
		AND coalesce(array_ndims("chapters"), 0) = 1
		AND cardinality(string_to_array(array_to_string("chapters", '|'), '|')) = cardinality("chapters")
		AND array_to_string("chapters", '|') ~ '^[A-Z]{2}-[0-9A-Za-z-]{1,12}(\|[A-Z]{2}-[0-9A-Za-z-]{1,12})*$'),
	CONSTRAINT "law_answers_matter_short" CHECK (length("matter") <= 200),
	CONSTRAINT "law_answers_written_by_valid" CHECK ("written_by" IN ('library', 'model')),
	-- A model's answer names the model; the library's names none. IS NOT NULL first, so a NULL label is FALSE.
	-- Each arm speaks only of its own writer, so a writer neither names is written_by_valid's to refuse, by name.
	CONSTRAINT "law_answers_model_named_iff_model" CHECK (
		("written_by" <> 'model' OR ("model_label" IS NOT NULL AND btrim("model_label") <> ''))
		AND ("written_by" <> 'library' OR "model_label" IS NULL))
);--> statement-breakpoint
CREATE INDEX "law_answers_person" ON "law_answers" ("org_id", "user_id", "saved_at" DESC);--> statement-breakpoint

-- ── 4. PICTURES ──────────────────────────────────────────────────────────────
CREATE TABLE "law_images" (
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"sha256" text NOT NULL,
	"media_type" text NOT NULL,
	"bytes" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Where the picture is stored, derived, never written: named so, a studio's closing finds and deletes it
	-- with every other stored file (app.org_storage_keys reads every storage_key column).
	"storage_key" text GENERATED ALWAYS AS ('fashion-law/' || org_id::text || '/' || sha256) STORED,
	CONSTRAINT "law_images_pk" PRIMARY KEY ("org_id", "user_id", "sha256"),
	CONSTRAINT "law_images_sha256_shape" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "law_images_media_type_valid" CHECK ("media_type" = 'image/jpeg'),
	CONSTRAINT "law_images_size_sane" CHECK ("bytes" BETWEEN 1 AND 4194304 AND "width" BETWEEN 1 AND 4000 AND "height" BETWEEN 1 AND 4000)
);--> statement-breakpoint

-- ── 5. REVIEW REQUESTS ───────────────────────────────────────────────────────
CREATE TABLE "law_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"recipient" text NOT NULL,
	"matter_name" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	-- The dossier as it was sent: later edits to the draft do not change what the reviewer reads.
	"dossier" jsonb NOT NULL,
	"status" text NOT NULL,
	"reply" text,
	"replied_at" timestamp with time zone,
	"replied_by" uuid,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "law_reviews_recipient_valid" CHECK ("recipient" IN ('styleit', 'admin', 'lawyer')),
	CONSTRAINT "law_reviews_matter_named" CHECK (btrim("matter_name") <> '' AND length("matter_name") <= 200),
	CONSTRAINT "law_reviews_words_short" CHECK (length("title") <= 200 AND length("note") <= 2000),
	CONSTRAINT "law_reviews_dossier_object" CHECK (jsonb_typeof("dossier") = 'object'),
	CONSTRAINT "law_reviews_status_valid" CHECK ("status" IN ('sent', 'in_review', 'reviewed', 'downloaded')),
	-- A lawyer's copy is downloaded and nothing else; a request to the team is never "downloaded".
	CONSTRAINT "law_reviews_lawyer_is_downloaded" CHECK (("recipient" = 'lawyer') = ("status" = 'downloaded')),
	-- Reviewed means answered: a reply and when. IS NOT NULL first, so a missing one is FALSE. Who replied is
	-- written by app.cms_law_review_move every time; it is left free here because the FK sets it NULL when that
	-- person's account is deleted, and the reply they wrote stays the designer's to read.
	CONSTRAINT "law_reviews_reply_iff_reviewed" CHECK (
		("status" = 'reviewed' AND "reply" IS NOT NULL AND btrim("reply") <> '' AND length("reply") <= 4000
			AND "replied_at" IS NOT NULL)
		OR ("status" <> 'reviewed' AND "reply" IS NULL AND "replied_at" IS NULL AND "replied_by" IS NULL))
);--> statement-breakpoint
CREATE INDEX "law_reviews_person" ON "law_reviews" ("org_id", "user_id", "sent_at" DESC);--> statement-breakpoint
CREATE INDEX "law_reviews_inbox" ON "law_reviews" ("sent_at" DESC) WHERE "recipient" <> 'lawyer';--> statement-breakpoint

-- ── KEYS AND POLICIES ────────────────────────────────────────────────────────
ALTER TABLE "law_drafts" ADD CONSTRAINT "law_drafts_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "law_drafts" ADD CONSTRAINT "law_drafts_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "law_matters" ADD CONSTRAINT "law_matters_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "law_matters" ADD CONSTRAINT "law_matters_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "law_answers" ADD CONSTRAINT "law_answers_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "law_answers" ADD CONSTRAINT "law_answers_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "law_images" ADD CONSTRAINT "law_images_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "law_images" ADD CONSTRAINT "law_images_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "law_reviews" ADD CONSTRAINT "law_reviews_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "law_reviews" ADD CONSTRAINT "law_reviews_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "law_reviews" ADD CONSTRAINT "law_reviews_replied_by_fk" FOREIGN KEY ("replied_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint

ALTER TABLE "law_drafts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "law_drafts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "law_drafts_person" ON "law_drafts" FOR ALL
	USING (org_id = app.current_org() AND user_id = app.actor()) WITH CHECK (org_id = app.current_org() AND user_id = app.actor());--> statement-breakpoint
ALTER TABLE "law_matters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "law_matters" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "law_matters_person" ON "law_matters" FOR ALL
	USING (org_id = app.current_org() AND user_id = app.actor()) WITH CHECK (org_id = app.current_org() AND user_id = app.actor());--> statement-breakpoint
ALTER TABLE "law_answers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "law_answers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "law_answers_person" ON "law_answers" FOR ALL
	USING (org_id = app.current_org() AND user_id = app.actor()) WITH CHECK (org_id = app.current_org() AND user_id = app.actor());--> statement-breakpoint
ALTER TABLE "law_images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "law_images" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "law_images_person" ON "law_images" FOR ALL
	USING (org_id = app.current_org() AND user_id = app.actor()) WITH CHECK (org_id = app.current_org() AND user_id = app.actor());--> statement-breakpoint
ALTER TABLE "law_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "law_reviews" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "law_reviews_person" ON "law_reviews" FOR ALL
	USING (org_id = app.current_org() AND user_id = app.actor()) WITH CHECK (org_id = app.current_org() AND user_id = app.actor());--> statement-breakpoint
-- The sender never edits what was sent, and the reply is the reviewer's: both through the functions below.
REVOKE UPDATE ON "law_reviews" FROM costume_app;--> statement-breakpoint

-- ── THE AUDIT LOG NAMES A REVIEW (0212's list, plus law_review) ─────────────
ALTER TABLE "admin_audit" DROP CONSTRAINT "admin_audit_target_kind_valid";--> statement-breakpoint
ALTER TABLE "admin_audit" ADD CONSTRAINT "admin_audit_target_kind_valid" CHECK ("target_kind" IN (
  'org','user','session','setting','feature','announcement','report','published','training_video','ai_budget','closure',
  'care_message','call_request','consult_request',
  -- 0164 onwards: what sir's panel changes.
  'admin','role','kyc','house','portfolio','gig','application','workshop','tailor_request','project','note_limit',
  'design','merch','component','size_chart','measurement','shop_product','brand','listing','order','lead','proposal',
  'menu_item','page','banner','notice','template','message','storage','integration','backup','plan',
  -- 0205 onwards: sir's 14 December pages.
  'script','team_member','invoice','catalog_item','catalog_category',
  -- 0212: his Influencers group.
  'influencer','influencer_script','coupon','commission_payout',
  -- 0229: Consult us ▸ Design reviews.
  'law_review'));--> statement-breakpoint

-- ── THE REVIEWER'S SIDE: Consult us ▸ Design reviews (sir's CMS, Leads) ─────
-- Every request sent to the Styleit team or the Admin, newest first, without the dossier (read one at a time).
CREATE OR REPLACE FUNCTION app.cms_law_reviews() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Leads');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', r.id, 'ref', app.cms_ref('LAW', r.id), 'to', r.recipient, 'matter', r.matter_name, 'title', r.title,
      'note', r.note, 'status', r.status, 'reply', r.reply, 'repliedAt', r.replied_at, 'at', r.sent_at,
      'who', coalesce(nullif(btrim(u.display_name), ''), u.email), 'email', u.email, 'org', o.name,
      'images', jsonb_array_length(CASE WHEN jsonb_typeof(r.dossier -> 'views') = 'array' THEN r.dossier -> 'views' ELSE '[]'::jsonb END))
    ORDER BY r.sent_at DESC, r.id)
    FROM law_reviews r JOIN orgs o ON o.id = r.org_id JOIN users u ON u.id = r.user_id
    WHERE r.recipient <> 'lawyer'), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- One request with the dossier as it was sent, for the reviewer's packet.
CREATE OR REPLACE FUNCTION app.cms_law_review(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.require_cms('Leads');
  SELECT jsonb_build_object('id', r.id, 'to', r.recipient, 'matter', r.matter_name, 'title', r.title, 'note', r.note,
      'status', r.status, 'reply', r.reply, 'at', r.sent_at, 'who', coalesce(nullif(btrim(u.display_name), ''), u.email),
      'org', o.name, 'dossier', r.dossier)
    INTO v
    FROM law_reviews r JOIN orgs o ON o.id = r.org_id JOIN users u ON u.id = r.user_id
    WHERE r.id = p_id AND r.recipient <> 'lawyer';
  RETURN v;
END;
$$;--> statement-breakpoint

-- Where a picture of a sent dossier is kept, for the reviewer: only one the dossier itself shows.
CREATE OR REPLACE FUNCTION app.cms_law_review_image(p_id uuid, p_sha text) RETURNS text
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_org uuid;
BEGIN
  PERFORM app.require_cms('Leads');
  SELECT r.org_id INTO v_org FROM law_reviews r
    WHERE r.id = p_id AND r.recipient <> 'lawyer'
      AND (EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.dossier -> 'views') = 'array' THEN r.dossier -> 'views' ELSE '[]'::jsonb END) e
                   WHERE e ->> 'sha' = p_sha)
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.dossier -> 'matter' -> 'files') = 'array' THEN r.dossier -> 'matter' -> 'files' ELSE '[]'::jsonb END) e
                   WHERE e ->> 'sha' = p_sha));
  IF v_org IS NULL THEN RETURN NULL; END IF;
  RETURN 'fashion-law/' || v_org::text || '/' || p_sha;
END;
$$;--> statement-breakpoint

-- Moves a request on: Sent → In review → Reviewed, which needs the reply the sender will read.
CREATE OR REPLACE FUNCTION app.cms_law_review_move(p_id uuid, p_status text, p_reply text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_actor uuid := app.require_cms('Leads'); v_now text; v_reply text := nullif(btrim(coalesce(p_reply, '')), '');
BEGIN
  SELECT status INTO v_now FROM law_reviews WHERE id = p_id AND recipient <> 'lawyer' FOR UPDATE;
  IF v_now IS NULL THEN RAISE EXCEPTION 'There is no such review request.' USING ERRCODE = 'P0002'; END IF;
  IF p_status = 'in_review' AND v_now = 'sent' THEN
    UPDATE law_reviews SET status = 'in_review' WHERE id = p_id;
  ELSIF p_status = 'reviewed' AND v_now IN ('sent', 'in_review') THEN
    IF v_reply IS NULL THEN RAISE EXCEPTION 'Write the reply the designer will read.' USING ERRCODE = '22023'; END IF;
    UPDATE law_reviews SET status = 'reviewed', reply = v_reply, replied_at = now(), replied_by = v_actor WHERE id = p_id;
  ELSE
    RAISE EXCEPTION 'A request that is % cannot be moved to %.', v_now, coalesce(p_status, 'nothing') USING ERRCODE = '22023';
  END IF;
  -- Like every other write in sir's panel: one audit row, in the same transaction.
  PERFORM app.admin_audit_write(v_actor, 'law_review.move', 'law_review', p_id::text, NULL,
    jsonb_build_object('status', v_now), jsonb_build_object('status', p_status, 'reply', v_reply));
  -- A reply goes back to the designer: who they are, for the email that tells them (the route sends it).
  RETURN jsonb_build_object('id', p_id, 'status', p_status, 'to', CASE WHEN p_status = 'reviewed' THEN (
    SELECT jsonb_build_object('id', u.id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email), 'email', u.email, 'phone', NULL,
        'matter', r.matter_name, 'title', r.title)
      FROM law_reviews r JOIN users u ON u.id = r.user_id AND u.disabled_at IS NULL WHERE r.id = p_id) END);
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.cms_law_reviews(), app.cms_law_review(uuid), app.cms_law_review_image(uuid, text),
  app.cms_law_review_move(uuid, text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.cms_law_reviews(), app.cms_law_review(uuid), app.cms_law_review_image(uuid, text),
  app.cms_law_review_move(uuid, text, text) TO costume_app;
