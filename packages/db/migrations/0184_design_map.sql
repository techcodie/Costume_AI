-- 0184 — THE DESIGN MAP (the first part of the teacher's 4 December Design
-- Mapping, a module of his Scene Research). Until now its tab said "Coming soon".
--
-- His map puts one character, or one scene, in the middle and draws an idea
-- around it as a ray: what the idea is ("Colour story", "Silhouette", "Wear
-- and age"…), the ray's colour, the marker at its end and its length, up to
-- eight colours, up to three reference pictures, and a note. His file kept the
-- map only while the page was open; here a ray is a row.
--
--   design_map_rays  one idea around one centre of one production.
--
-- THE CENTRE IS AN IDENTITY THAT SURVIVES A RE-PARSE (CLAUDE.md):
--   a character by its id together with its production — characters keep their
--     ids across a re-parse (ON CONFLICT (project_id, normalized)), and the pair
--     references characters' (id, project_id), as collection_looks does (0160),
--     so a ray cannot hang on another film's character;
--   a scene by its derived key (p:/m:/a:), never a scenes row id.
--
-- THE ORDER is `position`, the ray's place around the centre as the designer
-- left it. The ray's identity is `id`, minted by the page when the idea is
-- added, so a ray keeps its id while its words are typed and when the map is
-- saved again.
--
-- Every CHECK reads NOT NULL columns, or decides NULL first (pinned in the
-- constraint tests' LOAD_BEARING list).

-- Pictures: a list of at most three objects, each exactly a sha256 and an image type. CASE on jsonb_typeof first, so a
-- non-array is FALSE rather than an error; every comparison is IS [NOT] DISTINCT FROM, so a missing key is FALSE, not
-- UNKNOWN.
CREATE OR REPLACE FUNCTION app.design_map_images_valid(p jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(p) IS DISTINCT FROM 'array' THEN false
    ELSE jsonb_array_length(p) <= 3 AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p) AS e(v)
      -- CASE, so jsonb_object_keys never sees a non-object (OR does not promise an order).
      WHERE CASE WHEN jsonb_typeof(e.v) IS DISTINCT FROM 'object' THEN true
        ELSE (SELECT count(*) FROM jsonb_object_keys(e.v)) IS DISTINCT FROM 2::bigint
          OR (e.v ->> 'sha256' ~ '^[0-9a-f]{64}$') IS DISTINCT FROM true
          OR (e.v ->> 'mediaType' IN ('image/png', 'image/jpeg', 'image/webp', 'image/gif')) IS DISTINCT FROM true END)
  END
$$;--> statement-breakpoint

CREATE TABLE "design_map_rays" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	-- 'character' or 'scene': which of the two columns below names the centre.
	"centre_kind" text NOT NULL,
	"character_id" uuid,
	"scene_key" text,
	"position" smallint NOT NULL,
	"idea" text NOT NULL,
	"colour" text NOT NULL,
	-- His five markers.
	"marker" text NOT NULL,
	-- His "Length", 1 to 4: how far the ray reaches from the centre.
	"length" smallint NOT NULL,
	"palette" text[] DEFAULT '{}'::text[] NOT NULL,
	-- Up to three pictures, each {"sha256": "<64 hex>", "mediaType": "image/…"}, stored where storageKeyFor puts them.
	"images" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "design_map_rays_centre_kind_valid" CHECK ("centre_kind" IN ('character', 'scene')),
	-- Exactly one centre, and the one the kind names. Each arm says IS [NOT] NULL before it compares anything.
	CONSTRAINT "design_map_rays_centre_whole" CHECK (
		("centre_kind" = 'character' AND "character_id" IS NOT NULL AND "scene_key" IS NULL)
		OR ("centre_kind" = 'scene' AND "scene_key" IS NOT NULL AND "character_id" IS NULL
			AND "scene_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$')),
	CONSTRAINT "design_map_rays_position_range" CHECK ("position" BETWEEN 0 AND 15),
	CONSTRAINT "design_map_rays_idea_usable" CHECK (length(btrim("idea")) BETWEEN 1 AND 60),
	CONSTRAINT "design_map_rays_colour_hex" CHECK ("colour" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "design_map_rays_marker_valid" CHECK ("marker" IN ('dot', 'diamond', 'square', 'star', 'arrow')),
	CONSTRAINT "design_map_rays_length_range" CHECK ("length" BETWEEN 1 AND 4),
	-- Up to eight colours, every one a hex. array_to_string skips a NULL element, so a NULL is refused first.
	CONSTRAINT "design_map_rays_palette_valid" CHECK (
		cardinality("palette") <= 8 AND array_position("palette", NULL) IS NULL
		AND array_to_string("palette", ',') ~ '^(#[0-9a-f]{6}(,#[0-9a-f]{6})*)?$'),
	CONSTRAINT "design_map_rays_images_valid" CHECK (app.design_map_images_valid("images")),
	CONSTRAINT "design_map_rays_note_bounded" CHECK (length("note") <= 2000)
);--> statement-breakpoint


ALTER TABLE "design_map_rays" ADD CONSTRAINT "design_map_rays_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "design_map_rays" ADD CONSTRAINT "design_map_rays_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "design_map_rays" ADD CONSTRAINT "design_map_rays_character_fk" FOREIGN KEY ("character_id", "project_id") REFERENCES "characters"("id", "project_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "design_map_rays" ADD CONSTRAINT "design_map_rays_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "design_map_rays_org_project_idx" ON "design_map_rays" ("org_id", "project_id");--> statement-breakpoint
ALTER TABLE "design_map_rays" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "design_map_rays" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "design_map_rays_org_isolation" ON "design_map_rays" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "design_map_rays_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "design_map_rays"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();
