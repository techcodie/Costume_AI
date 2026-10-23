-- WHERE A REFERENCE IMAGE CAME FROM — an upload, or a Pinterest link the
-- server fetched. packages/db is Ritik's; this is a proposal for his review,
-- the same discipline 0073/0081 recorded for themselves.
--
-- ── WHY A COLUMN AND NOT AN INFERENCE ──
--
-- Until now every `moodboard_images` row was a human upload, and the table
-- said so by having nothing to say. A link import is a different fact: the
-- bytes were fetched by this server from a page somebody else published, and
-- the picture belongs to its creator on Pinterest. A screen that shows such an
-- image must be able to say so ("From Pinterest", the creator, a link back),
-- and that needs the source recorded at write time, never guessed later from
-- the bytes.
--
-- `source_kind` is NOT NULL with a default of 'upload', so every existing row
-- reads as what it is — an upload — from the moment this lands, and the CHECK
-- on it is a bare `in (...)` with no NULL hole. Prompt 7 of the build adds
-- 'stock' in its own migration.
--
-- ── THE STORED LINK IS CANONICAL, NEVER THE PASTED TEXT ──
--
-- A share link carries an invite code and the sender's id
-- (`/pin/123/sent/?invite_code=…&sender=…`). Storing what was pasted would
-- store that. The importer rewrites every pin link to
-- `https://www.pinterest.com/pin/<digits>/` and keeps an image address only as
-- its bare `i.pinimg.com` path, and the CHECK below refuses anything else, so
-- a future writer cannot store a tracking parameter by accident.
--
-- ── RIGHTS ARE CONFIRMED BY A PERSON, AND THE ROW SAYS WHO ──
--
-- A Pinterest import requires the member to confirm the picture is an
-- internal reference for this production. `rights_confirmed_by` /
-- `rights_confirmed_at` record that confirmation; a pinterest_link row
-- without both is refused. On every row the two are both NULL or both set —
-- one without the other is half a fact.
--
-- ── TITLE AND CREATOR: WHAT THE PAGE STATED, OR NOTHING ──
--
-- `source_title` is the page's `og:title`; `source_author` is the `author.name`
-- of its `SocialMediaPosting` ld+json block. Either may be absent, and then the
-- column is NULL — never a value guessed from other fields. Both are plain text
-- and never rendered as HTML. Empty strings are refused: NULL already means
-- "the page did not say".
--
-- Every CHECK below decides NULL first, per CLAUDE.md.

ALTER TABLE "moodboard_images" ADD COLUMN "source_kind" text NOT NULL DEFAULT 'upload';--> statement-breakpoint
ALTER TABLE "moodboard_images" ADD COLUMN "source_url" text;--> statement-breakpoint
ALTER TABLE "moodboard_images" ADD COLUMN "source_title" text;--> statement-breakpoint
ALTER TABLE "moodboard_images" ADD COLUMN "source_author" text;--> statement-breakpoint
ALTER TABLE "moodboard_images" ADD COLUMN "rights_confirmed_by" uuid;--> statement-breakpoint
ALTER TABLE "moodboard_images" ADD COLUMN "rights_confirmed_at" timestamp with time zone;--> statement-breakpoint

-- Restrict: `users` has no delete path, and a confirmation must not vanish
-- with the person who gave it.
ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_rights_confirmed_by_users_id_fk"
  FOREIGN KEY ("rights_confirmed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

-- NOT NULL with a default, so `in (...)` is total.
ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_source_kind_valid" CHECK (
  "source_kind" in ('upload', 'pinterest_link')
);--> statement-breakpoint

-- `source_kind` is NOT NULL, so `<> 'pinterest_link'` is TRUE or FALSE; the
-- other arm puts `source_url is not null` before the regex, so a NULL url is
-- FALSE AND …, never UNKNOWN.
ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_pinterest_source_url_canonical" CHECK (
  "source_kind" <> 'pinterest_link' or (
    "source_url" is not null and (
      "source_url" ~ '^https://www\.pinterest\.com/pin/[0-9]{1,25}/$'
      or "source_url" ~ '^https://i\.pinimg\.com/[A-Za-z0-9_]+/[A-Za-z0-9/_.-]+\.(jpg|jpeg|png|webp|gif)$'
    )
  )
);--> statement-breakpoint

ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_pinterest_rights_confirmed" CHECK (
  "source_kind" <> 'pinterest_link' or (
    "rights_confirmed_by" is not null and "rights_confirmed_at" is not null
  )
);--> statement-breakpoint

-- Two `is null` tests compared: each side is TRUE or FALSE, never UNKNOWN.
ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_rights_pair" CHECK (
  ("rights_confirmed_by" is null) = ("rights_confirmed_at" is null)
);--> statement-breakpoint

ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_source_title_shape" CHECK (
  "source_title" is null or (length(btrim("source_title")) between 1 and 300)
);--> statement-breakpoint

ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_source_author_shape" CHECK (
  "source_author" is null or (length(btrim("source_author")) between 1 and 200)
);
