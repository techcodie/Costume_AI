/**
 * Postgres schema. Drizzle.
 *
 * TWO SOURCES OF TRUTH, AND NEITHER IS THIS FILE.
 *
 *   `scenes` and `scene_characters` are derived from `Scene` / `SceneCharacter`
 *   in @costume/screenplay-parser. `test/parser-coverage.test.ts` walks that
 *   type and fails when a field maps to neither a column nor a written
 *   exclusion, so a field added to the parser cannot be silently dropped here.
 *
 *   `scene_analyses` is derived from the Zod schema in @costume/llm. Same
 *   principle as the provider dialects: one schema, generated outward, never
 *   two hand-maintained copies drifting apart.
 *
 * The spec sketch in docs/architecture.md §5.1 predates the parser and is
 * missing roughly half of what a scene actually carries. Where the two
 * disagree, the type wins.
 *
 * ORG_ID IS ON EVERY TABLE. It is denormalised on purpose: Row-Level Security
 * policies become a single one-line predicate per table, enforceable at the
 * database rather than in whichever code path happens to remember. Leaking one
 * organisation's unreleased screenplay to another is a company-ending event,
 * not a bug, and it must not be prevented by a WHERE clause somebody can
 * forget.
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  foreignKey,
  index,
  inet,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

/** Every table carries these two. */
const createdAt = timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

// ─────────────────────────────────────────────────────────────────────────────
// Tenancy
// ─────────────────────────────────────────────────────────────────────────────

export const orgs = pgTable('orgs', {
  id: uuid('id').primaryKey().defaultRandom(),
  /**
   * Self-referential org_id, equal to `id`.
   *
   * Looks redundant and is not: it lets the RLS predicate be textually
   * IDENTICAL on all twelve tables. A policy that reads differently on one
   * table is a policy nobody audits, and the one that differs is the one that
   * is wrong.
   */
  orgId: uuid('org_id').notNull(),
  name: text('name').notNull(),
  plan: text('plan').notNull().default('free'),
  /**
   * Who filled this org — 0077. `user` is the default and every real or test
   * org; `demo` is written by scripts/seed-demo.mts and makes every screen
   * label the whole production as sample data. Per-org rather than per-table so
   * the marker cannot drift across forty-eight tables. Same vocabulary as
   * rate_cards.source where the meanings coincide.
   */
  source: text('source').notNull().default('user'),
  createdAt,
  /** 0133. The studio's name as printed on sheets, fit cards, proposals and invoices; NULL prints `name`. */
  printedName: text('printed_name'),
  /** 0133. The studio's logo, an org_files picture (SET NULL when the file goes). */
  logoFileId: uuid('logo_file_id'),
  /** 0170 · sir's Production houses: the house's type, its founding year, and an admin's verification. */
  houseType: text('house_type'),
  foundedYear: integer('founded_year'),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
}, (t) => [
  check('orgs_org_id_is_self', sql`${t.orgId} = ${t.id}`),
  // NOT NULL column, so a single `in` predicate is total — no `is null or` arm,
  // because that would admit a NULL the column cannot hold.
  check('orgs_source_valid', sql`${t.source} in ('user', 'seed', 'demo')`),
]);

/**
 * Users are NOT org-scoped — one person can belong to several production
 * houses, which is normal in this industry.
 *
 * This is the single table where the org predicate cannot be a plain column
 * comparison, so its RLS policy goes through `memberships`. Called out here
 * because it is the exception, and an exception nobody wrote down is the hole.
 */
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt,
  persona: text('persona'),
  isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  /** 0133. Set by a platform administrator, with the reason; both or neither. A disabled person cannot sign in. */
  disabledAt: timestamp('disabled_at', { withTimezone: true }),
  disabledReason: text('disabled_reason'),
  /** 0164. Which admin (sir's six roles); set exactly when is_platform_admin is, by trigger. */
  adminRole: text('admin_role'),
  /** 0165. A person's phone and place, for sir's Users page: set by them on Settings or by an admin. */
  phone: text('phone'),
  country: text('country'),
  state: text('state'),
  city: text('city'),
  /** 0165. approved | pending | rejected. Pending only while signups.needApproval is on. */
  approval: text('approval').notNull().default('approved'),
  approvalDecidedAt: timestamp('approval_decided_at', { withTimezone: true }),
  /** 0165. not_submitted | pending | verified | rejected. */
  kycStatus: text('kyc_status').notNull().default('not_submitted'),
  /** 0172. A person's own ceiling on notes, set from sir's Notepad usage; NULL means none of their own. */
  notesLimit: integer('notes_limit'),
  /** 0181. Sir's "What should we call you?": a short name for greetings; NULL uses the full name. */
  callName: text('call_name'),
  /** 0199. busy | away, set by the person; NULL is available (Active now still needs a session seen in 5 minutes). */
  presence: text('presence'),
  /** 0206. How the account was made: self | invitation | admin; NULL is not recorded (every account before 0206). */
  registeredVia: text('registered_via'),
  /** 0206. Who sent the invitation, or the admin who made the account (SET NULL when that account goes). */
  registeredBy: uuid('registered_by').references((): AnyPgColumn => users.id, { onDelete: 'set null' }),
  /** 0206. The studio the invitation came from (SET NULL when it goes). */
  registeredByOrg: uuid('registered_by_org').references(() => orgs.id, { onDelete: 'set null' }),
}, (t) => [
  uniqueIndex('users_email_key').on(t.email),
  index('users_registered_by_idx').on(t.registeredBy),
  index('users_registered_by_org_idx').on(t.registeredByOrg),
]);

export const memberships = pgTable('memberships', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** owner | admin | designer | viewer. Text plus a CHECK, not a pg enum: */
  /** adding a role to a pg enum needs a migration and cannot run in a */
  /** transaction on older servers. A CHECK is edited like any other constraint. */
  role: text('role').notNull(),
  createdAt,
}, (t) => [
  primaryKey({ columns: [t.orgId, t.userId] }),
  check('memberships_role_valid', sql`${t.role} in ('owner', 'admin', 'designer', 'viewer')`),
  index('memberships_user_idx').on(t.userId),
]);

// ─────────────────────────────────────────────────────────────────────────────
// Projects and scripts
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A PRODUCTION HOUSE AS AN ENTITY RATHER THAN A STRING — 0074.
 *
 * `projects.production_house` was bare text, so the same house entered two ways
 * was two houses — and `productionHouseOf` feeds the header of both print
 * surfaces, so that is one organisation under two names on a document a tailor
 * reads.
 *
 * Case and whitespace variants are ONE row, enforced by a unique index on
 * `(org_id, lower(btrim(name)))`. Anything beyond that normalisation is TWO
 * rows and a suggestion a person confirms — the `/summary` locations rule,
 * because a wrong merge is indistinguishable from an intended one afterwards.
 */
export const productionHouses = pgTable('production_houses', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  /** As somebody typed it. Folded for uniqueness only. */
  name: text('name').notNull(),
  /** 0110. Optional. */
  city: text('city'),
  foundedYear: integer('founded_year'),
  /** 0146, the teacher's directory: what a person typed, NULL or empty until then. */
  tier: text('tier'),
  /** Payment reliability, one to five stars in halves. */
  rating: numeric('rating', { precision: 2, scale: 1 }),
  payDays: integer('pay_days'),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
  /**
   * RETIRED, NEVER DELETED. The name is printed on costume sheets already out
   * in the world, and ON DELETE SET NULL would silently empty the link — the
   * defect 0075 exists to fix on another table.
   */
  retiredAt: timestamp('retired_at', { withTimezone: true }),
  /** NOT NULL: a house is somebody's assertion that it exists. */
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('production_houses_org_idx').on(t.orgId),
  check('production_houses_tier_valid', sql`${t.tier} is null or ${t.tier} in ('studio','agency','boutique','indie')`),
  check('production_houses_rating_in_halves', sql`${t.rating} is null or (${t.rating} between 1 and 5 and ${t.rating} * 2 = floor(${t.rating} * 2))`),
  check('production_houses_pay_days_in_range', sql`${t.payDays} is null or ${t.payDays} between 1 and 365`),
  check('production_houses_tags_usable', sql`cardinality(${t.tags}) <= 20 and array_position(${t.tags}, null) is null
    and (cardinality(${t.tags}) = 0 or array_to_string(${t.tags}, chr(10)) !~ '(?n)^\\s*$|^[^\\n]{61,}$')`),
]);

/**
 * THE CONTENT-TYPE VOCABULARY — 0074. Data, not code: a sixth type is a row.
 *
 * No `org_id` and none possible: scoping a vocabulary would mean five identical
 * rows per production. RLS is on and forced with a read-for-all policy, the
 * `element_categories` precedent, and the app role has SELECT only.
 *
 * Read by the picker on `/projects`. There is deliberately no `/content` route:
 * a page listing five fixed words with no production attached to any of them is
 * a placeholder that looks like data.
 */
export const contentTypes = pgTable('content_types', {
  key: text('key').primaryKey(),
  label: text('label').notNull(),
  description: text('description').notNull(),
  /** Sparse, so a type can be inserted between two others. */
  sort: integer('sort').notNull(),
  /** All five ship true: the picker that reads them ships in the same branch. */
  enabled: boolean('enabled').notNull().default(false),
  createdAt,
});

export const projects = pgTable('projects', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  /**
   * LEGACY FREE TEXT, still read as a fallback where `productionHouseId` is
   * null. 0074 made a house an entity; this column is not where a new one is
   * recorded. Kept because it is the only record of a house for projects whose
   * `createdBy` is null, which could not be backfilled into an attributed row.
   */
  productionHouse: text('production_house'),
  /** 0074. The canonical house. Null where only the legacy text exists. */
  productionHouseId: uuid('production_house_id')
    .references(() => productionHouses.id, { onDelete: 'set null' }),
  /**
   * LEGACY FREE TEXT, UNREAD. Superseded by `contentType`. At the time 0074
   * ran, the only write anywhere was scripts/seed.mts and nothing read it.
   */
  format: text('format'),
  /** 0074. Constrained to the `content_types` vocabulary, which `format` never was. */
  contentType: text('content_type').references(() => contentTypes.key, { onDelete: 'restrict' }),
  genre: text('genre').array(),
  /** 0110. Where the production is; a default of development, editable. */
  status: text('status').notNull().default('development'),
  coverStorageKey: text('cover_storage_key'),
  coverSha256: text('cover_sha256'),
  coverMediaType: text('cover_media_type'),
  coverByteSize: integer('cover_byte_size'),
  /** Cast list the production typed in. Seeds alias resolution; never authoritative. */
  castInput: text('cast_input').array(),
  songsCount: integer('songs_count'),
  /** 0093. The director as the team writes it. Null when nobody said. */
  director: text('director'),
  /** 0133. Archived: read-only, and out of every list and picker but "Archived". Restore clears it. */
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('projects_org_idx').on(t.orgId),
  check('projects_director_usable',
    sql`${t.director} IS NULL OR (btrim(${t.director}) <> '' AND length(${t.director}) <= 120)`),
]);

export const scripts = pgTable('scripts', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),

  filename: text('filename'),
  mime: text('mime'),
  byteSize: integer('byte_size'),
  /** ParseResult.sourceHash — content identity of the uploaded file. */
  sha256: text('sha256').notNull(),
  storageKey: text('storage_key'),

  /** ParseResult.sourceFormat. */
  sourceFormat: text('source_format').notNull(),
  /** ParseResult.parserVersion. Pinned per script so a re-parse is comparable. */
  parserVersion: text('parser_version').notNull(),
  /**
   * ParseResult.normalizedText. `scenes.char_start`/`char_end` index into THIS
   * string, so it is not optional — dropping it would turn every stored
   * character offset into a number nobody can resolve.
   */
  normalizedText: text('normalized_text'),
  /** ParseResult.profile — detected style, confidence, margins, candidate counts. */
  parseProfile: jsonb('parse_profile'),
  /** ParseResult.revision — colour, date, label, when the source states them. */
  revision: jsonb('revision'),
  /** ParseResult.stats. */
  parseStats: jsonb('parse_stats'),

  pageCount: integer('page_count'),
  sceneCount: integer('scene_count'),
  /** ParseResult.truncated — the parse hit a size limit and is INCOMPLETE. */
  truncated: boolean('truncated').notNull().default(false),

  /**
   * ParseResult.warnings — the parse SUCCEEDED but is less certain.
   *
   * A different fact from `error`, and the distinction is the whole reason this
   * column exists (docs/architecture.md §5.3). `low_margin_confidence` means
   * the geometry was not trustworthy and text-only rules ran; the breakdown is
   * real but weaker. Without somewhere to put that, such a parse reaches the UI
   * looking identical to a confident one — and short, heavily furnished
   * documents (a few revised pages, watermarked, under NDA) are both the most
   * likely to degrade and the most likely first upload.
   *
   * Shape: [{ code, severity, message, page?, lineIndex? }].
   */
  warnings: jsonb('warnings').notNull().default(sql`'[]'::jsonb`),
  /** Terminal failure. Null whenever `warnings` is the right column. */
  error: jsonb('error'),

  status: text('status').notNull().default('uploaded'),
  /** 0205. When an admin marked a breakdown that needed a review as reviewed (sir's Scripts page); NULL until one does. */
  adminReviewedAt: timestamp('admin_reviewed_at', { withTimezone: true }),
  createdAt,
  updatedAt,
}, (t) => [
  index('scripts_org_idx').on(t.orgId),
  index('scripts_project_idx').on(t.projectId),
  check(
    'scripts_status_valid',
    sql`${t.status} in ('uploaded','extracting','parsing','analyzing','ready','failed')`,
  ),
  check('scripts_source_format_valid', sql`${t.sourceFormat} in ('fdx','fountain','pdf','text')`),
]);

// ─────────────────────────────────────────────────────────────────────────────
// Scenes — derived field-by-field from Scene in @costume/screenplay-parser
// ─────────────────────────────────────────────────────────────────────────────

export const scenes = pgTable('scenes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  scriptId: uuid('script_id').notNull().references(() => scripts.id, { onDelete: 'cascade' }),

  /**
   * Scene.index — 0-based document order AS PARSED.
   *
   * Kept alongside `order_key` rather than replaced by it. They answer different
   * questions: this one is "where the parser found it", `order_key` is "where it
   * sits now, after the user's edits". Collapsing them would destroy the ability
   * to say what the source actually said.
   */
  sceneIndex: integer('scene_index').notNull(),

  /**
   * FRACTIONAL ordering. See order-key.ts for why, and for the exhaustion
   * detection that keeps it honest past ~50 inserts at one position.
   */
  orderKey: numeric('order_key', { precision: 30, scale: 15 }).notNull(),

  /**
   * Scene.displayNumber — the scene number exactly as printed: "12", "47A".
   * Null on spec scripts, which carry none.
   *
   * NEVER auto-generated and never derived from `order_key`. The sequence is
   * locked at the shooting schedule and referenced by the call sheets and every
   * department's paperwork; a fabricated number is worse than a missing one.
   */
  displayNumber: text('display_number'),

  /**
   * Scene.fingerprint — hash of normalised slug + normalised body.
   *
   * THE JOIN KEY FOR REVISION DIFFING, and the reason a production keeps using
   * the tool past draft two. When draft 4 arrives, every entry in
   * `breakdown_operations` is reattached by: fingerprint, then
   * (slug_fingerprint, slug_occurrence). `scene_index` cannot do this —
   * inserting one scene on page 10 shifts every index after it — and the
   * operation log deliberately stops at those two rather than falling back to
   * position, because a positional mis-match there merges scenes nobody chose.
   */
  fingerprint: text('fingerprint').notNull(),
  /** Scene.slugFingerprint — hash of the slug alone. Survives body rewrites. NOT unique. */
  slugFingerprint: text('slug_fingerprint').notNull(),
  /** Scene.slugOccurrence — 0-based ordinal among scenes sharing a slug fingerprint. */
  slugOccurrence: integer('slug_occurrence').notNull(),

  /** Scene.slug — the full heading, whitespace normalised. */
  slug: text('slug').notNull(),
  /** Scene.intExt — normalised to five values, or null when the heading has none. */
  intExt: text('int_ext'),

  /**
   * Scene.locationParts — the AUTHORITATIVE location form, segments in order.
   *
   * Stored as an array rather than a joined string because a rejoined
   * "ADMINISTRATION - THIRD FLOOR" cannot be re-split reliably: a segment is
   * free to contain a hyphen of its own, as NIZAMUDDIN-BASTI CLINIC does.
   * Grouping every scene at STATE HOSPITAL is how a breakdown is scheduled and
   * how costume continuity is tracked, so the split has to survive storage.
   */
  locationParts: text('location_parts').array().notNull(),
  /**
   * Scene.location — first entry of locationParts.
   *
   * A GENERATED column, not application-written. The parser documents it as a
   * derived convenience, and a derived value an INSERT can set independently is
   * a value that will eventually disagree with its source. Postgres recomputes
   * it; nothing can write it out of step.
   *
   * Scene.subLocation gets no column at all — see the EXCLUDED list in
   * test/parser-coverage.test.ts. It would need `array_to_string`, which
   * Postgres classes as STABLE rather than IMMUTABLE and therefore refuses in a
   * generated column. The alternative is an application-written copy of a pure
   * display projection, which is precisely the drift this column shape avoids.
   */
  location: text('location').generatedAlwaysAs(
    (): ReturnType<typeof sql> => sql`location_parts[1]`,
  ),
  /** Scene.locationRaw — the location substring exactly as printed. */
  locationRaw: text('location_raw'),

  /** Scene.timeOfDay — RESOLVED, possibly inherited from the previous scene. */
  timeOfDay: text('time_of_day'),
  /**
   * Scene.timeOfDayRaw — exactly as printed, before normalisation or
   * inheritance: "MAGIC HOUR", "CONTINUOUS", "SUBAH".
   *
   * Normalisation is lossy in a way that matters to this product specifically:
   * a costume decision turns on "magic hour" in a way it does not on "DUSK".
   */
  timeOfDayRaw: text('time_of_day_raw'),
  /**
   * Scene.timeOfDayInherited — true when time_of_day was copied from the
   * previous scene rather than read off this heading. An inherited value is
   * only as good as the chain behind it and one bad link propagates silently,
   * so a consumer has to be able to tell the two apart.
   */
  timeOfDayInherited: boolean('time_of_day_inherited').notNull().default(false),

  /**
   * Scene.intercutWith — the other location(s) an intercut cuts to, as printed.
   *
   * An intercut scene's characters are NOT all at the heading's location.
   * Reporting VIKTORIA as being in the war room when she is speaking from a
   * submarine sends the AD a location-character pairing that is simply false.
   */
  intercutWith: text('intercut_with').array().notNull().default(sql`'{}'::text[]`),
  /** Scene.sceneKind — drives how many looks a scene can hold. */
  sceneKind: text('scene_kind').notNull().default('standard'),
  /** Scene.omitted — the source prints this slot as omitted, e.g. "47 OMITTED". */
  omitted: boolean('omitted').notNull().default(false),
  /** Scene.revisionMarked — a line in this scene carried a revision mark. */
  revisionMarked: boolean('revision_marked').notNull().default(false),

  /**
   * Scene.pageStart / pageEnd — PHYSICAL page index, 1-based, always within
   * 1..scripts.page_count. This is the arithmetic space: eighths, page ranges
   * and any future strip board compute from here and never from the printed
   * numbers.
   *
   * `integer`, not `numeric`: the parser's value is an integer page index and
   * the sub-page position lives in its own column below. A numeric here would
   * admit 12.5, which means nothing in this space.
   */
  pageStart: integer('page_start'),
  /** Scene.pageStartOffset — fraction down the page, 0..1. The sub-page position. */
  pageStartOffset: numeric('page_start_offset', { precision: 6, scale: 5 }),
  pageEnd: integer('page_end'),
  pageEndOffset: numeric('page_end_offset', { precision: 6, scale: 5 }),

  /**
   * Scene.printedPageStart / printedPageEnd — the number PRINTED on the page.
   *
   * TEXT, not numeric, and this is load bearing. Revised scripts carry A-pages
   * by the same insertion convention as scene numbers — 22, 22A, 22B — so a
   * numeric column silently truncates "22A" to 22 and collapses two distinct
   * pages into one.
   *
   * Disagreeing with page_start is NORMAL. An extract beginning on printed page
   * 22 has page_start 1 and printed_page_start '22'. Never reconcile them: the
   * physical index is for arithmetic, the printed number is what a human looks
   * for when you tell them where to turn.
   */
  printedPageStart: text('printed_page_start'),
  printedPageEnd: text('printed_page_end'),

  /** Scene.eighths — count of 1/8 units. A 3 2/8 scene stores 26. Minimum 1. */
  eighths: integer('eighths'),
  /**
   * Scene.eighthsSource — 'measured' | 'estimated'.
   *
   * Never nullable and never defaulted away. A schedule and a budget are built
   * on `eighths`; an estimate presented as a measurement is a day of shooting
   * nobody costed.
   */
  eighthsSource: text('eighths_source'),

  /** Scene.body — raw scene text excluding the slugline. What `fingerprint` hashes. */
  body: text('body').notNull(),
  /**
   * The scene's text WITH the parser's own line classification, in document
   * order: `[{ "type": "character", "text": "VESNA" }, …]`, ElementType from
   * @costume/screenplay-parser verbatim. See migration 0006.
   *
   * `body` above is raw text — fine for hashing a fingerprint, useless for
   * reading, because a screenplay's meaning is carried by typography. The only
   * alternative was guessing cue-from-dialogue-from-action in the UI by line
   * width and capitalisation, which "mostly works on a screenplay" and is the
   * instinct this codebase exists to refuse. The parser already knows.
   */
  bodyElements: jsonb('body_elements').notNull().default(sql`'[]'::jsonb`),
  /** Scene.charStart / charEnd — offsets into scripts.normalized_text. */
  charStart: integer('char_start'),
  charEnd: integer('char_end'),

  /**
   * Scene.boundaryRuleId — which rule created this split, e.g. "slug.intext.v1".
   *
   * Non-negotiable, and the single highest-leverage debuggability decision in
   * the parser: when a user reports a bad split you query for the rule id and
   * fix it once for everyone, instead of arguing about one script.
   */
  boundaryRuleId: text('boundary_rule_id').notNull(),
  /** Scene.confidence — 0..1 in this scene's boundary and parsed slug fields. */
  confidence: numeric('confidence', { precision: 4, scale: 3 }),

  /**
   * Fields the user hand-edited. THE OVERLAY, and the feature that decides
   * whether a real production is still using this at draft four.
   *
   * A parse never writes here and a re-parse never clears it. On revision the
   * scene rows are rebuilt from the new draft and this object is reattached by
   * fingerprint; anything the user touched survives, everything else is fresh.
   * Without it, every new draft destroys days of approvals and hand-edits — and
   * revisions are the norm in pre-production, not the exception.
   */

  /** parsed | manual | merged. How this row came to exist. */
  status: text('status').notNull().default('draft'),

  createdAt,
  updatedAt,
}, (t) => [
  index('scenes_org_idx').on(t.orgId),
  index('scenes_script_order_idx').on(t.scriptId, t.orderKey),
  index('scenes_fingerprint_idx').on(t.scriptId, t.fingerprint),
  index('scenes_slug_match_idx').on(t.scriptId, t.slugFingerprint, t.slugOccurrence),
  // Order is unique WITHIN a script — that is what makes an exhausted gap a
  // loud failure instead of two scenes silently sharing a position. It is NOT
  // declared here: a rebalance rewrites every key in one statement and
  // transiently collides, so the constraint has to be DEFERRABLE, which
  // drizzle-kit cannot express. See migrations/0002_deferrable_order.sql.
  check('scenes_int_ext_valid', sql`${t.intExt} is null or ${t.intExt} in ('INT','EXT','INT/EXT','EST')`),
  check(
    'scenes_kind_valid',
    sql`${t.sceneKind} in ('standard','montage','series_of_shots','intercut')`,
  ),
  check(
    'scenes_eighths_source_valid',
    sql`${t.eighthsSource} is null or ${t.eighthsSource} in ('measured','estimated')`,
  ),
  /** Scene.eighths documents a minimum of 1: every scene occupies at least one eighth. */
  check('scenes_eighths_min', sql`${t.eighths} is null or ${t.eighths} >= 1`),
  check(
    'scenes_status_valid',
    sql`${t.status} in ('draft','analyzed','approved','pending','failed')`,
  ),
  /**
   * An eighths value with no source is exactly the ambiguity eighthsSource
   * exists to remove, so the database refuses the combination.
   */
  check(
    'scenes_eighths_needs_source',
    sql`(${t.eighths} is null) = (${t.eighthsSource} is null)`,
  ),
]);

// ─────────────────────────────────────────────────────────────────────────────
// Characters
// ─────────────────────────────────────────────────────────────────────────────

export const characters = pgTable('characters', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /**
   * CharacterRosterEntry.normalized — uppercased, punctuation stripped,
   * Unicode-aware. MECHANICAL ONLY.
   *
   * VIKTORIA / CAPT. VIKTORIA / THE CAPTAIN are three rows here. Merging them
   * is alias resolution, which is the LLM's job in M2 and must not leak into
   * anything deterministic.
   */
  normalized: text('normalized').notNull(),
  canonicalName: text('canonical_name').notNull(),
  isFromCastInput: boolean('is_from_cast_input').notNull().default(false),
  /** CharacterRosterEntry.sceneCount / speakingSceneCount. */
  sceneCount: integer('scene_count').notNull().default(0),
  speakingSceneCount: integer('speaking_scene_count').notNull().default(0),
  createdAt,
}, (t) => [
  index('characters_org_idx').on(t.orgId),
  uniqueIndex('characters_project_normalized_key').on(t.projectId, t.normalized),
  /** 0151: a target for keys that need a character of ONE production (schedules, call sheets). True of every row. */
  unique('characters_id_project_unique').on(t.id, t.projectId),
]);

export const characterAliases = pgTable('character_aliases', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  alias: text('alias').notNull(),
  /** parser | llm | user — who asserted this alias. */
  source: text('source').notNull(),
  createdAt,
}, (t) => [
  primaryKey({ columns: [t.characterId, t.alias] }),
  index('character_aliases_org_idx').on(t.orgId),
  check('character_aliases_source_valid', sql`${t.source} in ('parser','llm','user')`),
]);

/** One character's appearance in one scene — SceneCharacter. */
export const sceneCharacters = pgTable('scene_characters', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  sceneId: uuid('scene_id').notNull().references(() => scenes.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  /** SceneCharacter.cue — exactly as printed in THIS scene, extensions stripped. */
  cue: text('cue').notNull(),
  /** SceneCharacter.speaking — has at least one dialogue line in this scene. */
  speaking: boolean('speaking').notNull(),
  /**
   * SceneCharacter.physicallyPresent — false when every appearance here is
   * (V.O.). A voice-over character is heard, not seen, and therefore needs no
   * costume. (O.S.) counts as PRESENT: off-screen means out of frame, not
   * absent. Getting this backwards costumes people who are not there and
   * misses people who are.
   */
  physicallyPresent: boolean('physically_present').notNull(),
  /** SceneCharacter.extensions — ['V.O.'], ['O.S.'], ["CONT'D"]. */
  extensions: text('extensions').array().notNull().default(sql`'{}'::text[]`),
  /** SceneCharacter.lineCount — dialogue lines here. Cheap proxy for prominence. */
  lineCount: integer('line_count').notNull().default(0),
  /**
   * SceneCharacter.jointCues — the joint cues, as printed (`VESNA AND DRAGUTIN
   * MILOSAVLJEVIC`), under which this character spoke together with others in
   * this scene. Empty when it spoke only under its own cue. A split joint cue
   * is not a cast member; this is how a reader tells it from one the parser
   * missed (0238). persist.ts writes it on every parse; the default is for the
   * rows that existed before the column.
   */
  jointCues: text('joint_cues').array().notNull().default(sql`'{}'::text[]`),
  /** SceneCharacter.firstLineIndex — orders characters within the scene. */
  firstLineIndex: integer('first_line_index'),
  /** lead | supporting | background, when something has judged it. */
  prominence: text('prominence'),
  /** parser | llm | user. The parser's rows are authoritative for `speaking`. */
  source: text('source').notNull().default('parser'),
}, (t) => [
  primaryKey({ columns: [t.sceneId, t.characterId] }),
  index('scene_characters_org_idx').on(t.orgId),
  index('scene_characters_character_idx').on(t.characterId),
  check('scene_characters_source_valid', sql`${t.source} in ('parser','llm','user')`),
  check(
    'scene_characters_prominence_valid',
    sql`${t.prominence} is null or ${t.prominence} in ('lead','supporting','background')`,
  ),
]);

// ─────────────────────────────────────────────────────────────────────────────
// Measurements and costumes
//
// Both are direct user edits, not AI output — neither gets scene_analyses'
// append-only treatment. A measurement or a costume config is corrected in
// place; there is no "prompt_version" axis to compare across.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * One profile per character. Unique on character_id rather than append-only:
 * this is a fact someone typed in, not a model's answer that needs a version
 * history to audit.
 *
 * Linear fields are canonical in CENTIMETRES. `preferred_unit` is a display
 * preference only — the UI converts for cm/in toggling, and storage never
 * forks into two inconsistent values for the same fact.
 */
export const characterMeasurements = pgTable('character_measurements', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull()
    .references(() => characters.id, { onDelete: 'cascade' }),

  heightCm: numeric('height_cm', { precision: 5, scale: 1 }),
  weightKg: numeric('weight_kg', { precision: 5, scale: 1 }),
  bodyType: text('body_type'),
  chestCm: numeric('chest_cm', { precision: 5, scale: 1 }),
  waistCm: numeric('waist_cm', { precision: 5, scale: 1 }),
  hipsCm: numeric('hips_cm', { precision: 5, scale: 1 }),
  shoulderWidthCm: numeric('shoulder_width_cm', { precision: 5, scale: 1 }),
  sleeveLengthCm: numeric('sleeve_length_cm', { precision: 5, scale: 1 }),
  inseamCm: numeric('inseam_cm', { precision: 5, scale: 1 }),
  neckCm: numeric('neck_cm', { precision: 5, scale: 1 }),
  armLengthCm: numeric('arm_length_cm', { precision: 5, scale: 1 }),
  thighCm: numeric('thigh_cm', { precision: 5, scale: 1 }),
  /**
   * Free text ("9 US", "42 EU"). Shoe sizing is a points system, not a linear
   * unit — there is no single cm value a US/UK/EU size all convert from —  so
   * it is not part of the cm/in conversion this table otherwise guarantees.
   */
  shoeSize: text('shoe_size'),
  preferredUnit: text('preferred_unit').notNull().default('cm'),
  notes: text('notes'),

  /**
   * WHERE THESE SIZES CAME FROM, when they were copied from a performer's saved
   * profile (0091). A source implies a date. A date with no source is admitted:
   * deleting the performer empties the source and the sizes stay.
   */
  copiedFromPerformerId: uuid('copied_from_performer_id')
    .references(() => performers.id, { onDelete: 'set null' }),
  copiedAt: timestamp('copied_at', { withTimezone: true }),

  ...bodyColumns(),
  /** 0131. Who last wrote these numbers. NULL for rows written before 0131. */
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'restrict' }),

  createdAt,
  updatedAt,
}, (t) => [
  index('character_measurements_org_idx').on(t.orgId),
  uniqueIndex('character_measurements_character_key').on(t.characterId),
  check('character_measurements_unit_valid', sql`${t.preferredUnit} in ('cm','in')`),
  check('character_measurements_copy_is_dated',
    sql`${t.copiedFromPerformerId} is null or ${t.copiedAt} is not null`),
  check('character_measurements_build_valid', sql`${t.build} is null or ${t.build} in ('man','woman','child')`),
  check('character_measurements_shirt_size_usable',
    sql`${t.shirtSize} is null or (btrim(${t.shirtSize}) <> '' and length(${t.shirtSize}) <= 40)`),
  check('character_measurements_trouser_size_usable',
    sql`${t.trouserSize} is null or (btrim(${t.trouserSize}) <> '' and length(${t.trouserSize}) <= 40)`),
  check('character_measurements_measured_by_usable',
    sql`${t.measuredBy} is null or (btrim(${t.measuredBy}) <> '' and length(${t.measuredBy}) <= 120)`),
  check(
    'character_measurements_nonnegative',
    sql`(${t.heightCm} is null or ${t.heightCm} >= 0)
    and (${t.weightKg} is null or ${t.weightKg} >= 0)
    and (${t.chestCm} is null or ${t.chestCm} >= 0)
    and (${t.waistCm} is null or ${t.waistCm} >= 0)
    and (${t.hipsCm} is null or ${t.hipsCm} >= 0)
    and (${t.shoulderWidthCm} is null or ${t.shoulderWidthCm} >= 0)
    and (${t.sleeveLengthCm} is null or ${t.sleeveLengthCm} >= 0)
    and (${t.inseamCm} is null or ${t.inseamCm} >= 0)
    and (${t.neckCm} is null or ${t.neckCm} >= 0)
    and (${t.armLengthCm} is null or ${t.armLengthCm} >= 0)
    and (${t.thighCm} is null or ${t.thighCm} >= 0)
    and (${t.headCm} is null or ${t.headCm} >= 0)
    and (${t.upperBustCm} is null or ${t.upperBustCm} >= 0)
    and (${t.underBustCm} is null or ${t.underBustCm} >= 0)
    and (${t.bicepCm} is null or ${t.bicepCm} >= 0)
    and (${t.wristCm} is null or ${t.wristCm} >= 0)
    and (${t.kneeCm} is null or ${t.kneeCm} >= 0)
    and (${t.calfCm} is null or ${t.calfCm} >= 0)
    and (${t.ankleCm} is null or ${t.ankleCm} >= 0)
    and (${t.backLengthCm} is null or ${t.backLengthCm} >= 0)
    and (${t.outseamCm} is null or ${t.outseamCm} >= 0)`,
  ),
]);

/**
 * THE FIFTEEN COLUMNS BOTH MEASUREMENT TABLES GAINED IN 0131, declared once.
 *
 * `character_measurements` and `performer_measurements` copy column for column,
 * so these are built by one function and spread into both tables: a column
 * added here is added to both, in the same order and with the same type. The
 * CHECKs live beside each table, because a constraint name is per table.
 *
 *   build            the base body the figure is drawn on; NULL = not chosen
 *   ten numbers      head to outseam, centimetres at one decimal like the rest
 *   two sizes        shirt and trouser, as a person wrote them
 *   measured on, by  when the numbers were taken, and by whom (not a user id)
 */
function bodyColumns() {
  return {
    build: text('build'),
    headCm: numeric('head_cm', { precision: 5, scale: 1 }),
    upperBustCm: numeric('upper_bust_cm', { precision: 5, scale: 1 }),
    underBustCm: numeric('under_bust_cm', { precision: 5, scale: 1 }),
    bicepCm: numeric('bicep_cm', { precision: 5, scale: 1 }),
    wristCm: numeric('wrist_cm', { precision: 5, scale: 1 }),
    kneeCm: numeric('knee_cm', { precision: 5, scale: 1 }),
    calfCm: numeric('calf_cm', { precision: 5, scale: 1 }),
    ankleCm: numeric('ankle_cm', { precision: 5, scale: 1 }),
    backLengthCm: numeric('back_length_cm', { precision: 5, scale: 1 }),
    outseamCm: numeric('outseam_cm', { precision: 5, scale: 1 }),
    // 0142 — the Measurement Library's eight more, written only when a request names them.
    bodyLengthCm: numeric('body_length_cm', { precision: 5, scale: 1 }),
    napeToWaistCm: numeric('nape_to_waist_cm', { precision: 5, scale: 1 }),
    frontWaistLengthCm: numeric('front_waist_length_cm', { precision: 5, scale: 1 }),
    armholeCm: numeric('armhole_cm', { precision: 5, scale: 1 }),
    elbowCm: numeric('elbow_cm', { precision: 5, scale: 1 }),
    lowerThighCm: numeric('lower_thigh_cm', { precision: 5, scale: 1 }),
    crotchDepthCm: numeric('crotch_depth_cm', { precision: 5, scale: 1 }),
    trouserLengthCm: numeric('trouser_length_cm', { precision: 5, scale: 1 }),
    // 0144 — the folder card's five more.
    shoulderToAnkleCm: numeric('shoulder_to_ankle_cm', { precision: 5, scale: 1 }),
    highWaistCm: numeric('high_waist_cm', { precision: 5, scale: 1 }),
    lowWaistCm: numeric('low_waist_cm', { precision: 5, scale: 1 }),
    neckDepthCm: numeric('neck_depth_cm', { precision: 5, scale: 1 }),
    halfCrotchCm: numeric('half_crotch_cm', { precision: 5, scale: 1 }),
    shirtSize: text('shirt_size'),
    trouserSize: text('trouser_size'),
    measuredOn: date('measured_on'),
    measuredBy: text('measured_by'),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// PERFORMERS AND FAMILIES (0091) — sizes that outlive one production.
//
// A character belongs to one production; the person playing it comes back for
// the next one. "Actors" on screen; `performers` here so the name cannot be
// confused with the actor reference image in measurement specifications.
// Nothing in these tables is written by a model.
// ─────────────────────────────────────────────────────────────────────────────

export const performers = pgTable('performers', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  notes: text('notes'),
  /** 0107 (D4). Inside the org only; never on a print route. Constraints in the migration. */
  phone: text('phone'),
  email: text('email'),
  agent: text('agent'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('performers_org_idx').on(t.orgId, t.name),
  check('performers_name_usable', sql`btrim(${t.name}) <> '' and length(${t.name}) <= 200`),
  check('performers_notes_usable',
    sql`${t.notes} is null or (btrim(${t.notes}) <> '' and length(${t.notes}) <= 2000)`),
]);

/**
 * A performer's saved sizes. The same columns and units as
 * `character_measurements`, so a copy in either direction moves column for
 * column and nothing is converted on the way.
 */
export const performerMeasurements = pgTable('performer_measurements', {
  performerId: uuid('performer_id').primaryKey()
    .references(() => performers.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  heightCm: numeric('height_cm', { precision: 5, scale: 1 }),
  weightKg: numeric('weight_kg', { precision: 5, scale: 1 }),
  bodyType: text('body_type'),
  chestCm: numeric('chest_cm', { precision: 5, scale: 1 }),
  waistCm: numeric('waist_cm', { precision: 5, scale: 1 }),
  hipsCm: numeric('hips_cm', { precision: 5, scale: 1 }),
  shoulderWidthCm: numeric('shoulder_width_cm', { precision: 5, scale: 1 }),
  sleeveLengthCm: numeric('sleeve_length_cm', { precision: 5, scale: 1 }),
  inseamCm: numeric('inseam_cm', { precision: 5, scale: 1 }),
  neckCm: numeric('neck_cm', { precision: 5, scale: 1 }),
  armLengthCm: numeric('arm_length_cm', { precision: 5, scale: 1 }),
  thighCm: numeric('thigh_cm', { precision: 5, scale: 1 }),
  shoeSize: text('shoe_size'),
  preferredUnit: text('preferred_unit').notNull().default('cm'),
  notes: text('notes'),
  ...bodyColumns(),
  updatedBy: uuid('updated_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  updatedAt,
}, (t) => [
  check('performer_measurements_unit_valid', sql`${t.preferredUnit} in ('cm','in')`),
  check('performer_measurements_build_valid', sql`${t.build} is null or ${t.build} in ('man','woman','child')`),
  check('performer_measurements_shirt_size_usable',
    sql`${t.shirtSize} is null or (btrim(${t.shirtSize}) <> '' and length(${t.shirtSize}) <= 40)`),
  check('performer_measurements_trouser_size_usable',
    sql`${t.trouserSize} is null or (btrim(${t.trouserSize}) <> '' and length(${t.trouserSize}) <= 40)`),
  check('performer_measurements_measured_by_usable',
    sql`${t.measuredBy} is null or (btrim(${t.measuredBy}) <> '' and length(${t.measuredBy}) <= 120)`),
  check(
    'performer_measurements_nonnegative',
    sql`(${t.heightCm} is null or ${t.heightCm} >= 0)
    and (${t.weightKg} is null or ${t.weightKg} >= 0)
    and (${t.chestCm} is null or ${t.chestCm} >= 0)
    and (${t.waistCm} is null or ${t.waistCm} >= 0)
    and (${t.hipsCm} is null or ${t.hipsCm} >= 0)
    and (${t.shoulderWidthCm} is null or ${t.shoulderWidthCm} >= 0)
    and (${t.sleeveLengthCm} is null or ${t.sleeveLengthCm} >= 0)
    and (${t.inseamCm} is null or ${t.inseamCm} >= 0)
    and (${t.neckCm} is null or ${t.neckCm} >= 0)
    and (${t.armLengthCm} is null or ${t.armLengthCm} >= 0)
    and (${t.thighCm} is null or ${t.thighCm} >= 0)
    and (${t.headCm} is null or ${t.headCm} >= 0)
    and (${t.upperBustCm} is null or ${t.upperBustCm} >= 0)
    and (${t.underBustCm} is null or ${t.underBustCm} >= 0)
    and (${t.bicepCm} is null or ${t.bicepCm} >= 0)
    and (${t.wristCm} is null or ${t.wristCm} >= 0)
    and (${t.kneeCm} is null or ${t.kneeCm} >= 0)
    and (${t.calfCm} is null or ${t.calfCm} >= 0)
    and (${t.ankleCm} is null or ${t.ankleCm} >= 0)
    and (${t.backLengthCm} is null or ${t.backLengthCm} >= 0)
    and (${t.outseamCm} is null or ${t.outseamCm} >= 0)`,
  ),
  check('performer_measurements_notes_short',
    sql`${t.notes} is null or length(${t.notes}) <= 2000`),
]);

/** A family: a saved group of performers, named by the people who use it. */
export const performerGroups = pgTable('performer_groups', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  uniqueIndex('performer_groups_name_unique').on(t.orgId, sql`lower(btrim(${t.name}))`),
  check('performer_groups_name_usable',
    sql`btrim(${t.name}) <> '' and length(${t.name}) <= 120`),
  check('performer_groups_description_usable',
    sql`${t.description} is null or (btrim(${t.description}) <> '' and length(${t.description}) <= 500)`),
]);

export const performerGroupMembers = pgTable('performer_group_members', {
  groupId: uuid('group_id').notNull()
    .references(() => performerGroups.id, { onDelete: 'cascade' }),
  performerId: uuid('performer_id').notNull()
    .references(() => performers.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  addedBy: uuid('added_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: 'performer_group_members_pk', columns: [t.groupId, t.performerId] }),
  index('performer_group_members_performer_idx').on(t.performerId),
]);

/**
 * Who plays a character in this production. One performer per character.
 *
 * Holds `characters.id`, which is safe because persist.ts upserts characters
 * ON CONFLICT (project_id, normalized): a re-parse keeps every id.
 */
export const characterPerformers = pgTable('character_performers', {
  characterId: uuid('character_id').primaryKey()
    .references(() => characters.id, { onDelete: 'cascade' }),
  performerId: uuid('performer_id').notNull()
    .references(() => performers.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  linkedBy: uuid('linked_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  linkedAt: timestamp('linked_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('character_performers_performer_idx').on(t.performerId),
]);

/**
 * One row per look/variation. A character's "Casual" and "Formal" costumes
 * are just two rows sharing character_id — no separate presets table, the
 * same shape already fits "variation".
 *
 * `config` is deliberately jsonb rather than normalised columns: colours,
 * fabric and per-slot component text are exactly the kind of freely-shaped,
 * project-specific data the rest of this schema keeps in jsonb (parse_profile,
 * user_overrides) rather than forcing into rigid columns.
 */
export const costumes = pgTable('costumes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull()
    .references(() => characters.id, { onDelete: 'cascade' }),
  /**
   * LEGACY ROW REFERENCE, UNREAD as of 0075.
   *
   * `ON DELETE SET NULL` plus `reparse.ts` deleting every `scenes` row for a
   * script meant this emptied itself on EVERY re-parse — silently, and
   * indistinguishably from a costume nobody ever linked. The fourth sighting
   * of CLAUDE.md's "NEVER STORE A REFERENCE TO A ROW THAT CAN BE REGENERATED".
   *
   * Kept rather than dropped, matching 0070's decision on the same question.
   * Nothing reads it; `sceneKey` below is the live column.
   */
  sceneId: uuid('scene_id').references(() => scenes.id, { onDelete: 'set null' }),

  /**
   * THE SCENE THIS COSTUME IS FOR, AS A DERIVED KEY — 0075.
   *
   * `p:<fingerprint>` parsed, `m:<hash>` merged, `a:<seq>` added, `u:<old>`
   * unresolvable. Survives a re-parse because the fingerprint hashes the
   * scene's own slug and body rather than the row it happens to live in.
   *
   * NULLABLE on purpose: a costume may be a general character look belonging
   * to no single scene. That is why `costumes_scene_key_shape` decides the
   * NULL case first — a bare regex would be UNKNOWN for every unlinked costume
   * and UNKNOWN is not FALSE.
   */
  sceneKey: text('scene_key'),

  name: text('name').notNull(),
  variationLabel: text('variation_label'),
  status: text('status').notNull().default('draft'),
  config: jsonb('config').notNull().default(sql`'{}'::jsonb`),

  createdAt,
  updatedAt,
}, (t) => [
  index('costumes_org_idx').on(t.orgId),
  index('costumes_character_idx').on(t.characterId),
  check('costumes_status_valid', sql`${t.status} in ('draft','approved')`),
  /** 0151: a target for "a costume OF this character" (a fitting's costumes). True of every row. */
  unique('costumes_id_character_unique').on(t.id, t.characterId),
]);

// ─────────────────────────────────────────────────────────────────────────────
// Garment measurement specifications — POM, sizing, grading, tolerance.
//
// A DIFFERENT concept from `character_measurements` above, deliberately kept
// separate rather than folded in. `character_measurements` is a body: what
// someone's chest measures. A specification is a GARMENT: what a jacket's
// chest measures, at every size it is cut in, with a tolerance a tailor can
// work to. Merging them would mean a "chest" column that sometimes means a
// person and sometimes means a pattern, which is exactly the kind of ambiguity
// this schema otherwise refuses.
//
// FOUR TABLES, each answering one question the professional workflow asks:
//   measurement_categories    — what kind of garment/production is this for
//   pom_definitions           — the reusable library: what CAN be measured
//   measurement_specifications — one spec: which sizes, which base
//   specification_poms        — one measured point WITHIN a spec: base value,
//                                grade, tolerance
//   specification_pom_values  — one CELL: this POM, at this size, calculated
//                                or overridden
//
// Five tables, not one jsonb blob like `costumes.config`. The difference from
// that precedent is deliberate: a costume's config is read and written whole,
// by one editor, with nothing outside it needing to see inside. A spec's
// per-size, per-POM values are individually addressable — autosaved one cell
// at a time, recalculated one column at a time when grading changes, and
// eventually read by a technical-sketch layer that will want to point at ONE
// measurement, not parse a blob to find it. jsonb would hide exactly the
// structure that layer needs.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A reusable label for classifying a specification — a garment type
 * ("Jackets & Coats"), a production context ("Period Drama"), or anything else
 * a costume department wants to group specs by.
 *
 * ONE table for both framings rather than two, because a category is a name a
 * user assigns to organise their own specs — the database has no reason to
 * know whether "Period Drama" means a garment type or a production, and asking
 * it to would be exactly the kind of category-of-categories nobody asked for.
 * Org-scoped and reusable across every project, like `pom_definitions` below.
 */
export const measurementCategories = pgTable('measurement_categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  createdAt,
}, (t) => [
  index('measurement_categories_org_idx').on(t.orgId),
  uniqueIndex('measurement_categories_org_name_key').on(t.orgId, t.name),
]);

/**
 * The reusable POM library: Chest, Across Shoulder, Sleeve Length, and
 * whatever else a department adds. Org-scoped, not global — one production
 * house's vocabulary is not necessarily another's, and org-scoping is the
 * isolation boundary everywhere else in this schema.
 *
 * `code` is a normalised slug ("across_shoulder") so a specification can be
 * created by NAME from the API without a lookup round trip: find-or-create on
 * (org_id, code) is what makes "custom POMs when necessary" not need a second
 * concept — a custom POM is just a new row here, immediately reusable next
 * time, same as any other.
 */
export const pomDefinitions = pgTable('pom_definitions', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  code: text('code').notNull(),
  description: text('description'),
  /**
   * Which garment category this POM is suggested under ("Body length" for
   * Outerwear/Jackets/Coats) — nullable and SET-scoped, not a second POM
   * library: a POM with no category is still a normal, usable entry, just
   * one the categorized picker files under "Uncategorized" until someone
   * tags it. `set null` on category delete for the same reason a spec's own
   * `categoryId` does — losing the category should never take the POM with it.
   */
  categoryId: uuid('category_id').references(() => measurementCategories.id, { onDelete: 'set null' }),
  /**
   * WHERE ON A BODY this POM is taken — the library's default answer, which a
   * specification's own measurement may override (see
   * `specificationPoms.bodyRegion`). Nullable and best-effort: the reader
   * still falls back to matching the POM's NAME against the same region words
   * when this is unset, so tagging it is an improvement, not a requirement.
   *
   * A SMALL FIXED VOCABULARY, AND IT IS NOT THE CROQUIS'S LIST (0060). It used
   * to be: the silhouette was the only reader, so "a place on a body" and "a
   * shape the drawing can resize" were the same nine words. They are not the
   * same question, and `knee` and `ankle` are the two that prove it — a hem
   * and a boot opening are measured constantly and the schematic figure has
   * no geometry for either. `BodySimulationPanel` narrows this list to the
   * shapes it can draw; everything else is measured, stored and shown, and
   * moves nothing. Free text is still refused, because a region nothing has
   * agreed on is a region no reader can act on.
   */
  bodyRegion: text('body_region'),
  createdAt,
}, (t) => [
  index('pom_definitions_org_idx').on(t.orgId),
  uniqueIndex('pom_definitions_org_code_key').on(t.orgId, t.code),
  check(
    'pom_definitions_body_region_valid',
    sql`${t.bodyRegion} is null or ${t.bodyRegion} in
      ('neck','shoulder','chest','waist','hip','sleeve','inseam','thigh',
       'knee','ankle','length','height','upper-bust','under-bust')`,
  ),
]);

/**
 * One measurement specification — a size chart for one garment.
 *
 * `sizeLabels` is the size range IN ORDER ("XS".."XXL", or "36".."48", or
 * anything a production uses) and `baseSizeLabel` names which one grading
 * radiates from. Kept as a plain ordered array on the spec rather than a
 * shared "size scale" table: the size range a garment is cut in is a property
 * of THAT SPEC, and two specs are free to use different scales — a `check`
 * enforces that the base is actually one of the listed sizes, which is the
 * invariant that matters, not which scale a size name came from.
 *
 * `characterId` is OPTIONAL: a spec is a general size chart for a garment
 * (character null) or one built for a specific character's costume — the same
 * optional-scene shape `costumes.sceneId` already uses. There is no separate
 * "character spec" table: a spec whose `characterId` is set and whose
 * `sizeLabels` is a single label IS a character-specific measurement set —
 * same engine, same grading code (trivial with one size), same table, the
 * UI just renders it as one VALUE column instead of a size grid. Two
 * characters who need identical numbers get two specs (clone, don't share)
 * rather than a many-to-many join — simpler, and "the same spec" was never
 * asked for, only "the same numbers."
 *
 * `sceneId` and `locationNote` are BOTH optional and INDEPENDENT of each
 * other — this is the one place the "must not depend on scenes" requirement
 * actually bites. A production with no screenplay (a supply-base tool with
 * no `scenes` table at all) still needs to say WHERE a fitting happened;
 * `locationNote` is free text for exactly that case and never joins
 * anywhere. `sceneId`, when this project DOES have scripts, additionally
 * links to the authoritative scene — its own `location` column is what the
 * UI shows once a scene is picked, so the two are not fighting over the same
 * fact, `locationNote` is just what is available when there is no scene to
 * read one from.
 *
 * `section` distinguishes an upper-body spec ("Jacket") from a bottom one
 * ("Trousers") at the SPEC level, not per-POM — a spec mixing both (a
 * jumpsuit) is possible by leaving this null, which reads as "ungrouped"
 * rather than invalid.
 *
 * `simulationBodyKind` is a per-spec DISPLAY preference for which schematic
 * silhouette (see BodySimulationPanel) the workspace shows and scales — it
 * changes nothing about how a POM's value is stored or graded, the same way
 * `preferredUnit` changes nothing about the canonical centimetres.
 *
 * `status`: 'draft' | 'final', the same two-state shape `costumes.status`
 * already uses (there: 'draft' | 'approved'). Finalizing is a UI-level lock
 * (edits disabled, reversible) rather than a full approval/audit workflow —
 * that is a deliberate scope limit, not an oversight.
 */
export const measurementSpecifications = pgTable('measurement_specifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  categoryId: uuid('category_id').references(() => measurementCategories.id, { onDelete: 'set null' }),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
  /**
   * NO LONGER READ OR WRITTEN (0070). A row uuid, `ON DELETE SET NULL` — and
   * `scenes` rows are deleted and re-inserted whole on every re-parse
   * (reparse.ts), so this went null on the next re-parse of any script it
   * pointed into, silently and indistinguishably from a specification that
   * never named a scene. Kept, unread, rather than dropped: dropping a column
   * on a table this migration does not own is a bigger step than the bug
   * requires. `sceneKey` below is what every join and every write actually
   * uses now.
   */
  sceneId: uuid('scene_id').references(() => scenes.id, { onDelete: 'set null' }),
  /**
   * THE DERIVED IDENTITY THAT REPLACES `sceneId` (0070) — `p:<fingerprint>`,
   * the same scheme `scene_analyses.breakdown_key` and `costume_looks` key
   * on, computed by the one function that owns it (`breakdownKeyOf`,
   * apps/api/src/breakdown/keys.ts). Survives a re-parse because it hashes
   * the scene's own slug and body, not the row it happens to live in.
   *
   * `u:<old value>` marks a link a re-parse already broke before this column
   * existed, rather than silently dropping it — "named a scene we can no
   * longer name" and "named no scene" are different facts, and only the
   * second is NULL. See the CHECK below for the full vocabulary.
   */
  sceneKey: text('scene_key'),
  locationNote: text('location_note'),
  section: text('section'),
  simulationBodyKind: text('simulation_body_kind'),
  status: text('status').notNull().default('draft'),
  /**
   * WHAT the costume is — a controlled vocabulary, and NOT a second spelling
   * of `categoryId` above.
   *
   * A category is free text a department invents to organise its own specs
   * ("Period Drama", "Jackets & Coats"), and its own comment says the database
   * has no reason to know which of those two framings a given name means.
   * This column exists because something DOES need to know: the garment type
   * decides which body regions get an ease allowance at all. A skirt has no
   * chest ease; a t-shirt has no inseam. A free-text label cannot answer that
   * and should not be asked to.
   *
   * NULL means nobody has said, which is every row that predates 0061. The
   * simulation renders a neutral base layer for NULL — exactly what it
   * rendered before there was a garment type — so no existing specification
   * changed appearance when this column appeared.
   */
  garmentType: text('garment_type'),
  /**
   * HOW MUCH room the garment has, in four steps. NOT NULL with a default,
   * because every garment has a fit whether or not anybody has chosen one and
   * 'regular' is the least surprising answer to a question nobody asked.
   *
   * What each step MEANS in centimetres is not stored here — see
   * `apps/web/lib/garment.ts`, where the per-region allowances live as
   * documented product defaults. They are configurable assumptions rather
   * than industry standards, and freezing a guess into the schema would make
   * every future adjustment a migration.
   */
  fitProfile: text('fit_profile').notNull().default('regular'),

  name: text('name').notNull(),
  sizeLabels: text('size_labels').array().notNull(),
  baseSizeLabel: text('base_size_label').notNull(),
  /** Display preference only, same convention as `character_measurements.preferred_unit`. */
  preferredUnit: text('preferred_unit').notNull().default('cm'),
  /**
   * Grid units → centimetres for THIS spec's measurement canvas. "10" means
   * one grid square is 10cm on the garment. Per-spec rather than per-category:
   * a category-level scale would force every spec under one category to share
   * a real-world size, which is the opposite of what "future categories can
   * define their scale" needs — each spec already owns its own size range for
   * the same reason.
   */
  sketchScaleCmPerUnit: numeric('sketch_scale_cm_per_unit', { precision: 6, scale: 2 })
    .notNull().default('10'),

  /**
   * Reference photos, one per technical view — a real replacement for the
   * neutral grid `MeasurementCanvas` draws when none is set. Storage keys,
   * not bytes: the same content-addressed object storage `scripts` already
   * uses, uploaded the same way (browser straight to storage, presigned).
   * Reads are presigned too, computed at request time in the API route —
   * this column is never a URL, because a stored URL is a stored TTL that
   * has already expired by the time anyone reads the row.
   */
  frontImageKey: text('front_image_key'),
  sideImageKey: text('side_image_key'),
  backImageKey: text('back_image_key'),

  createdAt,
  updatedAt,
}, (t) => [
  index('measurement_specifications_org_idx').on(t.orgId),
  index('measurement_specifications_project_idx').on(t.projectId),
  check('measurement_specifications_unit_valid', sql`${t.preferredUnit} in ('cm','in')`),
  /**
   * `array_length` of an empty array is NULL, not 0 — `cardinality` is the
   * NULL-safe way to ask "is this array empty" in Postgres. See 0055.
   */
  check('measurement_specifications_sizes_nonempty', sql`cardinality(${t.sizeLabels}) > 0`),
  /**
   * The invariant that actually matters: the base has to be a size that
   * exists. The NULL-position guard comes first because `x = ANY(arr)` with a
   * NULL element present and no real match is UNKNOWN rather than FALSE — a
   * stray NULL in the list would otherwise let an absent base slip in behind
   * it. See 0055.
   */
  check(
    'measurement_specifications_base_in_sizes',
    sql`array_position(${t.sizeLabels}, NULL) is null and ${t.baseSizeLabel} = any(${t.sizeLabels})`,
  ),
  check('measurement_specifications_scale_positive', sql`${t.sketchScaleCmPerUnit} > 0`),
  check('measurement_specifications_section_valid', sql`${t.section} is null or ${t.section} in ('upper','bottom')`),
  check(
    'measurement_specifications_body_kind_valid',
    sql`${t.simulationBodyKind} is null or ${t.simulationBodyKind} in ('man','woman','kid')`,
  ),
  check('measurement_specifications_status_valid', sql`${t.status} in ('draft','final')`),
  /** The NULL arm makes the predicate TOTAL — see 0061. It is not what
   * refuses a bad value; `UNKNOWN AND FALSE` is FALSE, so a wrong string
   * loses the conjunction on its own. Without the arm, every pre-0061 row
   * would be refused. */
  check(
    'measurement_specifications_garment_type_valid',
    sql`${t.garmentType} is null or ${t.garmentType} in
      ('top','tshirt','blouse','jacket','dress','trousers','skirt','shorts',
       'costume_top','costume_bottom','custom')`,
  ),
  /** NOT NULL with a default, so `IN (...)` is never UNKNOWN. Said out loud
   * because this constraint's soundness rests on that NOT NULL and not on
   * anything written here. */
  check(
    'measurement_specifications_fit_profile_valid',
    sql`${t.fitProfile} in ('fitted','regular','relaxed','oversized')`,
  ),
  /**
   * THE KEY VOCABULARY (0070) — so the next writer cannot reintroduce a raw
   * scene uuid here without this refusing it. `p:<32 hex>` (sha256 of the
   * scene, truncated), `m:<16 hex>` (a merge hash), `a:<digits>` (an added
   * scene's log sequence number), or `u:<anything>` for an unresolvable mark.
   *
   * The NULL arm is first and total: a specification naming no scene at all
   * must not be caught by the vocabulary check. See CLAUDE.md, "A CHECK IS
   * SATISFIED BY TRUE AND BY UNKNOWN. PUT IS NOT NULL FIRST."
   */
  check(
    'measurement_specifications_scene_key_shape',
    sql`${t.sceneKey} is null or ${t.sceneKey} ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+|u:.+)$'`,
  ),
]);

/**
 * One measured point WITHIN one specification — a table row, AND (when it
 * carries sketch coordinates) a line on the measurement canvas. The two are
 * the same record, not a join: `specification_poms` IS the addressable "this
 * POM, in this spec" thing a drawn measurement line attaches to, which is
 * exactly what this table's own comment predicted before the sketch existed.
 *
 * `baseValueCm` is the value AT `measurement_specifications.base_size_label`.
 * For a POM PLACED ON THE SKETCH it is DERIVED — grid distance between the two
 * points times the spec's scale — and is recomputed whenever a point moves,
 * the same way it already recalculates on a grade change. It stays a plain
 * column rather than a computed one because a user can still type over it
 * directly, and that has to be indistinguishable from any other edit once made.
 *
 * `gradeIncrementCm` is the delta applied per size step outward from the base
 * in BOTH directions — the standard shape of a real grade rule ("chest grades
 * +4cm/size"), not a per-step schedule. Null means ungraded: every size reads
 * as the base value until a grade is set, which is a fact the calculated cells
 * show rather than a state this table has to name.
 *
 * `toleranceCm` is kept on THIS row, not blended into any value. Tolerance is
 * a manufacturing allowance a tailor works to, never an adjustment to the
 * number itself — the two stay arithmetically separate everywhere they are
 * used.
 *
 * ── SKETCH COORDINATES ──
 *
 * `startX/startY/endX/endY` are in GRID UNITS, not pixels. A pixel is a
 * property of one particular canvas rendering; a grid unit is a property of
 * the GARMENT, via the spec's scale, and stays meaningful across a canvas
 * resize or a future replacement of the temporary grid with a real
 * illustration — which is the entire point of storing it this way rather than
 * screen coordinates.
 *
 * `startLabel`/`endLabel` ("A"/"B") name a measurement's POSITION in the
 * spec's sketch queue, not the measurement itself: assigned in order at
 * creation, and RE-SEQUENCED across every surviving sketch POM whenever one
 * is deleted (`relabelSketchPoms` in measurement-grading.ts), so "A-B, C-D,
 * E-F" never shows a gap where a deleted "C-D" used to be. A row's labels can
 * therefore change on a request that did not touch that row at all — every
 * caller that reads them has to expect that, rather than treating them as a
 * permanent identity the way the row's own `id` is.
 *
 * All four nullable together: a POM can exist with no sketch measurement at
 * all (nothing currently creates one that way, but nothing should have to
 * assume every POM came from a click either).
 */
export const specificationPoms = pgTable('specification_poms', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  specificationId: uuid('specification_id').notNull()
    .references(() => measurementSpecifications.id, { onDelete: 'cascade' }),
  /**
   * NULLABLE. A POM placed on the sketch starts with no library entry at
   * all — the user names it AFTER measuring, per the workflow: the click
   * pair is what creates the row, naming is a separate, later step. Multiple
   * unnamed rows in one spec are fine: Postgres treats each NULL in the
   * unique index below as distinct from every other NULL.
   */
  pomDefinitionId: uuid('pom_definition_id')
    .references(() => pomDefinitions.id, { onDelete: 'restrict' }),

  baseValueCm: numeric('base_value_cm', { precision: 6, scale: 2 }).notNull(),
  gradeIncrementCm: numeric('grade_increment_cm', { precision: 5, scale: 2 }),
  toleranceCm: numeric('tolerance_cm', { precision: 4, scale: 2 }),
  notes: text('notes'),
  sortOrder: integer('sort_order').notNull().default(0),

  /** Which technical view this measurement was taken on. All three views
   * render the same neutral grid today — see MeasurementCanvas — but the
   * column exists so a real front/side/back illustration can be dropped in
   * later without a migration. */
  view: text('view').notNull().default('front'),

  /**
   * What KIND of measurement this is — a straight span between two points,
   * or a girth around the body. Stored rather than inferred: the renderer
   * used to decide this from a hardcoded set of region names, which cannot
   * describe a custom girth ("Bicep") at all.
   *
   * NOT NULL with a default, so the vocabulary check below can never be
   * UNKNOWN. 'point_to_point' is what every row written before 0058 is: the
   * create path derives `baseValueCm` from the distance between two points.
   */
  measurementType: text('measurement_type').notNull().default('point_to_point'),

  /**
   * Which part of a body this measurement describes, as DATA.
   *
   * NULLABLE on purpose — "nobody has said yet" is a real state and must stay
   * distinguishable from the nine regions. New measurements are created with
   * it set; rows predating 0058 carry NULL and fall back to the reader's name
   * matching, which is legacy-only and is never used for a new row.
   *
   * Independent of `pomDefinitions.bodyRegion`, which remains the LIBRARY
   * default this is copied from — so correcting one measurement's region
   * never edits an org-wide entry other specifications share.
   */
  bodyRegion: text('body_region'),

  startX: numeric('start_x', { precision: 6, scale: 2 }),
  startY: numeric('start_y', { precision: 6, scale: 2 }),
  endX: numeric('end_x', { precision: 6, scale: 2 }),
  endY: numeric('end_y', { precision: 6, scale: 2 }),
  startLabel: text('start_label'),
  endLabel: text('end_label'),

  /**
   * WHERE THIS MEASUREMENT SITS ON THE ACTOR REFERENCE IMAGE (0059).
   *
   * Normalised to the image: (0,0) top-left, (1,1) bottom-right. No viewport
   * quantity is stored — zoom, pan, canvas size and layout are applied when
   * projecting to screen, so none of them can move a stored point.
   *
   * Independent of `startX`..`endY`, which are GRID units on the drawn
   * sketch. A measurement has one or the other, never a projection of one
   * into the other; converting between them was lossy and is what this
   * replaces. `view` says which image these are normalised against, which is
   * what makes Front and Side separate coordinate spaces.
   */
  anchorAx: numeric('anchor_ax', { precision: 7, scale: 6 }),
  anchorAy: numeric('anchor_ay', { precision: 7, scale: 6 }),
  anchorBx: numeric('anchor_bx', { precision: 7, scale: 6 }),
  anchorBy: numeric('anchor_by', { precision: 7, scale: 6 }),

  /**
   * WHERE THE NUMBER CAME FROM (0131): `typed`, `sketch` (two points placed on
   * the grid or a photo), `preset`, `projection` (saved from Live Body) or
   * `copied` (from a character's or an actor's measurements). NULL means the
   * row was written before 0131 and prints "source not recorded".
   */
  valueSource: text('value_source'),
  /** Where the tolerance came from (0131): `house`, `block`, `fabric`,
   * `fitting` or `typed`. NULL prints "source not stated". */
  toleranceSource: text('tolerance_source'),

  createdAt,
  updatedAt,
}, (t) => [
  index('specification_poms_org_idx').on(t.orgId),
  index('specification_poms_spec_idx').on(t.specificationId, t.sortOrder),
  /** One NAMED POM appears once per spec — "add Chest again" edits the
   * existing row. Unnamed (null) rows are exempt, per the comment above. */
  uniqueIndex('specification_poms_spec_pom_key').on(t.specificationId, t.pomDefinitionId),
  check('specification_poms_base_nonnegative', sql`${t.baseValueCm} >= 0`),
  check('specification_poms_tolerance_nonnegative', sql`${t.toleranceCm} is null or ${t.toleranceCm} >= 0`),
  check('specification_poms_view_valid', sql`${t.view} in ('front','side','back')`),
  /** NOT NULL with a default, so `IN (...)` is never UNKNOWN — no NULL hole. */
  check(
    'specification_poms_measurement_type_valid',
    sql`${t.measurementType} in ('point_to_point','circumference')`,
  ),
  /** NULLABLE, so the NULL case is decided FIRST with a total predicate.
   * Without the `is null` arm this would be UNKNOWN — and satisfied — for
   * every untagged row, which is most of them. */
  check(
    'specification_poms_body_region_valid',
    sql`${t.bodyRegion} is null or ${t.bodyRegion} in
      ('neck','shoulder','chest','waist','hip','sleeve','inseam','thigh',
       'knee','ankle','length','height','upper-bust','under-bust')`,
  ),
  /** Either all four coordinates are set, or none are — a measurement is
   * two points or it is not on the sketch at all; it cannot be half-placed. */
  check(
    'specification_poms_coords_complete',
    sql`(${t.startX} is null and ${t.startY} is null and ${t.endX} is null and ${t.endY} is null)
        or (${t.startX} is not null and ${t.startY} is not null
            and ${t.endX} is not null and ${t.endY} is not null)`,
  ),
  /** All four anchors or none — a point pair is two points or it is not on
   * the actor at all. Total in both directions, so no arm goes UNKNOWN. */
  check(
    'specification_poms_anchors_complete',
    sql`(${t.anchorAx} is null and ${t.anchorAy} is null
         and ${t.anchorBx} is null and ${t.anchorBy} is null)
        or (${t.anchorAx} is not null and ${t.anchorAy} is not null
            and ${t.anchorBx} is not null and ${t.anchorBy} is not null)`,
  ),
  /** Normalised means [0,1], with each arm deciding NULL explicitly so the
   * predicate is TOTAL rather than UNKNOWN on an unanchored row.
   *
   * Checked rather than assumed: the arms are not what refuses a bad value —
   * `UNKNOWN AND FALSE` is FALSE, so an out-of-range column loses the
   * conjunction on its own, and removing an arm fails no test. They buy
   * totality and survive a later restructuring of the expression.
   * `anchors_complete` is what forbids the half-anchored case. */
  check(
    'specification_poms_anchors_in_range',
    sql`(${t.anchorAx} is null or (${t.anchorAx} >= 0 and ${t.anchorAx} <= 1))
        and (${t.anchorAy} is null or (${t.anchorAy} >= 0 and ${t.anchorAy} <= 1))
        and (${t.anchorBx} is null or (${t.anchorBx} >= 0 and ${t.anchorBx} <= 1))
        and (${t.anchorBy} is null or (${t.anchorBy} >= 0 and ${t.anchorBy} <= 1))`,
  ),
  /** 0131. NULLABLE — written before 0131 — so the NULL arm comes first. */
  check(
    'specification_poms_value_source_valid',
    sql`${t.valueSource} is null or ${t.valueSource} in ('typed','sketch','preset','projection','copied')`,
  ),
  check(
    'specification_poms_tolerance_source_valid',
    sql`${t.toleranceSource} is null or ${t.toleranceSource} in ('house','block','fabric','fitting','typed')`,
  ),
]);

/**
 * WHAT ONE REAL CENTIMETRE IS, ON ONE VIEW'S REFERENCE PHOTOGRAPH.
 *
 * A photograph carries no scale of its own. This stores the EVIDENCE — the
 * two normalised points somebody clicked and the real distance they said lies
 * between them — and the scale is derived at read time:
 *
 *     cmPerUnit = knownCm / hypot(bx - ax, by - ay)
 *
 * Storing the quotient instead would be a number nobody could check or
 * correct. Same reasoning as `specificationPomValues.source`: keep the input,
 * not only the result.
 *
 * One row per (specification, view) — front and side are different
 * photographs at different distances, and one number cannot describe both.
 * Distinct from `measurementSpecifications.sketchScaleCmPerUnit`, which
 * calibrates the drawn GRID and is untouched.
 */
export const specificationCalibrations = pgTable('specification_calibrations', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  specificationId: uuid('specification_id').notNull()
    .references(() => measurementSpecifications.id, { onDelete: 'cascade' }),
  view: text('view').notNull(),

  ax: numeric('ax', { precision: 7, scale: 6 }).notNull(),
  ay: numeric('ay', { precision: 7, scale: 6 }).notNull(),
  bx: numeric('bx', { precision: 7, scale: 6 }).notNull(),
  by: numeric('by', { precision: 7, scale: 6 }).notNull(),
  knownCm: numeric('known_cm', { precision: 6, scale: 2 }).notNull(),

  createdAt,
  updatedAt,
}, (t) => [
  index('specification_calibrations_org_idx').on(t.orgId),
  uniqueIndex('specification_calibrations_spec_view_key').on(t.specificationId, t.view),
  check('specification_calibrations_view_valid', sql`${t.view} in ('front','side','back')`),
  check('specification_calibrations_known_positive', sql`${t.knownCm} > 0`),
  check(
    'specification_calibrations_in_range',
    sql`${t.ax} >= 0 and ${t.ax} <= 1 and ${t.ay} >= 0 and ${t.ay} <= 1
        and ${t.bx} >= 0 and ${t.bx} <= 1 and ${t.by} >= 0 and ${t.by} <= 1`,
  ),
  /** Two identical points have zero distance, and knownCm / 0 is Infinity —
   * not a bad scale but a value nothing downstream survives. Refused at the
   * boundary rather than guarded at every call site. Every column here is NOT
   * NULL, so this comparison is total. */
  check('specification_calibrations_points_distinct', sql`${t.ax} <> ${t.bx} or ${t.ay} <> ${t.by}`),
]);

/**
 * HOW FAR A DESIGNER BENT ONE EDGE OF THE BODY, kept.
 *
 * One number per curve: the bend, as a FRACTION OF THAT CURVE'S OWN SPAN.
 * Nothing about a viewport is stored — the handle's position is derived from
 * the bend and the figure's current geometry on every frame, so a resize, a
 * body-type change or an edited measurement cannot move a saved curve. That is
 * the rule `specification_poms`' anchors already follow.
 *
 * NO `view` COLUMN, AND ITS ABSENCE IS THE POINT. `body-curves.ts` splits
 * curves into `outline` — the body's own edge, the same silhouette from in
 * front and behind, so one bend serves both views — and `contour`, a line only
 * one view shows. A per-view column would let the waist hold a front bend and
 * a back bend that disagree, and the figure has one waist. Which views show a
 * contour is the catalogue's job, in the code that draws it.
 *
 * A curve at rest has NO ROW: `bend <> 0` is enforced so reset deletes rather
 * than storing a neutral value, because "returned to its natural shape" and
 * "nobody ever touched this" are different facts.
 */
export const specificationBodyCurves = pgTable('specification_body_curves', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  specificationId: uuid('specification_id').notNull()
    .references(() => measurementSpecifications.id, { onDelete: 'cascade' }),
  curveKey: text('curve_key').notNull(),
  bend: numeric('bend', { precision: 6, scale: 4 }).notNull(),
  createdAt,
  updatedAt,
}, (t) => [
  index('specification_body_curves_org_idx').on(t.orgId),
  uniqueIndex('specification_body_curves_spec_curve_key').on(t.specificationId, t.curveKey),
  /** The catalogue in body-curves.ts, as a closed set. A key nothing draws is
   * invisible until somebody reloads and finds their work missing. */
  check(
    'specification_body_curves_key_valid',
    sql`${t.curveKey} in (
      'shoulder-slope','bust-side','waist-side','hip-side','thigh-side',
      'under-bust-line','blade-line','seat-line'
    )`,
  ),
  /**
   * WIDER THAN THE PRODUCT'S OWN STOPS, deliberately. Each curve has its own
   * limits in `body-curves.ts`, chosen so the furthest a drag can go still
   * draws a body; freezing eight pairs of tuning constants into a CHECK would
   * make every future adjustment a migration — the reasoning `fit_profile`
   * already records for its ease allowances. This refuses what is not a bend
   * at all. Both columns are NOT NULL, so the comparisons are total.
   */
  check('specification_body_curves_bend_in_range', sql`${t.bend} >= -1 and ${t.bend} <= 1`),
  check('specification_body_curves_bend_not_neutral', sql`${t.bend} <> 0`),
]);

/**
 * ── WHERE THE DESIGNER PUT A LANDMARK, KEPT (0067) ──
 *
 * One row per landmark a person MOVED. A landmark nobody touched has no row
 * and resolves to `DEFAULT_POSITIONS` — a static catalogue that depends on
 * nothing else, so absence is well defined without asking the body type, the
 * measurements or a photograph.
 *
 * The default is not refused by a CHECK the way a zero bend is in 0065: the
 * equivalent constraint would be forty-four coordinates frozen into SQL and
 * re-migrated whenever the body model is adjusted. The client deletes the row
 * when a landmark returns to standard; the schema refuses only what is not a
 * position.
 *
 * No `view` column — the workspace passes ONE positions map whichever way the
 * body faces, and only the NAME changes between views.
 */
export const specificationLandmarks = pgTable('specification_landmarks', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  specificationId: uuid('specification_id').notNull()
    .references(() => measurementSpecifications.id, { onDelete: 'cascade' }),
  landmarkKey: text('landmark_key').notNull(),
  /** Fractions of the model frame. `movePoint` rounds to six places, so six is
   * exact and a stored landmark round-trips without moving. */
  x: numeric('x', { precision: 9, scale: 6 }).notNull(),
  y: numeric('y', { precision: 9, scale: 6 }).notNull(),
  createdAt,
  updatedAt,
}, (t) => [
  index('specification_landmarks_org_idx').on(t.orgId),
  uniqueIndex('specification_landmarks_spec_key').on(t.specificationId, t.landmarkKey),
  /** The catalogue in body-points.ts, as a closed set. NOT NULL, so the `in`
   * list is total. */
  check(
    'specification_landmarks_key_valid',
    sql`${t.landmarkKey} in (
      'neck','upper-bust','bust','under-bust','waist','body-centre',
      'left-shoulder','right-shoulder','left-upper-arm','right-upper-arm',
      'left-elbow','right-elbow','left-wrist','right-wrist',
      'left-hip','right-hip','left-thigh','right-thigh',
      'left-knee','right-knee','left-ankle','right-ankle'
    )`,
  ),
  /** ONE CLAIM, TWO COLUMNS: the landmark is inside the frame. `movePoint`
   * clamps both axes before it returns, so anything outside did not come from
   * the product. Both columns NOT NULL, so every comparison is total. */
  check(
    'specification_landmarks_position_in_range',
    sql`${t.x} >= 0 and ${t.x} <= 1 and ${t.y} >= 0 and ${t.y} <= 1`,
  ),
]);

/**
 * ══ THE REFERENCE PERSON — A PICTURE, AND WHAT A DESIGNER PUT ON IT (0069) ══
 *
 * One row per technical view a specification has a reference picture for.
 * `imageKey` is a STORAGE KEY the API derives (org it verified, project the
 * specification belongs to, the file's digest) — never a URL, never bytes —
 * and the CHECK on its shape pins that derivation. The face region is one
 * ellipse per picture; four NULLs mean "where the marks put it".
 *
 * The marks hang off THIS row (below), not off the specification: a mark is
 * a place on one picture, so a replaced picture is a new row and the old
 * marks go with the old one.
 */
export const specificationReferences = pgTable('specification_references', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  specificationId: uuid('specification_id').notNull()
    .references(() => measurementSpecifications.id, { onDelete: 'cascade' }),
  view: text('view').notNull(),
  imageKey: text('image_key').notNull(),
  source: text('source').notNull().default('person'),
  faceCx: numeric('face_cx', { precision: 9, scale: 6 }),
  faceCy: numeric('face_cy', { precision: 9, scale: 6 }),
  faceRx: numeric('face_rx', { precision: 9, scale: 6 }),
  faceRy: numeric('face_ry', { precision: 9, scale: 6 }),
  createdAt,
  updatedAt,
}, (t) => [
  index('specification_references_org_idx').on(t.orgId),
  uniqueIndex('specification_references_spec_view').on(t.specificationId, t.view),
  check('specification_references_view_valid', sql`${t.view} in ('front','back')`),
  check('specification_references_source_valid', sql`${t.source} in ('person','ai-image','other')`),
  check(
    'specification_references_image_key_shape',
    sql`${t.imageKey} ~ '^orgs/[0-9a-f-]{36}/projects/[0-9a-f-]{36}/[0-9a-f]{64}$'`,
  ),
  /* All four or none — and "none" is decided first, with IS NULL, so a
     partial face is FALSE rather than UNKNOWN. */
  check(
    'specification_references_face_complete',
    sql`(${t.faceCx} is null and ${t.faceCy} is null and ${t.faceRx} is null and ${t.faceRy} is null)
      or (${t.faceCx} is not null and ${t.faceCy} is not null
          and ${t.faceRx} is not null and ${t.faceRy} is not null
          and ${t.faceCx} >= 0 and ${t.faceCx} <= 1 and ${t.faceCy} >= 0 and ${t.faceCy} <= 1
          and ${t.faceRx} > 0 and ${t.faceRx} <= 1 and ${t.faceRy} > 0 and ${t.faceRy} <= 1)`,
  ),
]);

/**
 * A mark a designer moved or placed on ONE reference picture. Absence is the
 * starting place, unplaced. `x` is NULL for the two levels (crown, floor) —
 * a height on the axis and nothing else — and required for a landmark.
 */
export const specificationReferenceMarks = pgTable('specification_reference_marks', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  referenceId: uuid('reference_id').notNull()
    .references(() => specificationReferences.id, { onDelete: 'cascade' }),
  markKey: text('mark_key').notNull(),
  x: numeric('x', { precision: 9, scale: 6 }),
  y: numeric('y', { precision: 9, scale: 6 }).notNull(),
  placed: boolean('placed').notNull(),
  createdAt,
  updatedAt,
}, (t) => [
  index('specification_reference_marks_org_idx').on(t.orgId),
  uniqueIndex('specification_reference_marks_reference_key').on(t.referenceId, t.markKey),
  check(
    'specification_reference_marks_key_valid',
    sql`${t.markKey} in (
      'neck','upper-bust','bust','under-bust','waist','body-centre',
      'left-shoulder','right-shoulder','left-upper-arm','right-upper-arm',
      'left-elbow','right-elbow','left-wrist','right-wrist',
      'left-hip','right-hip','left-thigh','right-thigh',
      'left-knee','right-knee','left-ankle','right-ankle',
      'crown','floor'
    )`,
  ),
  check(
    'specification_reference_marks_level_has_no_x',
    sql`(${t.markKey} in ('crown','floor')) = (${t.x} is null)`,
  ),
  check(
    'specification_reference_marks_position_in_range',
    sql`(${t.x} is null or (${t.x} >= 0 and ${t.x} <= 1)) and ${t.y} >= 0 and ${t.y} <= 1`,
  ),
]);

/**
 * ── A POINT THE DESIGNER PUT THERE, KEPT (0066) ──
 *
 * One row per custom body point, addressed by the id the browser minted for
 * it. A row rather than a document for the same reason a curve is a row: a
 * whole-list write is where an edit to one point erases an edit to another,
 * and this way editing or deleting one cannot touch its neighbours at all.
 *
 * What is stored is an ATTACHMENT — where on the body the point sits — never a
 * screen position, so the point is at the same anatomical place at every window
 * size and follows the body when a measurement changes it. The three shapes get
 * their own columns rather than being flattened into a generic pair, because
 * `dx` is a frame offset, `t` is a fraction of a bracket and `u` is a fraction
 * of a limb, and calling those one thing would be a lie about meaning.
 *
 * The CHECKs look numerous. Each refuses exactly one row shape that
 * `parseCustomPoints` would REFUSE on the way back out — a row that stores
 * fine, loads as nothing, and reads to a designer as work that vanished.
 */
export const specificationCustomPoints = pgTable('specification_custom_points', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  specificationId: uuid('specification_id').notNull()
    .references(() => measurementSpecifications.id, { onDelete: 'cascade' }),
  /** `custom-` and 32 hex characters, minted in the browser and stable for the
   * life of the point. Never derived from the label, so a rename is a rename. */
  pointKey: text('point_key').notNull(),
  label: text('label').notNull(),
  view: text('view').notNull(),
  symmetry: text('symmetry').notNull(),
  attachOn: text('attach_on').notNull(),
  attachFrom: text('attach_from'),
  attachSide: text('attach_side'),
  attachJoint: text('attach_joint'),
  attachDx: numeric('attach_dx', { precision: 12, scale: 9 }),
  attachDy: numeric('attach_dy', { precision: 12, scale: 9 }),
  attachT: numeric('attach_t', { precision: 12, scale: 9 }),
  attachU: numeric('attach_u', { precision: 12, scale: 9 }),
  attachV: numeric('attach_v', { precision: 12, scale: 9 }),
  /** A NULL kind is "no measurement". A kind with a NULL value is "nobody has
   * taken it yet", which is a different fact from zero. */
  measurementKind: text('measurement_kind'),
  measurementValueCm: numeric('measurement_value_cm', { precision: 6, scale: 1 }),
  createdAt,
  updatedAt,
}, (t) => [
  index('specification_custom_points_org_idx').on(t.orgId),
  uniqueIndex('specification_custom_points_spec_key').on(t.specificationId, t.pointKey),
  /** Two points on one view with the same name are two facts nobody can tell
   * apart when the name is read out at a fitting — and the reader refuses the
   * second, so the second is the one that would disappear. */
  uniqueIndex('specification_custom_points_spec_view_label')
    .on(t.specificationId, t.view, sql`lower(${t.label})`),
  check('specification_custom_points_key_shape', sql`${t.pointKey} ~ '^custom-[A-Za-z0-9-]{1,64}$'`),
  /** LABEL_MAX is 48. NOT NULL, so both arms are total. */
  check(
    'specification_custom_points_label_usable',
    sql`btrim(${t.label}) <> '' and length(${t.label}) <= 48`,
  ),
  check('specification_custom_points_view_valid', sql`${t.view} in ('front','side','back')`),
  /**
   * ONE ATTACHMENT SHAPE AT A TIME. `attach_on` is NOT NULL so the CASE always
   * selects an arm, and every nullable column inside an arm is tested with
   * IS NULL / IS NOT NULL before it is compared — an enumeration over a NULL
   * column is UNKNOWN, and a CHECK admits UNKNOWN.
   */
  check(
    'specification_custom_points_attachment_valid',
    sql`case ${t.attachOn}
      when 'head' then
        ${t.attachDx} is not null and ${t.attachDy} is not null
        and ${t.attachFrom} is null and ${t.attachSide} is null and ${t.attachJoint} is null
        and ${t.attachT} is null and ${t.attachU} is null and ${t.attachV} is null
      when 'body' then
        ${t.attachFrom} is not null
        and ${t.attachFrom} in (
          'neck','left-shoulder','upper-bust','bust','under-bust','waist',
          'left-hip','left-thigh','left-knee'
        )
        and ${t.attachT} is not null and ${t.attachV} is not null
        and ${t.attachSide} is null and ${t.attachJoint} is null
        and ${t.attachDx} is null and ${t.attachDy} is null and ${t.attachU} is null
      when 'limb' then
        ${t.attachSide} is not null and ${t.attachSide} in ('left','right')
        and ${t.attachJoint} is not null
        and ${t.attachJoint} in ('upper-arm','elbow','wrist','thigh','knee','ankle')
        and ${t.attachU} is not null and ${t.attachV} is not null
        and ${t.attachFrom} is null and ${t.attachDx} is null and ${t.attachDy} is null
        and ${t.attachT} is null
      else false
    end`,
  ),
  /** The reader's own bounds, to the digit. Each arm opens on IS NULL, which
   * is total, so an absent column passes and a present one is compared. */
  check(
    'specification_custom_points_attachment_in_range',
    sql`(${t.attachDx} is null or (${t.attachDx} >= -1 and ${t.attachDx} <= 1))
      and (${t.attachDy} is null or (${t.attachDy} >= -1 and ${t.attachDy} <= 1))
      and (${t.attachT} is null or (${t.attachT} >= -20 and ${t.attachT} <= 20))
      and (${t.attachU} is null or (${t.attachU} >= -20 and ${t.attachU} <= 20))
      and (${t.attachV} is null or (${t.attachV} >= -100 and ${t.attachV} <= 100))`,
  ),
  /** Below the hips the body has no width — only legs — so the only place on
   * "the body" down there is the centre line. */
  check(
    'specification_custom_points_below_hip_is_centre',
    sql`${t.attachOn} <> 'body'
      or ${t.attachFrom} is null
      or ${t.attachFrom} in ('neck','left-shoulder','upper-bust','bust','under-bust','waist')
      or (${t.attachV} is not null and ${t.attachV} = 0)`,
  ),
  /**
   * A symmetric point stores ONE attachment, its LEFT marker's; the right
   * marker is the mirror and has no row. So symmetric and left-only sit on the
   * left or the axis, right-only on the right or the axis, centre only on the
   * axis. A row that disagrees with its own setting draws somewhere its name
   * says it is not.
   *
   * It carries the column's DOMAIN too. A separate enumeration would be
   * unreachable — every value outside the four fails every arm here as well,
   * so which of the two Postgres reported would be an ordering nobody
   * controls, and a constraint that can never be shown to fire is exactly what
   * `constraints.test.ts` exists to refuse.
   */
  check(
    'specification_custom_points_symmetry_agrees',
    sql`case ${t.attachOn}
      when 'limb' then
        ${t.attachSide} is not null
        and ((${t.symmetry} in ('symmetric','left') and ${t.attachSide} = 'left')
             or (${t.symmetry} = 'right' and ${t.attachSide} = 'right'))
      when 'head' then
        ${t.attachDx} is not null
        and ((${t.symmetry} in ('symmetric','left') and ${t.attachDx} <= 0)
             or (${t.symmetry} = 'right' and ${t.attachDx} >= 0)
             or (${t.symmetry} = 'centre' and ${t.attachDx} = 0))
      when 'body' then
        ${t.attachV} is not null
        and ((${t.symmetry} in ('symmetric','left') and ${t.attachV} <= 0)
             or (${t.symmetry} = 'right' and ${t.attachV} >= 0)
             or (${t.symmetry} = 'centre' and ${t.attachV} = 0))
      else false
    end`,
  ),
  /** The same six kinds the predefined measurements carry; a value cannot exist
   * without a kind to say what it measures; and the bounds refuse what no body
   * or garment could be. Every arm opens on IS NULL, so all three are total. */
  check(
    'specification_custom_points_measurement_readable',
    sql`(${t.measurementKind} is null or ${t.measurementKind} in (
        'width','circumference','half-circumference','height','vertical','point-to-point'
      ))
      and (${t.measurementValueCm} is null or ${t.measurementKind} is not null)
      and (${t.measurementValueCm} is null
           or (${t.measurementValueCm} >= 0.5 and ${t.measurementValueCm} <= 300))`,
  ),
]);

/**
 * ONE REGION'S EASE, SET BY HAND — the exception to the fit profile, not a
 * second copy of it.
 *
 * `measurement_specifications.fit_profile` already answers "how much room does
 * this garment have" for every region at once. This table exists for the case
 * that answer is wrong somewhere specific: a coat cut generously through the
 * chest but close at the neck, a trouser with a deliberately narrow hem. Only
 * the regions somebody has actually overridden get a row, so an empty set
 * means "the profile's answer, everywhere" rather than "no ease".
 *
 * A TABLE RATHER THAN A JSONB COLUMN, and this schema's own header says why it
 * usually prefers a table: these values are individually addressable. One
 * region is written at a time, by one control, and the write is a PUT on that
 * region rather than a rewrite of a blob — so two controls edited inside one
 * debounce window cannot overwrite each other, which a merged-object PATCH
 * makes possible and easy to miss. A CHECK can also refuse a bad region or an
 * absurd allowance here, and no jsonb blob can do that at all.
 *
 * ── AND IT IS NOT `specification_poms.tolerance_cm` ──
 *
 * Tolerance is a MANUFACTURING allowance a tailor works to and is deliberately
 * never blended into any value — that column's own comment says so. Ease is
 * the opposite kind of number: it IS the difference between the body and the
 * garment, and the garment measurement is meaningless without it. Two
 * different questions, two columns, and neither is ever added to the other.
 */
/**
 * ══ A RECURRING COSTUME PIECE (0063) ══
 *
 * The same leather jacket worn in scenes 12, 14 and 27. One row here; three
 * fittings below, each pointing at it.
 *
 * ── WHAT IT OWNS, AND WHAT IT DELIBERATELY DOES NOT ──
 *
 * It owns what is TRUE OF THE PIECE WHEREVER IT GOES: its name, its type, and
 * the fit a scene gets when it has expressed no preference. It owns no
 * measurements — the body belongs to the specification, once, and a piece worn
 * by two characters is measured against each of their bodies.
 *
 * It also owns no per-scene state. Visibility, layer order, scene notes and an
 * overriding fit all live on the fitting, because all four legitimately differ
 * between two uses of one jacket and putting any of them here would make
 * changing scene 14 change scene 12.
 *
 * Project-scoped: a jacket recurs across the scenes of one production, not
 * across productions.
 */
export const garmentIdentities = pgTable('garment_identities', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** The one place this piece's name lives. A fitting that references it stores
   * no name of its own, so a rename is one UPDATE and cannot miss a scene. */
  name: text('name').notNull(),
  /** Nullable, meaning what it means everywhere else: nobody has said, so the
   * neutral base layer is drawn. Describes the PIECE, so a fitting never
   * overrides it — a scene needing a different type needs a different piece. */
  garmentType: text('garment_type'),
  /** What a fitting INHERITS when it has expressed no preference. Changing it
   * moves every scene that inherited and no scene that did not. */
  defaultFitProfile: text('default_fit_profile').notNull().default('regular'),
  notes: text('notes'),

  createdAt,
  updatedAt,
}, (t) => [
  index('garment_identities_org_idx').on(t.orgId),
  index('garment_identities_project_name_idx').on(t.projectId, t.name),
  /** `name` is NOT NULL, so `length(btrim(...))` cannot return NULL and this
   * cannot be admitted by UNKNOWN. */
  check(
    'garment_identities_name_present',
    sql`length(btrim(${t.name})) > 0 and length(${t.name}) <= 120`,
  ),
  /** The NULL arm makes the predicate TOTAL — it is not what refuses a bad
   * value, which loses on its own because `UNKNOWN AND FALSE` is FALSE. */
  check(
    'garment_identities_type_valid',
    sql`${t.garmentType} is null or ${t.garmentType} in
      ('top','tshirt','blouse','jacket','dress','trousers','skirt','shorts',
       'costume_top','costume_bottom','custom')`,
  ),
  check(
    'garment_identities_fit_profile_valid',
    sql`${t.defaultFitProfile} in ('fitted','regular','relaxed','oversized')`,
  ),
  check('garment_identities_notes_short', sql`${t.notes} is null or length(${t.notes}) <= 500`),
]);

/**
 * A PIECE'S OWN ALLOWANCES (0063) — the middle tier of one ease lookup.
 *
 * The order is fitting override → this → the fit profile's table in
 * apps/web/lib/garment.ts, and `easeFor` there is still the only code that
 * turns any tier into a number. This is not a second ease system; it is a
 * second place a number can come FROM.
 *
 * Its own table rather than a nullable `identity_id` on
 * `specification_ease_overrides`, because that table's `specification_id` is
 * NOT NULL and an identity's allowance belongs to no specification.
 */
export const garmentIdentityEase = pgTable('garment_identity_ease', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  identityId: uuid('identity_id').notNull()
    .references(() => garmentIdentities.id, { onDelete: 'cascade' }),
  bodyRegion: text('body_region').notNull(),
  easeCm: numeric('ease_cm', { precision: 5, scale: 2 }).notNull(),

  createdAt,
  updatedAt,
}, (t) => [
  index('garment_identity_ease_org_idx').on(t.orgId),
  /** A plain unique index, not a partial one: both columns are NOT NULL, so
   * there is no NULL here to be distinct from itself — the trap that made
   * 0062's overrides need two partial indexes. */
  uniqueIndex('garment_identity_ease_region_key').on(t.identityId, t.bodyRegion),
  /** Both columns are NOT NULL, so neither check can evaluate to UNKNOWN. */
  check(
    'garment_identity_ease_region_valid',
    sql`${t.bodyRegion} in
      ('neck','shoulder','chest','waist','hip','sleeve','inseam','thigh',
       'knee','ankle','length','height','upper-bust','under-bust')`,
  ),
  /** Zero is a real answer; negative is not. Same band as the specification's
   * own overrides. */
  check('garment_identity_ease_in_range', sql`${t.easeCm} >= 0 and ${t.easeCm} <= 60`),
]);

/**
 * ONE GARMENT OF A COSTUME — a shirt, a jacket, a pair of trousers — all of
 * them fitted to the SAME actor.
 *
 * ── WHY THIS IS A TABLE AND NOT MORE COLUMNS ──
 *
 * 0061 put `garment_type` and `fit_profile` on the specification itself, which
 * says one specification, one garment. A scene's costume is routinely three,
 * each with its own cut and its own allowance, and there is no number of
 * columns that expresses "several of these".
 *
 * ── AND WHY IT CARRIES NO MEASUREMENTS ──
 *
 * Deliberately. The body is `specification_poms`, once, and every garment
 * derives from it — that is the whole architecture of this phase. A garment
 * measurement is `body + ease`, computed, never stored; storing one here would
 * create the second body the rest of this schema spends its comments refusing,
 * and the two would drift the first time somebody edited a POM.
 *
 * `measurement_specifications.garment_type` and `.fit_profile` are still read,
 * by a specification that has NO rows here. That is not a deprecated path — it
 * is what a single-garment specification is, and most of them are.
 */
export const specificationGarments = pgTable('specification_garments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  specificationId: uuid('specification_id').notNull()
    .references(() => measurementSpecifications.id, { onDelete: 'cascade' }),
  /**
   * WHICH RECURRING PIECE THIS IS (0063), or NULL for a garment that exists
   * only in this scene. `ON DELETE restrict`: a piece three scenes still use
   * cannot be deleted out from under them, because a costume disappearing from
   * a scene nobody was looking at reads exactly like one nobody ever added.
   */
  identityId: uuid('identity_id').references(() => garmentIdentities.id, { onDelete: 'restrict' }),
  /**
   * What a costume person calls it — when this garment has no piece to get the
   * name from. NULL means `identityId` answers, and that is why it is NULL
   * rather than a copy: a copy has to be kept in step with a rename, and a
   * rename that misses one scene leaves two sheets naming one jacket
   * differently with nothing to say which is current.
   *
   * Distinct from `garmentType` either way: a name is what gets said in a
   * fitting room, a type is what decides which regions carry an allowance.
   */
  name: text('name'),
  /** The garment's own type, for a garment with no piece. When `identityId` is
   * set the piece's type is authoritative and this is NULL — a jacket is a
   * jacket in every scene, so a fitting has no business disagreeing. */
  garmentType: text('garment_type'),
  /** THIS SCENE'S fit, or NULL to inherit the piece's default. The DEFAULT is
   * kept, so an insert that omits this still gets 'regular' exactly as it did
   * before 0063 — inheriting is something a writer asks for by name. */
  fitProfile: text('fit_profile').default('regular'),
  /** Explicit, because insertion order is not an order. Ties break on
   * (createdAt, id) in the query, so the sequence is total. */
  sortOrder: integer('sort_order').notNull().default(0),
  /** Whether this layer is DRAWN — never whether it exists. Hiding a jacket to
   * see the shirt under it must not be a way to lose the jacket. */
  visible: boolean('visible').notNull().default(true),
  notes: text('notes'),

  createdAt,
  updatedAt,
}, (t) => [
  index('specification_garments_org_idx').on(t.orgId),
  index('specification_garments_spec_order_idx').on(t.specificationId, t.sortOrder, t.createdAt),
  /** The reverse read: every scene one piece is used in. */
  index('specification_garments_identity_idx').on(t.identityId),
  /** The `is null` arm is evaluated first and is TOTAL. It does not weaken the
   * refusal of a blank name — `UNKNOWN AND FALSE` is FALSE, so '' still loses
   * on its own. */
  check(
    'specification_garments_name_present',
    sql`${t.name} is null or (length(btrim(${t.name})) > 0 and length(${t.name}) <= 120)`,
  ),
  /**
   * A NULL MUST HAVE SOMEWHERE TO INHERIT FROM.
   *
   * Nullable `name` and `fitProfile` admit one row they must not: a garment
   * with no piece and no answer of its own, which resolves to nothing at all.
   * `IS NULL` is a TOTAL predicate — TRUE or FALSE for every input, NULL
   * included — so neither of these can be admitted by UNKNOWN. That is why
   * they are written as null tests and not as comparisons.
   */
  check('specification_garments_named', sql`${t.name} is not null or ${t.identityId} is not null`),
  check(
    'specification_garments_fit_resolvable',
    sql`${t.fitProfile} is not null or ${t.identityId} is not null`,
  ),
  /** The NULL arm makes the predicate TOTAL — it is not what refuses a bad
   * value, which loses on its own because `UNKNOWN AND FALSE` is FALSE. */
  check(
    'specification_garments_type_valid',
    sql`${t.garmentType} is null or ${t.garmentType} in
      ('top','tshirt','blouse','jacket','dress','trousers','skirt','shorts',
       'costume_top','costume_bottom','custom')`,
  ),
  /** Widened by 0063: NULL is "the piece answers". The `is null` arm is total
   * and first; a misspelt profile still loses on the `in` test. */
  check(
    'specification_garments_fit_profile_valid',
    sql`${t.fitProfile} is null or ${t.fitProfile} in ('fitted','regular','relaxed','oversized')`,
  ),
  /** A costume is a handful of pieces; a five-figure sort order is a bug
   * rather than a wardrobe. */
  check('specification_garments_sort_order_sane', sql`${t.sortOrder} >= 0 and ${t.sortOrder} <= 999`),
]);

export const specificationEaseOverrides = pgTable('specification_ease_overrides', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  specificationId: uuid('specification_id').notNull()
    .references(() => measurementSpecifications.id, { onDelete: 'cascade' }),
  /**
   * WHICH GARMENT'S ALLOWANCE THIS IS.
   *
   * NULL is not "unknown" — it is the specification's own legacy garment, the
   * one described by `measurement_specifications.garment_type`/`.fit_profile`
   * and having no row of its own. Every override written before 0062 is that,
   * and always was.
   */
  garmentId: uuid('garment_id').references(() => specificationGarments.id, { onDelete: 'cascade' }),
  /** 0060's vocabulary in full, including the knee and ankle a hem needs. */
  bodyRegion: text('body_region').notNull(),
  easeCm: numeric('ease_cm', { precision: 5, scale: 2 }).notNull(),

  createdAt,
  updatedAt,
}, (t) => [
  index('specification_ease_overrides_org_idx').on(t.orgId),
  /**
   * One override per region per GARMENT, and one per region for the legacy
   * garment that has no record. A second row is not a second opinion; it is two
   * answers to one question with nothing to say which is current.
   *
   * Two partial indexes rather than one over (specification, garment, region),
   * because NULLs are distinct in a unique index — that version would admit any
   * number of legacy rows for one region, which is the ambiguity this exists to
   * refuse.
   */
  uniqueIndex('specification_ease_overrides_garment_region_key')
    .on(t.garmentId, t.bodyRegion).where(sql`${t.garmentId} is not null`),
  uniqueIndex('specification_ease_overrides_legacy_region_key')
    .on(t.specificationId, t.bodyRegion).where(sql`${t.garmentId} is null`),
  /** Both columns are NOT NULL, so neither of these can evaluate to UNKNOWN
   * and be admitted by it. That is a property of the column definitions
   * above, not of the expressions here. */
  check(
    'specification_ease_overrides_region_valid',
    sql`${t.bodyRegion} in
      ('neck','shoulder','chest','waist','hip','sleeve','inseam','thigh',
       'knee','ankle','length','height','upper-bust','under-bust')`,
  ),
  /** Zero is a real answer — "this garment has no ease here". Negative is not:
   * a garment smaller than the body would render inside the figure, and this
   * product has no stretch model to make that mean anything. The upper bound
   * is a sanity limit on a hand-typed field, never a tailoring claim. */
  check('specification_ease_overrides_in_range', sql`${t.easeCm} >= 0 and ${t.easeCm} <= 60`),
]);

/**
 * One CELL: one POM, at one size, in one specification.
 *
 * `source` is the whole reason this is a table and not a computed view: a
 * calculated value is safe to overwrite whenever the base or grade changes, an
 * override never is. Recalculation writes only rows still marked 'calculated'
 * and leaves every 'override' row untouched — the promise made in
 * `specification_poms`'s own doc comment and enforced here, not just claimed.
 *
 * Still no coordinate of its own. The geometry belongs to the POM as a whole
 * — one line, one set of points — not to any single size's derived cell.
 */
export const specificationPomValues = pgTable('specification_pom_values', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  specificationPomId: uuid('specification_pom_id').notNull()
    .references(() => specificationPoms.id, { onDelete: 'cascade' }),
  sizeLabel: text('size_label').notNull(),

  valueCm: numeric('value_cm', { precision: 6, scale: 2 }).notNull(),
  source: text('source').notNull().default('calculated'),

  updatedAt,
}, (t) => [
  index('specification_pom_values_org_idx').on(t.orgId),
  index('specification_pom_values_pom_idx').on(t.specificationPomId),
  uniqueIndex('specification_pom_values_pom_size_key').on(t.specificationPomId, t.sizeLabel),
  check('specification_pom_values_source_valid', sql`${t.source} in ('calculated','override')`),
  check('specification_pom_values_nonnegative', sql`${t.valueCm} >= 0`),
]);

// ─────────────────────────────────────────────────────────────────────────────
// Scene analyses — derived from the Zod schema in @costume/llm
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The seven mood values. Mirrors MOOD_TAGS in @costume/llm.
 *
 * The wire schema also allows a `"none"` sentinel, which means "this scene has
 * no content to have a mood about". It is NOT stored: `none` becomes a NULL
 * mood_tag with `mood_applicable = false`. Storing the sentinel would put a
 * non-mood inside a closed set of moods, and every consumer would then have to
 * remember to exclude it.
 */
export const MOOD_TAGS = [
  'intense', 'action', 'romantic', 'tense', 'peaceful', 'melancholic', 'laughter',
] as const;

export const sceneAnalyses = pgTable('scene_analyses', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  /**
   * A CONVENIENCE JOIN to the scene's text, and nothing load-bearing.
   *
   * NULL when the breakdown scene is merged or added and has no row (0011) —
   * and also, since 0021, whenever a re-parse has replaced the row it pointed
   * at. **ON DELETE SET NULL, not cascade.** Deleting the text an analysis was
   * made from is not a reason to delete the analysis; the cascade cost ~500
   * rows of paid model output in a single re-parse. Identity lives in
   * `breakdownKey`, which is re-attached on the next read.
   */
  /** Not denormalisation: `a:5` is the fifth entry OF ONE SCRIPT's log. */
  scriptId: uuid('script_id').notNull().references(() => scripts.id, { onDelete: 'cascade' }),
  /**
   * Identity of the scene in the APPLIED BREAKDOWN — `p:<fingerprint>` for a
   * parsed scene, `m:<hash>` for a merged one, `a:<seq>` for an added one. All
   * three are derived and survive a re-parse.
   *
   * The parsed form used to be the `scenes` row uuid, which does NOT survive
   * one, while this comment claimed all three did. The commonest case was the
   * unstable one and the comment is why nobody looked again. See 0021.
   */
  breakdownKey: text('breakdown_key').notNull(),

  /**
   * Per-character garments with a complexity tier and a sourcing judgement.
   *
   * NEVER a price — there is no money column here and there will not be one.
   * The model identifies and judges; code multiplies by `rate_cards`. The
   * content validator rejects an extraction carrying a currency in any field.
   */
  garments: jsonb('garments').notNull().default(sql`'[]'::jsonb`),

  /** Attribution. "Why was this scene tagged ROMANTIC three months ago" is a real question. */
  provider: text('provider').notNull(),
  /**
   * The MODEL, not just the provider.
   *
   * A router can accept a provider name you recognise and serve a model you did
   * not choose — that has already happened once here, and the only reason the
   * result was not silently misattributed is that the model was recorded.
   */
  model: text('model').notNull(),
  promptVersion: text('prompt_version').notNull(),
  /** hash(scene body + prompt_version + model). Re-analysis of unchanged input is a cache hit. */
  inputHash: text('input_hash').notNull(),

  // ── extractionSchema, field for field ──
  /** present_characters — the DELTA only: physically present and NOT in the parser's roster. */
  /**
   * ⚠ STORED BUT NOT DISPLAYED, AND MEASURED TO BE UNRELIABLE.
   *
   * Non-speaking presence is PARKED — see docs/parser-design.md §7 for the
   * evidence. Four prompt approaches measured against 17 hand-audited delta
   * characters: best recall ~16%, and every lever that raised recall bought
   * invented characters. The deterministic compose idea was measured before
   * being built and ceilings at 47% on real scripts, because a screenplay
   * capitalises a name on FIRST APPEARANCE ONLY.
   *
   * The model's answer is written here anyway — storing it costs nothing, and
   * a stronger model later needs something to compare against. NOTHING
   * RENDERS IT. Silent presence ships as a manual affordance: the costume
   * director adds the character.
   */
  presentCharacters: text('present_characters').array().notNull().default(sql`'{}'::text[]`),
  backgroundCount: integer('background_count').notNull().default(0),
  settingType: text('setting_type'),
  /** weather — the wire sentinel "" is stored as NULL. */
  weather: text('weather'),
  continuityNotes: text('continuity_notes').array().notNull().default(sql`'{}'::text[]`),
  costumeBrief: text('costume_brief'),
  /** mood_tag — closed set, or NULL when the scene cannot carry a mood. */
  moodTag: text('mood_tag'),
  moodLabel: text('mood_label'),
  moodConfidence: numeric('mood_confidence', { precision: 4, scale: 3 }),
  /**
   * TRUE when the model returned the "none" SENTINEL — a real answer.
   *
   * Distinct from `mood_tag IS NULL` with this false, which means nothing
   * came back. The sentinel exists to keep DECLINED and BROKEN apart, and
   * normalising it to a bare null destroyed that one layer below where the
   * distinction was created. See migration 0008.
   */
  moodDeclined: boolean('mood_declined').notNull().default(false),
  /**
   * False when the scene has no content to have a mood about — an OMITTED slot.
   * Distinct from `mood_tag is null`, which can also mean the model declined.
   */
  moodApplicable: boolean('mood_applicable').notNull().default(true),

  // ── cost and usage ──
  tokensIn: integer('tokens_in'),
  tokensOut: integer('tokens_out'),
  /**
   * NULLABLE, and null means UNKNOWN — not free.
   *
   * The same distinction the adapters enforce: a model absent from the pricing
   * table yields a null cost rather than $0.0000, because a cost nobody can
   * compute must not be indistinguishable from a run that cost nothing. A
   * `default 0` here would undo that at the storage layer.
   */
  costUsd: numeric('cost_usd', { precision: 12, scale: 8 }),
  latencyMs: integer('latency_ms'),

  /**
   * APPEND-ONLY. Re-analysis INSERTs; it never UPDATEs.
   *
   * Version history, prompt-version A/B comparison and per-scene cost
   * attribution all fall out of this for free, and none of them can be
   * retrofitted onto a table that overwrites. Exactly one row per scene may
   * have is_current — enforced by a partial unique index, not by convention.
   */
  isCurrent: boolean('is_current').notNull().default(true),
  status: text('status').notNull().default('ok'),
  /**
   * The PARSER version the scene had when this was generated.
   *
   * A re-parse can move boundaries, and metadata then describes a scene id
   * whose content has changed. Nothing else in this row would say so. NULL
   * means UNKNOWN — written before this column existed — which is NOT the
   * same as current and must never be back-filled to today's value. See
   * migration 0007.
   */
  parserVersion: text('parser_version'),
  /** Exposed to the API as `generated_at`. */
  createdAt,
}, (t) => [
  index('scene_analyses_org_idx').on(t.orgId),
  index('scene_analyses_script_key_idx').on(t.scriptId, t.breakdownKey),
  /**
   * ONE CURRENT ANALYSIS PER BREAKDOWN SCENE.
   *
   * Keyed on (script, breakdown key) rather than scene_id: a partial unique
   * index does not constrain NULLs, and scene_id is NULL for every merged and
   * added scene — so on the old index those would have accumulated silent
   * duplicates and the UI would have rendered whichever the planner returned.
   */
  uniqueIndex('scene_analyses_one_current')
    .on(t.scriptId, t.breakdownKey)
    .where(sql`${t.isCurrent}`),
  /**
   * A parsed analysis names its row; a synthetic one must not.
   *
   * Written NULL-safe: `scene_id IS NULL` is a boolean and never unknown, so
   * this cannot be satisfied by UNKNOWN the way `body->>'kind' = kind` was.
   */
  // jsonb_typeof first: a CHECK passes on NULL, so a scalar body would slip a
  // bare type comparison. Same lesson as breakdown_operations — see §3.
  check('scene_analyses_garments_is_array', sql`jsonb_typeof(${t.garments}) = 'array'`),
  /**
   * THE KEY'S SHAPE IS A FACT ABOUT THE KEY — see migration 0022.
   *
   * The previous version of this CHECK required a parsed analysis's key to be
   * the `scenes` row uuid, which is the exact property that made analyses die
   * on a re-parse. The rule and the defect were the same sentence.
   *
   * It deliberately says nothing about `scene_id`, which is now nullable: a
   * CHECK over a nullable column is satisfied by UNKNOWN, and this schema has
   * been bitten by that twice.
   *
   * THIS MUST MATCH 0022 BY HAND. The migrations here are hand-written and
   * drizzle's snapshot journal stopped at 0000, so `drizzle-kit generate` is
   * not a drift detector — pointed at this file it emits a full CREATE for
   * every table, including columns the budget restructure removed. Nothing
   * mechanical is checking that this declaration and the database agree, and
   * this one had drifted: it required a parsed key to be the row uuid, months
   * after 0022 stopped requiring that.
   */
  check(
    'scene_analyses_key_shape',
    sql`${t.breakdownKey} ~ '^p:[0-9a-f]{16,64}$'
        or ${t.breakdownKey} ~ '^m:[0-9a-f]{8,64}$'
        or ${t.breakdownKey} ~ '^a:[0-9]+$'`,
  ),
  check(
    'scene_analyses_mood_tag_valid',
    sql`${t.moodTag} is null or ${t.moodTag} in ('intense','action','romantic','tense','peaceful','melancholic','laughter')`,
  ),
  /** A scene that cannot carry a mood must not carry one. */
  check(
    'scene_analyses_mood_applicable',
    sql`${t.moodApplicable} or ${t.moodTag} is null`,
  ),
  check(
    'scene_analyses_confidence_range',
    sql`${t.moodConfidence} is null or (${t.moodConfidence} >= 0 and ${t.moodConfidence} <= 1)`,
  ),
  check('scene_analyses_status_valid', sql`${t.status} in ('ok','failed','budget_exceeded')`),
]);

// ─────────────────────────────────────────────────────────────────────────────
// Operational
// ─────────────────────────────────────────────────────────────────────────────

export const jobsAudit = pgTable('jobs_audit', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  scriptId: uuid('script_id').references(() => scripts.id, { onDelete: 'cascade' }),
  queue: text('queue').notNull(),
  jobId: text('job_id').notNull(),
  status: text('status').notNull(),
  attempts: integer('attempts').notNull().default(0),
  error: jsonb('error'),
  /** Every job carries { orgId, scriptId, traceId }; so does every log line and span. */
  traceId: text('trace_id'),
  ts: timestamp('ts', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('jobs_audit_org_idx').on(t.orgId),
  index('jobs_audit_script_idx').on(t.scriptId),
]);

export const usageEvents = pgTable('usage_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  tokensIn: integer('tokens_in'),
  tokensOut: integer('tokens_out'),
  /** Nullable for the same reason as scene_analyses.cost_usd: null is UNKNOWN. */
  costUsd: numeric('cost_usd', { precision: 12, scale: 8 }),
  ts: timestamp('ts', { withTimezone: true }).notNull().defaultNow(),
  /** 0172 · who asked: filled by its default from the request's acting person; NULL before 0172 and for work no person asked for. */
  userId: uuid('user_id'),
}, (t) => [
  index('usage_events_org_ts_idx').on(t.orgId, t.ts),
]);

/**
 * Every parse and re-parse of a script, with the parser version either side.
 * Append-only. See migration 0023.
 *
 * The SECOND history, deliberately not in `breakdown_operations`. That log is
 * edits REPLAYED ONTO a parse and every entry must mean something to
 * `apply()`; a re-parse is the thing they are replayed onto, not an edit. The
 * revision page interleaves the two by time — they are presented together and
 * stored apart.
 *
 * NOT BACKFILLED. A re-parsed script no longer knows which version first
 * parsed it, so a synthesised row would confidently name the wrong one. An
 * empty list means NOT RECORDED, never "nothing happened", and the page says
 * so rather than rendering a blank panel.
 */
export const scriptParseEvents = pgTable('script_parse_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  scriptId: uuid('script_id').notNull().references(() => scripts.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  /** NULL on a first parse — no previous version, as distinct from unrecorded. */
  parserVersionBefore: text('parser_version_before'),
  parserVersionAfter: text('parser_version_after').notNull(),
  sceneCountBefore: integer('scene_count_before'),
  sceneCountAfter: integer('scene_count_after').notNull(),
  /** The ReparseOutcome verbatim. A report to render, never a fact to filter on. */
  outcome: jsonb('outcome').notNull().default(sql`'{}'::jsonb`),
  /** Null under the dev login shim, which has no real user behind it. */
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('script_parse_events_script_time_idx').on(t.scriptId, t.createdAt),
  check('script_parse_events_kind_valid', sql`${t.kind} in ('parse', 'reparse')`),
  // Implications, not a disjunction of equalities: the latter also rejects an
  // unknown KIND, which `kind_valid` is for, and two constraints that can
  // refuse the same row make the reported constraint name a coin toss. `kind`
  // is NOT NULL so `<>` is never UNKNOWN. See 0023.
  check('script_parse_events_before_matches_kind', sql`
    (${t.kind} <> 'parse'
      or (${t.parserVersionBefore} is null and ${t.sceneCountBefore} is null))
    and (${t.kind} <> 'reparse'
      or (${t.parserVersionBefore} is not null and ${t.sceneCountBefore} is not null))`),
  check('script_parse_events_outcome_is_object', sql`jsonb_typeof(${t.outcome}) = 'object'`),
  check('script_parse_events_counts_non_negative', sql`
    ${t.sceneCountAfter} >= 0
    and (${t.sceneCountBefore} is null or ${t.sceneCountBefore} >= 0)`),
]);

/**
 * Append-only log of user edits, applied over the parse when a breakdown is
 * read. The parse itself is never modified — see migration 0009 for why, and
 * apps/api/src/breakdown/ for the apply path.
 *
 * `scenes.origin`, `merged_from` and `user_overrides` — the earlier design, in
 * which an edit was a mutation of the row — were DROPPED in migration 0010.
 * This table is the only edit mechanism. If you are looking for "which scenes
 * did this come from", it is `mergedFrom` on the applied breakdown, derived
 * from the log; there is no column.
 */
export const breakdownOperations = pgTable('breakdown_operations', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  scriptId: uuid('script_id').notNull().references(() => scripts.id, { onDelete: 'cascade' }),
  /** Dense, 1-based, per script. The order entries APPLY in, not created_at. */
  seq: integer('seq').notNull(),
  kind: text('kind').notNull(),
  body: jsonb('body').notNull(),
  /** Null under the dev login shim, which has no real user behind it. */
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('breakdown_operations_script_seq_idx').on(t.scriptId, t.seq),
  unique('breakdown_operations_seq_unique').on(t.scriptId, t.seq),
  // `add`, `approve` and `override` are named now so they can ship without a
  // migration. Reaching one in apply() is a reported conflict, not a skip.
  check(
    'breakdown_operations_kind_valid',
    sql`${t.kind} in ('merge','undo','add','approve','override','costume_split',
        'costume_join','tag','untag','choose_garment')`,
  ),
  // jsonb_typeof first: a CHECK passes on NULL, so comparing ->>'kind' alone
  // is no constraint at all when the body is a scalar. See migration 0009.
  check('breakdown_operations_body_is_object', sql`jsonb_typeof(${t.body}) = 'object'`),
  check(
    'breakdown_operations_body_kind_agrees',
    sql`${t.body}->>'kind' is not null and ${t.body}->>'kind' = ${t.kind}`,
  ),
  check('breakdown_operations_seq_positive', sql`${t.seq} >= 1`),
]);

/**
 * THE PRODUCTION'S OWN RATES. The only table in this schema that holds money.
 *
 * Append-only and versioned: a changed rate must not silently rewrite an
 * estimate somebody has already circulated, so an estimate names the version
 * it was computed against. No row means CANNOT ESTIMATE — never zero, and
 * never somebody else's defaults.
 *
 * Amounts are integer MINOR UNITS (paise, cents). A budget in floating point
 * accumulates error that nobody can trace back to a line.
 */
export const rateCards = pgTable('rate_cards', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  /** ISO 4217, deliberately NOT defaulted — a guessed currency reads as fact. */
  currency: text('currency').notNull(),
  /*
   * PER COSTUME, BY TIER — not per garment.
   *
   * The garment rates these replaced priced the MODEL'S ITEMISATION, which
   * covers about half an outfit, and so understated the wardrobe by that much
   * on every run. The money now comes from the parser's cast structure times
   * these figures, which is why the tier names are structural and not
   * descriptive of difficulty.
   *
   * Minor units, always. Paise or cents, never a float.
   */
  costumePrincipal: bigint('costume_principal', { mode: 'number' }).notNull().default(0),
  costumeSupporting: bigint('costume_supporting', { mode: 'number' }).notNull().default(0),
  costumeIncidental: bigint('costume_incidental', { mode: 'number' }).notNull().default(0),
  /**
   * How many characters this production counts as principals. ENTERED, because
   * the script cannot say: the measured distribution of scenes per character
   * has one gap at the lead and a smooth tail below it, so any boundary under
   * that is a number somebody chose. 0 is legitimate and means none named.
   */
  principalCount: integer('principal_count').notNull().default(0),
  /**
   * SHOOTING PACE, in EIGHTHS per day. The UI asks for pages per day, which is
   * what a 1st AD says, and multiplies by eight.
   *
   * NULLABLE ON PURPOSE, unlike every other rate here. 0 pages a day is not a
   * slow shoot, it is a division by zero — so a default would make "nobody has
   * said" indistinguishable from an answer. NULL renders as CANNOT ESTIMATE.
   */
  shootEighthsPerDay: integer('shoot_eighths_per_day'),
  /** Basis points. 1500 = 15%. */
  bufferBps: integer('buffer_bps').notNull(),
  totalBudget: bigint('total_budget', { mode: 'number' }),
  /**
   * `user` = the production entered these. `seed` = an example the dev seed
   * put here, plausible but nobody's actual rates.
   *
   * NOT a fallback. A project with no row still reads CANNOT ESTIMATE; this
   * only says whose numbers a row holds, so a surface showing money from it
   * can say where the money came from.
   */
  source: text('source').notNull().default('user'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt,
}, (t) => [
  index('rate_cards_project_version_idx').on(t.projectId, t.version),
  unique('rate_cards_version_unique').on(t.projectId, t.version),
  check('rate_cards_version_positive', sql`${t.version} >= 1`),
  check('rate_cards_currency_shape', sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check('rate_cards_rates_non_negative', sql`
    ${t.costumePrincipal} >= 0 and ${t.costumeSupporting} >= 0
    and ${t.costumeIncidental} >= 0`),
  check('rate_cards_principal_count_non_negative', sql`${t.principalCount} >= 0`),
  check('rate_cards_shoot_rate_positive',
    sql`${t.shootEighthsPerDay} is null or ${t.shootEighthsPerDay} > 0`),
  check('rate_cards_buffer_range', sql`${t.bufferBps} >= 0 and ${t.bufferBps} <= 10000`),
  check('rate_cards_source_valid', sql`${t.source} in ('user', 'seed')`),
  check('rate_cards_total_budget_non_negative',
    sql`${t.totalBudget} is null or ${t.totalBudget} >= 0`),
]);

/**
 * WHAT A PRODUCTION ACTUALLY PAID. Migration 0071.
 *
 * PROPOSAL — see `docs/wardrobe-spend.md`. `BudgetPanel` opens by stating that
 * nothing in this system knows what anyone paid, so "spent so far" is a label
 * it cannot honestly print. This is the table that changes that, and until it
 * has rows every money figure in the product remains a projection.
 *
 * ── V1 RECORDS INVOICES ONLY ──
 *
 * A commitment, an invoice and a payment are the same shape, so one table with
 * a `kind` discriminator is right long-term. Shipping all three at once ships a
 * double count: nothing relates a payment to the invoice it settles, so one
 * coat recorded three ways is three rows and a naive sum reports three times
 * the money. `kind` therefore exists as the widening point and a CHECK admits
 * only 'invoice' — with one permitted value there is nothing to sum across.
 *
 * ── APPEND-ONLY ──
 *
 * `garment_choices` is the counter-example: updated in place, and 6 of 140 rows
 * have `updated_at > created_at` with nothing recording what they used to say.
 * A corrected invoice INSERTS and marks the original. No UPDATE path, no DELETE
 * path. Current means `supersededBy IS NULL AND voidedReason IS NULL`.
 *
 * ── IDENTITY ──
 *
 * `changeKey` anchors on where the costume change BEGINS, never on its extent
 * and never on a `scenes` row uuid. A look is extent-sensitive and should be; a
 * payment is not, because re-cutting a span does not unspend money.
 */
export const wardrobeSpend = pgTable('wardrobe_spend', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  scriptId: uuid('script_id').notNull().references(() => scripts.id, { onDelete: 'cascade' }),

  /** V1: 'invoice' only, enforced by CHECK. The column is the widening point. */
  kind: text('kind').notNull().default('invoice'),

  /** `c:CHARACTER:p|m|a:<hex|digits>`. Never a scenes row uuid. */
  changeKey: text('change_key').notNull(),

  /** Paise. Minor units as an integer — no float ever goes near money. */
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),

  payee: text('payee'),
  /** The supplier's own invoice number, for reconciling against their ledger. */
  reference: text('reference'),
  /** THE DOCUMENT'S date, never now(). An invoice dated last month is last
   *  month's cost, and defaulting to the clock would make every figure a fact
   *  about data entry instead of about the production. */
  incurredOn: date('incurred_on').notNull(),
  note: text('note'),

  supersedes: uuid('supersedes'),
  supersededBy: uuid('superseded_by'),
  voidedReason: text('voided_reason'),

  /** 0105. Who sent it (the payee text stays as typed), and when it falls due and was paid. All optional. */
  vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
  dueOn: date('due_on'),
  paidOn: date('paid_on'),

  /**
   * NOT NULL, and stricter than `breakdown_operations` or `rate_cards` on
   * purpose. architecture.md §4.4b: "nothing enters a number without a human
   * behind it". Those tables tolerate a null author for rows predating
   * attribution; this one has no such rows and never will. There is no service
   * account, and a model may never originate a figure of money.
   *
   * ON DELETE RESTRICT: a money row's author is not erasable.
   */
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('wardrobe_spend_script_idx').on(t.scriptId, t.incurredOn),
  index('wardrobe_spend_change_idx').on(t.scriptId, t.changeKey),
  check('wardrobe_spend_kind_valid', sql`${t.kind} = 'invoice'`),
  check('wardrobe_spend_currency_shape', sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check('wardrobe_spend_amount_non_negative', sql`${t.amountMinor} >= 0`),
  check('wardrobe_spend_change_key_is_anchored',
    sql`${t.changeKey} ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'`),
  // Every nullable column decides NULL first: `IS NULL` is total, so the row is
  // admitted for an absent value and genuinely evaluated for a present one.
  check('wardrobe_spend_payee_usable', sql`${t.payee} is null or btrim(${t.payee}) <> ''`),
  check('wardrobe_spend_reference_usable',
    sql`${t.reference} is null or btrim(${t.reference}) <> ''`),
  check('wardrobe_spend_voided_reason_usable',
    sql`${t.voidedReason} is null or btrim(${t.voidedReason}) <> ''`),
  check('wardrobe_spend_note_short', sql`${t.note} is null or length(${t.note}) <= 500`),
  check('wardrobe_spend_not_both_ended',
    sql`${t.supersededBy} is null or ${t.voidedReason} is null`),
  check('wardrobe_spend_supersedes_not_self',
    sql`${t.supersedes} is null or ${t.supersedes} <> ${t.id}`),
  check('wardrobe_spend_superseded_by_not_self',
    sql`${t.supersededBy} is null or ${t.supersededBy} <> ${t.id}`),
]);

/**
 * THE BUDGET PLAN (0092) — one row per script: the plan's currency, its
 * buffers in basis points, and whether it is locked. Every amount the plan
 * holds is an ESTIMATE; it is never added to `wardrobe_spend`.
 */
export const budgetPlans = pgTable('budget_plans', {
  scriptId: uuid('script_id').primaryKey().references(() => scripts.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  currency: text('currency').notNull(),
  wastageBps: integer('wastage_bps').notNull().default(0),
  contingencyBps: integer('contingency_bps').notNull().default(0),
  taxBps: integer('tax_bps').notNull().default(0),
  lockedAt: timestamp('locked_at', { withTimezone: true }),
  lockedBy: uuid('locked_by').references(() => users.id, { onDelete: 'restrict' }),
  updatedBy: uuid('updated_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  updatedAt,
}, (t) => [
  check('budget_plans_currency_shape', sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check('budget_plans_buffers_in_range', sql`${t.wastageBps} between 0 and 5000
    and ${t.contingencyBps} between 0 and 5000 and ${t.taxBps} between 0 and 5000`),
  check('budget_plans_lock_is_attributed', sql`(${t.lockedAt} is null and ${t.lockedBy} is null)
    or (${t.lockedAt} is not null and ${t.lockedBy} is not null)`),
]);

/**
 * One planned line of one costume: material, tailoring, sourcing or overhead,
 * quantity × rate. Anchored where the costume change begins, by the same
 * derived key `wardrobe_spend` uses, so a re-parse does not orphan it.
 */
export const budgetLines = pgTable('budget_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  scriptId: uuid('script_id').notNull().references(() => scripts.id, { onDelete: 'cascade' }),
  /** A costume the script derived, by its change key; or (0145) one a person added, by its row. Exactly one. */
  changeKey: text('change_key'),
  budgetCostumeId: uuid('budget_costume_id').references((): AnyPgColumn => budgetCostumes.id, { onDelete: 'cascade' }),
  category: text('category').notNull(),
  description: text('description').notNull(),
  supplier: text('supplier'),
  quantity: numeric('quantity', { precision: 10, scale: 2 }).notNull(),
  unit: text('unit').notNull(),
  unitRateMinor: bigint('unit_rate_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  note: text('note'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('budget_lines_script_change_idx').on(t.scriptId, t.changeKey),
  index('budget_lines_budget_costume_idx').on(t.budgetCostumeId),
  check('budget_lines_change_key_is_anchored', sql`(${t.changeKey} is not null and ${t.budgetCostumeId} is null
    and ${t.changeKey} ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$') or (${t.changeKey} is null and ${t.budgetCostumeId} is not null)`),
  check('budget_lines_category_valid',
    sql`${t.category} in ('material','tailoring','sourcing','overhead')`),
  check('budget_lines_description_usable',
    sql`btrim(${t.description}) <> '' and length(${t.description}) <= 200`),
  check('budget_lines_supplier_usable',
    sql`${t.supplier} is null or (btrim(${t.supplier}) <> '' and length(${t.supplier}) <= 200)`),
  check('budget_lines_quantity_positive', sql`${t.quantity} > 0 and ${t.quantity} <= 100000`),
  check('budget_lines_unit_valid', sql`${t.unit} in ('m','pc','set','pair','lot','day','hr')`),
  check('budget_lines_rate_non_negative', sql`${t.unitRateMinor} >= 0`),
  check('budget_lines_currency_shape', sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check('budget_lines_note_usable',
    sql`${t.note} is null or (btrim(${t.note}) <> '' and length(${t.note}) <= 500)`),
]);

/** 0196 — preview36's Fabric Library: what a supplier sells, at what price per unit. Adding one to a costing writes a `budget_lines` row. */
export const vendorMaterials = pgTable('vendor_materials', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  unit: text('unit').notNull(),
  priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  note: text('note'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [
  uniqueIndex('vendor_materials_name_once').on(t.vendorId, sql`lower(btrim(${t.name}))`),
  index('vendor_materials_org_idx').on(t.orgId),
  check('vendor_materials_name_usable', sql`btrim(${t.name}) <> '' and length(${t.name}) <= 120`),
  check('vendor_materials_unit_valid', sql`${t.unit} in ('m', 'pc', 'set', 'pair', 'lot')`),
  check('vendor_materials_price_in_range', sql`${t.priceMinor} >= 0 and ${t.priceMinor} <= 100000000000`),
  check('vendor_materials_currency_shape', sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check('vendor_materials_note_usable', sql`${t.note} is null or (btrim(${t.note}) <> '' and length(${t.note}) <= 500)`),
]);

/**
 * THE BUDGET WORKSPACE — the teacher's Budgeting (2 December 2026). Migration 0145.
 *
 * PROPOSAL; `packages/**` is Ritik's area. What the app already held (target on
 * the rate card, buffers and lock on budget_plans, lines, invoices) is read, not
 * copied; these hold what his design adds. Nothing here is defaulted from his
 * sample figures: a setting is NULL until a person sets it, and the garment
 * rate card is empty until a person adds a garment.
 */
export const budgetSettings = pgTable('budget_settings', {
  projectId: uuid('project_id').primaryKey().references(() => projects.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  priceTier: text('price_tier'),
  savingsGoalBps: integer('savings_goal_bps'),
  startMonth: date('start_month'),
  months: integer('months'),
  phaseBps: integer('phase_bps').array().notNull().default(sql`'{}'::integer[]`),
  allocCostumesBps: integer('alloc_costumes_bps'),
  allocTeamBps: integer('alloc_team_bps'),
  allocMiscBps: integer('alloc_misc_bps'),
  allocBuffersBps: integer('alloc_buffers_bps'),
  overrunStatus: text('overrun_status'),
  overrunApprovedMinor: bigint('overrun_approved_minor', { mode: 'number' }),
  overrunApprover: text('overrun_approver'),
  overrunReason: text('overrun_reason'),
  /** Read only while the production has no rate card; a rate card, once there, holds the target. */
  currency: text('currency'),
  targetMinor: bigint('target_minor', { mode: 'number' }),
  /** His lock, on the production: a new draft does not unlock it. */
  lockedAt: timestamp('locked_at', { withTimezone: true }),
  lockedBy: uuid('locked_by').references(() => users.id, { onDelete: 'restrict' }),
  updatedBy: uuid('updated_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  updatedAt,
}, (t) => [
  check('budget_settings_price_tier_valid', sql`${t.priceTier} is null or ${t.priceTier} in ('economy','standard','premium')`),
  check('budget_settings_savings_goal_in_range', sql`${t.savingsGoalBps} is null or ${t.savingsGoalBps} between 0 and 10000`),
  check('budget_settings_start_is_a_month', sql`${t.startMonth} is null or extract(day from ${t.startMonth}) = 1`),
  check('budget_settings_months_in_range', sql`${t.months} is null or ${t.months} between 1 and 36`),
  check('budget_settings_phase_usable', sql`cardinality(${t.phaseBps}) <= 36 and array_position(${t.phaseBps}, null) is null
    and 0 <= all(${t.phaseBps}) and 10000 >= all(${t.phaseBps})`),
  check('budget_settings_alloc_in_range', sql`(${t.allocCostumesBps} is null or ${t.allocCostumesBps} between 0 and 10000)
    and (${t.allocTeamBps} is null or ${t.allocTeamBps} between 0 and 10000)
    and (${t.allocMiscBps} is null or ${t.allocMiscBps} between 0 and 10000)
    and (${t.allocBuffersBps} is null or ${t.allocBuffersBps} between 0 and 10000)`),
  check('budget_settings_overrun_status_valid', sql`${t.overrunStatus} is null or ${t.overrunStatus} in ('open','review','approved','revise')`),
  check('budget_settings_overrun_approved_non_negative', sql`${t.overrunApprovedMinor} is null or ${t.overrunApprovedMinor} >= 0`),
  check('budget_settings_overrun_text_usable', sql`(${t.overrunApprover} is null or (btrim(${t.overrunApprover}) <> '' and length(${t.overrunApprover}) <= 120))
    and (${t.overrunReason} is null or (btrim(${t.overrunReason}) <> '' and length(${t.overrunReason}) <= 2000))`),
  check('budget_settings_currency_shape', sql`${t.currency} is null or ${t.currency} ~ '^[A-Z]{3}$'`),
  check('budget_settings_target_non_negative', sql`${t.targetMinor} is null or ${t.targetMinor} >= 0`),
  check('budget_settings_target_has_currency', sql`${t.targetMinor} is null or ${t.currency} is not null`),
  check('budget_settings_lock_is_attributed', sql`(${t.lockedAt} is null and ${t.lockedBy} is null)
    or (${t.lockedAt} is not null and ${t.lockedBy} is not null)`),
]);

/** His rate card: per garment, per unit, at the Standard tier. One per studio. */
export const budgetGarments = pgTable('budget_garments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  kind: text('kind').notNull(),
  currency: text('currency').notNull(),
  materialMinor: bigint('material_minor', { mode: 'number' }).notNull(),
  tailoringMinor: bigint('tailoring_minor', { mode: 'number' }).notNull(),
  sourcingMinor: bigint('sourcing_minor', { mode: 'number' }).notNull(),
  overheadMinor: bigint('overhead_minor', { mode: 'number' }).notNull(),
  pieces: integer('pieces').notNull().default(1),
  position: integer('position').notNull().default(0),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  uniqueIndex('budget_garments_name_once').on(t.orgId, sql`lower(btrim(${t.name}))`),
  check('budget_garments_name_usable', sql`btrim(${t.name}) <> '' and length(${t.name}) <= 120`),
  check('budget_garments_kind_usable', sql`btrim(${t.kind}) <> '' and length(${t.kind}) <= 60`),
  check('budget_garments_currency_shape', sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check('budget_garments_rates_non_negative', sql`${t.materialMinor} >= 0 and ${t.tailoringMinor} >= 0
    and ${t.sourcingMinor} >= 0 and ${t.overheadMinor} >= 0`),
  check('budget_garments_pieces_in_range', sql`${t.pieces} between 1 and 100`),
  check('budget_garments_position_non_negative', sql`${t.position} >= 0`),
]);

/**
 * A costume in the budget: one the script derived (its change key), given a
 * garment and a quantity; or one a person added (a group's sets), with its own
 * character or group name and scenes by derived key.
 */
export const budgetCostumes = pgTable('budget_costumes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  scriptId: uuid('script_id').notNull().references(() => scripts.id, { onDelete: 'cascade' }),
  changeKey: text('change_key'),
  characterName: text('character_name'),
  label: text('label'),
  garmentId: uuid('garment_id').references(() => budgetGarments.id, { onDelete: 'restrict' }),
  quantity: integer('quantity').notNull().default(1),
  sceneKeys: text('scene_keys').array().notNull().default(sql`'{}'::text[]`),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  uniqueIndex('budget_costumes_change_once').on(t.scriptId, t.changeKey).where(sql`${t.changeKey} is not null`),
  index('budget_costumes_project_idx').on(t.projectId),
  check('budget_costumes_one_shape', sql`(${t.changeKey} is not null and ${t.characterName} is null and cardinality(${t.sceneKeys}) = 0)
    or (${t.changeKey} is null and ${t.characterName} is not null)`),
  check('budget_costumes_change_key_is_anchored', sql`${t.changeKey} is null or ${t.changeKey} ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'`),
  check('budget_costumes_character_usable', sql`${t.characterName} is null or (btrim(${t.characterName}) <> '' and length(${t.characterName}) <= 120)`),
  check('budget_costumes_label_usable', sql`${t.label} is null or (btrim(${t.label}) <> '' and length(${t.label}) <= 200)`),
  check('budget_costumes_quantity_in_range', sql`${t.quantity} between 1 and 10000`),
  check('budget_costumes_scene_keys_derived', sql`cardinality(${t.sceneKeys}) <= 2000
    and (cardinality(${t.sceneKeys}) = 0 or array_to_string(${t.sceneKeys}, chr(10)) !~ '(?n)^(?![pmau]:)')
    and array_position(${t.sceneKeys}, null) is null`),
]);

/** The costume team: paid by the month, or by the day for a number of days. */
export const budgetTeam = pgTable('budget_team', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  role: text('role').notNull(),
  headCount: integer('head_count').notNull().default(1),
  pay: text('pay').notNull(),
  rateMinor: bigint('rate_minor', { mode: 'number' }).notNull(),
  days: numeric('days', { precision: 6, scale: 1 }),
  allocationBps: integer('allocation_bps').notNull().default(10000),
  fromMonth: integer('from_month').notNull(),
  toMonth: integer('to_month').notNull(),
  currency: text('currency').notNull(),
  position: integer('position').notNull().default(0),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('budget_team_project_idx').on(t.projectId),
  check('budget_team_role_usable', sql`btrim(${t.role}) <> '' and length(${t.role}) <= 120`),
  check('budget_team_head_count_in_range', sql`${t.headCount} between 1 and 1000`),
  check('budget_team_pay_shape', sql`(${t.pay} = 'month' and ${t.days} is null)
    or (${t.pay} = 'day' and ${t.days} is not null and ${t.days} >= 0 and ${t.days} <= 3650)`),
  check('budget_team_rate_non_negative', sql`${t.rateMinor} >= 0`),
  check('budget_team_allocation_in_range', sql`${t.allocationBps} between 0 and 10000`),
  check('budget_team_months_ordered', sql`${t.fromMonth} between 1 and 36 and ${t.toMonth} between ${t.fromMonth} and 36`),
  check('budget_team_currency_shape', sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check('budget_team_position_non_negative', sql`${t.position} >= 0`),
]);

/** Miscellaneous spend, by month of the plan. */
export const budgetMisc = pgTable('budget_misc', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  month: integer('month').notNull(),
  category: text('category').notNull(),
  description: text('description').notNull(),
  vendor: text('vendor'),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
  /** 0186 · sir's Wish list: the item a row was moved from, wish:<kind>:<uuid>; NULL for a row a person typed. */
  sourceKey: text('source_key'),
}, (t) => [
  index('budget_misc_project_idx').on(t.projectId),
  uniqueIndex('budget_misc_source_once').on(t.projectId, t.sourceKey).where(sql`${t.sourceKey} is not null`),
  check('budget_misc_source_key_shape', sql`${t.sourceKey} is null or ${t.sourceKey} ~ '^wish:(listing|public_listing|shop_product|design_product):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'`),
  check('budget_misc_month_in_range', sql`${t.month} between 1 and 36`),
  check('budget_misc_category_valid', sql`${t.category} in ('transport','courier','fittings','laundry','packaging','permits','crew','other')`),
  check('budget_misc_description_usable', sql`btrim(${t.description}) <> '' and length(${t.description}) <= 200`),
  check('budget_misc_vendor_usable', sql`${t.vendor} is null or (btrim(${t.vendor}) <> '' and length(${t.vendor}) <= 200)`),
  check('budget_misc_amount_non_negative', sql`${t.amountMinor} >= 0`),
  check('budget_misc_currency_shape', sql`${t.currency} ~ '^[A-Z]{3}$'`),
]);

/** His savings planner: a saving of some percent on one head, on or off. */
export const budgetLevers = pgTable('budget_levers', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  appliesTo: text('applies_to').notNull(),
  savingBps: integer('saving_bps').notNull(),
  enabled: boolean('enabled').notNull().default(false),
  position: integer('position').notNull().default(0),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('budget_levers_project_idx').on(t.projectId),
  check('budget_levers_name_usable', sql`btrim(${t.name}) <> '' and length(${t.name}) <= 120`),
  check('budget_levers_applies_to_valid', sql`${t.appliesTo} in ('material','tailoring','sourcing','overhead','team','misc')`),
  check('budget_levers_saving_in_range', sql`${t.savingBps} between 0 and 10000`),
  check('budget_levers_position_non_negative', sql`${t.position} >= 0`),
]);

/**
 * THE SIZE UNIVERSE'S CHARTS — the teacher's design (2 December 2026). Migration 0147.
 *
 * PROPOSAL; `packages/**` is Ritik's area. A chart per country, gender and
 * category that a studio keeps; a cell records whether a person typed it or
 * started from his template's values (`source`), and is empty until one did.
 */
export const sizeUniverseCharts = pgTable('size_universe_charts', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  country: text('country').notNull(),
  gender: text('gender').notNull(),
  category: text('category').notNull(),
  title: text('title'),
  brand: text('brand'),
  theme: text('theme'),
  measures: text('measures').array(),
  sizeFrom: integer('size_from').notNull().default(0),
  sizeTo: integer('size_to').notNull().default(7),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  uniqueIndex('size_universe_charts_one_per_kind').on(t.orgId, t.country, t.gender, t.category),
  check('size_universe_charts_country_valid', sql`${t.country} in ('US','UK','EU','IN','JP','KR','CN','ID','AF')`),
  check('size_universe_charts_gender_valid', sql`${t.gender} in ('women','men','kids')`),
  check('size_universe_charts_category_usable', sql`btrim(${t.category}) <> '' and length(${t.category}) <= 60`),
  check('size_universe_charts_text_usable', sql`(${t.title} is null or (btrim(${t.title}) <> '' and length(${t.title}) <= 200))
    and (${t.brand} is null or (btrim(${t.brand}) <> '' and length(${t.brand}) <= 120))`),
  check('size_universe_charts_theme_shape', sql`${t.theme} is null or ${t.theme} ~ '^#[0-9a-f]{6}$'`),
  check('size_universe_charts_measures_known', sql`${t.measures} is null or (cardinality(${t.measures}) <= 30
    and array_position(${t.measures}, null) is null
    and (cardinality(${t.measures}) = 0 or array_to_string(${t.measures}, chr(10)) !~ '(?n)^(?!(chest|bust|waist|hip|shoulder|sleeve|toplen|neck|underbust|thigh|rise|inseam|outseam|dresslen|kurtalen|skirtlen|lehlen|jacketlen|shortlen|height)$)'))`),
  check('size_universe_charts_range_ordered', sql`${t.sizeFrom} between 0 and 7 and ${t.sizeTo} between ${t.sizeFrom} and 7`),
]);

export const sizeUniverseValues = pgTable('size_universe_values', {
  chartId: uuid('chart_id').notNull().references(() => sizeUniverseCharts.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  measure: text('measure').notNull(),
  sizeIndex: integer('size_index').notNull(),
  valueCm: numeric('value_cm', { precision: 6, scale: 1 }).notNull(),
  source: text('source').notNull(),
  updatedBy: uuid('updated_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  updatedAt,
}, (t) => [
  primaryKey({ name: 'size_universe_values_pk', columns: [t.chartId, t.measure, t.sizeIndex] }),
  check('size_universe_values_measure_known', sql`${t.measure} in ('chest', 'bust', 'waist', 'hip', 'shoulder', 'sleeve', 'toplen', 'neck', 'underbust', 'thigh', 'rise', 'inseam', 'outseam', 'dresslen', 'kurtalen', 'skirtlen', 'lehlen', 'jacketlen', 'shortlen', 'height')`),
  check('size_universe_values_size_in_range', sql`${t.sizeIndex} between 0 and 7`),
  check('size_universe_values_cm_plausible', sql`${t.valueCm} > 0 and ${t.valueCm} < 300`),
  check('size_universe_values_source_valid', sql`${t.source} in ('start','typed')`),
]);

/**
 * THE TAILOR NETWORK — who a production works with. Migration 0072.
 *
 * PROPOSAL; `packages/**` is Ritik's area.
 *
 * ORG-SCOPED, because a production house reuses its tailors across films. A
 * directory somebody has to retype per production is a directory that stops
 * being kept.
 *
 * ── NO "VERIFIED", AND NO RATING ──
 *
 * The prototype promised "Verified tailors" and a sidebar count of 24, all
 * invented. There is no verification mechanism and nobody to do any verifying,
 * so a badge would be a fabricated claim about a real business. `standing`
 * records what A PERSON asserted and the CHECK refuses it unless it names who
 * and when. `none` means nobody has said anything — not "unproven".
 *
 * ── NO VENDOR PRICING IN V1 ──
 *
 * A price a vendor quoted and a rate-card tier figure answer different
 * questions and must never be summed or compared. The one column that ever
 * held a tailoring cost (`rate_cards.tailoring_per_garment`, 0012) is read
 * nowhere outside migrations today, so a quote would sit beside a dead figure
 * with nothing saying which is which. If it is ever wanted it gets its own
 * table with its own name.
 */
export const vendors = pgTable('vendors', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),

  name: text('name').notNull(),
  /** tailor | fabric | rental | embroidery | dyer | other. */
  kind: text('kind').notNull().default('tailor'),

  /** All optional: a workshop known by name and visited in person is a real
   *  entry, and demanding an email would push somebody to invent one. */
  contactName: text('contact_name'),
  phone: text('phone'),
  email: text('email'),
  city: text('city'),
  notes: text('notes'),

  /** none | preferred | do_not_use. The production's own opinion, attributed. */
  standing: text('standing').notNull().default('none'),
  standingNote: text('standing_note'),
  standingSetBy: uuid('standing_set_by').references(() => users.id, { onDelete: 'restrict' }),
  standingSetAt: timestamp('standing_set_at', { withTimezone: true }),

  /** RETIRED, NOT DELETED. "No longer used" and "never existed" are different
   *  statements, and an assignment records that a real business did the work. */
  retiredAt: timestamp('retired_at', { withTimezone: true }),
  retiredReason: text('retired_reason'),

  /** 0094. The workshop's own details, as the team typed them. All optional. */
  tagline: text('tagline'),
  speciality: text('speciality'),
  masterTailor: text('master_tailor'),
  teamSize: integer('team_size'),
  foundedYear: integer('founded_year'),
  address: text('address'),
  website: text('website'),
  /** 0115. What the workshop says about itself on its desk (Services & categories). */
  about: text('about'),
  /** A link to a workshop video, never an upload; attributed like a standing. */
  videoUrl: text('video_url'),
  videoSetBy: uuid('video_set_by').references(() => users.id, { onDelete: 'restrict' }),
  videoSetAt: timestamp('video_set_at', { withTimezone: true }),
  /** An uploaded cover image. Key derived server-side; all three or none. */
  coverStorageKey: text('cover_storage_key'),
  coverSha256: text('cover_sha256'),
  coverMediaType: text('cover_media_type'),

  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('vendors_org_idx').on(t.orgId, t.name),
  check('vendors_name_usable',
    sql`btrim(${t.name}) <> '' and length(${t.name}) <= 200`),
  check('vendors_kind_valid',
    sql`${t.kind} in ('tailor','fabric','rental','embroidery','dyer','other','raw_material','factory')`),
  check('vendors_standing_valid',
    sql`${t.standing} in ('none','preferred','do_not_use')`),
  // An iff. `standing` is NOT NULL so the discriminant is total, and each arm
  // decides the nullable columns explicitly rather than comparing them.
  check('vendors_standing_is_attributed', sql`
    (${t.standing} = 'none'
       and ${t.standingSetBy} is null and ${t.standingSetAt} is null)
    or (${t.standing} <> 'none'
       and ${t.standingSetBy} is not null and ${t.standingSetAt} is not null)`),
  // Every nullable column decides NULL first: IS NULL is total, so an absent
  // value is admitted and a present one genuinely evaluated.
  check('vendors_contact_name_usable',
    sql`${t.contactName} is null or btrim(${t.contactName}) <> ''`),
  check('vendors_phone_usable', sql`${t.phone} is null or btrim(${t.phone}) <> ''`),
  check('vendors_email_shape',
    sql`${t.email} is null or ${t.email} ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'`),
  check('vendors_city_usable', sql`${t.city} is null or btrim(${t.city}) <> ''`),
  check('vendors_notes_short', sql`${t.notes} is null or length(${t.notes}) <= 2000`),
  check('vendors_standing_note_usable',
    sql`${t.standingNote} is null or btrim(${t.standingNote}) <> ''`),
  check('vendors_retired_reason_needs_retirement', sql`
    ${t.retiredReason} is null
    or (${t.retiredAt} is not null and btrim(${t.retiredReason}) <> '')`),
]);

/**
 * WHO IS MAKING A COSTUME. Migration 0072.
 *
 * SCRIPT-scoped, and keyed on the DERIVED change key — `c:CHARACTER:<p|m|a>:…`
 * — never a `scenes` row uuid. Rows are deleted and reinserted on every
 * re-parse, and that defect has been found four times in this schema; on one
 * occasion 110 stored looks met 56 derived costumes with intersection zero,
 * silently.
 *
 * Several vendors may work on one costume — a maker and a supplier are both
 * real — so `role` is descriptive, and the unique index forbids only the same
 * vendor twice in the same role.
 */
export const costumeVendorAssignments = pgTable('costume_vendor_assignments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  scriptId: uuid('script_id').notNull().references(() => scripts.id, { onDelete: 'cascade' }),

  changeKey: text('change_key').notNull(),
  /** RESTRICT: a vendor carrying assignments cannot be deleted out from under
   *  them. CASCADE would silently erase who made a costume. */
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'restrict' }),

  /** making | supplying | altering | embroidery. */
  role: text('role').notNull().default('making'),
  note: text('note'),

  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('cva_script_idx').on(t.scriptId, t.changeKey),
  index('cva_vendor_idx').on(t.vendorId),
  uniqueIndex('cva_one_row_per_vendor_role')
    .on(t.scriptId, t.changeKey, t.vendorId, t.role),
  check('cva_change_key_is_anchored',
    sql`${t.changeKey} ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'`),
  check('cva_role_valid',
    sql`${t.role} in ('making','supplying','altering','embroidery')`),
  check('cva_note_short',
    sql`${t.note} is null or (btrim(${t.note}) <> '' and length(${t.note}) <= 500)`),
]);

/**
 * A named collection of reference images (0073) — a character's visual
 * identity, or one costume's. NEVER Pinterest, never synced: every image here
 * is a human upload, and `moodboardImages` carries no column a model output
 * could fill, on purpose, so the two kinds of image cannot be confused by a
 * query that forgets to filter.
 *
 * EXACTLY ONE of `characterId` or (`scriptId`, `costumeKey`) is set, matching
 * `subjectKind` — the discriminated-pair shape `specificationGarments`
 * already uses for `name`/`identityId` (0062). See the migration's own header
 * for why each path is shaped the way it is, in particular why `costumeKey`
 * is `changeKey()`'s `c:<character>:<p|m|a>:<hash>` and never a scenes row
 * uuid — that defect has been found four times in this schema.
 *
 * A THIRD SUBJECT, 'study' (0085): the Students workspace's own board, about a
 * question rather than a script row, so it sets NONE of those three columns.
 * Only a study board may carry `brief`, `keywords`, `palette` or `sources`.
 */
export const moodboards = pgTable('moodboards', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  subjectKind: text('subject_kind').notNull(),
  /** Set iff `subjectKind = 'character'`. Stable across a re-parse — verified
   * against `persist.ts`'s upsert, not assumed. */
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'cascade' }),
  /** Set iff `subjectKind = 'costume'`. `costumeKey`'s hash is only meaningful
   * against this one script's scenes. */
  scriptId: uuid('script_id').references(() => scripts.id, { onDelete: 'restrict' }),
  /**
   * DERIVED, never a row id — `changeKey()` in apps/api/src/budget/costumes.ts.
   * Whether it still resolves to a real costume is a READ-time question
   * (apps/api/src/breakdown/orphans.ts's "collect, do not apply"), never
   * re-derived or re-keyed here.
   */
  costumeKey: text('costume_key'),
  name: text('name').notNull(),
  /** Study boards only (0085): what the board is for, in the student's words. */
  brief: text('brief'),
  /** Study boards only (0085): mood words, at most 12. `'{}'` on every other
   * board — "no keywords" has one spelling, never NULL. */
  keywords: text('keywords').array().notNull().default(sql`'{}'::text[]`),
  /** Study boards only (0085): the board's colours as lowercase `#rrggbb`,
   * at most 12, picked from the pins' own pixels or chosen by hand. */
  palette: text('palette').array().notNull().default(sql`'{}'::text[]`),
  /** Study boards only (0085): the student's credits for the images. */
  sources: text('sources'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('moodboards_org_idx').on(t.orgId),
  index('moodboards_project_idx').on(t.projectId),
  index('moodboards_character_idx').on(t.characterId),
  index('moodboards_script_idx').on(t.scriptId),
  check('moodboards_subject_kind_valid', sql`${t.subjectKind} in ('character','costume','study')`),
  /** TOTAL BY CONSTRUCTION: `subjectKind` is NOT NULL, and `is null`/
   * `is not null` never themselves evaluate to UNKNOWN — every leaf is TRUE
   * or FALSE, so no "is null or" arm is needed for this one to be sound. */
  check('moodboards_subject_matches_kind', sql`
    (${t.subjectKind} = 'character' and ${t.characterId} is not null
      and ${t.scriptId} is null and ${t.costumeKey} is null)
    or (${t.subjectKind} = 'costume' and ${t.characterId} is null
      and ${t.scriptId} is not null and ${t.costumeKey} is not null)
    or (${t.subjectKind} = 'study' and ${t.characterId} is null
      and ${t.scriptId} is null and ${t.costumeKey} is null)`),
  /** NULL first: a character board has no costume key, and that is not the
   * row this exists to refuse. */
  check('moodboards_costume_key_shape',
    sql`${t.costumeKey} is null or ${t.costumeKey} ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'`),
  check('moodboards_name_present',
    sql`length(btrim(${t.name})) > 0 and length(${t.name}) <= 120`),
  /** NULL first, then only on a study board — see 0085's header. */
  check('moodboards_brief_shape', sql`${t.brief} is null
    or (${t.subjectKind} = 'study' and length(btrim(${t.brief})) > 0 and length(${t.brief}) <= 1000)`),
  check('moodboards_sources_shape', sql`${t.sources} is null
    or (${t.subjectKind} = 'study' and length(btrim(${t.sources})) > 0 and length(${t.sources}) <= 2000)`),
  /** NULL elements are refused BEFORE the per-line regexes, because
   * `array_to_string` skips them — the 0032/0055 shape. */
  check('moodboards_keywords_shape', sql`cardinality(${t.keywords}) = 0 or (
    ${t.subjectKind} = 'study'
    and cardinality(${t.keywords}) <= 12
    and array_position(${t.keywords}, NULL) is null
    and array_to_string(${t.keywords}, '') !~ '[[:cntrl:]]'
    and array_to_string(${t.keywords}, chr(10)) !~ '(?n)^$'
    and array_to_string(${t.keywords}, chr(10)) !~ '(?n)^[[:blank:]]'
    and array_to_string(${t.keywords}, chr(10)) !~ '(?n)[[:blank:]]$'
    and array_to_string(${t.keywords}, chr(10)) !~ '(?n)^.{33}')`),
  check('moodboards_palette_shape', sql`cardinality(${t.palette}) = 0 or (
    ${t.subjectKind} = 'study'
    and cardinality(${t.palette}) <= 12
    and array_position(${t.palette}, NULL) is null
    and array_to_string(${t.palette}, '') !~ '[[:cntrl:]]'
    and array_to_string(${t.palette}, chr(10)) !~ '(?n)^(?!#[0-9a-f]{6}$)')`),
]);

/**
 * One uploaded reference image on one board (0073).
 *
 * `storageKey` is DERIVED server-side from (org, project, contentHash) —
 * never accepted from the client, the same discipline "A storage key is
 * derived, never accepted" put on scripts.storageKey. `byteSize` is what
 * `storage.head()` observed, never a client claim. `mediaType` is checked
 * against a closed raster-image vocabulary: nothing else can be stored
 * through this path.
 */
/** The closed vocabulary 0079 adds `category` against — the same groups the
 * reference grid organises by, shared with Movie Merch's own 'merchandise'
 * category so a reference pulled into that workflow reads as that on both
 * sides of the link. */
export const MOODBOARD_IMAGE_CATEGORIES = [
  'costume', 'fabric', 'color', 'print', 'embroidery', 'silhouette', 'merchandise', 'other',
] as const;

export const moodboardImages = pgTable('moodboard_images', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  moodboardId: uuid('moodboard_id').notNull().references(() => moodboards.id, { onDelete: 'cascade' }),
  storageKey: text('storage_key').notNull(),
  contentHash: text('content_hash').notNull(),
  byteSize: integer('byte_size').notNull(),
  mediaType: text('media_type').notNull(),
  /** 0079. NOT NULL with a default — every image has a category from the
   * moment this landed, never a fourth "unset" state beside 'other'. */
  category: text('category').notNull().default('other'),
  /** 0079. Nullable: NULL means nothing was written, never an empty string
   * pretending to be a note. */
  note: text('note'),
  /** 0085. Where the picture came from. NOT NULL, default 'upload', so every
   * row that predates link import reads as the upload it is. */
  sourceKind: text('source_kind').notNull().default('upload'),
  /** 0085. Canonical only — a pin link rewritten to
   * `https://www.pinterest.com/pin/<digits>/` or a bare `i.pinimg.com` image
   * address. Never the pasted text, which can carry invite codes. */
  sourceUrl: text('source_url'),
  /** 0085. The page's og:title, or NULL when it stated none. */
  sourceTitle: text('source_title'),
  /** 0085. The pin's author as the page's ld+json states it, or NULL. */
  sourceAuthor: text('source_author'),
  /** 0085. Who confirmed the picture is an internal reference, and when.
   * Both NULL or both set; required on a pinterest_link row. */
  rightsConfirmedBy: uuid('rights_confirmed_by').references(() => users.id, { onDelete: 'restrict' }),
  rightsConfirmedAt: timestamp('rights_confirmed_at', { withTimezone: true }),
  /** 0086. This image is the BACK view of that image (its front), on the same
   * board — enforced by the composite foreign key below. NULL: not a back. */
  backOfImageId: uuid('back_of_image_id'),
  /** 0090. A stock photo's photographer profile (Pexels); null otherwise. */
  sourceAuthorUrl: text('source_author_url'),
  /* 0149: the teacher's reference details — an approximate price, tags, the scenes it is for, what needs to
     change, and the edited look uploaded beside the raw one (whole or absent). */
  priceMinor: bigint('price_minor', { mode: 'number' }),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
  sceneLabel: text('scene_label'),
  changeNote: text('change_note'),
  editedStorageKey: text('edited_storage_key'),
  editedSha256: text('edited_sha256'),
  editedMediaType: text('edited_media_type'),
  editedByteSize: integer('edited_byte_size'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [
  index('moodboard_images_org_idx').on(t.orgId),
  unique('moodboard_images_id_board_unique').on(t.id, t.moodboardId),
  unique('moodboard_images_back_of_unique').on(t.backOfImageId),
  foreignKey({
    name: 'moodboard_images_back_of_same_board_fk',
    columns: [t.backOfImageId, t.moodboardId],
    foreignColumns: [t.id, t.moodboardId],
  }).onDelete('cascade'),
  check('moodboard_images_back_not_self',
    sql`${t.backOfImageId} is null or ${t.backOfImageId} <> ${t.id}`),
  index('moodboard_images_board_idx').on(t.moodboardId),
  index('moodboard_images_category_idx').on(t.moodboardId, t.category),
  uniqueIndex('moodboard_images_board_key_unique').on(t.moodboardId, t.storageKey),
  check('moodboard_images_content_hash_shape', sql`${t.contentHash} ~ '^[0-9a-f]{64}$'`),
  check('moodboard_images_storage_key_shape',
    sql`${t.storageKey} ~ '^orgs/[0-9a-f-]{36}/projects/[0-9a-f-]{36}/[0-9a-f]{64}$'`),
  /** Ties the two together on the same row so an application bug cannot
   * derive a key from one hash and record a different one beside it. */
  check('moodboard_images_key_ends_with_hash',
    sql`${t.storageKey} like ('%/' || ${t.contentHash})`),
  /** 25 MiB — never streamed through the API either way; see storage.ts. */
  check('moodboard_images_byte_size_sane', sql`${t.byteSize} > 0 and ${t.byteSize} <= 26214400`),
  check('moodboard_images_media_type_valid',
    sql`${t.mediaType} in ('image/png','image/jpeg','image/webp','image/gif')`),
  check('moodboard_images_category_valid', sql`${t.category} in (
    'costume', 'fabric', 'color', 'print', 'embroidery', 'silhouette', 'merchandise', 'other'
  )`),
  /** NULL first: most images carry no note, and that is not the row this
   * exists to refuse. */
  check('moodboard_images_note_shape',
    sql`${t.note} is null or (length(btrim(${t.note})) > 0 and length(${t.note}) <= 500)`),
  check('moodboard_images_source_kind_valid', sql`${t.sourceKind} in ('upload', 'pinterest_link', 'stock')`),
  /** 0090. A stock photo carries its Pexels page, its photographer and their profile. */
  check('moodboard_images_stock_credited', sql`${t.sourceKind} <> 'stock' or (
    ${t.sourceUrl} is not null and ${t.sourceUrl} ~ '^https://www\.pexels\.com/photo/'
    and ${t.sourceAuthor} is not null
    and ${t.sourceAuthorUrl} is not null and ${t.sourceAuthorUrl} ~ '^https://www\.pexels\.com/')`),
  check('moodboard_images_source_author_url_shape',
    sql`${t.sourceAuthorUrl} is null or (${t.sourceAuthorUrl} ~ '^https://' and length(${t.sourceAuthorUrl}) <= 500)`),
  /** Canonical links only; `source_url is not null` first so a NULL url is
   * refused rather than admitted as UNKNOWN. */
  check('moodboard_images_pinterest_source_url_canonical', sql`${t.sourceKind} <> 'pinterest_link' or (
    ${t.sourceUrl} is not null and (
      ${t.sourceUrl} ~ '^https://www\.pinterest\.com/pin/[0-9]{1,25}/$'
      or ${t.sourceUrl} ~ '^https://i\.pinimg\.com/[A-Za-z0-9_]+/[A-Za-z0-9/_.-]+\.(jpg|jpeg|png|webp|gif)$'
    ))`),
  check('moodboard_images_pinterest_rights_confirmed', sql`${t.sourceKind} <> 'pinterest_link' or (
    ${t.rightsConfirmedBy} is not null and ${t.rightsConfirmedAt} is not null)`),
  check('moodboard_images_rights_pair',
    sql`(${t.rightsConfirmedBy} is null) = (${t.rightsConfirmedAt} is null)`),
  check('moodboard_images_source_title_shape',
    sql`${t.sourceTitle} is null or (length(btrim(${t.sourceTitle})) between 1 and 300)`),
  check('moodboard_images_source_author_shape',
    sql`${t.sourceAuthor} is null or (length(btrim(${t.sourceAuthor})) between 1 and 200)`),
]);

/**
 * Movie Merchandise (0080) — a project's catalogue, grouped into collections.
 * See the migration's own header for the full scope reasoning; it is not
 * repeated here. packages/db is Ritik's; this is a proposal, same discipline
 * 0073 recorded for the tables above.
 */
export const merchandiseCollections = pgTable('merchandise_collections', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('merchandise_collections_org_idx').on(t.orgId),
  index('merchandise_collections_project_idx').on(t.projectId),
  check('merchandise_collections_name_present',
    sql`length(btrim(${t.name})) > 0 and length(${t.name}) <= 120`),
  check('merchandise_collections_description_shape',
    sql`${t.description} is null or length(${t.description}) <= 2000`),
]);

/** The product types — closed, so a web-layer lookup (icon, template
 * garment) can never miss a case silently. The brief's five, and since 0135
 * preview36's caps, mugs and posters. */
export const MERCHANDISE_PRODUCT_TYPES = ['tshirt', 'hoodie', 'sweatshirt', 'pyjama', 'bag', 'cap', 'mug', 'poster'] as const;

export const merchandiseProducts = pgTable('merchandise_products', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  collectionId: uuid('collection_id').notNull().references(() => merchandiseCollections.id, { onDelete: 'cascade' }),
  productType: text('product_type').notNull(),
  name: text('name').notNull(),
  /** 1 is a catalogue entry on its own; >1 is "pack of N". */
  packSize: integer('pack_size').notNull().default(1),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [
  index('merchandise_products_org_idx').on(t.orgId),
  index('merchandise_products_collection_idx').on(t.collectionId),
  check('merchandise_products_type_valid',
    sql`${t.productType} is not null and ${t.productType} in ('tshirt', 'hoodie', 'sweatshirt', 'pyjama', 'bag', 'cap', 'mug', 'poster')`),
  check('merchandise_products_name_present',
    sql`length(btrim(${t.name})) > 0 and length(${t.name}) <= 120`),
  check('merchandise_products_pack_size_positive', sql`${t.packSize} > 0 and ${t.packSize} <= 24`),
]);

/**
 * A NAMED GROUPING OF SEVERAL DIFFERENT PRODUCTS (0084) — "Movie X Fan
 * Pack" = {the T-shirt, the hoodie, the tote}. NOT `packSize` (N identical
 * units of ONE product) and not a replacement for it; see the migration's
 * own header for the full distinction and why membership is a PRODUCT, not
 * a design. Scoped to exactly one collection — `collectionId` is NOT
 * NULL — matching the brief's own example and the collection-per-movie
 * convention every other merchandise table already follows.
 */
export const merchandiseBundles = pgTable('merchandise_bundles', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  collectionId: uuid('collection_id').notNull().references(() => merchandiseCollections.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('merchandise_bundles_org_idx').on(t.orgId),
  index('merchandise_bundles_collection_idx').on(t.collectionId),
  check('merchandise_bundles_name_present',
    sql`length(btrim(${t.name})) > 0 and length(${t.name}) <= 120`),
  check('merchandise_bundles_description_shape',
    sql`${t.description} is null or length(${t.description}) <= 2000`),
]);

/**
 * One product's membership in one bundle (0084). `position` is UI display
 * order ONLY, assigned and reordered by the API (append = current max + 1)
 * — never a quantity, never a client-supplied index into anything already
 * stored. The cross-table rule "this product's own collection must match
 * the bundle's" cannot be a CHECK (a constraint cannot read another
 * table) and is enforced at the API write path instead, the same
 * discipline `designRequestAnnotations` already follows for its own
 * cross-table invariant.
 */
export const merchandiseBundleItems = pgTable('merchandise_bundle_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  bundleId: uuid('bundle_id').notNull().references(() => merchandiseBundles.id, { onDelete: 'cascade' }),
  /** CASCADE: see the migration's own header on why this is the honest
   * answer even though no route can delete a product today. */
  productId: uuid('product_id').notNull().references(() => merchandiseProducts.id, { onDelete: 'cascade' }),
  position: integer('position').notNull().default(0),
  createdAt,
}, (t) => [
  uniqueIndex('merchandise_bundle_items_bundle_product_unique').on(t.bundleId, t.productId),
  index('merchandise_bundle_items_org_idx').on(t.orgId),
  index('merchandise_bundle_items_bundle_idx').on(t.bundleId),
  index('merchandise_bundle_items_product_idx').on(t.productId),
  check('merchandise_bundle_items_position_non_negative', sql`${t.position} >= 0`),
]);

/** Discriminates a design's print source — a moodboard reference, or (0082)
 * a generated Design Request concept. The same shape `moodboards.subjectKind`
 * and `designRequests.targetKind` already use; see 0082's own header for why
 * neither id column below is required NOT NULL given its kind. */
export const MERCHANDISE_PRINT_SOURCE_KINDS = ['moodboard_image', 'design_request_concept'] as const;

/**
 * One saved customisation of one product. `printSourceMoodboardImageId` and
 * (0082) `printSourceDesignRequestConceptId` are real FKs to stable-or-append-
 * only rows — NOT the scenes-row-uuid mistake, see the migration headers:
 * neither a moodboard image nor a design request concept is regenerated out
 * from under this reference, so `ON DELETE SET NULL` is the honest statement
 * of what can actually happen to either.
 */
/**
 * One saved customisation of one product. `printSourceKind`/`printSource
 * MoodboardImageId`/`printSourceDesignRequestConceptId` are the FRONT
 * view's print source — named without a `front` prefix because they
 * predate the back view having one of its own (0083) and renaming them
 * would break every existing row and caller for zero behavioural gain.
 * `backPrintSource*` (0083) is the identical shape for the back view.
 * Embroidery (both views) stays inside `config` — see 0083's own header on
 * why that split is deliberate, not an oversight.
 */
export const merchandiseDesigns = pgTable('merchandise_designs', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').notNull().references(() => merchandiseProducts.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  garmentColorHex: text('garment_color_hex').notNull().default('#f6f2ea'),
  printSourceKind: text('print_source_kind'),
  printSourceMoodboardImageId: uuid('print_source_moodboard_image_id')
    .references(() => moodboardImages.id, { onDelete: 'set null' }),
  printSourceDesignRequestConceptId: uuid('print_source_design_request_concept_id')
    .references(() => designRequestConcepts.id, { onDelete: 'set null' }),
  backPrintSourceKind: text('back_print_source_kind'),
  backPrintSourceMoodboardImageId: uuid('back_print_source_moodboard_image_id')
    .references(() => moodboardImages.id, { onDelete: 'set null' }),
  backPrintSourceDesignRequestConceptId: uuid('back_print_source_design_request_concept_id')
    .references(() => designRequestConcepts.id, { onDelete: 'set null' }),
  /** View, sleeve note, per-view print placement, per-view embroidery
   * (settings + a server-derived artwork storage key, never client-named —
   * see `normalizeEmbroidery` in `apps/api/routes/costumes.ts`, reused
   * rather than reimplemented). An object, nothing more enforced at the
   * database layer — the same trade `costumes.config` makes. */
  config: jsonb('config').notNull().default(sql`'{}'::jsonb`),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('merchandise_designs_org_idx').on(t.orgId),
  index('merchandise_designs_product_idx').on(t.productId),
  index('merchandise_designs_print_source_idx').on(t.printSourceMoodboardImageId),
  index('merchandise_designs_print_source_concept_idx').on(t.printSourceDesignRequestConceptId),
  index('merchandise_designs_back_print_source_image_idx').on(t.backPrintSourceMoodboardImageId),
  index('merchandise_designs_back_print_source_concept_idx').on(t.backPrintSourceDesignRequestConceptId),
  check('merchandise_designs_name_present',
    sql`length(btrim(${t.name})) > 0 and length(${t.name}) <= 120`),
  check('merchandise_designs_color_shape', sql`${t.garmentColorHex} ~ '^#[0-9a-f]{6}$'`),
  check('merchandise_designs_config_is_object', sql`jsonb_typeof(${t.config}) = 'object'`),
  check('merchandise_designs_print_source_kind_valid',
    sql`${t.printSourceKind} is null or ${t.printSourceKind} in ('moodboard_image', 'design_request_concept')`),
  // See 0082's header: neither id column is required NOT NULL given its own
  // kind — an ON DELETE SET NULL FK must not fail the DELETE it exists to
  // survive. Each arm forbids only the OTHER source's column being set.
  // `print_source_kind IS NOT NULL` is repeated in each kind-comparison arm
  // ON PURPOSE — unlike `target_kind` in 0081, this column IS nullable, so
  // a bare `= 'moodboard_image'` against a NULL kind would be UNKNOWN, not
  // FALSE, and let a NULL-kind row with a dangling id straight through. A
  // first version without the explicit `is not null` did exactly that.
  check('merchandise_designs_print_source_matches_kind', sql`(
    ${t.printSourceKind} is null
    and ${t.printSourceMoodboardImageId} is null
    and ${t.printSourceDesignRequestConceptId} is null
  ) or (
    ${t.printSourceKind} is not null and ${t.printSourceKind} = 'moodboard_image'
    and ${t.printSourceDesignRequestConceptId} is null
  ) or (
    ${t.printSourceKind} is not null and ${t.printSourceKind} = 'design_request_concept'
    and ${t.printSourceMoodboardImageId} is null
  )`),
  // 0083: the identical shape, for the back view.
  check('merchandise_designs_back_print_source_kind_valid',
    sql`${t.backPrintSourceKind} is null or ${t.backPrintSourceKind} in ('moodboard_image', 'design_request_concept')`),
  check('merchandise_designs_back_print_source_matches_kind', sql`(
    ${t.backPrintSourceKind} is null
    and ${t.backPrintSourceMoodboardImageId} is null
    and ${t.backPrintSourceDesignRequestConceptId} is null
  ) or (
    ${t.backPrintSourceKind} is not null and ${t.backPrintSourceKind} = 'moodboard_image'
    and ${t.backPrintSourceDesignRequestConceptId} is null
  ) or (
    ${t.backPrintSourceKind} is not null and ${t.backPrintSourceKind} = 'design_request_concept'
    and ${t.backPrintSourceMoodboardImageId} is null
  )`),
]);

/**
 * Reference -> Annotation -> Design Request -> (optional) Generated Concept
 * (0081). See the migration's own header for the full reasoning; it is not
 * repeated here. packages/db is Ritik's; this is a proposal, same
 * discipline 0073/0080 already recorded for themselves.
 */

/** The ten-value closed vocabulary the brief names, shared with nothing
 * else — a deliberately small, practical set, not the image's own
 * category vocabulary (0079), which classifies the WHOLE reference rather
 * than one marked point on it. */
export const ANNOTATION_TYPES = [
  'garment', 'silhouette', 'neckline', 'sleeve', 'fabric',
  'print', 'embroidery', 'color', 'detail', 'other',
] as const;

/** A marked point on one reference image. Normalised (x, y) — see
 * `specification_poms.anchor_ax`/`anchor_ay`'s own comment for the same
 * convention, reused rather than reinvented: (0,0) top-left, (1,1)
 * bottom-right, no viewport quantity stored. One point, not a span — the
 * brief asks for a click/tap marker, a different question from a
 * two-corner measurement region. */
export const moodboardImageAnnotations = pgTable('moodboard_image_annotations', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  moodboardImageId: uuid('moodboard_image_id').notNull()
    .references(() => moodboardImages.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  label: text('label').notNull(),
  /** The instruction. Required — a marker with no comment says WHERE
   * without WHAT SHOULD HAPPEN, which this feature does not consider a
   * complete annotation. */
  comment: text('comment').notNull(),
  x: numeric('x', { precision: 7, scale: 6 }).notNull(),
  y: numeric('y', { precision: 7, scale: 6 }).notNull(),
  /* 0149: the teacher's marker — the scene, the location and the average cost. */
  sceneLabel: text('scene_label'),
  location: text('location'),
  costMinor: bigint('cost_minor', { mode: 'number' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('moodboard_image_annotations_org_idx').on(t.orgId),
  index('moodboard_image_annotations_image_idx').on(t.moodboardImageId),
  check('moodboard_image_annotations_type_valid', sql`${t.type} in (
    'garment', 'silhouette', 'neckline', 'sleeve', 'fabric',
    'print', 'embroidery', 'color', 'detail', 'other'
  )`),
  check('moodboard_image_annotations_label_present',
    sql`length(btrim(${t.label})) > 0 and length(${t.label}) <= 120`),
  check('moodboard_image_annotations_comment_present',
    sql`length(btrim(${t.comment})) > 0 and length(${t.comment}) <= 1000`),
  check('moodboard_image_annotations_x_in_range', sql`${t.x} >= 0 and ${t.x} <= 1`),
  check('moodboard_image_annotations_y_in_range', sql`${t.y} >= 0 and ${t.y} <= 1`),
]);

/**
 * 0087. Every AI edit of a moodboard reference — APPEND-ONLY, enforced by
 * REVOKE UPDATE, DELETE (the GRANT alone revokes nothing under 0001's default
 * privileges). One click is one `runId`; `seq` is 1, 2, 3 per image; the
 * `requestKey` is the click's Idempotency-Key; a `baseEditId` must be an edit
 * of the same image (composite foreign key).
 */
export const moodboardImageEdits = pgTable('moodboard_image_edits', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  moodboardImageId: uuid('moodboard_image_id').notNull()
    .references(() => moodboardImages.id, { onDelete: 'cascade' }),
  runId: uuid('run_id').notNull(),
  seq: integer('seq').notNull(),
  baseEditId: uuid('base_edit_id'),
  requestKey: text('request_key').notNull(),
  prompt: text('prompt').notNull(),
  pinsSnapshot: jsonb('pins_snapshot').notNull(),
  storageKey: text('storage_key').notNull(),
  contentHash: text('content_hash').notNull(),
  byteSize: integer('byte_size').notNull(),
  mediaType: text('media_type').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  inputTokens: integer('input_tokens').notNull(),
  outputTokens: integer('output_tokens').notNull(),
  /** NULL is UNKNOWN, never zero. */
  costUsd: numeric('cost_usd', { precision: 12, scale: 8 }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [
  index('moodboard_image_edits_org_month_idx').on(t.orgId, t.createdAt),
  index('moodboard_image_edits_image_idx').on(t.moodboardImageId),
  unique('moodboard_image_edits_seq_unique').on(t.moodboardImageId, t.seq),
  unique('moodboard_image_edits_request_key_unique').on(t.moodboardImageId, t.requestKey),
  unique('moodboard_image_edits_id_image_unique').on(t.id, t.moodboardImageId),
  foreignKey({
    name: 'moodboard_image_edits_base_same_image_fk',
    columns: [t.baseEditId, t.moodboardImageId],
    foreignColumns: [t.id, t.moodboardImageId],
  }).onDelete('cascade'),
  check('moodboard_image_edits_seq_positive', sql`${t.seq} >= 1`),
  check('moodboard_image_edits_request_key_present', sql`length(btrim(${t.requestKey})) between 1 and 200`),
  check('moodboard_image_edits_prompt_present', sql`length(btrim(${t.prompt})) > 0`),
  check('moodboard_image_edits_pins_snapshot_shape',
    sql`case when jsonb_typeof(${t.pinsSnapshot}) = 'array' then jsonb_array_length(${t.pinsSnapshot}) > 0 else false end`),
  check('moodboard_image_edits_content_hash_shape', sql`${t.contentHash} ~ '^[0-9a-f]{64}$'`),
  check('moodboard_image_edits_storage_key_shape',
    sql`${t.storageKey} ~ '^orgs/[0-9a-f-]{36}/projects/[0-9a-f-]{36}/[0-9a-f]{64}$'`),
  check('moodboard_image_edits_key_ends_with_hash', sql`${t.storageKey} like ('%/' || ${t.contentHash})`),
  check('moodboard_image_edits_byte_size_sane', sql`${t.byteSize} > 0 and ${t.byteSize} <= 26214400`),
  check('moodboard_image_edits_media_type_png', sql`${t.mediaType} = 'image/png'`),
  check('moodboard_image_edits_dimensions_positive', sql`${t.width} > 0 and ${t.height} > 0`),
  check('moodboard_image_edits_provider_valid', sql`${t.provider} in ('openai', 'fake')`),
  check('moodboard_image_edits_model_present', sql`length(btrim(${t.model})) > 0`),
  check('moodboard_image_edits_tokens_non_negative', sql`${t.inputTokens} >= 0 and ${t.outputTokens} >= 0`),
  check('moodboard_image_edits_cost_non_negative', sql`${t.costUsd} is null or ${t.costUsd} >= 0`),
]);

/**
 * 0088. A comment thread on one moodboard image, anchored on the image as a
 * whole, a pin, a point, or an AI version. `anchorKind` decides which of the
 * anchor columns are set. A pin thread keeps the pin's label as it was, and
 * outlives the pin (annotationId goes NULL on delete).
 */
export const moodboardCommentThreads = pgTable('moodboard_comment_threads', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  moodboardImageId: uuid('moodboard_image_id').notNull()
    .references(() => moodboardImages.id, { onDelete: 'cascade' }),
  anchorKind: text('anchor_kind').notNull(),
  annotationId: uuid('annotation_id').references(() => moodboardImageAnnotations.id, { onDelete: 'set null' }),
  pinLabelSnapshot: text('pin_label_snapshot'),
  pointX: numeric('point_x', { precision: 7, scale: 6 }),
  pointY: numeric('point_y', { precision: 7, scale: 6 }),
  editId: uuid('edit_id').references(() => moodboardImageEdits.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('open'),
  resolvedBy: uuid('resolved_by').references(() => users.id, { onDelete: 'restrict' }),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('moodboard_comment_threads_org_idx').on(t.orgId),
  index('moodboard_comment_threads_image_idx').on(t.moodboardImageId),
  index('moodboard_comment_threads_annotation_idx').on(t.annotationId),
  check('moodboard_comment_threads_anchor_kind_valid', sql`${t.anchorKind} in ('image', 'pin', 'point', 'edit')`),
  check('moodboard_comment_threads_anchor_matches_kind', sql`
    (${t.anchorKind} = 'image' and ${t.annotationId} is null and ${t.pinLabelSnapshot} is null
      and ${t.pointX} is null and ${t.pointY} is null and ${t.editId} is null)
    or (${t.anchorKind} = 'pin' and ${t.pinLabelSnapshot} is not null
      and ${t.pointX} is null and ${t.pointY} is null and ${t.editId} is null)
    or (${t.anchorKind} = 'point' and ${t.annotationId} is null and ${t.pinLabelSnapshot} is null
      and ${t.pointX} is not null and ${t.pointY} is not null and ${t.editId} is null)
    or (${t.anchorKind} = 'edit' and ${t.editId} is not null
      and ${t.annotationId} is null and ${t.pinLabelSnapshot} is null)`),
  check('moodboard_comment_threads_point_pair', sql`(${t.pointX} is null) = (${t.pointY} is null)`),
  check('moodboard_comment_threads_point_x_range', sql`${t.pointX} is null or (${t.pointX} >= 0 and ${t.pointX} <= 1)`),
  check('moodboard_comment_threads_point_y_range', sql`${t.pointY} is null or (${t.pointY} >= 0 and ${t.pointY} <= 1)`),
  check('moodboard_comment_threads_snapshot_shape',
    sql`${t.pinLabelSnapshot} is null or length(btrim(${t.pinLabelSnapshot})) between 1 and 120`),
  check('moodboard_comment_threads_status_valid', sql`${t.status} in ('open', 'resolved')`),
  check('moodboard_comment_threads_resolution_matches_status',
    sql`(${t.status} = 'resolved') = (${t.resolvedBy} is not null)`),
  check('moodboard_comment_threads_resolved_pair', sql`(${t.resolvedBy} is null) = (${t.resolvedAt} is null)`),
]);

/** 0088. One comment in a thread. Deleting empties the body and sets deletedAt. */
export const moodboardComments = pgTable('moodboard_comments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  threadId: uuid('thread_id').notNull().references(() => moodboardCommentThreads.id, { onDelete: 'cascade' }),
  authorId: uuid('author_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  body: text('body').notNull(),
  createdAt,
  editedAt: timestamp('edited_at', { withTimezone: true }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => [
  index('moodboard_comments_org_idx').on(t.orgId),
  index('moodboard_comments_thread_idx').on(t.threadId, t.createdAt),
  check('moodboard_comments_body_matches_deleted', sql`
    (${t.deletedAt} is null and length(btrim(${t.body})) between 1 and 4000)
    or (${t.deletedAt} is not null and ${t.body} = '')`),
]);

/** 0088. When each person last opened the comments of an image. */
export const moodboardCommentReads = pgTable('moodboard_comment_reads', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  moodboardImageId: uuid('moodboard_image_id').notNull()
    .references(() => moodboardImages.id, { onDelete: 'cascade' }),
  lastReadAt: timestamp('last_read_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: 'moodboard_comment_reads_pk', columns: [t.userId, t.moodboardImageId] }),
  index('moodboard_comment_reads_org_idx').on(t.orgId),
]);

/** 0089. One person's Pinterest connection; tokens AES-256-GCM encrypted. */
export const pinterestConnections = pgTable('pinterest_connections', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accessTokenEnc: text('access_token_enc').notNull(),
  refreshTokenEnc: text('refresh_token_enc').notNull(),
  accessExpiresAt: timestamp('access_expires_at', { withTimezone: true }).notNull(),
  refreshExpiresAt: timestamp('refresh_expires_at', { withTimezone: true }).notNull(),
  scopes: text('scopes').notNull(),
  pinterestUsername: text('pinterest_username'),
  status: text('status').notNull().default('active'),
  createdAt,
  updatedAt,
}, (t) => [
  unique('pinterest_connections_user_unique').on(t.orgId, t.userId),
  check('pinterest_connections_access_encrypted',
    sql`${t.accessTokenEnc} ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$'`),
  check('pinterest_connections_refresh_encrypted',
    sql`${t.refreshTokenEnc} ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$'`),
  check('pinterest_connections_status_valid', sql`${t.status} in ('active', 'needs_reconnect')`),
  check('pinterest_connections_username_shape',
    sql`${t.pinterestUsername} is null or length(btrim(${t.pinterestUsername})) between 1 and 100`),
]);

/** 0089. A one-time OAuth state: one person, one org, ten minutes. */
export const pinterestOauthStates = pgTable('pinterest_oauth_states', {
  state: text('state').primaryKey(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt,
}, (t) => [
  index('pinterest_oauth_states_org_idx').on(t.orgId),
  check('pinterest_oauth_states_state_shape', sql`${t.state} ~ '^[0-9a-f]{64}$'`),
]);

export const DESIGN_REQUEST_TARGET_KINDS = ['unset', 'merchandise', 'costume'] as const;

/**
 * The structured, user-editable request a designer builds from a reference
 * and (optionally) its annotations. `requestedChanges` is free text, seeded
 * from annotations client-side and then independently owned by this row —
 * editing or deleting an annotation afterward must not retroactively
 * rewrite what was asked for.
 *
 * The target is the SAME discriminated pair `moodboards` (0073) already
 * uses for its costume path — `targetScriptId` + `targetCostumeKey`, never
 * a `characters.id` alongside it, because the character is already encoded
 * inside `changeKey()`'s own shape.
 *
 * No `status` column: whether a request has a generated concept is read
 * from `designRequestConcepts`, never stored as a second field that could
 * drift from the table it would be summarising.
 */
export const designRequests = pgTable('design_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** SET NULL, not cascade — a request is real work and must survive its
   * reference being deleted. */
  moodboardImageId: uuid('moodboard_image_id').references(() => moodboardImages.id, { onDelete: 'set null' }),
  requestedChanges: text('requested_changes').notNull().default(''),
  targetKind: text('target_kind').notNull().default('unset'),
  targetMerchandiseProductId: uuid('target_merchandise_product_id')
    .references(() => merchandiseProducts.id, { onDelete: 'set null' }),
  targetScriptId: uuid('target_script_id').references(() => scripts.id, { onDelete: 'restrict' }),
  targetCostumeKey: text('target_costume_key'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('design_requests_org_idx').on(t.orgId),
  index('design_requests_project_idx').on(t.projectId),
  index('design_requests_image_idx').on(t.moodboardImageId),
  index('design_requests_target_product_idx').on(t.targetMerchandiseProductId),
  check('design_requests_target_kind_valid', sql`${t.targetKind} in ('unset', 'merchandise', 'costume')`),
  /** TOTAL BY CONSTRUCTION: `targetKind` is NOT NULL, so every arm is TRUE
   * or FALSE — the same shape `moodboards_subject_matches_kind` uses,
   * extended to a third arm rather than reinvented.
   *
   * THE MERCHANDISE ARM DOES NOT REQUIRE `targetMerchandiseProductId is not
   * null`: that column has a live `ON DELETE SET NULL` FK, and demanding it
   * be set would make deleting the targeted product fail the DELETE itself
   * (SET NULL would violate this row's own CHECK). Shape is a write-time
   * concern; whether a 'merchandise' target still resolves is read-time —
   * an orphaned target (product_id gone NULL) is reported by the API, the
   * same way moodboards already reports an unresolved costume board. */
  check('design_requests_target_matches_kind', sql`
    (${t.targetKind} = 'unset' and ${t.targetMerchandiseProductId} is null
      and ${t.targetScriptId} is null and ${t.targetCostumeKey} is null)
    or (${t.targetKind} = 'merchandise'
      and ${t.targetScriptId} is null and ${t.targetCostumeKey} is null)
    or (${t.targetKind} = 'costume' and ${t.targetMerchandiseProductId} is null
      and ${t.targetScriptId} is not null and ${t.targetCostumeKey} is not null)`),
  /** NULL first: an unset/merchandise request carries no costume key. */
  check('design_requests_costume_key_shape',
    sql`${t.targetCostumeKey} is null or ${t.targetCostumeKey} ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'`),
  check('design_requests_requested_changes_shape', sql`length(${t.requestedChanges}) <= 4000`),
]);

/** Which annotations informed a request — a real join table with real
 * foreign keys, not a uuid[] column. The cross-table invariant "this
 * annotation belongs to the same image the request targets" cannot be a
 * CHECK (a constraint cannot read another table) and is enforced where the
 * link is created instead. */
export const designRequestAnnotations = pgTable('design_request_annotations', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  designRequestId: uuid('design_request_id').notNull().references(() => designRequests.id, { onDelete: 'cascade' }),
  annotationId: uuid('annotation_id').notNull()
    .references(() => moodboardImageAnnotations.id, { onDelete: 'cascade' }),
  createdAt,
}, (t) => [
  primaryKey({ columns: [t.designRequestId, t.annotationId] }),
  index('design_request_annotations_org_idx').on(t.orgId),
  index('design_request_annotations_annotation_idx').on(t.annotationId),
]);

/** Every generated attempt for a request — APPEND-ONLY, same reason and
 * same shape `costumeImages` already uses: an image is what the provider
 * actually returned, so editing the record would be editing evidence.
 * Regeneration is a new row, never an overwrite. */
export const designRequestConcepts = pgTable('design_request_concepts', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  designRequestId: uuid('design_request_id').notNull().references(() => designRequests.id, { onDelete: 'cascade' }),
  storageKey: text('storage_key').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  prompt: text('prompt').notNull(),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  costUsd: numeric('cost_usd', { precision: 12, scale: 8 }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  /** 0227 · the picture's sha256, so the reference-only register can name it. NULL: drawn before 0227. */
  sha256: text('sha256'),
}, (t) => [
  index('design_request_concepts_org_idx').on(t.orgId),
  index('design_request_concepts_request_idx').on(t.designRequestId),
  check('design_request_concepts_dimensions_positive', sql`${t.width} > 0 and ${t.height} > 0`),
  check('design_request_concepts_prompt_present', sql`length(btrim(${t.prompt})) > 0`),
  /** NULL first: cost is unknown, never assumed zero — same shape
   * `costume_images_cost_non_negative` already uses. */
  check('design_request_concepts_cost_non_negative', sql`${t.costUsd} is null or ${t.costUsd} >= 0`),
]);

export const ALL_TABLES = [
  orgs, users, memberships, projects, scripts, scenes,
  characters, characterAliases, sceneCharacters, characterMeasurements, costumes,
  measurementCategories, pomDefinitions, measurementSpecifications,
  specificationPoms, specificationPomValues,
  sceneAnalyses, jobsAudit, usageEvents, breakdownOperations, rateCards, scriptParseEvents,
] as const;

// ─────────────────────────────────────────────────────────────────────────────
// 0078 · deletion_audit — PROPOSAL. One row per deletion the API performed.
//
// `targetId` and `projectId` carry NO FK on purpose: the record must outlive
// what it records, and a project deleted later must not cascade away the
// audit of its scripts. Append-only for the app role by REVOKE (0078), which
// a Drizzle table cannot express — the test for it is in constraints.test.ts.
// ─────────────────────────────────────────────────────────────────────────────

export const deletionAudit = pgTable('deletion_audit', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  /** What was deleted. 'script' is the only value; a wider delete has to come here and say so. */
  kind: text('kind').notNull(),
  /** The deleted row's id. No FK — the row is gone. */
  targetId: uuid('target_id').notNull(),
  /** The project it was in. No FK — see the header. */
  projectId: uuid('project_id'),
  /** The filename as the person saw it, so the row reads as a sentence. */
  targetLabel: text('target_label').notNull(),
  /** `{table: count}` for every table the cascade reached, counted before the delete. */
  rowsRemoved: jsonb('rows_removed').notNull(),
  objectsDeleted: integer('objects_deleted').notNull(),
  /** Objects left in place because another row still referenced the same key. */
  objectsKept: integer('objects_kept').notNull(),
  /** Optional, from the caller. NULL is "none given", admitted as its own arm. */
  reason: text('reason'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  /** What Fastify saw behind the configured trusted-proxy hops. Provenance, not identity. */
  requestIp: inet('request_ip'),
  createdAt,
}, (t) => [
  index('deletion_audit_org_created_idx').on(t.orgId, t.createdAt),
  index('deletion_audit_target_idx').on(t.targetId),
  // TOTAL BY CONSTRUCTION: every column below is NOT NULL (pinned in LOAD_BEARING).
  check('deletion_audit_kind_valid', sql`${t.kind} in ('script')`),
  check('deletion_audit_label_usable', sql`length(btrim(${t.targetLabel})) between 1 and 300`),
  check('deletion_audit_rows_removed_is_object', sql`jsonb_typeof(${t.rowsRemoved}) = 'object'`),
  check('deletion_audit_objects_non_negative',
    sql`${t.objectsDeleted} >= 0 and ${t.objectsKept} >= 0`),
  /** NULL first: "no reason given" is admitted on purpose, and said so. */
  check('deletion_audit_reason_usable',
    sql`${t.reason} is null or length(btrim(${t.reason})) between 1 and 500`),
]);


/* ────────────────────────────────────────────────────────────────────────────
 * The Tailor Network, part 1 (0094–0098). Columns and keys only here; every
 * CHECK lives in its migration, with the reasoning, and is audited by
 * packages/db/test/constraints.test.ts.
 * ──────────────────────────────────────────────────────────────────────────*/

/** 0094. A workshop in more than one place. */
export const vendorBranches = pgTable('vendor_branches', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  address: text('address'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [index('vendor_branches_vendor_idx').on(t.vendorId)]);

/** 0094. The team's words for what a workshop does; unique per vendor, case-insensitively. */
export const vendorTags = pgTable('vendor_tags', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  tag: text('tag').notNull(),
  /** 0112. A product category or a service; no default — every writer names it. */
  kind: text('kind').notNull(),
  /** 0117. A member, or the workshop on its own desk, exactly one (`vendor_tags_one_author`). */
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'restrict' }),
  createdByVendor: boolean('created_by_vendor').notNull().default(false),
  createdAt,
});

/** 0095. Reviews written by members of this org — never a rating from nobody. */
export const reviews = pgTable('reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'cascade' }),
  /** 0109. A review is of a vendor OR a talent profile — exactly one. */
  talentId: uuid('talent_id').references((): AnyPgColumn => talentProfiles.id, { onDelete: 'cascade' }),
  rating: integer('rating').notNull(),
  comment: text('comment'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [index('reviews_vendor_idx').on(t.vendorId)]);

/** 0096. What a production asked a workshop to make. Total computed from lines. */
export const purchaseOrders = pgTable('purchase_orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** Null when the order is issued to somebody outside the network (0134): `partyName` says who, `issuedTo` what kind. */
  vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'restrict' }),
  title: text('title').notNull(),
  changeKey: text('change_key'),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
  issuedTo: text('issued_to'),
  issuedCategory: text('issued_category'),
  partyName: text('party_name'),
  sceneKey: text('scene_key'),
  status: text('status').notNull().default('draft'),
  orderedOn: date('ordered_on').notNull(),
  dueOn: date('due_on'),
  deliveredOn: date('delivered_on'),
  currency: text('currency').notNull(),
  note: text('note'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('purchase_orders_vendor_idx').on(t.vendorId),
  index('purchase_orders_project_idx').on(t.projectId),
]);

export const purchaseOrderLines = pgTable('purchase_order_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  purchaseOrderId: uuid('purchase_order_id').notNull()
    .references(() => purchaseOrders.id, { onDelete: 'cascade' }),
  description: text('description').notNull(),
  quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
  unit: text('unit').notNull(),
  rateMinor: bigint('rate_minor', { mode: 'number' }).notNull(),
  sort: integer('sort').notNull().default(0),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [index('purchase_order_lines_po_idx').on(t.purchaseOrderId)]);

/** 0097. Other clients of a workshop, as noted by your team. */
export const vendorClients = pgTable('vendor_clients', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  kind: text('kind').notNull().default('other'),
  note: text('note'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [index('vendor_clients_vendor_idx').on(t.vendorId)]);

/** 0097. Study materials: a link or an uploaded PDF, exactly one. */
export const vendorDocuments = pgTable('vendor_documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  url: text('url'),
  /** 0106. A path inside this app (a shared measurement sheet), derived by the server. */
  appPath: text('app_path'),
  storageKey: text('storage_key'),
  sha256: text('sha256'),
  byteSize: integer('byte_size'),
  filename: text('filename'),
  note: text('note'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [index('vendor_documents_vendor_idx').on(t.vendorId)]);

/** 0098. Every "image with a name" library, told apart by `library`. */
export const libraryItems = pgTable('library_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  library: text('library').notNull(),
  vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'cascade' }),
  /** 0100. A material request's reference photos. */
  requestId: uuid('request_id').references((): AnyPgColumn => materialRequests.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  /** 0104. The closet's brand, as the designer wrote it. */
  brand: text('brand'),
  /** 0106. Reference images (`m2m`) for an actor or a personal client — exactly one. */
  performerId: uuid('performer_id').references((): AnyPgColumn => performers.id, { onDelete: 'cascade' }),
  personalClientId: uuid('personal_client_id').references((): AnyPgColumn => personalClients.id, { onDelete: 'cascade' }),
  /** 0106. A styling save: the garment shape, and for a try-on its colour and opacity. */
  garment: text('garment'),
  /** 0107. Hair & makeup references: the character, the section, and the one chosen hairstyle. */
  characterId: uuid('character_id').references((): AnyPgColumn => characters.id, { onDelete: 'cascade' }),
  hmSection: text('hm_section'),
  chosen: boolean('chosen').notNull().default(false),
  /** 0108. Student libraries: prints and styles, as written; shared to the class or not. */
  technique: text('technique'),
  era: text('era'),
  region: text('region'),
  shared: boolean('shared').notNull().default(false),
  /** 0109. A portfolio image's talent profile; a listing image's listing. */
  talentId: uuid('talent_id').references((): AnyPgColumn => talentProfiles.id, { onDelete: 'cascade' }),
  listingId: uuid('listing_id').references((): AnyPgColumn => marketListings.id, { onDelete: 'cascade' }),
  colourHex: text('colour_hex'),
  opacityPct: integer('opacity_pct'),
  stylingMode: text('styling_mode'),
  category: text('category'),
  year: integer('year'),
  note: text('note'),
  /** 0112. A catalogue piece (vendor_work only): what it was made for, its consumption, cost and price. */
  madeFor: text('made_for'),
  madeForName: text('made_for_name'),
  consumption: text('consumption'),
  costMinor: bigint('cost_minor', { mode: 'number' }),
  priceMinor: bigint('price_minor', { mode: 'number' }),
  currency: text('currency'),
  storageKey: text('storage_key'),
  sha256: text('sha256'),
  mediaType: text('media_type'),
  byteSize: integer('byte_size'),
  /** 0117. A member, or — on its own gallery — the workshop, exactly one (`library_items_one_author`). */
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'restrict' }),
  createdByVendor: boolean('created_by_vendor').notNull().default(false),
  createdAt,
  updatedAt,
}, (t) => [index('library_items_vendor_idx').on(t.vendorId, t.library)]);


/* ────────────────────────────────────────────────────────────────────────────
 * The Tailor Network, part 2 (0099–0103). Columns and keys only; constraints
 * live in the migrations and are audited by constraints.test.ts.
 * ──────────────────────────────────────────────────────────────────────────*/

const imageColumns = (prefix: string) => ({
  storageKey: text(`${prefix}storage_key`),
  sha256: text(`${prefix}sha256`),
  mediaType: text(`${prefix}media_type`),
  byteSize: integer(`${prefix}byte_size`),
});

/** 0099. A pattern file per garment; served only as an attachment. */
export const patterns = pgTable('patterns', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  garment: text('garment').notNull(),
  versionLabel: text('version_label'),
  vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
  fileStorageKey: text('file_storage_key').notNull(),
  fileSha256: text('file_sha256').notNull(),
  fileMediaType: text('file_media_type').notNull(),
  fileByteSize: integer('file_byte_size').notNull(),
  fileName: text('file_name').notNull(),
  previewStorageKey: text('preview_storage_key'),
  previewSha256: text('preview_sha256'),
  previewMediaType: text('preview_media_type'),
  previewByteSize: integer('preview_byte_size'),
  note: text('note'),
  /** 0113. The production a pattern is for, and the sizes it covers. */
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  sizes: text('sizes'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [index('patterns_vendor_idx').on(t.vendorId)]);

/** 0100. What a production asked a workshop for. */
export const materialRequests = pgTable('material_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'restrict' }),
  title: text('title').notNull(),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
  /** A derived scene key (p:/m:/a:), never a scene row id. */
  sceneKey: text('scene_key'),
  quantity: text('quantity'),
  urgency: text('urgency').notNull().default('standard'),
  spec: text('spec'),
  status: text('status').notNull().default('open'),
  /** 0113. "We are sending" or "Tailor to arrange"; no default — every writer names it. */
  direction: text('direction').notNull(),
  unit: text('unit'),
  supplierName: text('supplier_name'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [index('material_requests_vendor_idx').on(t.vendorId)]);

/** 0100. A conversation: about a vendor, or a titled group. */
export const messageThreads = pgTable('message_threads', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'cascade' }),
  /** 0108. An assignment thread is about one submission; a direct thread is between two members, low id first. */
  submissionId: uuid('submission_id'),
  directA: uuid('direct_a'),
  directB: uuid('direct_b'),
  title: text('title'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
});

export const messages = pgTable('messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  threadId: uuid('thread_id').notNull().references(() => messageThreads.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  requestId: uuid('request_id').references(() => materialRequests.id, { onDelete: 'set null' }),
  imageStorageKey: text('image_storage_key'),
  imageSha256: text('image_sha256'),
  imageMediaType: text('image_media_type'),
  imageByteSize: integer('image_byte_size'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [index('messages_thread_idx').on(t.threadId, t.createdAt)]);

/** 0101. On hand, where, and when to reorder. Status is computed, never stored. */
export const inventoryItems = pgTable('inventory_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  category: text('category').notNull(),
  unit: text('unit').notNull(),
  onHand: numeric('on_hand', { precision: 12, scale: 3 }).notNull().default('0'),
  received: numeric('received', { precision: 12, scale: 3 }),
  reorderLevel: numeric('reorder_level', { precision: 12, scale: 3 }),
  vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
  locationNote: text('location_note'),
  ...imageColumns(''),
  note: text('note'),
  /** 0113. Earmarked for a workshop, then dispatched to it. */
  dispatchVendorId: uuid('dispatch_vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
  dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [index('inventory_items_vendor_idx').on(t.vendorId)]);

/** 0102. A workshop's figure for one style — never added to the budget plan. */
export const styleQuotes = pgTable('style_quotes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'restrict' }),
  changeKey: text('change_key'),
  title: text('title').notNull(),
  status: text('status').notNull().default('draft'),
  currency: text('currency').notNull(),
  approvedBudgetMinor: bigint('approved_budget_minor', { mode: 'number' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [index('style_quotes_vendor_idx').on(t.vendorId)]);

export const styleQuoteLines = pgTable('style_quote_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  quoteId: uuid('quote_id').notNull().references(() => styleQuotes.id, { onDelete: 'cascade' }),
  section: text('section').notNull(),
  label: text('label').notNull(),
  hours: numeric('hours', { precision: 10, scale: 2 }),
  quantityNote: text('quantity_note'),
  rateMinor: bigint('rate_minor', { mode: 'number' }),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  sort: integer('sort').notNull().default(0),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [index('style_quote_lines_quote_idx').on(t.quoteId)]);

/** 0103. A courier your team uses; no integration behind it. */
export const couriers = pgTable('couriers', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  service: text('service'),
  usualDays: text('usual_days'),
  usualCostMinor: bigint('usual_cost_minor', { mode: 'number' }),
  currency: text('currency'),
  trackingUrlPattern: text('tracking_url_pattern'),
  note: text('note'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
});

/** 0103. A shipment recorded by hand. */
export const shipments = pgTable('shipments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  fromLabel: text('from_label').notNull(),
  toLabel: text('to_label').notNull(),
  vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
  courierId: uuid('courier_id').references(() => couriers.id, { onDelete: 'set null' }),
  purchaseOrderId: uuid('purchase_order_id').references(() => purchaseOrders.id, { onDelete: 'set null' }),
  trackingRef: text('tracking_ref'),
  costMinor: bigint('cost_minor', { mode: 'number' }),
  currency: text('currency'),
  status: text('status').notNull().default('pickup_pending'),
  shippedOn: date('shipped_on'),
  dueOn: date('due_on'),
  deliveredOn: date('delivered_on'),
  /** 0113. The box and the pickup. */
  lengthCm: numeric('length_cm', { precision: 6, scale: 1 }),
  widthCm: numeric('width_cm', { precision: 6, scale: 1 }),
  heightCm: numeric('height_cm', { precision: 6, scale: 1 }),
  weightKg: numeric('weight_kg', { precision: 6, scale: 2 }),
  pickupOn: date('pickup_on'),
  pickupSlot: text('pickup_slot'),
  pickupAddress: text('pickup_address'),
  deliverAddress: text('deliver_address'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [index('shipments_project_idx').on(t.projectId)]);


/* ────────────────────────────────────────────────────────────────────────────
 * Designer Home, part 1 (0104). Columns and keys; constraints in the migration.
 * ──────────────────────────────────────────────────────────────────────────*/

/** 0104. Private to the member who wrote it (enforced by the API). */
export const researchNotes = pgTable('research_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  body: text('body'),
  sources: text('sources').array().notNull().default(sql`'{}'`),
  tags: text('tags').array().notNull().default(sql`'{}'`),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [index('research_notes_author_idx').on(t.createdBy)]);

export const personalClients = pgTable('personal_clients', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  focus: text('focus'),
  city: text('city'),
  email: text('email'),
  phone: text('phone'),
  note: text('note'),
  performerId: uuid('performer_id').references(() => performers.id, { onDelete: 'set null' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
});

export const brands = pgTable('brands', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  city: text('city'),
  sinceYear: integer('since_year'),
  description: text('description'),
  categories: text('categories').array().notNull().default(sql`'{}'`),
  favourite: boolean('favourite').notNull().default(false),
  storageKey: text('storage_key'),
  sha256: text('sha256'),
  mediaType: text('media_type'),
  byteSize: integer('byte_size'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
});

export const brandProductions = pgTable('brand_productions', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  brandId: uuid('brand_id').notNull().references(() => brands.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
});

export const shopBookmarks = pgTable('shop_bookmarks', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  url: text('url').notNull(),
  description: text('description'),
  tags: text('tags').array().notNull().default(sql`'{}'`),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
});

export const savedArticles = pgTable('saved_articles', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  url: text('url').notNull(),
  publisher: text('publisher'),
  readMinutes: integer('read_minutes'),
  note: text('note'),
  tags: text('tags').array().notNull().default(sql`'{}'`),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
});


/* ────────────────────────────────────────────────────────────────────────────
 * Billing (0105): sales bills. Constraints in the migration.
 * ──────────────────────────────────────────────────────────────────────────*/

/** 0105. What a designer invoices a client: a house or a personal client, exactly one. */
export const salesBills = pgTable('sales_bills', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  productionHouseId: uuid('production_house_id').references(() => productionHouses.id, { onDelete: 'restrict' }),
  personalClientId: uuid('personal_client_id').references(() => personalClients.id, { onDelete: 'restrict' }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  issuedOn: date('issued_on').notNull(),
  dueOn: date('due_on'),
  paidOn: date('paid_on'),
  status: text('status').notNull().default('draft'),
  currency: text('currency').notNull(),
  note: text('note'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
});

export const salesBillLines = pgTable('sales_bill_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  salesBillId: uuid('sales_bill_id').notNull().references(() => salesBills.id, { onDelete: 'cascade' }),
  description: text('description').notNull(),
  quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
  rateMinor: bigint('rate_minor', { mode: 'number' }).notNull(),
  sort: integer('sort').notNull().default(0),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [index('sales_bill_lines_bill_idx').on(t.salesBillId)]);


/* ────────────────────────────────────────────────────────────────────────────
 * Tech packs (0106). Constraints in the migration.
 * ──────────────────────────────────────────────────────────────────────────*/

export const techPacks = pgTable('tech_packs', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  category: text('category'),
  quantity: integer('quantity').notNull().default(1),
  fabricSpec: text('fabric_spec'),
  targetOn: date('target_on'),
  notes: text('notes'),
  priority: text('priority').notNull().default('standard'),
  status: text('status').notNull().default('draft'),
  assignedTo: uuid('assigned_to').references(() => users.id, { onDelete: 'set null' }),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [index('tech_packs_project_idx').on(t.projectId, t.createdAt)]);

export const techPackItems = pgTable('tech_pack_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  techPackId: uuid('tech_pack_id').notNull().references(() => techPacks.id, { onDelete: 'cascade' }),
  moodboardImageId: uuid('moodboard_image_id').references(() => moodboardImages.id, { onDelete: 'cascade' }),
  libraryItemId: uuid('library_item_id').references(() => libraryItems.id, { onDelete: 'cascade' }),
  sort: integer('sort').notNull().default(0),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
});


/* ────────────────────────────────────────────────────────────────────────────
 * Character profiles and palettes (0107). Constraints in the migration.
 * ──────────────────────────────────────────────────────────────────────────*/

/* 0149 — the teacher's profile tabs: identity and costume questions, the gallery, hair and makeup looks. */
export const characterIdentity = pgTable('character_identity', {
  characterId: uuid('character_id').primaryKey().references(() => characters.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  fullName: text('full_name'), phone: text('phone'), whatsapp: text('whatsapp'), email: text('email'), agent: text('agent'),
  city: text('city'), emergencyContact: text('emergency_contact'), shippingAddress: text('shipping_address'),
  qSkin: text('q_skin'), qLayers: text('q_layers'), qAction: text('q_action'), qColours: text('q_colours'),
  qOwnPieces: text('q_own_pieces'), qHand: text('q_hand'),
  hairNatural: text('hair_natural'), skinShade: text('skin_shade'), productAllergies: text('product_allergies'), hairChanges: text('hair_changes'),
  updatedBy: uuid('updated_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  updatedAt,
});

export const characterGallery = pgTable('character_gallery', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  caption: text('caption'),
  storageKey: text('storage_key').notNull(),
  sha256: text('sha256').notNull(),
  mediaType: text('media_type').notNull(),
  byteSize: integer('byte_size').notNull(),
  position: integer('position').notNull().default(0),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [index('character_gallery_character_idx').on(t.characterId)]);

export const characterLooks = pgTable('character_looks', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  name: text('name'),
  galleryId: uuid('gallery_id').references(() => characterGallery.id, { onDelete: 'set null' }),
  scenesNote: text('scenes_note'), storyWhen: text('story_when'), wornWith: text('worn_with'),
  hairStyle: text('hair_style'), hairColour: text('hair_colour'), hairLength: text('hair_length'), wig: text('wig'), products: text('products'),
  makeupBase: text('makeup_base'), makeupEyes: text('makeup_eyes'), makeupLips: text('makeup_lips'), prosthetics: text('prosthetics'),
  makeupNotes: text('makeup_notes'), continuity: text('continuity'),
  position: integer('position').notNull().default(0),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [index('character_looks_character_idx').on(t.characterId)]);

export const characterProfiles = pgTable('character_profiles', {
  characterId: uuid('character_id').primaryKey().references(() => characters.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  ageText: text('age_text'),
  gender: text('gender'),
  roleNote: text('role_note'),
  bio: text('bio'),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
  photoStorageKey: text('photo_storage_key'),
  photoSha256: text('photo_sha256'),
  photoMediaType: text('photo_media_type'),
  photoByteSize: integer('photo_byte_size'),
  updatedBy: uuid('updated_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
});

export const characterPalettes = pgTable('character_palettes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  kind: text('kind').notNull().default('personal'),
  sceneKey: text('scene_key'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [index('character_palettes_character_idx').on(t.characterId)]);

export const paletteSwatches = pgTable('palette_swatches', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  paletteId: uuid('palette_id').notNull().references(() => characterPalettes.id, { onDelete: 'cascade' }),
  hex: text('hex').notNull(),
  sort: integer('sort').notNull().default(0),
});


/* ────────────────────────────────────────────────────────────────────────────
 * The Students workspace (0108). Constraints in the migration.
 * ──────────────────────────────────────────────────────────────────────────*/

export const assignments = pgTable('assignments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  instructions: text('instructions'),
  subject: text('subject'),
  marks: integer('marks'),
  dueOn: date('due_on'),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
});

export const assignmentSubmissions = pgTable('assignment_submissions', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  assignmentId: uuid('assignment_id').notNull().references(() => assignments.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('in_progress'),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  fileStorageKey: text('file_storage_key'),
  fileSha256: text('file_sha256'),
  fileMediaType: text('file_media_type'),
  fileByteSize: integer('file_byte_size'),
  fileName: text('file_name'),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  grade: text('grade'),
  feedback: text('feedback'),
  gradedBy: uuid('graded_by').references(() => users.id, { onDelete: 'restrict' }),
  gradedAt: timestamp('graded_at', { withTimezone: true }),
  createdAt,
  updatedAt,
});

/**
 * 0139 — an assignment's working draft (the students section as preview36
 * draws it): the lines as typed, and the LAST PARSE of them by the
 * deterministic screenplay parser, whole or absent. One per student.
 */
export const assignmentDrafts = pgTable('assignment_drafts', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  assignmentId: uuid('assignment_id').notNull().references(() => assignments.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  lines: jsonb('lines').notNull().default([]),
  scenes: jsonb('scenes'),
  parsedAt: timestamp('parsed_at', { withTimezone: true }),
  parserVersion: text('parser_version'),
  createdAt,
  updatedAt,
});

/** 0139 — a scene's overall costume plan, keyed by the scene's slug identity (`s:<slugFingerprint>:<slugOccurrence>`). */
export const assignmentScenePlans = pgTable('assignment_scene_plans', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  assignmentId: uuid('assignment_id').notNull().references(() => assignments.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sceneKey: text('scene_key').notNull(),
  plan: text('plan'),
  updatedAt,
});

/** 0139 — one character's plan in one scene: a speaking cue the parser found, or one the student `added`. */
export const assignmentCharacterPlans = pgTable('assignment_character_plans', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  assignmentId: uuid('assignment_id').notNull().references(() => assignments.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sceneKey: text('scene_key').notNull(),
  character: text('character').notNull(),
  added: boolean('added').notNull().default(false),
  changes: integer('changes').notNull().default(1),
  garments: text('garments'),
  idea: text('idea'),
  updatedAt,
});

export const communityGroups = pgTable('community_groups', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
});

export const groupMembers = pgTable('group_members', {
  groupId: uuid('group_id').notNull().references(() => communityGroups.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
});

export const communityPosts = pgTable('community_posts', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  groupId: uuid('group_id').references(() => communityGroups.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull().default('discussion'),
  body: text('body').notNull(),
  imageStorageKey: text('image_storage_key'),
  imageSha256: text('image_sha256'),
  imageMediaType: text('image_media_type'),
  imageByteSize: integer('image_byte_size'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
});

export const postComments = pgTable('post_comments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  postId: uuid('post_id').notNull().references(() => communityPosts.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
});

export const postReactions = pgTable('post_reactions', {
  postId: uuid('post_id').notNull().references(() => communityPosts.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  createdAt,
});

export const lawArticles = pgTable('law_articles', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  jurisdiction: text('jurisdiction').notNull(),
  topics: text('topics').array().notNull().default(sql`'{}'::text[]`),
  year: integer('year'),
  summary: text('summary'),
  sourceUrl: text('source_url').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
});

export const messageReads = pgTable('message_reads', {
  threadId: uuid('thread_id').notNull(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  lastReadAt: timestamp('last_read_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0108. A member's optional school and programme, per org. */
export const memberProfiles = pgTable('member_profiles', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  school: text('school'),
  programme: text('programme'),
  updatedAt,
});


/* ────────────────────────────────────────────────────────────────────────────
 * Creative talent and the Marketplace (0109). Constraints in the migration.
 * ──────────────────────────────────────────────────────────────────────────*/

export const talentProfiles = pgTable('talent_profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  role: text('role').notNull(),
  headline: text('headline'),
  skills: text('skills').array().notNull().default(sql`'{}'::text[]`),
  rateNote: text('rate_note'),
  city: text('city'),
  email: text('email'),
  phone: text('phone'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
});

export const talentJobs = pgTable('talent_jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  brief: text('brief'),
  role: text('role').notNull(),
  budgetNote: text('budget_note'),
  status: text('status').notNull().default('open'),
  talentId: uuid('talent_id').references(() => talentProfiles.id, { onDelete: 'set null' }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
});

export const marketListings = pgTable('market_listings', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description'),
  maker: text('maker'),
  material: text('material'),
  priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  sizes: text('sizes').array().notNull().default(sql`'{}'::text[]`),
  category: text('category').notNull(),
  badge: text('badge'),
  status: text('status').notNull().default('draft'),
  /** 0168 · sir's Marketplace: rent or sell, the city, and how many times somebody other than the seller opened it. */
  offer: text('offer').notNull().default('sell'),
  city: text('city'),
  views: integer('views').notNull().default(0),
  /** 0178 · sir's 7 December "List an item": the price to buy when it is rent AND sell (the price is then the day rate). */
  salePriceMinor: bigint('sale_price_minor', { mode: 'number' }),
  /** 0178 · the refundable deposit held on a rental; NULL is not said (a booking is refused until it is). */
  depositMinor: bigint('deposit_minor', { mode: 'number' }),
  /** like_new | good | worn_in */
  condition: text('condition'),
  era: text('era'),
  pieces: integer('pieces'),
  pastUse: text('past_use'),
  /** production_house | rental_house | private_seller */
  sellerKind: text('seller_kind'),
  shopName: text('shop_name'),
  instagram: text('instagram'),
  facebook: text('facebook'),
  youtube: text('youtube'),
  website: text('website'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
});

export const marketEnquiries = pgTable('market_enquiries', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  listingId: uuid('listing_id').notNull().references(() => marketListings.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  message: text('message').notNull(),
  contactName: text('contact_name').notNull(),
  contactEmail: text('contact_email').notNull(),
  status: text('status').notNull().default('new'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
});

export const marketSaves = pgTable('market_saves', {
  listingId: uuid('listing_id').notNull().references(() => marketListings.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  createdAt,
});


/** 0110. A sentence the team writes about a script's story — not a fact about the file. */
export const scriptLoglines = pgTable('script_loglines', {
  scriptId: uuid('script_id').primaryKey().references(() => scripts.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  logline: text('logline').notNull(),
  updatedBy: uuid('updated_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  updatedAt,
});


/* ────────────────────────────────────────────────────────────────────────────
 * The Tailor Network as preview25 draws it (0111–0113). Every send to a
 * workshop is one `tailor_requests` row with its items and its conversation.
 * Columns and keys; constraints live in the migrations and are audited by
 * constraints.test.ts.
 * ──────────────────────────────────────────────────────────────────────────*/

/** 0111. Everything a designer sends a workshop, and every job a workshop adds. */
export const tailorRequests = pgTable('tailor_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'restrict' }),
  kind: text('kind').notNull(),
  subject: text('subject').notNull(),
  note: text('note'),
  dueOn: date('due_on'),
  status: text('status').notNull(),
  quantity: integer('quantity'),
  budgetMinor: bigint('budget_minor', { mode: 'number' }),
  currency: text('currency'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'restrict' }),
  createdByVendor: boolean('created_by_vendor').notNull().default(false),
  createdAt,
  updatedAt,
}, (t) => [
  index('tailor_requests_vendor_idx').on(t.vendorId, t.status),
  index('tailor_requests_project_idx').on(t.projectId),
]);

/** 0111. What a request is about: a costume by change key, a character, or a row of the kind's table. */
export const tailorRequestItems = pgTable('tailor_request_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  requestId: uuid('request_id').notNull().references(() => tailorRequests.id, { onDelete: 'cascade' }),
  itemKind: text('item_kind').notNull(),
  refId: uuid('ref_id'),
  changeKey: text('change_key'),
  sceneKey: text('scene_key'),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
  caption: text('caption'),
  sortOrder: integer('sort_order').notNull(),
  createdAt,
}, (t) => [index('tailor_request_items_request_idx').on(t.requestId, t.sortOrder)]);

/** 0111. The conversation on a request: by a member or by the workshop, exactly one. */
export const tailorRequestMessages = pgTable('tailor_request_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  requestId: uuid('request_id').notNull().references(() => tailorRequests.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  authorUserId: uuid('author_user_id').references(() => users.id, { onDelete: 'restrict' }),
  authorVendorId: uuid('author_vendor_id').references(() => vendors.id, { onDelete: 'cascade' }),
  createdAt,
}, (t) => [index('tailor_request_messages_request_idx').on(t.requestId, t.createdAt)]);

/** 0111. A message's attachments: images and PDFs, by derived key. */
export const tailorRequestFiles = pgTable('tailor_request_files', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  messageId: uuid('message_id').notNull().references(() => tailorRequestMessages.id, { onDelete: 'cascade' }),
  storageKey: text('storage_key').notNull(),
  sha256: text('sha256').notNull(),
  mediaType: text('media_type').notNull(),
  byteSize: integer('byte_size').notNull(),
  fileName: text('file_name').notNull(),
  createdAt,
}, (t) => [index('tailor_request_files_message_idx').on(t.messageId)]);

/**
 * 0131. One character's measurements AS SENT to a workshop — when the request
 * was created, or when "Send the update" was pressed. Append-only: a trigger
 * refuses every UPDATE except the foreign key's own SET NULL when the
 * character is removed, and a correction is a new row naming the old one in
 * `supersedes_id`. `numbers` holds 0131's columns in centimetres, at capture.
 */
export const tailorRequestMeasurements = pgTable('tailor_request_measurements', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  requestId: uuid('request_id').notNull().references(() => tailorRequests.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
  characterName: text('character_name').notNull(),
  numbers: jsonb('numbers').notNull(),
  build: text('build'),
  measuredOn: date('measured_on'),
  measuredBy: text('measured_by'),
  supersedesId: uuid('supersedes_id').references((): AnyPgColumn => tailorRequestMeasurements.id),
  capturedBy: uuid('captured_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  capturedAt: timestamp('captured_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('tailor_request_measurements_request').on(t.requestId, t.capturedAt),
  index('tailor_request_measurements_org').on(t.orgId),
  check('trm_numbers_object', sql`${t.numbers} is not null and jsonb_typeof(${t.numbers}) = 'object'`),
  check('trm_build_valid', sql`${t.build} is null or ${t.build} in ('man','woman','child')`),
  check('trm_name_usable', sql`btrim(${t.characterName}) <> '' and length(${t.characterName}) <= 200`),
  check('trm_measured_by_usable',
    sql`${t.measuredBy} is null or (btrim(${t.measuredBy}) <> '' and length(${t.measuredBy}) <= 120)`),
]);

/** 0112. An org's own garment types; the nine built-in ones are a constant in code. */
export const garmentMeasureTypes = pgTable('garment_measure_types', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  points: text('points').array().notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
});

/** 0112. A measurement guide sent to a workshop: production, optional scene and shot. */
export const measurementGuides = pgTable('measurement_guides', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'restrict' }),
  sceneKey: text('scene_key'),
  shot: text('shot'),
  requestId: uuid('request_id').references(() => tailorRequests.id, { onDelete: 'set null' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [index('measurement_guides_vendor_idx').on(t.vendorId, t.projectId)]);

/** 0112. One value per character, garment type and point — as typed, with its source. */
export const measurementGuideValues = pgTable('measurement_guide_values', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  guideId: uuid('guide_id').notNull().references(() => measurementGuides.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  garmentType: text('garment_type').notNull(),
  point: text('point').notNull(),
  valueText: text('value_text').notNull(),
  source: text('source').notNull(),
});

/** 0112. One image per character per guide. */
export const measurementGuideImages = pgTable('measurement_guide_images', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  guideId: uuid('guide_id').notNull().references(() => measurementGuides.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  storageKey: text('storage_key').notNull(),
  sha256: text('sha256').notNull(),
  mediaType: text('media_type').notNull(),
  byteSize: integer('byte_size').notNull(),
  createdAt,
});

/** 0112. The org's "how we measure" chart; the newest upload is the one in use unless removed. */
export const measurementCharts = pgTable('measurement_charts', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  storageKey: text('storage_key').notNull(),
  sha256: text('sha256').notNull(),
  mediaType: text('media_type').notNull(),
  byteSize: integer('byte_size').notNull(),
  removedAt: timestamp('removed_at', { withTimezone: true }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
});

/** 0113. The budget a designer sets a workshop: scene, character, garments × budget per garment. */
export const tailorBudgetLines = pgTable('tailor_budget_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'restrict' }),
  sceneKey: text('scene_key').notNull(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  changeKey: text('change_key'),
  garments: integer('garments').notNull(),
  perGarmentMinor: bigint('per_garment_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  requestId: uuid('request_id').references(() => tailorRequests.id, { onDelete: 'set null' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [index('tailor_budget_lines_vendor_idx').on(t.vendorId, t.projectId)]);

/** 0114. Who a raw-material list was shared with: the workshop, admin (records), or chosen members. */
export const rawMaterialShares = pgTable('raw_material_shares', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'restrict' }),
  audience: text('audience').notNull(),
  memberIds: uuid('member_ids').array().notNull(),
  requestId: uuid('request_id').references(() => tailorRequests.id, { onDelete: 'cascade' }),
  messageId: uuid('message_id').references(() => messages.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [index('raw_material_shares_vendor_idx').on(t.vendorId, t.projectId, t.createdAt)]);

/* ── Update 3, Prompt 4b (D8 = A): the workshop's own desk ─────────────────── */

/**
 * 0115. A link a member issues so a workshop can open its own desk. Only the
 * SHA-256 of the secret is stored; a link is revoked, never deleted.
 */
export const vendorAccessLinks = pgTable('vendor_access_links', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  tokenSha256: text('token_sha256').notNull(),
  label: text('label').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  revokedBy: uuid('revoked_by').references(() => users.id, { onDelete: 'restrict' }),
}, (t) => [
  uniqueIndex('vendor_access_links_token_unique').on(t.tokenSha256),
  index('vendor_access_links_vendor_idx').on(t.vendorId),
]);

/*
 * 0116. The workshop's own rows. Each table's one policy requires the org AND
 * app.current_vendor(), so a member's transaction never reads them. Child rows
 * name their workshop and reference their parent by (id, vendor_id).
 */

export const vendorTeamMembers = pgTable('vendor_team_members', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  skill: text('skill'),
  phone: text('phone'),
  createdAt,
}, (t) => [
  unique('vendor_team_members_id_vendor_unique').on(t.id, t.vendorId),
  index('vendor_team_members_vendor_idx').on(t.vendorId),
]);

export const vendorContacts = pgTable('vendor_contacts', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  /** 'buy_from' or 'sell_to'. */
  relation: text('relation').notNull(),
  items: text('items'),
  phone: text('phone'),
  city: text('city'),
  createdAt,
}, (t) => [index('vendor_contacts_vendor_idx').on(t.vendorId)]);

export const vendorPrivateClients = pgTable('vendor_private_clients', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  kind: text('kind'),
  phone: text('phone'),
  city: text('city'),
  /** No default: the writer says how many. */
  orders: integer('orders').notNull(),
  valueMinor: bigint('value_minor', { mode: 'number' }),
  currency: text('currency'),
  createdAt,
}, (t) => [index('vendor_private_clients_vendor_idx').on(t.vendorId)]);

export const vendorLinkedCharacters = pgTable('vendor_linked_characters', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  createdAt,
}, (t) => [unique('vendor_linked_characters_once').on(t.vendorId, t.characterId)]);

export const vendorNotes = pgTable('vendor_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  title: text('title'),
  body: text('body'),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  /** A derived scene key, never a scene row id. */
  sceneKey: text('scene_key'),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
  /** A member of the SAME workshop's team: (assignee_id, vendor_id) references vendor_team_members. */
  assigneeId: uuid('assignee_id'),
  lockedAt: timestamp('locked_at', { withTimezone: true }),
  createdAt,
  updatedAt,
}, (t) => [
  foreignKey({ name: 'vendor_notes_assignee_same_workshop_fk', columns: [t.assigneeId, t.vendorId],
    foreignColumns: [vendorTeamMembers.id, vendorTeamMembers.vendorId] }),
  index('vendor_notes_vendor_idx').on(t.vendorId),
]);

export const vendorProposals = pgTable('vendor_proposals', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  clientName: text('client_name').notNull(),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  deliveryDays: integer('delivery_days').notNull(),
  terms: text('terms'),
  /** 'draft' or 'sent'; no default. */
  status: text('status').notNull(),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  requestId: uuid('request_id').references(() => tailorRequests.id, { onDelete: 'set null' }),
  createdAt,
  updatedAt,
}, (t) => [
  unique('vendor_proposals_id_vendor_unique').on(t.id, t.vendorId),
  index('vendor_proposals_vendor_idx').on(t.vendorId),
]);

export const vendorProposalLines = pgTable('vendor_proposal_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull(),
  proposalId: uuid('proposal_id').notNull(),
  style: text('style').notNull(),
  quantity: integer('quantity').notNull(),
  rateMinor: bigint('rate_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  sortOrder: integer('sort_order').notNull(),
}, (t) => [
  foreignKey({ name: 'vendor_proposal_lines_proposal_same_workshop_fk', columns: [t.proposalId, t.vendorId],
    foreignColumns: [vendorProposals.id, vendorProposals.vendorId] }).onDelete('cascade'),
  index('vendor_proposal_lines_proposal_idx').on(t.proposalId),
]);

export const vendorProposalRefs = pgTable('vendor_proposal_refs', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull(),
  proposalId: uuid('proposal_id').notNull(),
  /** One of the same workshop's gallery pieces; the API checks the library and the workshop. */
  libraryItemId: uuid('library_item_id').notNull().references(() => libraryItems.id, { onDelete: 'cascade' }),
}, (t) => [
  foreignKey({ name: 'vendor_proposal_refs_proposal_same_workshop_fk', columns: [t.proposalId, t.vendorId],
    foreignColumns: [vendorProposals.id, vendorProposals.vendorId] }).onDelete('cascade'),
  unique('vendor_proposal_refs_once').on(t.proposalId, t.libraryItemId),
]);

export const vendorCostSheets = pgTable('vendor_cost_sheets', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  requestId: uuid('request_id').notNull().references(() => tailorRequests.id, { onDelete: 'cascade' }),
  createdAt,
  updatedAt,
}, (t) => [
  unique('vendor_cost_sheets_one_per_request').on(t.requestId),
  unique('vendor_cost_sheets_id_vendor_unique').on(t.id, t.vendorId),
]);

/** The ten heads are preview25's COST_HEADS; the total is computed on read, never stored. */
export const vendorCostLines = pgTable('vendor_cost_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  vendorId: uuid('vendor_id').notNull(),
  sheetId: uuid('sheet_id').notNull(),
  label: text('label').notNull(),
  sub: text('sub'),
  changeKey: text('change_key'),
  budgetMinor: bigint('budget_minor', { mode: 'number' }),
  masterMinor: bigint('master_minor', { mode: 'number' }),
  stitchingMinor: bigint('stitching_minor', { mode: 'number' }),
  finishingMinor: bigint('finishing_minor', { mode: 'number' }),
  embroideryMinor: bigint('embroidery_minor', { mode: 'number' }),
  rawMaterialMinor: bigint('raw_material_minor', { mode: 'number' }),
  patternMinor: bigint('pattern_minor', { mode: 'number' }),
  packagingMinor: bigint('packaging_minor', { mode: 'number' }),
  wastageMinor: bigint('wastage_minor', { mode: 'number' }),
  transportMinor: bigint('transport_minor', { mode: 'number' }),
  otherMinor: bigint('other_minor', { mode: 'number' }),
  days: integer('days'),
  currency: text('currency').notNull(),
  sortOrder: integer('sort_order').notNull(),
}, (t) => [
  foreignKey({ name: 'vendor_cost_lines_sheet_same_workshop_fk', columns: [t.sheetId, t.vendorId],
    foreignColumns: [vendorCostSheets.id, vendorCostSheets.vendorId] }).onDelete('cascade'),
  index('vendor_cost_lines_sheet_idx').on(t.sheetId),
]);

/* ── Update 5 · Prompt 2a — files the team owns, and the audit log (0118) ── */

export const orgFiles = pgTable('org_files', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  storageKey: text('storage_key').notNull(),
  sha256: text('sha256').notNull(),
  byteSize: bigint('byte_size', { mode: 'number' }).notNull(),
  contentType: text('content_type').notNull(),
  originalName: text('original_name').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
});

export const auditEvents = pgTable('audit_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  actorUserId: uuid('actor_user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  action: text('action').notNull(),
  targetKind: text('target_kind').notNull(),
  targetId: text('target_id').notNull(),
  createdAt,
});

/* ── Update 5 · Prompt 2b — the mail outbox (0119) ── */

export const mailOutbox = pgTable('mail_outbox', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  toEmail: text('to_email').notNull(),
  replyTo: text('reply_to'),
  subject: text('subject').notNull(),
  textBody: text('text_body').notNull(),
  htmlBody: text('html_body'),
  attachments: jsonb('attachments').notNull().default(sql`'[]'::jsonb`),
  kind: text('kind').notNull(),
  status: text('status').notNull().default('queued'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
  lastError: text('last_error'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  sentAt: timestamp('sent_at', { withTimezone: true }),
});

/* ── Update 5 · Prompt 3 — a production's records (0120) ── */

export const projectDetails = pgTable('project_details', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  projectId: uuid('project_id').notNull(),
  season: text('season'),
  episodes: integer('episodes'),
  runtimeMinutes: integer('runtime_minutes'),
  language: text('language'),
  setting: text('setting'),
  releaseOn: date('release_on'),
  shootStart: date('shoot_start'),
  shootEnd: date('shoot_end'),
  logline: text('logline'),
  producer: text('producer'),
  bannerFileId: uuid('banner_file_id'),
  currency: text('currency').notNull().default('INR'),
  movieBudgetMinor: bigint('movie_budget_minor', { mode: 'number' }),
  designerFeeMinor: bigint('designer_fee_minor', { mode: 'number' }),
  designerFeeExclGst: boolean('designer_fee_excl_gst').notNull(),
  teamFeeMinor: bigint('team_fee_minor', { mode: 'number' }),
  teamFeeExclGst: boolean('team_fee_excl_gst').notNull(),
  gstPercent: numeric('gst_percent', { precision: 5, scale: 2 }),
  draft: text('draft'),
  /* 0148: the rest of the teacher's new-project brief. `plannedScenes` is an estimate, never a scene count. */
  genre: text('genre'),
  category: text('category'),
  contactEmail: text('contact_email'),
  contactPhone: text('contact_phone'),
  contactWhatsapp: text('contact_whatsapp'),
  costumeLead: text('costume_lead'),
  teamSize: integer('team_size'),
  castSize: integer('cast_size'),
  scriptCount: integer('script_count'),
  plannedScenes: integer('planned_scenes'),
  shootDays: integer('shoot_days'),
  locationCount: integer('location_count'),
  firstFittingOn: date('first_fitting_on'),
  remarks: text('remarks'),
  wardrobePercent: numeric('wardrobe_percent', { precision: 5, scale: 2 }),
  /** Five weights or none (project_details_mix_all_or_none). */
  mixRent: integer('mix_rent'),
  mixBuy: integer('mix_buy'),
  mixMtm: integer('mix_mtm'),
  mixInhouse: integer('mix_inhouse'),
  mixUpcycle: integer('mix_upcycle'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const projectTeamMembers = pgTable('project_team_members', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  projectId: uuid('project_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  name: text('name').notNull(),
  role: text('role'),
  department: text('department'),
  mobile: text('mobile'),
  email: text('email'),
  city: text('city'),
  fromOn: date('from_on'),
  toOn: date('to_on'),
  reportsTo: uuid('reports_to'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const teamMemberDocuments = pgTable('team_member_documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  memberId: uuid('member_id').notNull(),
  kind: text('kind').notNull(),
  fileId: uuid('file_id').notNull(),
  consentAt: timestamp('consent_at', { withTimezone: true }).notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const projectLocations = pgTable('project_locations', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  projectId: uuid('project_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  name: text('name').notNull(),
  address: text('address'),
  intExt: text('int_ext'),
  scenesNote: text('scenes_note'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const projectSongs = pgTable('project_songs', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  projectId: uuid('project_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  title: text('title').notNull(),
  sceneKey: text('scene_key'),
  singer: text('singer'),
  choreographer: text('choreographer'),
  looksNote: text('looks_note'),
  youtubeUrl: text('youtube_url'),
  audioFileId: uuid('audio_file_id'),
  audioName: text('audio_name'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const merchPlanItems = pgTable('merch_plan_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  projectId: uuid('project_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  imageFileId: uuid('image_file_id'),
  category: text('category'),
  forWhom: text('for_whom'),
  name: text('name'),
  colour: text('colour'),
  graphics: text('graphics'),
  embroidery: text('embroidery'),
  sizes: jsonb('sizes').notNull().default(sql`'{}'::jsonb`),
  unitBudgetMinor: bigint('unit_budget_minor', { mode: 'number' }),
  currency: text('currency').notNull().default('INR'),
  review: text('review').notNull().default('Pending'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const brandDeals = pgTable('brand_deals', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  projectId: uuid('project_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  brand: text('brand').notNull(),
  product: text('product'),
  characterId: uuid('character_id'),
  sceneKey: text('scene_key'),
  dialogue: text('dialogue'),
  dealType: text('deal_type'),
  valueMinor: bigint('value_minor', { mode: 'number' }),
  currency: text('currency').notNull().default('INR'),
  contactName: text('contact_name'),
  phone: text('phone'),
  email: text('email'),
  status: text('status').notNull().default('In talks'),
  imageFileId: uuid('image_file_id'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const projectTerms = pgTable('project_terms', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  projectId: uuid('project_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  word: text('word').notNull(),
  meaning: text('meaning'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0148: the star cast as the team plans it — never a parsed character. */
export const projectStarCast = pgTable('project_star_cast', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  projectId: uuid('project_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  actor: text('actor').notNull(),
  characterName: text('character_name').notNull(),
  billing: text('billing'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const proposals = pgTable('proposals', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  projectId: uuid('project_id').notNull(),
  intro: text('intro'),
  sectionsOff: text('sections_off').array().notNull().default(sql`'{}'::text[]`),
  status: text('status').notNull().default('draft'),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  sentToHouseId: uuid('sent_to_house_id'),
  sendMailId: uuid('send_mail_id'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  decidedBy: uuid('decided_by'),
  /** 0168 · the first time the house opened the production in its portal while the proposal waited for it (sir's "Viewed"). */
  viewedAt: timestamp('viewed_at', { withTimezone: true }),
  /** 0200 · how many times the house pressed "Print or save as PDF" on the sent proposal (sir's "downloaded"); the studio's own prints are not counted. */
  downloadCount: integer('download_count').notNull().default(0),
  lastDownloadedAt: timestamp('last_downloaded_at', { withTimezone: true }),
  /** 0182 · sir's 7 December Send proposal: the proposal's own title. */
  title: text('title'),
  /** 0182 · the starting structure it began from (one of his twelve templates). */
  templateKey: text('template_key'),
  /** 0182 · the edited document, one HTML string per page (allowlisted by the API); NULL while it prints from the records. */
  bodyPages: jsonb('body_pages'),
  /** 0182 · when the document was last saved; NULL exactly when there is none. */
  bodySavedAt: timestamp('body_saved_at', { withTimezone: true }),
  /** 0182 · None / DRAFT / CONFIDENTIAL / FOR REVIEW, on every page. */
  watermark: text('watermark'),
  /** 0182 · his "Before you sign" items the designer ticked. */
  signingChecks: text('signing_checks').array().notNull().default(sql`'{}'::text[]`),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const proposalTimelineSteps = pgTable('proposal_timeline_steps', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  proposalId: uuid('proposal_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  whenText: text('when_text'),
  what: text('what'),
  detail: text('detail'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const proposalRefs = pgTable('proposal_refs', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  proposalId: uuid('proposal_id').notNull(),
  moodboardImageId: uuid('moodboard_image_id').notNull(),
  position: integer('position').notNull().default(0),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const proposalVersions = pgTable('proposal_versions', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  proposalId: uuid('proposal_id').notNull(),
  snapshot: jsonb('snapshot').notNull(),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const plannedScenes = pgTable('planned_scenes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  projectId: uuid('project_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  numberLabel: text('number_label'),
  title: text('title').notNull(),
  characters: text('characters').array().notNull().default(sql`'{}'::text[]`),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0121 · Update 5, Prompt 4 — knowledge, library and inspiration (see the migration). */

export const kbFolders = pgTable('kb_folders', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  name: text('name').notNull(),
  category: text('category'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const kbArticles = pgTable('kb_articles', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  folderId: uuid('folder_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  title: text('title').notNull(),
  body: text('body'),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const glossaryTerms = pgTable('glossary_terms', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  term: text('term').notNull(),
  category: text('category'),
  definition: text('definition'),
  onSet: text('on_set'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const glossaryNotes = pgTable('glossary_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  termKey: text('term_key').notNull(),
  note: text('note').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const glossaryPictures = pgTable('glossary_pictures', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  termKey: text('term_key').notNull(),
  fileId: uuid('file_id').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const videoFolders = pgTable('video_folders', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  name: text('name').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const savedVideos = pgTable('saved_videos', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  folderId: uuid('folder_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  title: text('title').notNull(),
  videoUrl: text('video_url'),
  fileId: uuid('file_id'),
  fileName: text('file_name'),
  note: text('note'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const referencePictures = pgTable('reference_pictures', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  title: text('title').notNull(),
  note: text('note'),
  fileId: uuid('file_id').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const inspirationItems = pgTable('inspiration_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  url: text('url'),
  caption: text('caption'),
  category: text('category').notNull(),
  platform: text('platform').notNull(),
  fileId: uuid('file_id'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const userPreferences = pgTable('user_preferences', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  userId: uuid('user_id').notNull(),
  key: text('key').notNull(),
  value: jsonb('value').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0122 · Update 5, Prompt 5 — operations, houses, people, the cart, briefs and transcripts (see the migration). */

export const paperBills = pgTable('paper_bills', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  kind: text('kind').notNull(),
  party: text('party'),
  reference: text('reference'),
  billOn: date('bill_on'),
  amountMinor: bigint('amount_minor', { mode: 'number' }),
  currency: text('currency').notNull().default('INR'),
  category: text('category'),
  payMode: text('pay_mode'),
  paidBy: text('paid_by'),
  note: text('note'),
  projectId: uuid('project_id'),
  sceneKey: text('scene_key'),
  characterId: uuid('character_id'),
  fileId: uuid('file_id'),
  fileName: text('file_name'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const bankStatements = pgTable('bank_statements', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  bank: text('bank').notNull(),
  last4: text('last4'),
  fromOn: date('from_on'),
  toOn: date('to_on'),
  fileId: uuid('file_id'),
  fileName: text('file_name'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const merchDesignProduction = pgTable('merch_design_production', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  designId: uuid('design_id').notNull(),
  printType: text('print_type'),
  characterId: uuid('character_id'),
  sceneKey: text('scene_key'),
  sizes: jsonb('sizes').notNull().default(sql`'{}'::jsonb`),
  unitCostMinor: bigint('unit_cost_minor', { mode: 'number' }),
  currency: text('currency').notNull().default('INR'),
  leadTimeText: text('lead_time_text'),
  notes: text('notes'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const houseProfiles = pgTable('house_profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  houseId: uuid('house_id').notNull(),
  about: text('about'),
  contactName: text('contact_name'),
  contactRole: text('contact_role'),
  email: text('email'),
  phone: text('phone'),
  website: text('website'),
  formats: text('formats').array().notNull().default(sql`'{}'::text[]`),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const talentDocuments = pgTable('talent_documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  talentId: uuid('talent_id').notNull(),
  fileId: uuid('file_id').notNull(),
  fileName: text('file_name'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const talentNotes = pgTable('talent_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  talentId: uuid('talent_id').notNull(),
  body: text('body').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const talentCharges = pgTable('talent_charges', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  talentId: uuid('talent_id').notNull(),
  service: text('service').notNull(),
  unit: text('unit'),
  chargeText: text('charge_text'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const shopSaves = pgTable('shop_saves', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  userId: uuid('user_id').notNull(),
  itemId: uuid('item_id').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const shopCartItems = pgTable('shop_cart_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  userId: uuid('user_id').notNull(),
  itemId: uuid('item_id').notNull(),
  quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const imageBriefs = pgTable('image_briefs', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  referenceFileId: uuid('reference_file_id'),
  referenceName: text('reference_name'),
  prompt: text('prompt'),
  size: text('size').notNull().default('1024'),
  highestMarker: integer('highest_marker').notNull().default(0),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const imageBriefMarkers = pgTable('image_brief_markers', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  briefId: uuid('brief_id').notNull(),
  n: integer('n').notNull(),
  x: numeric('x', { precision: 5, scale: 2 }).notNull(),
  y: numeric('y', { precision: 5, scale: 2 }).notNull(),
  note: text('note'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const transcriptVideos = pgTable('transcript_videos', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  title: text('title').notNull(),
  videoUrl: text('video_url'),
  fileId: uuid('file_id'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const transcripts = pgTable('transcripts', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  videoId: uuid('video_id'),
  title: text('title').notNull(),
  folder: text('folder').notNull().default('Transcripts'),
  transcribedBy: text('transcribed_by').notNull().default('person'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const transcriptLines = pgTable('transcript_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id').notNull(),
  position: integer('position').notNull().default(0),
  transcriptId: uuid('transcript_id').notNull(),
  atText: text('at_text'),
  text: text('text').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0123 · Update 5, Prompt 6 — accounts for the eight roles (see the migration). */

export const userCredentials = pgTable('user_credentials', {
  userId: uuid('user_id').primaryKey(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  orgId: uuid('org_id').notNull(),
  secretHash: text('secret_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  userAgent: text('user_agent'),
});

export const emailTokens = pgTable('email_tokens', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  kind: text('kind').notNull(),
  tokenHash: text('token_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
});

export const userProfileAnswers = pgTable('user_profile_answers', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  persona: text('persona').notNull(),
  questionKey: text('question_key').notNull(),
  answer: jsonb('answer').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const invitations = pgTable('invitations', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  projectId: uuid('project_id'),
  email: text('email').notNull(),
  persona: text('persona').notNull(),
  projectRole: text('project_role').notNull(),
  characterId: uuid('character_id'),
  tokenHash: text('token_hash').notNull(),
  invitedBy: uuid('invited_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  acceptedBy: uuid('accepted_by'),
});

export const projectMembers = pgTable('project_members', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  projectId: uuid('project_id').notNull(),
  userId: uuid('user_id').notNull(),
  role: text('role').notNull(),
  characterId: uuid('character_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0124 · Update 5, Prompt 7 — messages and notifications (see the migration). */

export const discussionGroups = pgTable('discussion_groups', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  projectId: uuid('project_id').notNull(),
  clientId: text('client_id'),
  name: text('name').notNull(),
  kind: text('kind').notNull().default('custom'),
  /** 0177 — what the room is for, in a line (sir's 7 December "What is it for?"). */
  description: text('description'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const discussionMembers = pgTable('discussion_members', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  groupId: uuid('group_id').notNull(),
  userId: uuid('user_id'),
  email: text('email'),
  displayName: text('display_name').notNull(),
  kind: text('kind').notNull().default('team'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const discussionMessages = pgTable('discussion_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  groupId: uuid('group_id').notNull(),
  clientId: text('client_id'),
  authorId: uuid('author_id').notNull(),
  body: text('body'),
  fileId: uuid('file_id'),
  /** 0177 — a mood board shared in the chat: its id (NULL once the board is deleted) and its title when shared. */
  moodboardId: uuid('moodboard_id'),
  moodboardTitle: text('moodboard_title'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  editedAt: timestamp('edited_at', { withTimezone: true }),
});

export const discussionDecisions = pgTable('discussion_decisions', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  messageId: uuid('message_id').notNull(),
  state: text('state').notNull(),
  byUser: uuid('by_user').notNull(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
});

export const discussionComments = pgTable('discussion_comments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  messageId: uuid('message_id').notNull(),
  byUser: uuid('by_user').notNull(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  body: text('body').notNull(),
});

/**
 * 0140 — the newest message each account has seen in a group. A later message
 * by somebody else is unread; no row means nothing read yet. `read_at` has no
 * default: it is always the newest message the reader's screen showed.
 */
export const discussionReads = pgTable('discussion_reads', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  groupId: uuid('group_id').notNull(),
  userId: uuid('user_id').notNull(),
  readAt: timestamp('read_at', { withTimezone: true }).notNull(),
});

/**
 * 0177 — sir's 7 December room: a Queries tab beside the chat. A query is open
 * or answered (answered exactly when `answered_at` is set), may be marked
 * important, may carry a mood board, and has replies and likes. A person may
 * mute a room: they are not notified of its messages.
 */
export const discussionQueries = pgTable('discussion_queries', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  groupId: uuid('group_id').notNull(),
  title: text('title').notNull(),
  body: text('body'),
  state: text('state').notNull().default('open'),
  important: boolean('important').notNull().default(false),
  moodboardId: uuid('moodboard_id'),
  moodboardTitle: text('moodboard_title'),
  createdBy: uuid('created_by').notNull(),
  createdAt,
  answeredAt: timestamp('answered_at', { withTimezone: true }),
});

export const discussionQueryReplies = pgTable('discussion_query_replies', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  queryId: uuid('query_id').notNull(),
  body: text('body').notNull(),
  byUser: uuid('by_user').notNull(),
  createdAt,
});

export const discussionQueryLikes = pgTable('discussion_query_likes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  queryId: uuid('query_id').notNull(),
  userId: uuid('user_id').notNull(),
  createdAt,
});

export const discussionMutes = pgTable('discussion_mutes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  groupId: uuid('group_id').notNull(),
  userId: uuid('user_id').notNull(),
  createdAt,
});

/**
 * 0177 — the Global forum: open to every signed-in studio, by country. Posts
 * and replies are published tables (one SELECT policy, written only by
 * app.forum_post / app.forum_reply); a like is the liker's studio's own row,
 * counted by app.forum_like_counts().
 */
export const forumPosts = pgTable('forum_posts', {
  id: uuid('id').primaryKey().defaultRandom(),
  country: text('country').notNull(),
  posterOrgId: uuid('poster_org_id').notNull(),
  authorUserId: uuid('author_user_id').notNull(),
  authorName: text('author_name').notNull(),
  authorRole: text('author_role'),
  title: text('title').notNull(),
  body: text('body'),
  createdAt,
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
});

export const forumReplies = pgTable('forum_replies', {
  id: uuid('id').primaryKey().defaultRandom(),
  postId: uuid('post_id').notNull(),
  posterOrgId: uuid('poster_org_id').notNull(),
  authorUserId: uuid('author_user_id').notNull(),
  authorName: text('author_name').notNull(),
  body: text('body').notNull(),
  createdAt,
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
});

export const forumLikes = pgTable('forum_likes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  postId: uuid('post_id').notNull(),
  userId: uuid('user_id').notNull(),
  createdAt,
});

/*
 * 0141 — Made to Measure and reference boards as the teacher drew them (26
 * November 2026). See the migration: every measurement is in centimetres and
 * NULL when not taken; no column has a default, because the one writer of each
 * row writes every column.
 */
export const madeToMeasureProfiles = pgTable('made_to_measure_profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: uuid('client_id').notNull(),
  gender: text('gender'),
  role: text('role'),
  photoFileId: uuid('photo_file_id'),
  unit: text('unit').notNull(),
  garmentsTop: text('garments_top').array().notNull(),
  garmentsBottom: text('garments_bottom').array().notNull(),
  customTop: text('custom_top').array().notNull(),
  customBottom: text('custom_bottom').array().notNull(),
  topShoulderCm: numeric('top_shoulder_cm', { precision: 5, scale: 1 }),
  topChestCm: numeric('top_chest_cm', { precision: 5, scale: 1 }),
  topWaistCm: numeric('top_waist_cm', { precision: 5, scale: 1 }),
  topSleeveCm: numeric('top_sleeve_cm', { precision: 5, scale: 1 }),
  topNeckCm: numeric('top_neck_cm', { precision: 5, scale: 1 }),
  topLengthCm: numeric('top_length_cm', { precision: 5, scale: 1 }),
  bottomWaistCm: numeric('bottom_waist_cm', { precision: 5, scale: 1 }),
  bottomHipCm: numeric('bottom_hip_cm', { precision: 5, scale: 1 }),
  bottomInseamCm: numeric('bottom_inseam_cm', { precision: 5, scale: 1 }),
  bottomOutseamCm: numeric('bottom_outseam_cm', { precision: 5, scale: 1 }),
  bottomThighCm: numeric('bottom_thigh_cm', { precision: 5, scale: 1 }),
  bottomRiseCm: numeric('bottom_rise_cm', { precision: 5, scale: 1 }),
  measureOn: date('measure_on'),
  approveOn: date('approve_on'),
  fabricOn: date('fabric_on'),
  fit1On: date('fit1_on'),
  fit2On: date('fit2_on'),
  deliverOn: date('deliver_on'),
  budgetCapInr: numeric('budget_cap_inr', { precision: 12, scale: 2 }),
  advancePct: smallint('advance_pct').notNull(),
  fabricInr: numeric('fabric_inr', { precision: 12, scale: 2 }),
  labourInr: numeric('labour_inr', { precision: 12, scale: 2 }),
  trimsInr: numeric('trims_inr', { precision: 12, scale: 2 }),
  fittingsInr: numeric('fittings_inr', { precision: 12, scale: 2 }),
  otherInr: numeric('other_inr', { precision: 12, scale: 2 }),
  fit: text('fit'),
  fabric: text('fabric'),
  colour: text('colour'),
  scene: text('scene'),
  notes: text('notes'),
  createdBy: uuid('created_by').notNull(),
  createdAt,
  updatedAt,
});

/** 0141 — a client's reference images: each an org_files picture, once per client. */
export const madeToMeasureRefs = pgTable('made_to_measure_refs', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: uuid('client_id').notNull(),
  fileId: uuid('file_id').notNull(),
  caption: text('caption'),
  createdBy: uuid('created_by').notNull(),
  createdAt,
});

/** 0141 — a designer's own reference board, tagged in words to a project, movie and scene, and optionally a client. */
export const referenceBoards = pgTable('reference_boards', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  name: text('name').notNull(),
  projectLabel: text('project_label'),
  movie: text('movie'),
  scene: text('scene'),
  clientId: uuid('client_id'),
  createdBy: uuid('created_by').notNull(),
  createdAt,
  updatedAt,
  /** 0193 · the Pinterest board it was last imported from: its id, its name then, and when. All three or none. */
  pinterestBoardId: text('pinterest_board_id'),
  pinterestBoardName: text('pinterest_board_name'),
  pinterestImportedAt: timestamp('pinterest_imported_at', { withTimezone: true }),
}, (t) => [
  check('reference_boards_pinterest_whole', sql`(${t.pinterestBoardId} is null and ${t.pinterestBoardName} is null and ${t.pinterestImportedAt} is null)
    or (${t.pinterestBoardId} is not null and ${t.pinterestBoardName} is not null and ${t.pinterestImportedAt} is not null
      and ${t.pinterestBoardId} ~ '^[0-9]{1,25}$'
      and btrim(${t.pinterestBoardName}) <> '' and length(${t.pinterestBoardName}) <= 200)`),
]);

/** 0141 — an uploaded picture or a Pinterest pin on a reference board, with its points and adjusted look. */
export const referenceBoardItems = pgTable('reference_board_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  boardId: uuid('board_id').notNull(),
  kind: text('kind').notNull(),
  fileId: uuid('file_id'),
  pinUrl: text('pin_url'),
  pinConsentedAt: timestamp('pin_consented_at', { withTimezone: true }),
  caption: text('caption'),
  category: text('category').notNull(),
  projectLabel: text('project_label'),
  movie: text('movie'),
  scene: text('scene'),
  clientId: uuid('client_id'),
  points: jsonb('points').notNull(),
  brightness: smallint('brightness').notNull(),
  contrast: smallint('contrast').notNull(),
  saturation: smallint('saturation').notNull(),
  grayscale: boolean('grayscale').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt,
  updatedAt,
  /** 0178 · sir's 7 December board: a remark on the enlarged pin, and its place (1–4) in Plan your mood board. */
  remark: text('remark'),
  planSlot: smallint('plan_slot'),
  /** 0193 · the Pinterest pin it was imported as (one pin once per board), or the generated picture it was saved from. */
  pinterestPinId: text('pinterest_pin_id'),
  generationId: uuid('generation_id').references((): AnyPgColumn => imageGenerations.id, { onDelete: 'restrict' }),
}, (t) => [
  uniqueIndex('reference_board_items_pin_once').on(t.boardId, t.pinterestPinId).where(sql`${t.pinterestPinId} is not null`),
  uniqueIndex('reference_board_items_generation_once').on(t.boardId, t.generationId).where(sql`${t.generationId} is not null`),
  check('reference_board_items_pinterest_pin_whole', sql`${t.pinterestPinId} is null
    or (${t.pinterestPinId} ~ '^[0-9]{1,25}$' and ${t.kind} is not null and ${t.kind} = 'pin' and ${t.fileId} is not null
      and ${t.pinConsentedAt} is not null
      and ${t.pinUrl} is not null and ${t.pinUrl} = 'https://www.pinterest.com/pin/' || ${t.pinterestPinId} || '/')`),
  check('reference_board_items_generation_whole', sql`${t.generationId} is null
    or (${t.kind} is not null and ${t.kind} = 'image' and ${t.fileId} is not null and ${t.pinterestPinId} is null)`),
]);

/** 0193 — his plan sheet's seven typed fields, the mood board's name and its prompt as last saved; one per board. */
export const referenceBoardPlans = pgTable('reference_board_plans', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  boardId: uuid('board_id').notNull().references(() => referenceBoards.id, { onDelete: 'cascade' }),
  /** "character / scene" */
  madeFor: text('made_for'),
  model: text('model'),
  fabric: text('fabric'),
  lining: text('lining'),
  colour: text('colour'),
  features: text('features'),
  origin: text('origin'),
  name: text('name'),
  prompt: text('prompt'),
  updatedBy: uuid('updated_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  unique('reference_board_plans_one_per_board').on(t.boardId),
  check('reference_board_plans_fields_usable', sql`(${t.madeFor} is null or (btrim(${t.madeFor}) <> '' and length(${t.madeFor}) <= 200))
    and (${t.model} is null or (btrim(${t.model}) <> '' and length(${t.model}) <= 200))
    and (${t.fabric} is null or (btrim(${t.fabric}) <> '' and length(${t.fabric}) <= 200))
    and (${t.lining} is null or (btrim(${t.lining}) <> '' and length(${t.lining}) <= 200))
    and (${t.colour} is null or (btrim(${t.colour}) <> '' and length(${t.colour}) <= 200))
    and (${t.features} is null or (btrim(${t.features}) <> '' and length(${t.features}) <= 1000))
    and (${t.origin} is null or (btrim(${t.origin}) <> '' and length(${t.origin}) <= 200))`),
  check('reference_board_plans_name_usable', sql`${t.name} is null or (btrim(${t.name}) <> '' and length(${t.name}) <= 120)`),
  check('reference_board_plans_prompt_usable', sql`${t.prompt} is null or (btrim(${t.prompt}) <> '' and length(${t.prompt}) <= 8000)`),
]);

/** 0193 — a picture drawn from a board's plan: the `image_generations` receipt, linked to the board it was drawn for. */
export const referenceBoardGenerations = pgTable('reference_board_generations', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  boardId: uuid('board_id').notNull().references(() => referenceBoards.id, { onDelete: 'cascade' }),
  generationId: uuid('generation_id').notNull().references((): AnyPgColumn => imageGenerations.id, { onDelete: 'restrict' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [
  unique('reference_board_generations_one_board').on(t.generationId),
  index('reference_board_generations_board').on(t.boardId, t.createdAt, t.id),
]);

/*
 * 0142 — the Measurement Library as the teacher drew it (27 November 2026). A
 * size profile and measurement sets belong to exactly one character, actor or
 * client; the size chart and training video to the studio.
 */
export const sizeProfiles = pgTable('size_profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  characterId: uuid('character_id'),
  performerId: uuid('performer_id'),
  personalClientId: uuid('personal_client_id'),
  role: text('role'),
  gender: text('gender'),
  groups: text('groups').array().notNull(),
  phone: text('phone'),
  city: text('city'),
  groupNotes: jsonb('group_notes').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt,
  updatedAt,
});

export const measurementSets = pgTable('measurement_sets', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  characterId: uuid('character_id'),
  performerId: uuid('performer_id'),
  personalClientId: uuid('personal_client_id'),
  projectLabel: text('project_label').notNull(),
  movie: text('movie'),
  scene: text('scene'),
  measurements: jsonb('measurements').notNull(),
  groupNotes: jsonb('group_notes').notNull(),
  note: text('note'),
  measuredOn: date('measured_on'),
  createdBy: uuid('created_by').notNull(),
  createdAt,
  updatedAt,
});

export const sizeCharts = pgTable('size_charts', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  gender: text('gender').notNull(),
  rows: jsonb('rows').notNull(),
  updatedBy: uuid('updated_by').notNull(),
  updatedAt,
});

export const measurementLibrarySettings = pgTable('measurement_library_settings', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  trainingVideoId: text('training_video_id'),
  updatedBy: uuid('updated_by').notNull(),
  updatedAt,
});

export const notifications = pgTable('notifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  userId: uuid('user_id').notNull(),
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  body: text('body'),
  link: text('link'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  readAt: timestamp('read_at', { withTimezone: true }),
});

export const notificationPrefs = pgTable('notification_prefs', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  userId: uuid('user_id').notNull(),
  kind: text('kind').notNull(),
  email: boolean('email').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const talentMessages = pgTable('talent_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  talentId: uuid('talent_id').notNull(),
  clientId: text('client_id'),
  authorId: uuid('author_id').notNull(),
  body: text('body').notNull(),
  mailId: uuid('mail_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const callRequests = pgTable('call_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  userId: uuid('user_id').notNull(),
  topic: text('topic').notNull(),
  onDate: date('on_date').notNull(),
  atTime: text('at_time').notNull(),
  minutes: integer('minutes').notNull(),
  timeZone: text('time_zone').notNull(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  page: text('page'),
  mailId: uuid('mail_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** 0133. Marked handled in the platform console; both or neither. */
  handledAt: timestamp('handled_at', { withTimezone: true }),
  handledBy: uuid('handled_by'),
  /** 0152. The team's answer — confirmed or declined — with who and when; all three or none, and a decided call is handled. */
  decision: text('decision'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  decidedBy: uuid('decided_by'),
  /** 0168 · sir's statuses for a call booking (new … done, closed), and how the person wants updates. */
  status: text('status').notNull().default('new'),
  updatesVia: text('updates_via').notNull().default('Email'),
  /**
   * 0190 · a call booked on sir's Consult us pages: the half hours it holds (no two live bookings overlap,
   * call_requests_slot_free), how to call, a phone, who is asking and the query — all set together, or none
   * for a Support-panel request. Cancelled by the person who booked it: who and when, and it is then closed.
   */
  slotStart: timestamp('slot_start', { withTimezone: true }),
  slotEnd: timestamp('slot_end', { withTimezone: true }),
  mode: text('mode'),
  phone: text('phone'),
  house: text('house'),
  role: text('role'),
  query: text('query'),
  consultRequestId: uuid('consult_request_id'),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  cancelledBy: uuid('cancelled_by'),
});

export const careMessages = pgTable('care_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  userId: uuid('user_id').notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  contact: text('contact'),
  page: text('page'),
  mailId: uuid('mail_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** 0133. Marked handled in the platform console; both or neither. */
  handledAt: timestamp('handled_at', { withTimezone: true }),
  handledBy: uuid('handled_by'),
});

/* 0125 · Update 5, Prompt 8 — the portals and look reviews (see the migration). */

export const lookReviews = pgTable('look_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  costumeId: uuid('costume_id').notNull(),
  pictureFileId: uuid('picture_file_id'),
  highestMarker: integer('highest_marker').notNull().default(0),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const lookReviewRounds = pgTable('look_review_rounds', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  reviewId: uuid('review_id').notNull(),
  kind: text('kind').notNull(),
  byUser: uuid('by_user').notNull(),
  asRole: text('as_role').notNull(),
  toRoles: text('to_roles').array().notNull().default(sql`'{}'::text[]`),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const lookReviewMarkers = pgTable('look_review_markers', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  roundId: uuid('round_id').notNull(),
  reviewId: uuid('review_id').notNull(),
  n: integer('n').notNull(),
  x: numeric('x', { precision: 5, scale: 2 }).notNull(),
  y: numeric('y', { precision: 5, scale: 2 }).notNull(),
  note: text('note').notNull(),
});

/**
 * 0233 · THE BREAKDOWN AS A DOCUMENT, SENT TO THE DIRECTOR FOR APPROVAL.
 *
 * A version is frozen when it is sent: `document` is the breakdown as the
 * director reads it, scenes by derived key (p:/m:/a:) and never by row id, so a
 * re-parse cannot change or orphan it. The application role inserts versions and
 * decisions and can neither update nor delete them (REVOKE in the migration).
 */
export const breakdownApprovals = pgTable('breakdown_approvals', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** NULL once the script is deleted; the document is self-contained. */
  scriptId: uuid('script_id').references(() => scripts.id, { onDelete: 'set null' }),
  version: integer('version').notNull(),
  document: jsonb('document').notNull(),
  message: text('message'),
  sentBy: uuid('sent_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('breakdown_approvals_version_once').on(t.projectId, t.version),
  uniqueIndex('breakdown_approvals_id_project').on(t.id, t.projectId),
  index('breakdown_approvals_script').on(t.scriptId),
  check('breakdown_approvals_version_positive', sql`${t.version} > 0`),
  check('breakdown_approvals_message_usable', sql`${t.message} is null or (btrim(${t.message}) <> '' and length(${t.message}) <= 2000)`),
  check('breakdown_approvals_document_shape', sql`case
    when jsonb_typeof(${t.document}) = 'object' and jsonb_typeof(${t.document} -> 'scenes') = 'array'
    then jsonb_array_length(${t.document} -> 'scenes') > 0 and octet_length(${t.document}::text) <= 10485760
    else false end`),
  check('breakdown_approvals_scene_keys_derived', sql`not jsonb_path_exists(${t.document},
    '$.scenes[*] ? (!exists(@.key) || @.key.type() != "string" || !(@.key like_regex "^(p|m|a):."))')`),
  check('breakdown_approvals_no_row_ids', sql`not jsonb_path_exists(${t.document}, '$.scenes[*].id')`),
]);

export const breakdownApprovalRecipients = pgTable('breakdown_approval_recipients', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  approvalId: uuid('approval_id').notNull().references(() => breakdownApprovals.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  /** The only column the application may change, once. */
  firstOpenedAt: timestamp('first_opened_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('breakdown_approval_recipients_once').on(t.approvalId, t.userId),
  index('breakdown_approval_recipients_person').on(t.userId),
]);

/**
 * A director's link (0233): one version, for a director with no account here. Only the secret's SHA-256 is
 * stored; whoever holds the link reads that version and decides on it as the director named on it, until it expires.
 */
export const breakdownApprovalLinks = pgTable('breakdown_approval_links', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  approvalId: uuid('approval_id').notNull(),
  tokenSha256: text('token_sha256').notNull(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  /** With `revokedAt`, the only columns the application may change. */
  firstOpenedAt: timestamp('first_opened_at', { withTimezone: true }),
  /** When the costume team withdrew the link; it opens nothing after. */
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, (t) => [
  foreignKey({
    name: 'breakdown_approval_links_approval_fk',
    columns: [t.approvalId, t.projectId],
    foreignColumns: [breakdownApprovals.id, breakdownApprovals.projectId],
  }).onDelete('cascade'),
  uniqueIndex('breakdown_approval_links_token').on(t.tokenSha256),
  index('breakdown_approval_links_approval').on(t.approvalId),
  check('breakdown_approval_links_token_shape', sql`${t.tokenSha256} is not null and ${t.tokenSha256} ~ '^[0-9a-f]{64}$'`),
  check('breakdown_approval_links_name_usable', sql`${t.name} is not null and btrim(${t.name}) <> '' and length(${t.name}) <= 120`),
  check('breakdown_approval_links_email_shape', sql`${t.email} is not null and length(${t.email}) <= 320
    and ${t.email} ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'`),
  check('breakdown_approval_links_expiry_sane', sql`${t.expiresAt} is not null and ${t.createdAt} is not null
    and ${t.expiresAt} > ${t.createdAt} and ${t.expiresAt} <= ${t.createdAt} + interval '720 hours'`),
  check('breakdown_approval_links_revoked_after', sql`${t.revokedAt} is null or (${t.createdAt} is not null and ${t.revokedAt} >= ${t.createdAt})`),
]);

export const breakdownApprovalDecisions = pgTable('breakdown_approval_decisions', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  approvalId: uuid('approval_id').notNull(),
  kind: text('kind').notNull(),
  /** Who decided: a person signed in, or a director's link. Exactly one (`one_decider`). */
  byUser: uuid('by_user').references(() => users.id, { onDelete: 'restrict' }),
  byLink: uuid('by_link').references(() => breakdownApprovalLinks.id, { onDelete: 'cascade' }),
  asRole: text('as_role').notNull(),
  comment: text('comment'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({
    name: 'breakdown_approval_decisions_approval_fk',
    columns: [t.approvalId, t.projectId],
    foreignColumns: [breakdownApprovals.id, breakdownApprovals.projectId],
  }).onDelete('cascade'),
  index('breakdown_approval_decisions_approval').on(t.approvalId, t.createdAt, t.id),
  check('breakdown_approval_decisions_kind_valid', sql`${t.kind} in ('approved', 'changes')`),
  check('breakdown_approval_decisions_as_role_valid', sql`${t.asRole} in ('director', 'producer')`),
  check('breakdown_approval_decisions_comment_usable', sql`${t.comment} is null or (btrim(${t.comment}) <> '' and length(${t.comment}) <= 2000)`),
  check('breakdown_approval_decisions_changes_say_what', sql`${t.kind} <> 'changes' or ${t.comment} is not null`),
  check('breakdown_approval_decisions_one_decider', sql`num_nonnulls(${t.byUser}, ${t.byLink}) = 1`),
  check('breakdown_approval_decisions_link_is_director', sql`${t.byLink} is null or ${t.asRole} = 'director'`),
]);

export const castMeasurementSets = pgTable('cast_measurement_sets', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  userId: uuid('user_id').notNull(),
  kind: text('kind').notNull(),
  projectId: uuid('project_id'),
  name: text('name').notNull(),
  values: jsonb('values').notNull().default(sql`'{}'::jsonb`),
  sharedAt: timestamp('shared_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const castGalleryItems = pgTable('cast_gallery_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  userId: uuid('user_id').notNull(),
  fileId: uuid('file_id').notNull(),
  kind: text('kind').notNull(),
  movie: text('movie'),
  scene: text('scene'),
  role: text('role'),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const personalBoards = pgTable('personal_boards', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  userId: uuid('user_id').notNull(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const personalBoardImages = pgTable('personal_board_images', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  boardId: uuid('board_id').notNull(),
  fileId: uuid('file_id').notNull(),
  caption: text('caption'),
  positionKey: text('position_key').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0126 · Update 5, Prompt 9 — leads, published copies, cross-studio conversations, moderation (see the migration). */

export const leads = pgTable('leads', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  clientId: text('client_id'),
  title: text('title').notNull(),
  category: text('category').notNull(),
  budgetText: text('budget_text'),
  neededBy: date('needed_by'),
  place: text('place'),
  brief: text('brief'),
  needs: text('needs').array().notNull().default(sql`'{}'::text[]`),
  deliverables: text('deliverables').array().notNull().default(sql`'{}'::text[]`),
  contactName: text('contact_name'),
  contactRole: text('contact_role'),
  contactEmail: text('contact_email'),
  contactPhone: text('contact_phone'),
  status: text('status').notNull().default('open'),
  /** 0177 — a crew requirement (sir's 7 December Freelance gigs): the role it hires and how. */
  role: text('role'),
  engagement: text('engagement'),
  crew: integer('crew'),
  durationText: text('duration_text'),
  startText: text('start_text'),
  skills: text('skills').array().notNull().default(sql`'{}'::text[]`),
  /** Written with + or 00, digits only; the poster fills it for applicants. */
  whatsapp: text('whatsapp'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const leadPictures = pgTable('lead_pictures', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  leadId: uuid('lead_id').notNull(),
  fileId: uuid('file_id').notNull(),
  position: integer('position').notNull().default(0),
});

export const publicLeads = pgTable('public_leads', {
  id: uuid('id').primaryKey().defaultRandom(),
  leadId: uuid('lead_id').notNull(),
  posterOrgId: uuid('poster_org_id').notNull(),
  posterName: text('poster_name').notNull(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  budgetText: text('budget_text'),
  neededBy: date('needed_by'),
  place: text('place'),
  brief: text('brief'),
  needs: text('needs').array().notNull().default(sql`'{}'::text[]`),
  deliverables: text('deliverables').array().notNull().default(sql`'{}'::text[]`),
  status: text('status').notNull(),
  /** 0177 — a crew requirement (sir's 7 December Freelance gigs): the role it hires and how. */
  role: text('role'),
  engagement: text('engagement'),
  crew: integer('crew'),
  durationText: text('duration_text'),
  startText: text('start_text'),
  skills: text('skills').array().notNull().default(sql`'{}'::text[]`),
  /** Written with + or 00, digits only; the poster fills it for applicants. */
  whatsapp: text('whatsapp'),
  /** 0177 — the poster studio's kind (orgs.house_type) and up to two reference pictures, copied at publishing. */
  posterKind: text('poster_kind'),
  pictureKeys: text('picture_keys').array().notNull().default(sql`'{}'::text[]`),
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
});

/** 0177 — a crew requirement one person saved ("Saved to your dashboard"). */
export const gigSaves = pgTable('gig_saves', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  userId: uuid('user_id').notNull(),
  publicLeadId: uuid('public_lead_id').notNull(),
  createdAt,
});

export const leadApplications = pgTable('lead_applications', {
  id: uuid('id').primaryKey().defaultRandom(),
  publicLeadId: uuid('public_lead_id').notNull(),
  posterOrgId: uuid('poster_org_id').notNull(),
  applicantOrgId: uuid('applicant_org_id').notNull(),
  applicantUserId: uuid('applicant_user_id').notNull(),
  applicantName: text('applicant_name').notNull(),
  leadTitle: text('lead_title').notNull(),
  message: text('message').notNull(),
  portfolioUrl: text('portfolio_url'),
  status: text('status').notNull().default('new'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const publicProfiles = pgTable('public_profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  talentId: uuid('talent_id').notNull(),
  posterOrgId: uuid('poster_org_id').notNull(),
  posterName: text('poster_name').notNull(),
  name: text('name').notNull(),
  role: text('role').notNull(),
  headline: text('headline'),
  skills: text('skills').array().notNull().default(sql`'{}'::text[]`),
  rateNote: text('rate_note'),
  city: text('city'),
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
});

export const hireRequests = pgTable('hire_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  publicProfileId: uuid('public_profile_id'),
  posterOrgId: uuid('poster_org_id').notNull(),
  requesterOrgId: uuid('requester_org_id').notNull(),
  requesterUserId: uuid('requester_user_id').notNull(),
  requesterName: text('requester_name').notNull(),
  profileName: text('profile_name').notNull(),
  message: text('message').notNull(),
  mailId: uuid('mail_id'),
  status: text('status').notNull().default('new'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const publicListings = pgTable('public_listings', {
  id: uuid('id').primaryKey().defaultRandom(),
  listingId: uuid('listing_id').notNull(),
  posterOrgId: uuid('poster_org_id').notNull(),
  posterName: text('poster_name').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  maker: text('maker'),
  material: text('material'),
  priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  sizes: text('sizes').array().notNull().default(sql`'{}'::text[]`),
  category: text('category').notNull(),
  badge: text('badge'),
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
  /** 0168 · rent or sell and the city, copied when published; and the review (pending | approved | rejected) — only approved is public. */
  offer: text('offer').notNull().default('sell'),
  city: text('city'),
  review: text('review').notNull().default('approved'),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  reviewedBy: uuid('reviewed_by'),
  /** 0178 · the same words as the listing, copied by app.publish_listing. */
  salePriceMinor: bigint('sale_price_minor', { mode: 'number' }),
  depositMinor: bigint('deposit_minor', { mode: 'number' }),
  condition: text('condition'),
  era: text('era'),
  pieces: integer('pieces'),
  pastUse: text('past_use'),
  sellerKind: text('seller_kind'),
  shopName: text('shop_name'),
  instagram: text('instagram'),
  facebook: text('facebook'),
  youtube: text('youtube'),
  website: text('website'),
});

export const listingEnquiries = pgTable('listing_enquiries', {
  id: uuid('id').primaryKey().defaultRandom(),
  publicListingId: uuid('public_listing_id'),
  posterOrgId: uuid('poster_org_id').notNull(),
  enquirerOrgId: uuid('enquirer_org_id').notNull(),
  enquirerUserId: uuid('enquirer_user_id').notNull(),
  listingTitle: text('listing_title').notNull(),
  kind: text('kind').notNull(),
  message: text('message').notNull(),
  contactName: text('contact_name').notNull(),
  contactEmail: text('contact_email').notNull(),
  status: text('status').notNull().default('new'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const publicCatalogueItems = pgTable('public_catalogue_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  itemId: uuid('item_id').notNull(),
  posterOrgId: uuid('poster_org_id').notNull(),
  posterName: text('poster_name').notNull(),
  workshopName: text('workshop_name').notNull(),
  workshopCity: text('workshop_city'),
  name: text('name').notNull(),
  description: text('description'),
  priceMinor: bigint('price_minor', { mode: 'number' }),
  currency: text('currency'),
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
});

export const moderationReports = pgTable('moderation_reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  reporterOrgId: uuid('reporter_org_id').notNull(),
  reporterUserId: uuid('reporter_user_id').notNull(),
  targetKind: text('target_kind').notNull(),
  targetId: uuid('target_id').notNull(),
  reason: text('reason').notNull(),
  note: text('note'),
  status: text('status').notNull().default('open'),
  resolvedBy: uuid('resolved_by'),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0127 · Update 5, Prompt 10 — the AI features (see the migration). */

export const imageGenerations = pgTable('image_generations', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  /** NULL once the brief is removed: the picture and the count it made are kept. */
  briefId: uuid('brief_id'),
  fileId: uuid('file_id').notNull(),
  model: text('model').notNull(),
  size: text('size').notNull(),
  prompt: text('prompt').notNull(),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  /** NULL is UNKNOWN, never zero. Eight places, matching usage_events. */
  costUsd: numeric('cost_usd', { precision: 12, scale: 8 }),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** The month's cap; the month's spend is read from usage_events. */
export const orgAiBudgets = pgTable('org_ai_budgets', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  month: date('month').notNull(),
  textCapUsd: numeric('text_cap_usd', { precision: 10, scale: 2 }).notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const stockLicences = pgTable('stock_licences', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  fileId: uuid('file_id').notNull(),
  source: text('source').notNull(),
  sourceId: text('source_id').notNull(),
  pageUrl: text('page_url').notNull(),
  licenceName: text('licence_name').notNull(),
  licenceUrl: text('licence_url'),
  author: text('author'),
  authorUrl: text('author_url'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const transcriptionJobs = pgTable('transcription_jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  transcriptId: uuid('transcript_id').notNull(),
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  status: text('status').notNull().default('queued'),
  chunksTotal: integer('chunks_total'),
  chunksDone: integer('chunks_done').notNull().default(0),
  audioSeconds: numeric('audio_seconds', { precision: 10, scale: 2 }),
  linesWritten: integer('lines_written'),
  segmentsSkipped: integer('segments_skipped'),
  costUsd: numeric('cost_usd', { precision: 12, scale: 8 }),
  error: text('error'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  heartbeatAt: timestamp('heartbeat_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0128 · Update 5, Prompt 11 — plans, payments and limits (see the migration). */

/** Read by every signed-in member; written only through app.set_platform_setting. */
export const platformSettings = pgTable('platform_settings', {
  key: text('key').primaryKey(),
  /** NULL until the owner sets it (Appendix F). */
  value: jsonb('value'),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** One per organisation, made by 0128's trigger; orgs.plan mirrors `plan`. */
export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  plan: text('plan').notNull(),
  status: text('status').notNull(),
  trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
  currentPeriodStart: timestamp('current_period_start', { withTimezone: true }),
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
  cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
  /** A downgrade waiting for the period's end. */
  scheduledPlan: text('scheduled_plan'),
  razorpayCustomerId: text('razorpay_customer_id'),
  razorpaySubscriptionId: text('razorpay_subscription_id'),
  /** Enterprise only, and Enterprise always: storageGb, generations, scripts, productions. */
  customLimits: jsonb('custom_limits'),
  /** 0133. Read-only imposed by the platform team (its reason is in admin_audit); independent of the plan's own state. */
  readOnlyImposedAt: timestamp('read_only_imposed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  /** 0173. Gigabytes the platform team added on top of the plan (sir's CMS, Raise quota); the limit check counts them. */
  extraStorageGb: integer('extra_storage_gb'),
  /** 0192. monthly or yearly; NULL until the subscription is paid for. */
  billingCycle: text('billing_cycle'),
});

export const billingProfiles = pgTable('billing_profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  legalName: text('legal_name').notNull(),
  gstin: text('gstin'),
  addressLine1: text('address_line1').notNull(),
  addressLine2: text('address_line2'),
  city: text('city').notNull(),
  /** The GST state code: a GSTIN begins with it. */
  state: text('state').notNull(),
  pin: text('pin').notNull(),
  updatedBy: uuid('updated_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** The company's series, one counter per financial year; reached only through app.next_invoice_number. */
export const invoiceSequences = pgTable('invoice_sequences', {
  financialYear: text('financial_year').primaryKey(),
  lastNumber: integer('last_number').notNull(),
});

/** One per payment, with the parties and the place of supply copied on when issued. */
export const invoices = pgTable('invoices', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  number: text('number').notNull(),
  /** 0192: NULL on an invoice for an add-on or credits, which names its `item` instead. */
  plan: text('plan'),
  /** 0192: what a non-plan invoice was for. */
  item: text('item'),
  periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
  periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
  subtotalMinor: bigint('subtotal_minor', { mode: 'number' }).notNull(),
  cgstMinor: bigint('cgst_minor', { mode: 'number' }).notNull().default(0),
  sgstMinor: bigint('sgst_minor', { mode: 'number' }).notNull().default(0),
  igstMinor: bigint('igst_minor', { mode: 'number' }).notNull().default(0),
  totalMinor: bigint('total_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull().default('INR'),
  billToName: text('bill_to_name').notNull(),
  billToGstin: text('bill_to_gstin'),
  placeOfSupply: text('place_of_supply').notNull(),
  supplierName: text('supplier_name').notNull(),
  supplierGstin: text('supplier_gstin').notNull(),
  supplierState: text('supplier_state').notNull(),
  razorpayPaymentId: text('razorpay_payment_id'),
  pdfFileId: uuid('pdf_file_id'),
  issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Every Razorpay delivery, by event id; reached only through the billing functions. */
export const billingEvents = pgTable('billing_events', {
  eventId: text('event_id').primaryKey(),
  event: text('event').notNull(),
  /** Which organisation the delivery was for; NULL when it named no subscription of ours. */
  matchedOrgId: uuid('matched_org_id'),
  razorpaySubscriptionId: text('razorpay_subscription_id'),
  outcome: text('outcome').notNull().default('received'),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0192 · payments, complete (see the migration). */

/** The paid plans' names and prices; read by members, written only by app.admin_set_plan_catalogue. */
export const planCatalogue = pgTable('plan_catalogue', {
  /** plus, gold or platinum: the identity subscriptions and limits hold. The name is display text. */
  key: text('key').primaryKey(),
  name: text('name').notNull(),
  /** Before GST, in paise. */
  monthlyMinor: bigint('monthly_minor', { mode: 'number' }).notNull(),
  yearlyMinor: bigint('yearly_minor', { mode: 'number' }).notNull(),
  offered: boolean('offered').notNull(),
  badge: text('badge'),
  position: integer('position').notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** One Razorpay plan per plan, cycle and price with GST; reached only through the app.razorpay_plan_* functions. */
export const razorpayPlans = pgTable('razorpay_plans', {
  razorpayPlanId: text('razorpay_plan_id').primaryKey(),
  plan: text('plan').notNull(),
  cycle: text('cycle').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Add-ons (space) and credit packs; read by members, written only by app.admin_set_billing_extra. */
export const billingExtras = pgTable('billing_extras', {
  key: text('key').primaryKey(),
  kind: text('kind').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  /** Before GST, in paise: a month of an add-on, or the pack. */
  priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
  storageGb: integer('storage_gb'),
  credits: integer('credits'),
  badge: text('badge'),
  offered: boolean('offered').notNull(),
  position: integer('position').notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** A Razorpay order for credits, an add-on, a Shop order, a Marketplace purchase or a rental. Paid only by app.payment_order_paid. */
export const paymentOrders = pgTable('payment_orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  num: integer('num').notNull(),
  orgId: uuid('org_id').notNull(),
  userId: uuid('user_id'),
  purpose: text('purpose').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  subtotalMinor: bigint('subtotal_minor', { mode: 'number' }),
  currency: text('currency').notNull(),
  razorpayOrderId: text('razorpay_order_id').notNull(),
  status: text('status').notNull(),
  razorpayPaymentId: text('razorpay_payment_id'),
  paymentMethod: text('payment_method'),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  credits: integer('credits'),
  extraKey: text('extra_key'),
  cycle: text('cycle'),
  cmsOrderId: uuid('cms_order_id'),
  listingId: uuid('listing_id'),
  bookingId: uuid('booking_id'),
  reference: text('reference'),
  payeeOrgId: uuid('payee_org_id'),
  payeeName: text('payee_name'),
  payeeMinor: bigint('payee_minor', { mode: 'number' }),
  heldMinor: bigint('held_minor', { mode: 'number' }),
  commissionBps: integer('commission_bps'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** The credit wallet: append-only. The balance is the sum of `credits` and is stored nowhere. */
export const walletEntries = pgTable('wallet_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  kind: text('kind').notNull(),
  credits: integer('credits').notNull(),
  paymentOrderId: uuid('payment_order_id'),
  note: text('note'),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Space bought for a month or a year; the storage limit counts the ones running now. */
export const orgAddons = pgTable('org_addons', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  extraKey: text('extra_key').notNull(),
  /** One of the three is bought (org_addons_one_thing): space, designer seats or viewer seats. */
  storageGb: integer('storage_gb').notNull(),
  seats: integer('seats').notNull(),
  viewers: integer('viewers').notNull(),
  cycle: text('cycle').notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  paymentOrderId: uuid('payment_order_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Money paid out of a Marketplace or rental payment, recorded by an admin; reached only through functions. */
export const marketPayouts = pgTable('market_payouts', {
  id: uuid('id').primaryKey().defaultRandom(),
  paymentOrderId: uuid('payment_order_id').notNull(),
  kind: text('kind').notNull(),
  payeeOrgId: uuid('payee_org_id').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  method: text('method').notNull(),
  reference: text('reference'),
  paidOn: date('paid_on').notNull(),
  note: text('note'),
  recordedBy: uuid('recorded_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0129 · Update 5, Prompt 12 — customer care, help and training (see the migration). */

/**
 * The platform's training videos: no organisation. Members read published
 * ones through the policy; administrators read and write every one through
 * the app.*training_video* functions. The length is ffprobe's, never typed.
 */
export const trainingVideos = pgTable('training_videos', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** An org_files video of the organisation it was uploaded from (RESTRICT). */
  fileId: uuid('file_id').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  /** Seconds, as ffprobe reports them for the stored file. */
  durationSeconds: numeric('duration_seconds', { precision: 12, scale: 6 }).notNull(),
  /** `p` and six digits; rewritten by app.admin_order_training_videos. */
  positionKey: text('position_key').notNull(),
  published: boolean('published').notNull().default(false),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0130 · Update 5, Prompt 13a — where a piece of research is tagged (see the migration). */

export const researchTags = pgTable('research_tags', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  /** The saved knowledge-base article; its tags go with it. */
  articleId: uuid('article_id').notNull(),
  /** `menu` (a page of the app, by its nav key) or `project` (a production, by its id). */
  tagKind: text('tag_kind').notNull(),
  tagRef: text('tag_ref').notNull(),
  /** A production tag's foreign key; NULL on a page tag. Agrees with `tagRef` by CHECK. */
  projectId: uuid('project_id'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * WHAT CHANGED, AND WHO CHANGED IT (0132; Update 5, Prompt 15e).
 *
 * Append-only (a trigger refuses UPDATE and DELETE by name), written in the
 * same transaction as the change it describes. `entityIdentity` is a uuid or a
 * scene key, CHECKed to those two shapes; no foreign key, so a row outlives
 * its record and the feed shows "<Noun> removed". `summary` is written at the
 * time and is deliberately a copy. Cursor-paged by (created_at, id).
 */
export const activityEvents = pgTable('activity_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  /** The production it happened in; NULL for a studio-wide record. No foreign key: history outlives a production. */
  projectId: uuid('project_id'),
  actorUserId: uuid('actor_user_id').notNull(),
  /** created · updated · deleted · approved · sent · measured · uploaded · commented */
  verb: text('verb').notNull(),
  /** A kind from the registry (apps/api/src/entities.ts). */
  entityKind: text('entity_kind').notNull(),
  entityIdentity: text('entity_identity').notNull(),
  /** At most 200 characters, written at the time. */
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0133 · Update 5, Prompt 16 — the control room, the platform console, and health (see the migration). */

/** Every platform action, with its reason. Append-only; platform data, reached only through the app.admin_* functions. */
export const adminAudit = pgTable('admin_audit', {
  id: uuid('id').primaryKey().defaultRandom(),
  actorUserId: uuid('actor_user_id').notNull(),
  /** `org.plan.set`, `user.disable`, `lead.hide`, `setting.set`, `feature.set`, … */
  action: text('action').notNull(),
  targetKind: text('target_kind').notNull(),
  targetId: text('target_id').notNull(),
  /** At least three characters after trimming, or NULL where none was asked (0164: sir's panel asks none for most acts). */
  reason: text('reason'),
  before: jsonb('before'),
  after: jsonb('after'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** 0164. The request's address, set by the API for the CMS's writes. */
  ip: inet('ip'),
});

/** 0164 · an address invited to sir's admin team before it had an account; claimed on sign-up. Functions only. */
export const cmsAdminInvites = pgTable('cms_admin_invites', {
  email: text('email').primaryKey(),
  name: text('name'),
  role: text('role').notNull(),
  invitedBy: uuid('invited_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0165 · a person's Aadhaar or PAN card for sir's KYC check, one of each; functions only. */
export const userKycDocuments = pgTable('user_kyc_documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  kind: text('kind').notNull(),
  storageKey: text('storage_key').notNull(),
  sha256: text('sha256').notNull(),
  byteSize: bigint('byte_size', { mode: 'number' }).notNull(),
  contentType: text('content_type').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0165 · every sign-in, failed or not; the place is the person's own at that moment. Functions only. */
export const loginEvents = pgTable('login_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id'),
  ok: boolean('ok').notNull(),
  ip: inet('ip'),
  device: text('device').notNull(),
  country: text('country'),
  state: text('state'),
  city: text('city'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0165 · what people do: a page opened, a sign-in, a sign-out. Sir's Activity log and Usage analytics. Functions only. */
export const userEvents = pgTable('user_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  /** The studio the person was working in, for the record; not an org scope. */
  inOrg: uuid('in_org'),
  module: text('module').notNull(),
  action: text('action').notNull(),
  item: text('item'),
  path: text('path'),
  level: text('level').notNull().default('info'),
  ip: inet('ip'),
  device: text('device').notNull(),
  ms: integer('ms'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0166 · sir's message templates: his eight, each with its channels. Functions only. */
export const cmsMessageTemplates = pgTable('cms_message_templates', {
  id: uuid('id').primaryKey().defaultRandom(),
  key: text('key').notNull(),
  name: text('name').notNull(),
  event: text('event').notNull(),
  body: text('body').notNull(),
  whatsapp: boolean('whatsapp').notNull().default(true),
  email: boolean('email').notNull().default(true),
  sms: boolean('sms').notNull().default(false),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0168 · sir's Shop: brands and budding designers. Functions only. */
export const cmsBrands = pgTable('cms_brands', {
  id: uuid('id').primaryKey().defaultRandom(),
  num: integer('num').notNull().generatedAlwaysAsIdentity({ startWith: 1001 }),
  name: text('name').notNull(),
  city: text('city'),
  /** brand | budding_designer | made_to_measure */
  kind: text('kind').notNull(),
  /** verified | pending | suspended */
  status: text('status').notNull().default('pending'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  /** 0178 · sir's Shop menu: brand (its own storefront) | instagram (an Instagram seller, with its handle). */
  channel: text('channel').notNull().default('brand'),
  instagram: text('instagram'),
});

/** 0168 · sir's Shop: the products. On the site when live and the brand is verified. No rating: the product has no reviews. Functions only. */
export const cmsShopProducts = pgTable('cms_shop_products', {
  id: uuid('id').primaryKey().defaultRandom(),
  num: integer('num').notNull().generatedAlwaysAsIdentity({ startWith: 1001 }),
  brandId: uuid('brand_id').notNull(),
  name: text('name').notNull(),
  /** His seven, in his words. */
  category: text('category').notNull(),
  priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
  stock: integer('stock').notNull().default(0),
  sold: integer('sold').notNull().default(0),
  /** made_to_measure | ready_to_ship */
  fulfilment: text('fulfilment').notNull(),
  /** live | pending | hidden | rejected */
  status: text('status').notNull().default('pending'),
  description: text('description'),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0202 · a shop product's pictures, in order (0 is the cover), each a picture the CMS stored. Functions only. */
export const cmsShopProductImages = pgTable('cms_shop_product_images', {
  productId: uuid('product_id').notNull(),
  imageSha: text('image_sha').notNull(),
  position: smallint('position').notNull(),
  addedBy: uuid('added_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.productId, t.imageSha] }),
  uniqueIndex('cms_shop_product_images_place_once').on(t.productId, t.position),
]);

/**
 * 0235 · the assistant's pictures: up to four on a library note (assistant_items), each a CMS picture named by its
 * sha, in the admin's order, with an optional caption. (item, sha) is the identity; `position` only the order. Kept
 * beside the Shop's pictures, which it copies. Functions only; constraints and the reference-only trigger in the
 * migration.
 */
export const assistantItemImages = pgTable('assistant_item_images', {
  itemId: uuid('item_id').notNull(),
  imageSha: text('image_sha').notNull(),
  position: smallint('position').notNull(),
  caption: text('caption'),
  addedBy: uuid('added_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.itemId, t.imageSha] }),
  uniqueIndex('assistant_item_images_place_once').on(t.itemId, t.position),
]);

/**
 * 0206 · sir's Instagram brands: brands found on Instagram before they register, and where each stands
 * (Not contacted, Invited, Interested, Onboarded, Declined). Onboarded exactly when `brand_id` names the
 * Shop brand it became. Functions only; constraints in the migration.
 */
export const cmsInstagramBrands = pgTable('cms_instagram_brands', {
  id: uuid('id').primaryKey().defaultRandom(),
  num: integer('num').notNull().generatedAlwaysAsIdentity({ startWith: 101 }),
  handle: text('handle').notNull(),
  name: text('name').notNull(),
  followers: integer('followers').notNull().default(0),
  category: text('category').notNull(),
  city: text('city'),
  productsSeen: integer('products_seen').notNull().default(0),
  stage: text('stage').notNull().default('not_contacted'),
  brandId: uuid('brand_id').references(() => cmsBrands.id, { onDelete: 'restrict' }),
  lastContactAt: timestamp('last_contact_at', { withTimezone: true }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0168 · sir's Orders and payments. Placed on the site; stock and sold move when first paid or shipped. Functions only. */
export const cmsOrders = pgTable('cms_orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  num: integer('num').notNull().generatedAlwaysAsIdentity({ startWith: 2001 }),
  orgId: uuid('org_id').notNull(),
  userId: uuid('user_id'),
  customerName: text('customer_name').notNull(),
  /** shop | marketplace | merchandise | design_studio */
  source: text('source').notNull(),
  /** [{productId?, name, qty, priceMinor}], checked by app.cms_order_items_valid. */
  items: jsonb('items').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  /** upi | card | net_banking | cod */
  mode: text('mode').notNull(),
  /** pending | paid | shipped | delivered | refunded | failed */
  status: text('status').notNull().default('pending'),
  deliverTo: text('deliver_to').notNull(),
  phone: text('phone'),
  stockTaken: boolean('stock_taken').notNull().default(false),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  shippedAt: timestamp('shipped_at', { withTimezone: true }),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  refundedAt: timestamp('refunded_at', { withTimezone: true }),
  failedAt: timestamp('failed_at', { withTimezone: true }),
  updatedBy: uuid('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0207 · sir's 14 December tax invoice for an order: issued once, everything printed on it copied from that moment. Functions only. */
export const cmsOrderInvoices = pgTable('cms_order_invoices', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').notNull().references(() => cmsOrders.id, { onDelete: 'restrict' }),
  /** The company's GST series, CAI/2026-27/0001 (0128's app.next_invoice_number). */
  number: text('number').notNull(),
  gstPercent: integer('gst_percent').notNull(),
  placeOfSupply: text('place_of_supply').notNull(),
  supplierName: text('supplier_name').notNull(),
  supplierGstin: text('supplier_gstin').notNull(),
  supplierState: text('supplier_state').notNull(),
  supplierAddress: text('supplier_address').notNull(),
  billToName: text('bill_to_name').notNull(),
  billToEmail: text('bill_to_email'),
  billToAddress: text('bill_to_address').notNull(),
  paymentMode: text('payment_mode').notNull(),
  source: text('source').notNull(),
  /** [{name, qty, priceMinor, grossMinor, taxableMinor}] */
  lines: jsonb('lines').notNull(),
  taxableMinor: bigint('taxable_minor', { mode: 'number' }).notNull(),
  cgstMinor: bigint('cgst_minor', { mode: 'number' }).notNull(),
  sgstMinor: bigint('sgst_minor', { mode: 'number' }).notNull(),
  igstMinor: bigint('igst_minor', { mode: 'number' }).notNull(),
  totalMinor: bigint('total_minor', { mode: 'number' }).notNull(),
  issuedBy: uuid('issued_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0209 · sir's 14 December Team management. */

/** A section of the panel a team member can be given: his sidebar's items, in his order. Reached only through functions. */
export const cmsSections = pgTable('cms_sections', {
  key: text('key').primaryKey(),
  label: text('label').notNull(),
  grp: text('grp').notNull(),
  position: integer('position').notNull(),
});

/** The /v1/admin route roots a section's page calls; app.cms_route_gate lets a team member reach these and no others. */
export const cmsSectionRoutes = pgTable('cms_section_routes', {
  section: text('section').notNull().references(() => cmsSections.key, { onDelete: 'cascade' }),
  route: text('route').notNull(),
}, (t) => [primaryKey({ columns: [t.section, t.route] })]);

/** A team member's details, by email so an invited member has them before the account exists. Only the Aadhaar's last four digits are kept. */
export const cmsTeamProfiles = pgTable('cms_team_profiles', {
  email: text('email').primaryKey(),
  roleTitle: text('role_title').notNull(),
  mobile: text('mobile'),
  sections: text('sections').array().notNull(),
  kycStatus: text('kyc_status').notNull(),
  pan: text('pan'),
  aadhaarLast4: text('aadhaar_last4'),
  addressLine1: text('address_line1'),
  addressLine2: text('address_line2'),
  city: text('city'),
  state: text('state'),
  pin: text('pin'),
  stay: text('stay'),
  altPhone: text('alt_phone'),
  emergencyName: text('emergency_name'),
  emergencyPhone: text('emergency_phone'),
  workDays: text('work_days').array().notNull(),
  workFrom: time('work_from').notNull(),
  workTo: time('work_to').notNull(),
  workBreak: text('work_break'),
  workMode: text('work_mode').notNull(),
  workPlace: text('work_place'),
  salaryMinor: bigint('salary_minor', { mode: 'number' }).notNull(),
  payday: text('payday').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  updatedBy: uuid('updated_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0168 · sir's Leads: the company's sales pipeline, made by the events themselves (a consult request, a call, an order). Functions only. */
export const cmsLeads = pgTable('cms_leads', {
  id: uuid('id').primaryKey().defaultRandom(),
  num: integer('num').notNull().generatedAlwaysAsIdentity({ startWith: 3001 }),
  name: text('name').notNull(),
  organisation: text('organisation'),
  kind: text('kind').notNull(),
  source: text('source').notNull(),
  valueMinor: bigint('value_minor', { mode: 'number' }),
  budgetText: text('budget_text'),
  /** new | contacted | proposal | negotiation | won | lost */
  stage: text('stage').notNull().default('new'),
  ownerId: uuid('owner_id'),
  userId: uuid('user_id'),
  city: text('city'),
  phone: text('phone'),
  email: text('email'),
  nextFollowUp: date('next_follow_up'),
  /** consult_request | call_request | order */
  originKind: text('origin_kind').notNull(),
  originId: uuid('origin_id').notNull(),
  stageChangedAt: timestamp('stage_changed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0166 · every message sent from sir's panel, one row per channel per person. Functions only. */
export const cmsMessages = pgTable('cms_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  channel: text('channel').notNull(),
  template: text('template').notNull(),
  toUser: uuid('to_user'),
  toLabel: text('to_label').notNull(),
  toAddress: text('to_address'),
  subject: text('subject'),
  body: text('body').notNull(),
  status: text('status').notNull(),
  error: text('error'),
  mailId: uuid('mail_id'),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** 0215 · the marketing campaign this message belongs to, if any. */
  campaignId: uuid('campaign_id'),
});

/** 0215 · one row per email address marketing knows: its opt-in, its opt-out and its unsubscribe token. Functions only. */
export const marketingContacts = pgTable('marketing_contacts', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull(),
  userId: uuid('user_id'),
  name: text('name'),
  phone: text('phone'),
  city: text('city'),
  /** user | import */
  source: text('source').notNull(),
  subscribedAt: timestamp('subscribed_at', { withTimezone: true }),
  unsubscribedAt: timestamp('unsubscribed_at', { withTimezone: true }),
  token: text('token').notNull(),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
  lists: uuid('lists').array().notNull().default(sql`'{}'::uuid[]`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0215 · sir's imported CSV lists. Functions only. */
export const marketingLists = pgTable('marketing_lists', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  /** csv | pasted */
  source: text('source').notNull(),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0215 · sir's tags; a contact carries the names it is tagged with. Functions only. */
export const marketingTags = pgTable('marketing_tags', {
  name: text('name').primaryKey(),
  appliesTo: text('applies_to').notNull().default('contact'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0215 · sir's saved audiences: the filter, read again each time. Functions only. */
export const marketingAudiences = pgTable('marketing_audiences', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  kind: text('kind').notNull().default('filter'),
  spec: jsonb('spec').notNull(),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0215 · sir's Email templates: pasted HTML, or his Email designer's blocks and the HTML they make. Functions only. */
export const marketingTemplates = pgTable('marketing_templates', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  /** newsletter | promo | welcome */
  kind: text('kind').notNull(),
  html: text('html').notNull(),
  design: jsonb('design'),
  createdBy: uuid('created_by'),
  updatedBy: uuid('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0215 · every email and WhatsApp campaign; a welcome email can be switched on for its moment. Functions only. */
export const marketingCampaigns = pgTable('marketing_campaigns', {
  id: uuid('id').primaryKey().defaultRandom(),
  num: integer('num').notNull().generatedAlwaysAsIdentity({ startWith: 1001 }),
  /** email | whatsapp */
  channel: text('channel').notNull(),
  /** newsletter | promo | welcome | whatsapp */
  type: text('type').notNull(),
  /** joining | subscribing | paid | non, for a welcome email */
  welcomeFor: text('welcome_for'),
  name: text('name').notNull(),
  subject: text('subject'),
  preview: text('preview'),
  html: text('html'),
  design: jsonb('design'),
  templateId: uuid('template_id'),
  message: text('message'),
  pictureSha: text('picture_sha'),
  audience: jsonb('audience').notNull().default(sql`'{}'::jsonb`),
  /** draft | scheduled | sent | on | off */
  status: text('status').notNull().default('draft'),
  sendAt: timestamp('send_at', { withTimezone: true }),
  recipients: integer('recipients'),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0167 · every picture sir's content forms upload, kept under `cms/<sha256>`. Functions only. */
export const cmsImages = pgTable('cms_images', {
  sha256: text('sha256').primaryKey(),
  contentType: text('content_type').notNull(),
  byteSize: integer('byte_size').notNull(),
  purpose: text('purpose').notNull(),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0167 · sir's Design Studio library: designs the platform owns. Users see the Published ones. Functions only. */
export const cmsDesigns = pgTable('cms_designs', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** His reference, printed DS-<ref>. */
  ref: integer('ref').notNull().generatedAlwaysAsIdentity(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  priceRupees: integer('price_rupees').notNull().default(0),
  status: text('status').notNull().default('Draft'),
  imageSha: text('image_sha'),
  createdBy: uuid('created_by'),
  updatedBy: uuid('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  /** 0180 · what sir's "Design customizations and styling" shop card prints; each NULL until an admin says it. */
  description: text('description'),
  sizes: text('sizes').array(),
  /** 0180 · his five: Print, Embroidery, Text, Colours, Fabric. */
  customiseWith: text('customise_with').array(),
  fabrics: text('fabrics').array(),
  minPieces: integer('min_pieces'),
});

/** 0167 · sir's Movie Merchandise catalogue. `sold` is raised by orders only. Functions only. */
export const cmsMerchProducts = pgTable('cms_merch_products', {
  id: uuid('id').primaryKey().defaultRandom(),
  ref: integer('ref').notNull().generatedAlwaysAsIdentity(),
  name: text('name').notNull(),
  productType: text('product_type').notNull(),
  priceRupees: integer('price_rupees').notNull(),
  moq: integer('moq').notNull(),
  stock: integer('stock').notNull().default(0),
  sold: integer('sold').notNull().default(0),
  template: text('template').notNull(),
  status: text('status').notNull().default('Draft'),
  imageSha: text('image_sha'),
  createdBy: uuid('created_by'),
  updatedBy: uuid('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0167 · sir's Components: the platform's own, shown beside each studio's uploads. Functions only. */
export const cmsComponents = pgTable('cms_components', {
  id: uuid('id').primaryKey().defaultRandom(),
  ref: integer('ref').notNull().generatedAlwaysAsIdentity(),
  name: text('name').notNull(),
  groupName: text('group_name').notNull(),
  era: text('era').notNull(),
  region: text('region'),
  status: text('status').notNull().default('Draft'),
  imageSha: text('image_sha'),
  createdBy: uuid('created_by'),
  updatedBy: uuid('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0211 · sir's Catalog management "Cost price": the team's own figure for a Shop product, Merchandise or a design. Functions only, never public. */
export const cmsCatalogCosts = pgTable('cms_catalog_costs', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** shop | merch | ds, and the one column below it names. */
  place: text('place').notNull(),
  shopProductId: uuid('shop_product_id').references(() => cmsShopProducts.id, { onDelete: 'cascade' }),
  merchId: uuid('merch_id').references(() => cmsMerchProducts.id, { onDelete: 'cascade' }),
  designId: uuid('design_id').references(() => cmsDesigns.id, { onDelete: 'cascade' }),
  /** Rupees, in paise. */
  costPaise: bigint('cost_paise', { mode: 'number' }).notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('cms_catalog_costs_shop_product').on(t.shopProductId),
  uniqueIndex('cms_catalog_costs_merch').on(t.merchId),
  uniqueIndex('cms_catalog_costs_design').on(t.designId),
  check('cms_catalog_costs_place_valid', sql`${t.place} is not null and ${t.place} in ('shop', 'merch', 'ds')`),
  check('cms_catalog_costs_names_its_item', sql`${t.place} is not null and num_nonnulls(${t.shopProductId}, ${t.merchId}, ${t.designId}) = 1
    and (${t.place} <> 'shop' or ${t.shopProductId} is not null) and (${t.place} <> 'merch' or ${t.merchId} is not null)
    and (${t.place} <> 'ds' or ${t.designId} is not null)`),
  check('cms_catalog_costs_cost_range', sql`${t.costPaise} is not null and ${t.costPaise} >= 0 and ${t.costPaise} <= 1000000000`),
]);

/** 0212 · sir's Influencers group: a creator the team works with, and the campaign they applied to. Functions only; the CHECKs are 0212's. */
export const cmsInfluencers = pgTable('cms_influencers', {
  id: uuid('id').primaryKey().defaultRandom(),
  num: integer('num').notNull().generatedAlwaysAsIdentity({ startWith: 8001 }),
  name: text('name').notNull(),
  email: text('email').notNull(),
  phone: text('phone'),
  city: text('city'),
  country: text('country'),
  niche: text('niche'),
  payoutMethod: text('payout_method'),
  verified: boolean('verified').notNull().default(false),
  appCampaign: text('app_campaign'),
  appRatePaise: bigint('app_rate_paise', { mode: 'number' }),
  appStatus: text('app_status'),
  appAt: timestamp('app_at', { withTimezone: true }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0212 · an influencer's channels, as the team typed them. */
export const cmsInfluencerChannels = pgTable('cms_influencer_channels', {
  id: uuid('id').primaryKey().defaultRandom(),
  influencerId: uuid('influencer_id').notNull().references(() => cmsInfluencers.id, { onDelete: 'cascade' }),
  platform: text('platform').notNull(),
  handle: text('handle').notNull(),
  followers: integer('followers').notNull(),
  engagement: numeric('engagement', { precision: 4, scale: 1 }).notNull(),
}, (t) => [uniqueIndex('cms_influencer_channels_one_each').on(t.influencerId, t.platform)]);

/** 0212 · his influencer scripts. */
export const cmsInfluencerScripts = pgTable('cms_influencer_scripts', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  campaign: text('campaign'),
  format: text('format').notNull(),
  postBy: date('post_by'),
  body: text('body').notNull().default(''),
  images: jsonb('images').notNull().default(sql`'[]'::jsonb`),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0212 · one Send: the brief as it was offered. */
export const cmsInfluencerBriefs = pgTable('cms_influencer_briefs', {
  id: uuid('id').primaryKey().defaultRandom(),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  scriptIds: uuid('script_ids').array().notNull(),
  scripts: text('scripts').notNull(),
  payout: text('payout').notNull(),
  terms: text('terms').notNull(),
  couponCode: text('coupon_code'),
  whatsapp: boolean('whatsapp').notNull(),
  sample: text('sample').notNull(),
  sentBy: uuid('sent_by').references(() => users.id, { onDelete: 'set null' }),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0212 · who a brief went to. */
export const cmsInfluencerBriefRecipients = pgTable('cms_influencer_brief_recipients', {
  briefId: uuid('brief_id').notNull().references(() => cmsInfluencerBriefs.id, { onDelete: 'cascade' }),
  influencerId: uuid('influencer_id').notNull().references(() => cmsInfluencers.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
}, (t) => [primaryKey({ name: 'cms_influencer_brief_recipients_pk', columns: [t.briefId, t.influencerId] })]);

/** 0212 · his influencer coupons. */
export const cmsCoupons = pgTable('cms_coupons', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  kind: text('kind').notNull(),
  value: integer('value').notNull(),
  minOrder: integer('min_order').notNull().default(0),
  useLimit: integer('use_limit').notNull().default(0),
  scope: text('scope').notNull(),
  commissionPct: numeric('commission_pct', { precision: 4, scale: 1 }).notNull(),
  personal: boolean('personal').notNull().default(false),
  paused: boolean('paused').notNull().default(false),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('cms_coupons_code_key').on(t.code)]);

/** 0212 · who a coupon is given to, with the code they share. */
export const cmsCouponInfluencers = pgTable('cms_coupon_influencers', {
  couponId: uuid('coupon_id').notNull().references(() => cmsCoupons.id, { onDelete: 'cascade' }),
  influencerId: uuid('influencer_id').notNull().references(() => cmsInfluencers.id, { onDelete: 'cascade' }),
  code: text('code').notNull(),
}, (t) => [primaryKey({ name: 'cms_coupon_influencers_pk', columns: [t.couponId, t.influencerId] })]);

/** 0212 · an order that carried a coupon. Checkout does not take a coupon yet, so nothing writes one today. */
export const cmsCouponOrders = pgTable('cms_coupon_orders', {
  orderId: uuid('order_id').primaryKey().references(() => cmsOrders.id, { onDelete: 'cascade' }),
  couponId: uuid('coupon_id').notNull().references(() => cmsCoupons.id, { onDelete: 'restrict' }),
  influencerId: uuid('influencer_id').references(() => cmsInfluencers.id, { onDelete: 'set null' }),
  code: text('code').notNull(),
  discountMinor: bigint('discount_minor', { mode: 'number' }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0212 · his Mark paid: one row per commission payment. */
export const cmsInfluencerPayouts = pgTable('cms_influencer_payouts', {
  id: uuid('id').primaryKey().defaultRandom(),
  influencerId: uuid('influencer_id').notNull().references(() => cmsInfluencers.id, { onDelete: 'restrict' }),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  method: text('method'),
  paidBy: uuid('paid_by').references(() => users.id, { onDelete: 'set null' }),
  paidAt: timestamp('paid_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0169 · sir's pages: his six section types, Published or Draft, shown at /p/<slug>. Functions only. */
export const cmsPages = pgTable('cms_pages', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  /** The address without its slash. */
  slug: text('slug').notNull(),
  seo: text('seo'),
  status: text('status').notNull().default('draft'),
  blocks: jsonb('blocks').notNull().default(sql`'[]'::jsonb`),
  views: bigint('views', { mode: 'number' }).notNull().default(0),
  authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  /** 0217 · a site page ('page'), or one of sir's content pages: 'article', 'lookbook', 'guide'. */
  kind: text('kind').notNull().default('page'),
  /** 0217 · his Look and feel: accent, bg, font. Empty is the site's own look. */
  theme: jsonb('theme').notNull().default(sql`'{}'::jsonb`),
  /** 0217 · his Search description. */
  description: text('description'),
}, (t) => [uniqueIndex('cms_pages_slug').on(t.slug), index('cms_pages_kind').on(t.kind, t.updatedAt)]);

/**
 * 0169 · sir's Top menu, Utility links and Side menu, as the admin arranged them over the code's menus
 * (apps/web/lib/studio.ts). A row keeps the code key it stands for; NULL label is the code's own. Functions only.
 */
export const cmsMenuItems = pgTable('cms_menu_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  menu: text('menu').notNull(),
  parentId: uuid('parent_id').references((): AnyPgColumn => cmsMenuItems.id, { onDelete: 'cascade' }),
  codeKey: text('code_key'),
  label: text('label'),
  shown: boolean('shown').notNull().default(true),
  removed: boolean('removed').notNull().default(false),
  position: integer('position').notNull(),
  pageId: uuid('page_id').references(() => cmsPages.id, { onDelete: 'set null' }),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0167 · sir's Size Universe: the platform's standard charts. Column titles and sizes as validated arrays. Functions only. */
export const cmsSizeCharts = pgTable('cms_size_charts', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  unit: text('unit').notNull().default('cm'),
  note: text('note').notNull().default(''),
  headers: jsonb('headers').notNull(),
  sizes: jsonb('sizes').notNull(),
  createdBy: uuid('created_by'),
  updatedBy: uuid('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0169 · sir's Consult us banners. Functions only. */
export const cmsBanners = pgTable('cms_banners', {
  id: uuid('id').primaryKey().defaultRandom(),
  page: text('page').notNull().default('consult'),
  title: text('title').notNull(),
  text: text('text').notNull().default(''),
  tint: text('tint').notNull(),
  shown: boolean('shown').notNull().default(true),
  position: integer('position').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0167 · sir's Measurements library: every measurement users record, and how to take it. Functions only. */
export const cmsMeasurements = pgTable('cms_measurements', {
  id: uuid('id').primaryKey().defaultRandom(),
  ref: integer('ref').notNull().generatedAlwaysAsIdentity(),
  name: text('name').notNull(),
  bodyArea: text('body_area').notNull(),
  unit: text('unit').notNull().default('cm'),
  required: boolean('required').notNull().default(false),
  how: text('how').notNull().default(''),
  imageSha: text('image_sha'),
  status: text('status').notNull().default('Draft'),
  position: integer('position').notNull(),
  createdBy: uuid('created_by'),
  updatedBy: uuid('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0169 · sir's announcements, at the top of the Studio for every signed-in user. Functions only. */
export const cmsNotices = pgTable('cms_notices', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: text('kind').notNull().default('Info'),
  title: text('title').notNull(),
  text: text('text').notNull().default(''),
  shown: boolean('shown').notNull().default(true),
  showsFrom: date('shows_from'),
  showsUntil: date('shows_until'),
  position: integer('position').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0167 · a free design downloaded, a component saved: sir's Downloads and Saves are counts of these. Functions only. */
export const cmsContentEvents = pgTable('cms_content_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: text('kind').notNull(),
  designId: uuid('design_id'),
  componentId: uuid('component_id'),
  userId: uuid('user_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** 0167 · sir's card editor: how one item's card looks to users, for any of his seven kinds. Functions only. */
export const cmsCardStyles = pgTable('cms_card_styles', {
  kind: text('kind').notNull(),
  itemId: text('item_id').notNull(),
  style: jsonb('style').notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.kind, t.itemId] })]);

/** 0164 · sir's Roles and permissions: which of eight modules each role opens. Super admin is every module and not stored. */
export const cmsRolePermissions = pgTable('cms_role_permissions', {
  role: text('role').notNull(),
  module: text('module').notNull(),
  allowed: boolean('allowed').notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.role, t.module] })]);

/** One row per check per run, kept for 14 days. `state` says what `ok` cannot: not set up. */
export const healthChecks = pgTable('health_checks', {
  id: uuid('id').primaryKey().defaultRandom(),
  checkKey: text('check_key').notNull(),
  ok: boolean('ok').notNull(),
  state: text('state').notNull(),
  latencyMs: integer('latency_ms'),
  detail: text('detail'),
  checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
});

/** At most one open per check (a partial unique index). */
export const healthIncidents = pgTable('health_incidents', {
  id: uuid('id').primaryKey().defaultRandom(),
  checkKey: text('check_key').notNull(),
  openedAt: timestamp('opened_at', { withTimezone: true }).notNull(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  lastDetail: text('last_detail'),
  openedMailedAt: timestamp('opened_mailed_at', { withTimezone: true }),
  closedMailedAt: timestamp('closed_mailed_at', { withTimezone: true }),
});

/** Written by Prompt 19's nightly backup; read here. */
export const backupRuns = pgTable('backup_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  ok: boolean('ok'),
  byteSize: bigint('byte_size', { mode: 'number' }),
  storageKey: text('storage_key'),
  detail: text('detail'),
});

/** "Export everything": a zip of every table and file the studio owns, with a 24-hour link. */
export const orgExports = pgTable('org_exports', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  requestedBy: uuid('requested_by').notNull(),
  status: text('status').notNull().default('queued'),
  storageKey: text('storage_key'),
  byteSize: bigint('byte_size', { mode: 'number' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  error: text('error'),
  manifest: jsonb('manifest'),
  mailId: uuid('mail_id'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** One per studio; kept after the studio is gone (no foreign key to orgs). */
export const orgClosures = pgTable('org_closures', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  orgName: text('org_name').notNull(),
  requestedBy: uuid('requested_by').notNull(),
  reason: text('reason').notNull(),
  requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
  /** The request plus 14 days, exactly (CHECK). */
  scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  cancelledBy: uuid('cancelled_by'),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  removed: jsonb('removed'),
  completionMailId: uuid('completion_mail_id'),
  purgedAt: timestamp('purged_at', { withTimezone: true }),
});

/** An owner hands the studio to a member, who accepts from the mail. */
export const ownershipTransfers = pgTable('ownership_transfers', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  fromUserId: uuid('from_user_id').notNull(),
  toUserId: uuid('to_user_id').notNull(),
  tokenHash: text('token_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
});

/* ────────────────────────────────────────────────────────────────────────────
 * Billing's create forms (0134, preview36 completion): a cash expense, a
 * voucher for a payment with no bill, and every emailing of a sales bill.
 * Constraints in the migration.
 * ──────────────────────────────────────────────────────────────────────────*/

export const cashExpenses = pgTable('cash_expenses', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  spentOn: date('spent_on').notNull(),
  place: text('place'),
  vendorName: text('vendor_name').notNull(),
  purpose: text('purpose'),
  category: text('category').notNull(),
  quantity: numeric('quantity', { precision: 12, scale: 3 }),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  paidBy: text('paid_by').notNull(),
  description: text('description'),
  receiptFileId: uuid('receipt_file_id').references(() => orgFiles.id, { onDelete: 'restrict' }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  sceneKey: text('scene_key'),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
  /* 0176 · sir's 7 December Add Expense: the time, who from the directory, the GSTIN, his additional details,
     the rate of GST the person chose, and the voucher made from it. */
  spentAt: time('spent_at'),
  productionHouseId: uuid('production_house_id').references(() => productionHouses.id, { onDelete: 'set null' }),
  personalClientId: uuid('personal_client_id').references(() => personalClients.id, { onDelete: 'set null' }),
  vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
  gstin: text('gstin'),
  department: text('department'),
  expenseType: text('expense_type'),
  gstRate: numeric('gst_rate', { precision: 5, scale: 2 }),
  voucherId: uuid('voucher_id'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
});

export const cashVouchers = pgTable('cash_vouchers', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  paidOn: date('paid_on').notNull(),
  paidTo: text('paid_to').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  payMode: text('pay_mode').notNull(),
  purpose: text('purpose').notNull(),
  approvedBy: text('approved_by'),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  sceneKey: text('scene_key'),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
});

export const salesBillSends = pgTable('sales_bill_sends', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  salesBillId: uuid('sales_bill_id').notNull().references(() => salesBills.id, { onDelete: 'cascade' }),
  mailId: uuid('mail_id').notNull().references(() => mailOutbox.id, { onDelete: 'restrict' }),
  toEmail: text('to_email').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [index('sales_bill_sends_by_bill').on(t.salesBillId)]);

/* ────────────────────────────────────────────────────────────────────────────
 * Preview36 completion, Design Studio (0135).
 * ──────────────────────────────────────────────────────────────────────────*/

/**
 * Made to measure: the order a designer arranged one person's pinned
 * references in — their ids, in order, never positions. Exactly one person
 * (`m2m_pin_orders_one_person`); one row each (the three partial unique
 * indexes). A character's pins are its moodboard images; an actor's or a
 * client's are their `m2m` library items. See the migration's header.
 */
export const m2mPinOrders = pgTable('m2m_pin_orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'cascade' }),
  performerId: uuid('performer_id').references(() => performers.id, { onDelete: 'cascade' }),
  personalClientId: uuid('personal_client_id').references(() => personalClients.id, { onDelete: 'cascade' }),
  pinIds: uuid('pin_ids').array().notNull(),
  updatedBy: uuid('updated_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  updatedAt,
});

/* ────────────────────────────────────────────────────────────────────────────
 * Preview36 completion, Courier Partners' Shiprocket connection (0138).
 * ──────────────────────────────────────────────────────────────────────────*/

/**
 * One studio's own Shiprocket account, by its API user. The email and
 * password are AES-256-GCM encrypted with SHIPROCKET_CREDENTIALS_KEY
 * (`v1:<nonce>:<ciphertext>:<tag>`), as is the ten-day token Shiprocket
 * issues; the tracking-update token is kept only as an HMAC under the same
 * key. See the migration's header.
 */
export const shiprocketConnections = pgTable('shiprocket_connections', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  loginSecretEnc: text('login_secret_enc').notNull(),
  sessionTokenEnc: text('session_token_enc'),
  sessionExpiresAt: timestamp('session_expires_at', { withTimezone: true }),
  updatesTokenHmac: text('updates_token_hmac'),
  status: text('status').notNull().default('active'),
  connectedBy: uuid('connected_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  connectedAt: timestamp('connected_at', { withTimezone: true }).notNull().defaultNow(),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  createdAt,
  updatedAt,
}, (t) => [
  unique('shiprocket_connections_org_once').on(t.orgId),
  check('shiprocket_connections_secret_encrypted',
    sql`${t.loginSecretEnc} is not null and ${t.loginSecretEnc} ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$'`),
  check('shiprocket_connections_session_whole', sql`(${t.sessionTokenEnc} is null and ${t.sessionExpiresAt} is null)
    or (${t.sessionTokenEnc} is not null and ${t.sessionExpiresAt} is not null
        and ${t.sessionTokenEnc} ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$')`),
  check('shiprocket_connections_updates_hmac_shape', sql`${t.updatesTokenHmac} is null or ${t.updatesTokenHmac} ~ '^[0-9a-f]{64}$'`),
  check('shiprocket_connections_status_valid', sql`${t.status} is not null and ${t.status} in ('active', 'needs_reconnect')`),
]);

/**
 * One shipment booked through the studio's Shiprocket account: Shiprocket's
 * order and shipment ids, the AWB and the courier it assigned, the pickup,
 * the manifest and label addresses, the latest tracking, and the last
 * refusal in words with the step it stopped at. One per shipment; matched by
 * AWB within the studio for tracking updates.
 */
export const shiprocketBookings = pgTable('shiprocket_bookings', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  shipmentId: uuid('shipment_id').notNull().references(() => shipments.id, { onDelete: 'cascade' }),
  srOrderId: bigint('sr_order_id', { mode: 'number' }),
  srShipmentId: bigint('sr_shipment_id', { mode: 'number' }),
  awbCode: text('awb_code'),
  courierName: text('courier_name'),
  pickupScheduledFor: text('pickup_scheduled_for'),
  pickupReference: text('pickup_reference'),
  manifestUrl: text('manifest_url'),
  labelUrl: text('label_url'),
  statusCode: integer('status_code'),
  statusLabel: text('status_label'),
  etd: text('etd'),
  activities: jsonb('activities'),
  trackedAt: timestamp('tracked_at', { withTimezone: true }),
  lastError: text('last_error'),
  lastErrorStep: text('last_error_step'),
  lastErrorAt: timestamp('last_error_at', { withTimezone: true }),
  bookedBy: uuid('booked_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  unique('shiprocket_bookings_shipment_once').on(t.shipmentId),
  unique('shiprocket_bookings_awb_once').on(t.orgId, t.awbCode),
  index('shiprocket_bookings_org_idx').on(t.orgId),
  check('shiprocket_bookings_ids_whole', sql`(${t.srOrderId} is null and ${t.srShipmentId} is null)
    or (${t.srOrderId} is not null and ${t.srShipmentId} is not null and ${t.srOrderId} > 0 and ${t.srShipmentId} > 0)`),
  check('shiprocket_bookings_awb_after_order',
    sql`${t.awbCode} is null or (${t.srShipmentId} is not null and ${t.awbCode} ~ '^[A-Za-z0-9-]{4,40}$')`),
  check('shiprocket_bookings_courier_usable',
    sql`${t.courierName} is null or (${t.awbCode} is not null and btrim(${t.courierName}) <> '' and length(${t.courierName}) <= 120)`),
  check('shiprocket_bookings_pickup_usable', sql`${t.pickupScheduledFor} is null
    or (${t.awbCode} is not null and btrim(${t.pickupScheduledFor}) <> '' and length(${t.pickupScheduledFor}) <= 40)`),
  check('shiprocket_bookings_pickup_reference_usable', sql`${t.pickupReference} is null
    or (${t.awbCode} is not null and btrim(${t.pickupReference}) <> '' and length(${t.pickupReference}) <= 200)`),
  check('shiprocket_bookings_manifest_url_shape', sql`${t.manifestUrl} is null
    or (${t.awbCode} is not null and ${t.manifestUrl} ~ '^https?://[^[:space:]]+$' and length(${t.manifestUrl}) <= 1000)`),
  check('shiprocket_bookings_label_url_shape', sql`${t.labelUrl} is null
    or (${t.awbCode} is not null and ${t.labelUrl} ~ '^https?://[^[:space:]]+$' and length(${t.labelUrl}) <= 1000)`),
  check('shiprocket_bookings_status_code_range',
    sql`${t.statusCode} is null or (${t.awbCode} is not null and ${t.statusCode} between 0 and 999)`),
  check('shiprocket_bookings_status_label_usable',
    sql`${t.statusLabel} is null or (${t.awbCode} is not null and btrim(${t.statusLabel}) <> '' and length(${t.statusLabel}) <= 120)`),
  check('shiprocket_bookings_etd_usable',
    sql`${t.etd} is null or (${t.awbCode} is not null and btrim(${t.etd}) <> '' and length(${t.etd}) <= 40)`),
  check('shiprocket_bookings_activities_array',
    sql`${t.activities} is null or (${t.awbCode} is not null and jsonb_typeof(${t.activities}) = 'array')`),
  check('shiprocket_bookings_tracked_after_awb', sql`${t.trackedAt} is null or ${t.awbCode} is not null`),
  check('shiprocket_bookings_error_whole', sql`(${t.lastError} is null and ${t.lastErrorStep} is null and ${t.lastErrorAt} is null)
    or (${t.lastError} is not null and ${t.lastErrorStep} is not null and ${t.lastErrorAt} is not null
        and btrim(${t.lastError}) <> '' and length(${t.lastError}) <= 500
        and ${t.lastErrorStep} in ('book', 'pickup', 'label', 'track'))`),
]);

/* ── 0143 · the Community: freelancers' own portfolios, their published copies, saves, requests, reviews ── */

const portfolioBody = {
  name: text('name').notNull(),
  role: text('role').notNull(),
  category: text('category').notNull(),
  city: text('city'),
  caption: text('caption'),
  bio: text('bio'),
  years: integer('years'),
  rateText: text('rate_text'),
  ratePer: text('rate_per'),
  instagram: text('instagram'),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
  tools: text('tools').array().notNull().default(sql`'{}'::text[]`),
  skills: jsonb('skills').notNull().default(sql`'[]'::jsonb`),
  jobs: jsonb('jobs').notNull().default(sql`'[]'::jsonb`),
  education: jsonb('education').notNull().default(sql`'[]'::jsonb`),
  awards: jsonb('awards').notNull().default(sql`'[]'::jsonb`),
  testimonials: jsonb('testimonials').notNull().default(sql`'[]'::jsonb`),
  services: jsonb('services').notNull().default(sql`'[]'::jsonb`),
  replyTime: text('reply_time'),
  nextFree: date('next_free'),
  languages: text('languages'),
  showreelId: text('showreel_id'),
  behindId: text('behind_id'),
};

export const freelancerPortfolios = pgTable('freelancer_portfolios', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  userId: uuid('user_id').notNull(),
  ...portfolioBody,
  available: boolean('available').notNull().default(true),
  phone: text('phone'),
  email: text('email'),
  showContact: boolean('show_contact').notNull().default(false),
  portraitFileId: uuid('portrait_file_id'),
  isSample: boolean('is_sample').notNull().default(false),
  updatedBy: uuid('updated_by').notNull(),
  createdAt,
  updatedAt,
  /** 0170 · an admin's verification (sir's Verify), apart from the email check the Community shows. */
  adminVerifiedAt: timestamp('admin_verified_at', { withTimezone: true }),
});

export const portfolioWorks = pgTable('portfolio_works', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  portfolioId: uuid('portfolio_id').notNull(),
  fileId: uuid('file_id').notNull(),
  title: text('title').notNull(),
  tag: text('tag'),
  position: integer('position').notNull().default(0),
  createdBy: uuid('created_by').notNull(),
  createdAt,
});

export const publicPortfolios = pgTable('public_portfolios', {
  id: uuid('id').primaryKey().defaultRandom(),
  portfolioId: uuid('portfolio_id').notNull(),
  posterOrgId: uuid('poster_org_id').notNull(),
  userId: uuid('user_id').notNull(),
  ...portfolioBody,
  available: boolean('available').notNull(),
  contactPhone: text('contact_phone'),
  contactEmail: text('contact_email'),
  portraitKey: text('portrait_key'),
  emailVerified: boolean('email_verified').notNull(),
  isSample: boolean('is_sample').notNull(),
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt,
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
});

export const publicPortfolioWorks = pgTable('public_portfolio_works', {
  id: uuid('id').primaryKey().defaultRandom(),
  publicPortfolioId: uuid('public_portfolio_id').notNull(),
  posterOrgId: uuid('poster_org_id').notNull(),
  storageKey: text('storage_key').notNull(),
  title: text('title').notNull(),
  tag: text('tag'),
  position: integer('position').notNull(),
});

export const portfolioSaves = pgTable('portfolio_saves', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull(),
  userId: uuid('user_id').notNull(),
  publicPortfolioId: uuid('public_portfolio_id').notNull(),
  createdAt,
});

export const portfolioRequests = pgTable('portfolio_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  publicPortfolioId: uuid('public_portfolio_id'),
  posterOrgId: uuid('poster_org_id').notNull(),
  requesterOrgId: uuid('requester_org_id').notNull(),
  requesterUserId: uuid('requester_user_id').notNull(),
  requesterName: text('requester_name').notNull(),
  freelancerName: text('freelancer_name').notNull(),
  kind: text('kind').notNull(),
  production: text('production'),
  scene: text('scene'),
  neededFrom: date('needed_from'),
  deadline: date('deadline'),
  budget: text('budget'),
  scope: text('scope'),
  message: text('message'),
  status: text('status').notNull().default('new'),
  mailId: uuid('mail_id'),
  createdAt,
});

export const portfolioReviews = pgTable('portfolio_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  publicPortfolioId: uuid('public_portfolio_id').notNull(),
  posterOrgId: uuid('poster_org_id').notNull(),
  reviewerOrgId: uuid('reviewer_org_id').notNull(),
  reviewerUserId: uuid('reviewer_user_id').notNull(),
  reviewerName: text('reviewer_name').notNull(),
  stars: integer('stars').notNull(),
  body: text('body'),
  createdAt,
});

/**
 * 0150 — the teacher's Components encyclopedia: a picture the studio uploaded
 * for one of his types (apps/api/src/component-taxonomy.ts holds the types),
 * and the saves people make of a picture, or of a type with no picture yet.
 * The CHECKs live in the migration; a scene is its derived key, never a row id.
 */
export const componentPictures = pgTable('component_pictures', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  subject: text('subject').notNull(),
  category: text('category').notNull(),
  tab: text('tab').notNull(),
  type: text('type').notNull(),
  caption: text('caption'),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
  storageKey: text('storage_key').notNull(),
  sha256: text('sha256').notNull(),
  mediaType: text('media_type').notNull(),
  byteSize: integer('byte_size').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  unique('component_pictures_id_path_unique').on(t.id, t.subject, t.category, t.tab, t.type),
  uniqueIndex('component_pictures_one_per_type').on(t.orgId, t.subject, t.category, t.tab, t.type, t.sha256),
  index('component_pictures_subject_idx').on(t.orgId, t.subject),
]);

export const componentSaves = pgTable('component_saves', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** NULL when a type is saved before anyone uploaded a picture of it. */
  pictureId: uuid('picture_id'),
  subject: text('subject').notNull(),
  category: text('category').notNull(),
  tab: text('tab').notNull(),
  type: text('type').notNull(),
  /** His "Save for": project, scene, character, starcast, personal, reference. */
  destinations: text('destinations').array().notNull(),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  /** DERIVED (p:/m:/a:), never a scenes row id: rows are rebuilt on every re-parse. */
  sceneKey: text('scene_key'),
  sceneLabel: text('scene_label'),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'cascade' }),
  billing: text('billing'),
  moodboardId: uuid('moodboard_id').references(() => moodboards.id, { onDelete: 'set null' }),
  moodboardImageId: uuid('moodboard_image_id').references(() => moodboardImages.id, { onDelete: 'set null' }),
  note: text('note'),
  visibility: text('visibility').notNull().default('me'),
  members: uuid('members').array().notNull().default(sql`'{}'::uuid[]`),
  createdAt,
  updatedAt,
}, (t) => [
  foreignKey({
    name: 'component_saves_picture_fk',
    columns: [t.pictureId, t.subject, t.category, t.tab, t.type],
    foreignColumns: [componentPictures.id, componentPictures.subject, componentPictures.category, componentPictures.tab, componentPictures.type],
  }).onDelete('cascade'),
  uniqueIndex('component_saves_one_per_picture').on(t.userId, t.pictureId).where(sql`${t.pictureId} is not null`),
  uniqueIndex('component_saves_one_per_type').on(t.userId, t.subject, t.category, t.tab, t.type).where(sql`${t.pictureId} is null`),
  index('component_saves_org_subject_idx').on(t.orgId, t.subject),
]);

/* 0154 · Write Your Own Scenes — a production's own scenes, written in screenplay form (see the migration). */
export const writtenScenes = pgTable('written_scenes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** Order by this, never by position: a scene keeps its id when it moves. */
  orderKey: integer('order_key').notNull(),
  /** The heading, whole or absent: INT / EXT / INT/EXT, the location, and an optional time of day. */
  intExt: text('int_ext'),
  location: text('location'),
  timeOfDay: text('time_of_day'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt,
  updatedAt,
}, (t) => [
  uniqueIndex('written_scenes_id_project_unique').on(t.id, t.projectId),
  index('written_scenes_project_order').on(t.projectId, t.orderKey),
]);

export const writtenSceneElements = pgTable('written_scene_elements', {
  /** Minted by the editor, so a row keeps its identity while it is typed into and moved. */
  id: uuid('id').primaryKey(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull(),
  sceneId: uuid('scene_id').notNull(),
  position: integer('position').notNull(),
  /** action, character, parenthetical, dialogue, transition. */
  kind: text('kind').notNull(),
  text: text('text').notNull(),
  /** V.O. / O.S. / O.C. / CONT'D, on a character cue only. */
  extension: text('extension'),
}, (t) => [
  foreignKey({
    name: 'written_scene_elements_scene_fk',
    columns: [t.sceneId, t.projectId],
    foreignColumns: [writtenScenes.id, writtenScenes.projectId],
  }).onDelete('cascade'),
  uniqueIndex('written_scene_elements_position_once').on(t.sceneId, t.position),
]);

export const writtenSceneSends = pgTable('written_scene_sends', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** The draft the parser made of it; NULL once that draft is deleted. */
  scriptId: uuid('script_id').references(() => scripts.id, { onDelete: 'set null' }),
  filename: text('filename').notNull(),
  sha256: text('sha256').notNull(),
  /** The written scenes sent, in compiled order. Written scenes are never regenerated, so these ids are identities. */
  sceneIds: uuid('scene_ids').array().notNull(),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt,
}, (t) => [
  index('written_scene_sends_project').on(t.projectId, t.createdAt),
]);

// ─────────────────────────────────────────────────────────────────────────────
// 0151 — Schedules and call sheets (the teacher's My Space: "Schedules",
// "Call sheets"). A production's fittings, shoot days and meetings; one call
// sheet per shoot day, whose scenes, cast, actors and costumes are DERIVED
// when read. Scenes by derived key only. CHECKs live in the migration.
// ─────────────────────────────────────────────────────────────────────────────

export const scheduleEvents = pgTable('schedule_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** fitting | shoot | other */
  kind: text('kind').notNull(),
  /** Required for "other"; optional otherwise. */
  title: text('title'),
  onDate: date('on_date').notNull(),
  /** A shoot day's general call; a fitting's start. */
  startsAt: time('starts_at'),
  endsAt: time('ends_at'),
  place: text('place'),
  /** A fitting's character (of this production, by key); NULL for every other kind. */
  characterId: uuid('character_id'),
  notes: text('notes'),
  status: text('status').notNull().default('planned'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt,
  updatedAt,
}, (t) => [
  unique('schedule_events_id_kind_project_unique').on(t.id, t.kind, t.projectId),
  unique('schedule_events_id_kind_character_unique').on(t.id, t.kind, t.characterId),
  foreignKey({ name: 'schedule_events_character_fk', columns: [t.characterId, t.projectId], foreignColumns: [characters.id, characters.projectId] }).onDelete('cascade'),
  index('schedule_events_project_date_idx').on(t.orgId, t.projectId, t.onDate),
  index('schedule_events_character_idx').on(t.characterId).where(sql`${t.characterId} is not null`),
]);

export const scheduleEventCostumes = pgTable('schedule_event_costumes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull(),
  eventId: uuid('event_id').notNull(),
  eventKind: text('event_kind').notNull().default('fitting'),
  characterId: uuid('character_id').notNull(),
  costumeId: uuid('costume_id').notNull(),
  createdAt,
}, (t) => [
  foreignKey({ name: 'schedule_event_costumes_event_fk', columns: [t.eventId, t.eventKind, t.projectId], foreignColumns: [scheduleEvents.id, scheduleEvents.kind, scheduleEvents.projectId] }).onDelete('cascade'),
  foreignKey({ name: 'schedule_event_costumes_character_fk', columns: [t.eventId, t.eventKind, t.characterId], foreignColumns: [scheduleEvents.id, scheduleEvents.kind, scheduleEvents.characterId] }).onDelete('cascade'),
  foreignKey({ name: 'schedule_event_costumes_costume_fk', columns: [t.costumeId, t.characterId], foreignColumns: [costumes.id, costumes.characterId] }).onDelete('cascade'),
  uniqueIndex('schedule_event_costumes_once').on(t.eventId, t.costumeId),
]);

export const scheduleEventScenes = pgTable('schedule_event_scenes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull(),
  eventId: uuid('event_id').notNull(),
  eventKind: text('event_kind').notNull().default('shoot'),
  /** DERIVED (p:/m:/a:), never a scenes row id. */
  sceneKey: text('scene_key').notNull(),
  /** The scene as it read when picked: shown if a later draft no longer has the key. */
  sceneLabel: text('scene_label').notNull(),
  sort: integer('sort').notNull(),
  createdAt,
}, (t) => [
  foreignKey({ name: 'schedule_event_scenes_event_fk', columns: [t.eventId, t.eventKind, t.projectId], foreignColumns: [scheduleEvents.id, scheduleEvents.kind, scheduleEvents.projectId] }).onDelete('cascade'),
  uniqueIndex('schedule_event_scenes_once').on(t.eventId, t.sceneKey),
]);

export const callSheets = pgTable('call_sheets', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull(),
  eventId: uuid('event_id').notNull(),
  eventKind: text('event_kind').notNull().default('shoot'),
  notes: text('notes'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt,
  updatedAt,
}, (t) => [
  unique('call_sheets_id_project_unique').on(t.id, t.projectId),
  foreignKey({ name: 'call_sheets_event_fk', columns: [t.eventId, t.eventKind, t.projectId], foreignColumns: [scheduleEvents.id, scheduleEvents.kind, scheduleEvents.projectId] }).onDelete('cascade'),
  uniqueIndex('call_sheets_one_per_day').on(t.eventId),
]);

export const callSheetCalls = pgTable('call_sheet_calls', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull(),
  sheetId: uuid('sheet_id').notNull(),
  characterId: uuid('character_id').notNull(),
  /** This character's own call; NULL: the sheet's general call stands. */
  callTime: time('call_time'),
  notes: text('notes'),
  updatedAt,
}, (t) => [
  foreignKey({ name: 'call_sheet_calls_sheet_fk', columns: [t.sheetId, t.projectId], foreignColumns: [callSheets.id, callSheets.projectId] }).onDelete('cascade'),
  foreignKey({ name: 'call_sheet_calls_character_fk', columns: [t.characterId, t.projectId], foreignColumns: [characters.id, characters.projectId] }).onDelete('cascade'),
  uniqueIndex('call_sheet_calls_once').on(t.sheetId, t.characterId),
]);

export const callSheetSends = pgTable('call_sheet_sends', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull(),
  sheetId: uuid('sheet_id').notNull(),
  /** One press of "Send to cast". */
  batchId: uuid('batch_id').notNull(),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
  characterName: text('character_name').notNull(),
  performerId: uuid('performer_id').references(() => performers.id, { onDelete: 'set null' }),
  /** NULL exactly when the character had no actor linked. */
  performerName: text('performer_name'),
  toEmail: text('to_email'),
  /** queued | no_actor | no_email */
  outcome: text('outcome').notNull(),
  /** mail_outbox's row, read for the mail's own progress. */
  mailId: uuid('mail_id'),
  sentBy: uuid('sent_by').references(() => users.id, { onDelete: 'set null' }),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ name: 'call_sheet_sends_sheet_fk', columns: [t.sheetId, t.projectId], foreignColumns: [callSheets.id, callSheets.projectId] }).onDelete('cascade'),
  index('call_sheet_sends_sheet_idx').on(t.sheetId, t.sentAt),
]);

/* 0152 · the teacher's Consult us: one request for one of his five services (see the migration). */

export const consultRequests = pgTable('consult_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** design | merchandise | scripts | ai | ask */
  service: text('service').notNull(),
  productionName: text('production_name'),
  contentType: text('content_type'),
  startOn: date('start_on'),
  /** As typed — a band in words, never parsed into a figure. */
  budget: text('budget'),
  /** 0190: absent where the service asks for something else instead (consult_requests_says_something). */
  message: text('message'),
  /** The service's own answers, checked whole by app.consult_details_valid. */
  details: jsonb('details').notNull().default({}),
  contactName: text('contact_name').notNull(),
  contactEmail: text('contact_email').notNull(),
  contactPhone: text('contact_phone'),
  page: text('page'),
  /** 0168: sir's new | in_review | quoted | scheduled | done | closed, and 0152's in_progress | answered — moved by the platform team only. */
  status: text('status').notNull().default('new'),
  /** 0168 · how the person wants updates: 'Email', 'WhatsApp + Email', … (his "Updates via"). */
  updatesVia: text('updates_via').notNull().default('Email'),
  statusChangedAt: timestamp('status_changed_at', { withTimezone: true }),
  statusChangedBy: uuid('status_changed_by'),
  mailId: uuid('mail_id'),
  confirmationMailId: uuid('confirmation_mail_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** 0190 · the script PDF sent with sir's movie-project wizard (org_files; the admin team opens it, nobody else). */
  scriptFileId: uuid('script_file_id'),
});

/* 0153 · the teacher's Notepad: a person's own notes, shared with the team only when they say so (see the migration). */

export const notepadNotes = pgTable('notepad_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  title: text('title'),
  body: text('body').notNull().default(''),
  pinned: boolean('pinned').notNull().default(false),
  shared: boolean('shared').notNull().default(false),
  /** 0161 · bullets · checklist · document: the form the page shows it in, worked out from the words by rules. */
  format: text('format').notNull().default('bullets'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0161 · what a note is tagged with from the studio: exactly one production, character or mood board per row. */
export const notepadNoteTags = pgTable('notepad_note_tags', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  noteId: uuid('note_id').notNull().references(() => notepadNotes.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'cascade' }),
  moodboardId: uuid('moodboard_id').references(() => moodboards.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/* 0201 · the files attached to a note (sir's "Attach a file"): an uploaded org_files row, each once per note. */
export const notepadNoteFiles = pgTable('notepad_note_files', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  noteId: uuid('note_id').notNull().references(() => notepadNotes.id, { onDelete: 'cascade' }),
  fileId: uuid('file_id').notNull().references(() => orgFiles.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('notepad_note_files_once').on(t.noteId, t.fileId),
  index('notepad_note_files_org_idx').on(t.orgId),
]);

/* 0156 · the research box's documents: an attachment given with a question, or a book on the
   studio's shelf, and its text in passages short enough for one source (see the migration). */
export const researchDocuments = pgTable('research_documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  fileId: uuid('file_id').notNull().references(() => orgFiles.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  contentType: text('content_type').notNull(),
  pagesKnown: boolean('pages_known').notNull(),
  passageCount: integer('passage_count').notNull(),
  textState: text('text_state').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const researchDocumentPassages = pgTable('research_document_passages', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  documentId: uuid('document_id').notNull().references(() => researchDocuments.id, { onDelete: 'cascade' }),
  pageNo: integer('page_no'),
  seq: integer('seq').notNull(),
  text: text('text').notNull(),
});

/* ── 0157 · Scene Research (the teacher's "brain of Content Studio") ─────────
 * What a designer says about a production's scenes, costumes and characters,
 * for the tool to reason with. Every column is NULL until set; NULL is NOT SET,
 * never a default. Scenes by derived key, costumes by change key. */

export const sceneResearchScenes = pgTable('scene_research_scenes', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** p:/m:/a: — survives a re-parse. */
  sceneKey: text('scene_key').notNull(),
  light: text('light'),
  setColour: text('set_colour'),
  tension: smallint('tension'),
  action: smallint('action'),
  /** silent | light | medium | heavy; NULL = the level the script's dialogue count gives. */
  dialogue: text('dialogue'),
  emotion: text('emotion'),
  intent: text('intent'),
  focalCharacterId: uuid('focal_character_id'),
  drama: text('drama'),
  takeaway: text('takeaway'),
  pixarStage: smallint('pixar_stage'),
  statementWho: text('statement_who'),
  statementWhat: text('statement_what'),
  statementWhy: text('statement_why'),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
}, (t) => [
  primaryKey({ name: 'scene_research_scenes_pkey', columns: [t.projectId, t.sceneKey] }),
  index('scene_research_scenes_org_project_idx').on(t.orgId, t.projectId),
]);

export const sceneResearchStory = pgTable('scene_research_story', {
  projectId: uuid('project_id').primaryKey().references(() => projects.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  hingeKey: text('hinge_key'),
  endingKey: text('ending_key'),
  altEndingKey: text('alt_ending_key'),
  shape: text('shape'),
  act2Key: text('act2_key'),
  act3Key: text('act3_key'),
  crisisKey: text('crisis_key'),
  questKey: text('quest_key'),
  conquestKey: text('conquest_key'),
  /** global | india — a reading preference for the colour layer. */
  culture: text('culture').notNull().default('global'),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
}, (t) => [index('scene_research_story_org_idx').on(t.orgId)]);

export const sceneResearchSystem = pgTable('scene_research_system', {
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  /** 1–7: Concept, Explore, Character, Function, Structure, Style, Organise. */
  step: smallint('step').notNull(),
  answer: text('answer'),
  note: text('note'),
  updatedAt,
}, (t) => [
  primaryKey({ name: 'scene_research_system_pkey', columns: [t.projectId, t.step] }),
  index('scene_research_system_org_idx').on(t.orgId),
]);

export const sceneResearchLooks = pgTable('scene_research_looks', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** `c:<CHARACTER>:<the scene key the costume starts at>` — the costume's anchor. */
  changeKey: text('change_key').notNull(),
  colour: text('colour'),
  accent: text('accent'),
  silhouette: text('silhouette'),
  texture: smallint('texture'),
  motif: text('motif'),
  fabric: text('fabric'),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
}, (t) => [
  primaryKey({ name: 'scene_research_looks_pkey', columns: [t.projectId, t.changeKey] }),
  index('scene_research_looks_org_project_idx').on(t.orgId, t.projectId),
]);

export const sceneResearchCharacters = pgTable('scene_research_characters', {
  characterId: uuid('character_id').primaryKey(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull(),
  /** 1–6 on his scale, lightest first; NULL = not set. */
  skinTone: smallint('skin_tone'),
  updatedAt,
}, (t) => [
  foreignKey({ name: 'scene_research_characters_character_fk', columns: [t.characterId, t.projectId], foreignColumns: [characters.id, characters.projectId] }).onDelete('cascade'),
  index('scene_research_characters_org_project_idx').on(t.orgId, t.projectId),
]);

/* 0160 · Plan a collection for a movie (the teacher's 4 December My Space page): one plan per production
   (budget, shoot start, notes; NULL is "not set") and the looks it needs, each a character of that production
   or the ensemble (character NULL), the scene in the team's own words, garments, cost in paise and a status. */
export const collectionPlans = pgTable('collection_plans', {
  projectId: uuid('project_id').primaryKey().references(() => projects.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  budgetMinor: bigint('budget_minor', { mode: 'number' }),
  shootStarts: date('shoot_starts'),
  notes: text('notes'),
  updatedBy: uuid('updated_by').notNull().references(() => users.id),
  updatedAt,
});

export const collectionLooks = pgTable('collection_looks', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** NULL: the ensemble. */
  characterId: uuid('character_id'),
  /** As the team writes it ("Sc 12"); never a number the app made. */
  scene: text('scene'),
  description: text('description'),
  garments: integer('garments').notNull().default(1),
  costMinor: bigint('cost_minor', { mode: 'number' }).notNull().default(0),
  /** idea · sketched · sourcing · in_stitching · fitted · ready */
  status: text('status').notNull().default('idea'),
  position: integer('position').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt,
}, (t) => [
  foreignKey({ name: 'collection_looks_character_fk', columns: [t.characterId, t.projectId], foreignColumns: [characters.id, characters.projectId] }).onDelete('cascade'),
  index('collection_looks_project_idx').on(t.projectId, t.position),
]);

/* 0162 · a person's picks from the studio's merchandise designs (the teacher's 4 December "My selected movie
   merchandise"), the design by its id. */
export const merchPicks = pgTable('merch_picks', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  designId: uuid('design_id').notNull().references(() => merchandiseDesigns.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: 'merch_picks_pkey', columns: [t.userId, t.designId] }),
  index('merch_picks_org_idx').on(t.orgId, t.userId, t.createdAt),
]);

/* 0163 · Design Mapping (the teacher's 4 December module of Scene Research): what a designer writes into his framework.
   His seven questions answered per scene (by derived key), his design-thinking activities ticked (a row is a tick),
   and his genre segments' names, notes, shares and colours as this production rewrote them (NULL keeps his). */
export const designAnswers = pgTable('design_answers', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** p:/m:/a: — the scene's derived key, never a scenes row id. */
  sceneKey: text('scene_key').notNull(),
  /** purpose, audience, problem, message, context, constraints, success. */
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
}, (t) => [
  primaryKey({ name: 'design_answers_pkey', columns: [t.projectId, t.sceneKey, t.question] }),
  index('design_answers_org_project_idx').on(t.orgId, t.projectId),
]);

export const designProcess = pgTable('design_process', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** His stage key and the activity's place in it: emp0 … tes3. */
  activity: text('activity').notNull(),
  doneBy: uuid('done_by').references(() => users.id, { onDelete: 'set null' }),
  doneAt: timestamp('done_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: 'design_process_pkey', columns: [t.projectId, t.activity] }),
  index('design_process_org_project_idx').on(t.orgId, t.projectId),
]);

export const designAnatomy = pgTable('design_anatomy', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  genre: text('genre').notNull(),
  /** The segment's place in his genre, from 0. */
  segment: smallint('segment').notNull(),
  name: text('name'),
  note: text('note'),
  /** His "Share of film (relative)", 2–41. */
  weight: smallint('weight'),
  colour: text('colour'),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
}, (t) => [
  primaryKey({ name: 'design_anatomy_pkey', columns: [t.projectId, t.genre, t.segment] }),
  index('design_anatomy_org_project_idx').on(t.orgId, t.projectId),
]);

/* 0184 · The design map (the first part of his Design Mapping): one idea drawn as a ray around one centre — a
   character (its id with its production, which survives a re-parse) or a scene (its derived key). The id is minted
   by the page when the idea is added; `position` is only the order around the centre. */
export const designMapRays = pgTable('design_map_rays', {
  id: uuid('id').primaryKey(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** 'character' or 'scene'. */
  centreKind: text('centre_kind').notNull(),
  characterId: uuid('character_id'),
  /** p:/m:/a: — never a scenes row id. */
  sceneKey: text('scene_key'),
  position: smallint('position').notNull(),
  idea: text('idea').notNull(),
  colour: text('colour').notNull(),
  /** dot, diamond, square, star, arrow. */
  marker: text('marker').notNull(),
  /** His "Length", 1–4. */
  length: smallint('length').notNull(),
  palette: text('palette').array().notNull().default(sql`'{}'::text[]`),
  /** Up to three {sha256, mediaType}. */
  images: jsonb('images').notNull().default(sql`'[]'::jsonb`),
  note: text('note').notNull().default(''),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
}, (t) => [
  index('design_map_rays_org_project_idx').on(t.orgId, t.projectId),
  foreignKey({ name: 'design_map_rays_character_fk', columns: [t.characterId, t.projectId], foreignColumns: [characters.id, characters.projectId] }).onDelete('cascade'),
]);

/* 0178 · sir's 7 December Marketplace: a rental request on a listing, by another studio or another member of the
   seller's own. The money is the database's (app.market_request_booking), from the listing's day rate and deposit and
   app.market_rental_rules(); booked dates are the accepted ones. Either party reads it; only the functions write it. */
export const listingBookings = pgTable('listing_bookings', {
  id: uuid('id').primaryKey().defaultRandom(),
  num: integer('num').notNull().generatedAlwaysAsIdentity({ startWith: 1001 }),
  listingId: uuid('listing_id').notNull().references(() => marketListings.id, { onDelete: 'cascade' }),
  posterOrgId: uuid('poster_org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  bookerOrgId: uuid('booker_org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  bookerUserId: uuid('booker_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  listingTitle: text('listing_title').notNull(),
  startsOn: date('starts_on').notNull(),
  endsOn: date('ends_on').notNull(),
  days: integer('days').notNull(),
  dayRateMinor: bigint('day_rate_minor', { mode: 'number' }).notNull(),
  depositMinor: bigint('deposit_minor', { mode: 'number' }).notNull(),
  cover: boolean('cover').notNull().default(false),
  coverMinor: bigint('cover_minor', { mode: 'number' }).notNull().default(0),
  feeMinor: bigint('fee_minor', { mode: 'number' }).notNull(),
  totalMinor: bigint('total_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  message: text('message'),
  /** requested | accepted | declined | cancelled */
  status: text('status').notNull().default('requested'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('listing_bookings_listing_idx').on(t.listingId, t.status, t.startsOn),
  index('listing_bookings_booker_idx').on(t.bookerOrgId, t.createdAt),
]);

/* 0178 · My Library's saved items: a product, a listing, a look or a saved collection, kept by the studio in a folder
   it names, inside one of his three areas (Saved products, Movie collection planner, Mood boards). */
export const librarySaves = pgTable('library_saves', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  /** products | plan | mood */
  area: text('area').notNull(),
  folder: text('folder').notNull(),
  /** listing | public_listing | shop_product | collection_look | collection_version | board | design_product (0180) */
  kind: text('kind').notNull(),
  refId: uuid('ref_id').notNull(),
  title: text('title').notNull(),
  subtitle: text('subtitle'),
  priceMinor: bigint('price_minor', { mode: 'number' }),
  savedBy: uuid('saved_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('library_saves_once').on(t.orgId, t.kind, t.refId),
  index('library_saves_area_idx').on(t.orgId, t.area, t.createdAt),
]);

/* 0180 · sir's 7 December "Design customizations and styling": a studio's saved customisation of a product his CMS
   publishes (a "Design customization" design). The product by id (NULL once deleted) and by what it was called; what is
   placed on each side in `items` (app.customization_items_valid). */
export const designCustomizations = pgTable('design_customizations', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').references(() => cmsDesigns.id, { onDelete: 'set null' }),
  productTitle: text('product_title').notNull(),
  name: text('name').notNull(),
  garmentHex: text('garment_hex'),
  fabric: text('fabric'),
  pattern: text('pattern'),
  patternHex: text('pattern_hex'),
  items: jsonb('items').notNull(),
  /** general | character */
  madeFor: text('made_for').notNull(),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
  scene: text('scene'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  updatedBy: uuid('updated_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('design_customizations_org_idx').on(t.orgId, t.updatedAt),
]);

/* 0178 · Plan a collection's "Save collection": a named copy of a production's looks as they were. */
export const collectionPlanVersions = pgTable('collection_plan_versions', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  budgetMinor: bigint('budget_minor', { mode: 'number' }),
  looks: jsonb('looks').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('collection_plan_versions_project_idx').on(t.projectId, t.createdAt),
]);

/* 0176 · sir's 7 December Operations: his Inventory sheet and his Billing & Expenses app. One catalogue serves both
   pages (Billing's products are the sheet's rows). Every cell may be empty, as a sheet's can; a NULL quantity is a
   product nobody counts. A column a person adds keeps its values in `extra` under its key. */
export const catalogueProducts = pgTable('catalogue_products', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  category: text('category'),
  name: text('name'),
  brand: text('brand'),
  sku: text('sku'),
  hsn: text('hsn'),
  quantity: numeric('quantity', { precision: 12, scale: 3 }),
  unit: text('unit'),
  sizes: text('sizes'),
  color: text('color'),
  supplier: text('supplier'),
  location: text('location'),
  moq: numeric('moq', { precision: 12, scale: 3 }),
  /** His "Price before GST" (Billing's "Rate"). */
  rateMinor: bigint('rate_minor', { mode: 'number' }),
  currency: text('currency').notNull(),
  /** The rate of GST the person entered; nothing chooses one. */
  gstRate: numeric('gst_rate', { precision: 5, scale: 2 }),
  description: text('description'),
  extra: jsonb('extra').notNull().default(sql`'{}'::jsonb`),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('catalogue_products_order').on(t.orgId, t.position, t.createdAt),
]);

/** His "Product visual": one picture per view (front, back, side, care, other), an org_files row. */
export const catalogueProductImages = pgTable('catalogue_product_images', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').notNull().references(() => catalogueProducts.id, { onDelete: 'cascade' }),
  view: text('view').notNull(),
  fileId: uuid('file_id').notNull().references(() => orgFiles.id, { onDelete: 'restrict' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [
  primaryKey({ name: 'catalogue_product_images_pkey', columns: [t.productId, t.view] }),
]);

/** The sheet's layout once a person changed it; an org with no rows has his. */
export const catalogueColumns = pgTable('catalogue_columns', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  /** His keys (cat, name, brand, …) or x_<8 hex> for a column a person added. */
  colKey: text('col_key').notNull(),
  label: text('label').notNull(),
  /** t text · n number · g GST rate · c his computed price. */
  kind: text('kind').notNull(),
  width: integer('width').notNull(),
  position: integer('position').notNull(),
  updatedAt,
}, (t) => [
  primaryKey({ name: 'catalogue_columns_pkey', columns: [t.orgId, t.colKey] }),
]);

/** Whether the sheet is locked; the API refuses every catalogue write while it is. */
export const catalogueSheets = pgTable('catalogue_sheets', {
  orgId: uuid('org_id').primaryKey().references(() => orgs.id, { onDelete: 'cascade' }),
  locked: boolean('locked').notNull().default(false),
  lockedBy: uuid('locked_by').references(() => users.id, { onDelete: 'set null' }),
  lockedAt: timestamp('locked_at', { withTimezone: true }),
  updatedAt,
});

/** His five documents: tax invoice, quotation, credit note (sales); purchase invoice, debit note (purchases).
 *  The party is stored as typed, with the directory row it was picked from. Totals are computed from the lines. */
export const billDocuments = pgTable('bill_documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  docType: text('doc_type').notNull(),
  number: text('number').notNull(),
  issuedOn: date('issued_on').notNull(),
  dueOn: date('due_on'),
  reference: text('reference'),
  productionHouseId: uuid('production_house_id').references(() => productionHouses.id, { onDelete: 'set null' }),
  personalClientId: uuid('personal_client_id').references(() => personalClients.id, { onDelete: 'set null' }),
  vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
  partyName: text('party_name'),
  partyPerson: text('party_person'),
  partyEmail: text('party_email'),
  partyPhone: text('party_phone'),
  partyAddress: text('party_address'),
  partyGstin: text('party_gstin'),
  /** intra (CGST + SGST) · inter (IGST) · none. */
  gstMode: text('gst_mode').notNull(),
  roundOff: boolean('round_off').notNull(),
  shipLabel: text('ship_label'),
  shipMinor: bigint('ship_minor', { mode: 'number' }).notNull(),
  discountMinor: bigint('discount_minor', { mode: 'number' }).notNull(),
  notes: text('notes'),
  terms: text('terms'),
  bankAccountName: text('bank_account_name'),
  bankBranch: text('bank_branch'),
  bankAccountNumber: text('bank_account_number'),
  bankIfsc: text('bank_ifsc'),
  bankUpi: text('bank_upi'),
  /** reg · red · min — his three designs; switching never changes a value. */
  template: text('template').notNull(),
  /** draft · sent. Paid, partial and overdue are computed from payments and the due date. */
  status: text('status').notNull(),
  currency: text('currency').notNull(),
  /**
   * 0198 — the tax invoice a credit note corrects, or the purchase invoice a debit note does (GST asks a note
   * to carry its invoice's number and date). Deleting a named invoice is refused (ON DELETE RESTRICT).
   */
  correctsId: uuid('corrects_id').references((): AnyPgColumn => billDocuments.id, { onDelete: 'restrict' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('bill_documents_by_day').on(t.orgId, t.issuedOn, t.createdAt),
  index('bill_documents_corrects').on(t.correctsId).where(sql`${t.correctsId} IS NOT NULL`),
]);

export const billDocumentLines = pgTable('bill_document_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  documentId: uuid('document_id').notNull().references(() => billDocuments.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  name: text('name'),
  hsn: text('hsn'),
  description: text('description'),
  quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
  unit: text('unit'),
  rateMinor: bigint('rate_minor', { mode: 'number' }).notNull(),
  discountPct: numeric('discount_pct', { precision: 5, scale: 2 }).notNull(),
  /** As entered; NULL is a line with no rate of tax given. */
  taxPct: numeric('tax_pct', { precision: 5, scale: 2 }),
});

/** His "Add bank": a name, the last four digits (all the page shows, so all that is kept), an IFSC. */
export const bankAccounts = pgTable('bank_accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  accountLast4: text('account_last4'),
  ifsc: text('ifsc'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
});

/** His statement lines. Open, matched or ignored is derived: matched when a payment names the line. */
export const bankStatementLines = pgTable('bank_statement_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  lineOn: date('line_on').notNull(),
  description: text('description').notNull(),
  moneyInMinor: bigint('money_in_minor', { mode: 'number' }).notNull(),
  moneyOutMinor: bigint('money_out_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  ignoredAt: timestamp('ignored_at', { withTimezone: true }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [
  index('bank_statement_lines_by_day').on(t.orgId, t.lineOn, t.createdAt),
]);

/** What was paid against a document, one row per payment; "paid" is their sum. */
export const billPayments = pgTable('bill_payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  documentId: uuid('document_id').notNull().references(() => billDocuments.id, { onDelete: 'cascade' }),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  paidOn: date('paid_on').notNull(),
  bankLineId: uuid('bank_line_id').references(() => bankStatementLines.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [
  index('bill_payments_by_document').on(t.documentId),
]);

/*
 * 0183 · sir's 7 December Video Analysis: one analysis of a video, studio-level (no production). The video is never
 * stored — a file is played in the browser and only its name is kept; a YouTube video is kept as its id. The model's
 * analysis and its speaker estimate carry who wrote them ({result, by}); the speakers and garments COUNTED from the
 * transcript are not stored, they are counted from the text each time. `garments` is the model's reading of frames,
 * NULL until the app's models can read pictures.
 */
export const videoAnalyses = pgTable('video_analyses', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  title: text('title'),
  /** none | file | youtube */
  sourceKind: text('source_kind').notNull().default('none'),
  youtubeId: text('youtube_id'),
  /** The uploaded file's name only; the video is never stored. */
  fileName: text('file_name'),
  transcript: text('transcript').notNull().default(''),
  analysis: jsonb('analysis'),
  speakers: jsonb('speakers'),
  garments: jsonb('garments'),
  script: text('script'),
  /** NULL: written by a person. Otherwise the model that wrote it, when, in which format, and whether it was edited since. */
  scriptBy: jsonb('script_by'),
  format: text('format').notNull().default('Web series episode'),
  remarks: text('remarks'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  updatedBy: uuid('updated_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('video_analyses_org_idx').on(t.orgId, t.updatedAt),
]);

/*
 * 0185 · sir's 7 December Leads: a studio's own pipeline, from first contact to a signed job. Not the shared board
 * of Freelance gigs (`leads`, 0126) and not the platform's CMS pipeline (`cms_leads`, 0168). A value is money in a
 * currency, both or neither: a lead nobody has priced yet is counted as "no value yet", never as zero.
 */
export const pipelineLeads = pgTable('pipeline_leads', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  client: text('client').notNull(),
  valueMinor: bigint('value_minor', { mode: 'number' }),
  currency: text('currency'),
  /** new | contacted | quoted | won | lost */
  stage: text('stage').notNull(),
  /** When it last moved; "Won this month" reads it. Written by the API on every insert and move. */
  stageChangedAt: timestamp('stage_changed_at', { withTimezone: true }).notNull(),
  note: text('note'),
  contactName: text('contact_name'),
  contactPhone: text('contact_phone'),
  contactEmail: text('contact_email'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('pipeline_leads_board_idx').on(t.orgId, t.stage, t.stageChangedAt),
]);

/*
 * 0187 · sir's 7 December MOU: a draft agreement, its five clauses in his order, and who it was shared with. The
 * clauses are drafted by the API from fixed templates (apps/api/src/mou/draft.ts); `edited` marks a clause a person
 * changed, which a change of terms never redrafts.
 */
export const mouDrafts = pgTable('mou_drafts', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  /** designer_house | tailor_designer | vendor_supply */
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  terms: jsonb('terms').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('mou_drafts_org_idx').on(t.orgId, t.updatedAt),
  check('mou_drafts_kind_valid', sql`${t.kind} is not null and ${t.kind} in ('designer_house', 'tailor_designer', 'vendor_supply')`),
  check('mou_drafts_title_usable', sql`${t.title} is not null and btrim(${t.title}) <> '' and length(${t.title}) <= 160`),
  check('mou_drafts_terms_object', sql`${t.terms} is not null and jsonb_typeof(${t.terms}) = 'object'`),
]);

export const mouClauses = pgTable('mou_clauses', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  draftId: uuid('draft_id').notNull().references(() => mouDrafts.id, { onDelete: 'cascade' }),
  /** parties | scope | fee | timeline | confidentiality */
  key: text('key').notNull(),
  position: integer('position').notNull(),
  heading: text('heading').notNull(),
  body: text('body').notNull(),
  edited: boolean('edited').notNull(),
  editedBy: uuid('edited_by').references(() => users.id, { onDelete: 'restrict' }),
  editedAt: timestamp('edited_at', { withTimezone: true }),
  createdAt,
  updatedAt,
}, (t) => [
  uniqueIndex('mou_clauses_one_key').on(t.draftId, t.key),
  uniqueIndex('mou_clauses_one_position').on(t.draftId, t.position),
  check('mou_clauses_key_valid', sql`${t.key} is not null and ${t.key} in ('parties', 'scope', 'fee', 'timeline', 'confidentiality')`),
  check('mou_clauses_position_valid', sql`${t.position} is not null and ${t.position} between 0 and 4`),
  check('mou_clauses_heading_usable', sql`${t.heading} is not null and btrim(${t.heading}) <> '' and length(${t.heading}) <= 120`),
  check('mou_clauses_body_usable', sql`${t.body} is not null and btrim(${t.body}) <> '' and length(${t.body}) <= 6000`),
  check('mou_clauses_edit_whole', sql`(${t.edited} is not null and ${t.edited} = false and ${t.editedBy} is null and ${t.editedAt} is null)
    or (${t.edited} is not null and ${t.edited} = true and ${t.editedBy} is not null and ${t.editedAt} is not null)`),
]);

export const mouShares = pgTable('mou_shares', {
  draftId: uuid('draft_id').notNull().references(() => mouDrafts.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sharedBy: uuid('shared_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  sharedAt: timestamp('shared_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: 'mou_shares_pk', columns: [t.draftId, t.userId] }),
  index('mou_shares_user_idx').on(t.userId),
]);

/*
 * 0188 · sir's 10 December Video Analysis: the names a person gives a transcript's speakers, the scenes a person
 * marks in the video, the frames captured from it in the browser with the garments a person tags in them, and the
 * wish list's folders. Nothing here is written by a model. Every reference inside one analysis goes through a
 * composite key on (id, analysis_id), so a wish item cannot name another analysis's scene or frame.
 */
export const videoAnalysisNames = pgTable('video_analysis_names', {
  analysisId: uuid('analysis_id').notNull().references(() => videoAnalyses.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  /** The speaker's label exactly as the transcript writes it: the speaker's identity on the page. */
  label: text('label').notNull(),
  name: text('name').notNull(),
  updatedBy: uuid('updated_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  updatedAt,
}, (t) => [
  primaryKey({ name: 'video_analysis_names_pk', columns: [t.analysisId, t.label] }),
  check('video_analysis_names_label_usable', sql`${t.label} is not null and btrim(${t.label}) <> '' and length(${t.label}) <= 40`),
  check('video_analysis_names_name_usable', sql`${t.name} is not null and btrim(${t.name}) <> '' and length(${t.name}) <= 80`),
]);

export const videoAnalysisScenes = pgTable('video_analysis_scenes', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  analysisId: uuid('analysis_id').notNull().references(() => videoAnalyses.id, { onDelete: 'cascade' }),
  /** Where the scene starts in the video; it runs to the next scene's start. Marked by a person. */
  startMs: integer('start_ms').notNull(),
  title: text('title').notNull(),
  /** When a costume board was made for the scene; NULL until somebody made one. */
  boardAt: timestamp('board_at', { withTimezone: true }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [
  uniqueIndex('video_analysis_scenes_id_analysis').on(t.id, t.analysisId),
  uniqueIndex('video_analysis_scenes_one_start').on(t.analysisId, t.startMs),
  check('video_analysis_scenes_start_range', sql`${t.startMs} is not null and ${t.startMs} >= 0 and ${t.startMs} <= 86400000`),
  check('video_analysis_scenes_title_usable', sql`${t.title} is not null and btrim(${t.title}) <> '' and length(${t.title}) <= 120`),
]);

export const videoAnalysisFrames = pgTable('video_analysis_frames', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  analysisId: uuid('analysis_id').notNull().references(() => videoAnalyses.id, { onDelete: 'cascade' }),
  /** The captured frame: one of the studio's pictures. */
  fileId: uuid('file_id').notNull().references(() => orgFiles.id, { onDelete: 'restrict' }),
  atMs: integer('at_ms').notNull(),
  /** Who is in it, as a transcript label; NULL until a person says. */
  speakerLabel: text('speaker_label'),
  /** The character's look number, 1 to 12; NULL until a person says. */
  look: smallint('look'),
  /** The garments a person tagged: [{category, type?, colour?, pattern?, fabric?}]. */
  garments: jsonb('garments').notNull().default(sql`'[]'::jsonb`),
  era: text('era'),
  remark: text('remark'),
  /** On the mood board since; NULL when it is not on it. */
  pushedAt: timestamp('pushed_at', { withTimezone: true }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  uniqueIndex('video_analysis_frames_id_analysis').on(t.id, t.analysisId),
  index('video_analysis_frames_analysis_idx').on(t.analysisId, t.atMs),
  index('video_analysis_frames_file_idx').on(t.fileId),
  check('video_analysis_frames_at_range', sql`${t.atMs} is not null and ${t.atMs} >= 0 and ${t.atMs} <= 86400000`),
  check('video_analysis_frames_speaker_usable', sql`${t.speakerLabel} is null or (btrim(${t.speakerLabel}) <> '' and length(${t.speakerLabel}) <= 40)`),
  check('video_analysis_frames_look_range', sql`${t.look} is null or ${t.look} between 1 and 12`),
  check('video_analysis_frames_garments_valid', sql`${t.garments} is not null and app.video_frame_garments_valid(${t.garments})`),
  check('video_analysis_frames_era_usable', sql`${t.era} is null or (btrim(${t.era}) <> '' and length(${t.era}) <= 40)`),
  check('video_analysis_frames_remark_usable', sql`${t.remark} is null or (btrim(${t.remark}) <> '' and length(${t.remark}) <= 1000)`),
]);

export const videoAnalysisWishFolders = pgTable('video_analysis_wish_folders', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  analysisId: uuid('analysis_id').notNull().references(() => videoAnalyses.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [
  uniqueIndex('video_analysis_wish_folders_id_analysis').on(t.id, t.analysisId),
  uniqueIndex('video_analysis_wish_folders_one_name').on(t.analysisId, sql`lower(btrim(${t.name}))`),
  check('video_analysis_wish_folders_name_usable', sql`${t.name} is not null and btrim(${t.name}) <> '' and length(${t.name}) <= 60`),
]);

export const videoAnalysisWishItems = pgTable('video_analysis_wish_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  analysisId: uuid('analysis_id').notNull().references(() => videoAnalyses.id, { onDelete: 'cascade' }),
  folderId: uuid('folder_id').notNull(),
  sceneId: uuid('scene_id'),
  frameId: uuid('frame_id'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [
  foreignKey({ name: 'video_analysis_wish_items_folder_fk', columns: [t.folderId, t.analysisId], foreignColumns: [videoAnalysisWishFolders.id, videoAnalysisWishFolders.analysisId] }).onDelete('cascade'),
  foreignKey({ name: 'video_analysis_wish_items_scene_fk', columns: [t.sceneId, t.analysisId], foreignColumns: [videoAnalysisScenes.id, videoAnalysisScenes.analysisId] }).onDelete('cascade'),
  foreignKey({ name: 'video_analysis_wish_items_frame_fk', columns: [t.frameId, t.analysisId], foreignColumns: [videoAnalysisFrames.id, videoAnalysisFrames.analysisId] }).onDelete('cascade'),
  uniqueIndex('video_analysis_wish_items_one_scene').on(t.analysisId, t.sceneId).where(sql`${t.sceneId} is not null`),
  uniqueIndex('video_analysis_wish_items_one_frame').on(t.analysisId, t.frameId).where(sql`${t.frameId} is not null`),
  check('video_analysis_wish_items_one_thing', sql`(${t.sceneId} is null) <> (${t.frameId} is null)`),
]);

/* 0189 · sir's 10 December Look studio: a prompt per look (review → edit → lock; the locked ones are the Prompt
   library), the look drawn from it (with the actor photo it was tried on over), and the folder of looks. */
export const lookPrompts = pgTable('look_prompts', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  sceneKey: text('scene_key').notNull(),
  characterId: uuid('character_id').notNull(),
  costumeId: uuid('costume_id').references(() => costumes.id, { onDelete: 'set null' }),
  referenceLabel: text('reference_label').notNull(),
  lookNumber: smallint('look_number').notNull(),
  body: text('body').notNull(),
  edited: boolean('edited').notNull(),
  lockedAt: timestamp('locked_at', { withTimezone: true }),
  lockedBy: uuid('locked_by').references(() => users.id, { onDelete: 'restrict' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  unique('look_prompts_id_project_unique').on(t.id, t.projectId),
  unique('look_prompts_one_number').on(t.projectId, t.sceneKey, t.characterId, t.lookNumber),
  index('look_prompts_org_project_idx').on(t.orgId, t.projectId),
  foreignKey({ name: 'look_prompts_character_fk', columns: [t.characterId, t.projectId], foreignColumns: [characters.id, characters.projectId] }).onDelete('cascade'),
  check('look_prompts_scene_key_shape', sql`${t.sceneKey} is not null and ${t.sceneKey} ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$'`),
  check('look_prompts_reference_usable', sql`${t.referenceLabel} is not null and btrim(${t.referenceLabel}) <> '' and length(${t.referenceLabel}) <= 200`),
  check('look_prompts_number_range', sql`${t.lookNumber} is not null and ${t.lookNumber} between 1 and 99`),
  check('look_prompts_body_usable', sql`${t.body} is not null and btrim(${t.body}) <> '' and length(${t.body}) <= 4000`),
  check('look_prompts_lock_whole', sql`(${t.lockedAt} is null and ${t.lockedBy} is null) or (${t.lockedAt} is not null and ${t.lockedBy} is not null)`),
]);

export const lookRenders = pgTable('look_renders', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  promptId: uuid('prompt_id').notNull(),
  fileId: uuid('file_id').notNull().references(() => orgFiles.id, { onDelete: 'restrict' }),
  source: text('source').notNull(),
  generationId: uuid('generation_id').references(() => imageGenerations.id, { onDelete: 'restrict' }),
  prompt: text('prompt').notNull(),
  tryonPhotoKey: text('tryon_photo_key'),
  triedOnAt: timestamp('tried_on_at', { withTimezone: true }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [
  unique('look_renders_id_project_unique').on(t.id, t.projectId),
  unique('look_renders_one_per_prompt').on(t.promptId),
  index('look_renders_org_project_idx').on(t.orgId, t.projectId),
  foreignKey({ name: 'look_renders_prompt_fk', columns: [t.promptId, t.projectId], foreignColumns: [lookPrompts.id, lookPrompts.projectId] }).onDelete('cascade'),
  check('look_renders_source_whole', sql`(${t.source} is not null and ${t.source} = 'image_service' and ${t.generationId} is not null)
    or (${t.source} is not null and ${t.source} = 'sample_art' and ${t.generationId} is null)`),
  check('look_renders_prompt_usable', sql`${t.prompt} is not null and btrim(${t.prompt}) <> '' and length(${t.prompt}) <= 4000`),
  check('look_renders_tryon_whole', sql`(${t.tryonPhotoKey} is null and ${t.triedOnAt} is null)
    or (${t.tryonPhotoKey} is not null and ${t.triedOnAt} is not null
      and ${t.tryonPhotoKey} ~ '^orgs/[0-9a-f-]{36}/projects/[0-9a-f-]{36}/[0-9a-f]{64}$')`),
]);

export const lookBoardItems = pgTable('look_board_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  renderId: uuid('render_id').notNull(),
  variant: text('variant').notNull(),
  addedBy: uuid('added_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [
  unique('look_board_items_one_each').on(t.renderId, t.variant),
  index('look_board_items_org_project_idx').on(t.orgId, t.projectId),
  foreignKey({ name: 'look_board_items_render_fk', columns: [t.renderId, t.projectId], foreignColumns: [lookRenders.id, lookRenders.projectId] }).onDelete('cascade'),
  check('look_board_items_variant_valid', sql`${t.variant} is not null and ${t.variant} in ('look', 'box')`),
]);

/* ────────────────────────────────────────────────────────────────────────────
 * 0191 · A student's registration with their studio, and its approval (sir's
 * 10 December "Register as Student"). Constraints and the one policy — the
 * student, their named teacher and the studio's owners — in the migration.
 * ──────────────────────────────────────────────────────────────────────────*/

export const studentRegistrations = pgTable('student_registrations', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  institute: text('institute').notNull(),
  course: text('course').notNull(),
  yearOfStudy: text('year_of_study').notNull(),
  mentorId: uuid('mentor_id').references(() => users.id, { onDelete: 'set null' }),
  interests: text('interests').array().notNull(),
  goals: text('goals').array().notNull(),
  portfolioUrl: text('portfolio_url'),
  idFileStorageKey: text('id_file_storage_key').notNull(),
  idFileSha256: text('id_file_sha256').notNull(),
  idFileMediaType: text('id_file_media_type').notNull(),
  idFileByteSize: integer('id_file_byte_size').notNull(),
  idFileName: text('id_file_name').notNull(),
  adult: boolean('adult').notNull(),
  guardianName: text('guardian_name'),
  guardianEmail: text('guardian_email'),
  guardianPhone: text('guardian_phone'),
  guardianConsentAt: timestamp('guardian_consent_at', { withTimezone: true }),
  status: text('status').notNull(),
  submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull(),
  decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'restrict' }),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  declineReason: text('decline_reason'),
  createdAt,
  updatedAt,
}, (t) => [
  uniqueIndex('student_registrations_one_each').on(t.orgId, t.studentId),
  index('student_registrations_queue_idx').on(t.orgId, t.status, t.submittedAt),
  check('student_registrations_year_valid', sql`${t.yearOfStudy} is not null and ${t.yearOfStudy} in ('1st', '2nd', '3rd', '4th', 'Postgraduate')`),
  check('student_registrations_decision_whole', sql`(${t.status} is not null and ${t.status} = 'pending' and ${t.decidedBy} is null and ${t.decidedAt} is null and ${t.declineReason} is null)
    or (${t.status} is not null and ${t.status} = 'approved' and ${t.decidedBy} is not null and ${t.decidedAt} is not null and ${t.declineReason} is null)
    or (${t.status} is not null and ${t.status} = 'declined' and ${t.decidedBy} is not null and ${t.decidedAt} is not null
      and ${t.declineReason} is not null and btrim(${t.declineReason}) <> '' and length(${t.declineReason}) <= 1000)`),
]);

/* 0191 · A class join link: one live link per studio, kept only as the SHA-256 of its token, for 30 days at most.
 * A student account that opens it joins the studio as a viewer (app.student_join, in the migration). */
export const studentJoinLinks = pgTable('student_join_links', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt,
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  revokedBy: uuid('revoked_by').references(() => users.id, { onDelete: 'set null' }),
}, (t) => [
  uniqueIndex('student_join_links_token_hash').on(t.tokenHash),
  uniqueIndex('student_join_links_one_live').on(t.orgId).where(sql`${t.revokedAt} is null`),
  check('student_join_links_revoked_whole', sql`(${t.revokedAt} is null and ${t.revokedBy} is null)
    or (${t.revokedAt} is not null and ${t.revokedBy} is not null and ${t.createdAt} is not null and ${t.revokedAt} >= ${t.createdAt})`),
]);

/** 0216 · sir's Profile cards: one design per site page whose cards an admin restyled (shop, merch, ds, market, fl). Functions only. */
export const cmsPageCardDesigns = pgTable('cms_page_card_designs', {
  page: text('page').primaryKey(),
  design: jsonb('design').notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/*
 * 0227 · REFERENCE-ONLY PICTURES (sir, 14 December 2026). Every picture that has been on a mood board or in the
 * Image workspace, and every picture the studio's AI made from one, by sha256. Filled by triggers on the tables those
 * pictures live in and append-only; the portal's tables refuse a picture on it. Functions only.
 */
export const referenceOnlyPictures = pgTable('reference_only_pictures', {
  sha256: text('sha256').primaryKey(),
  origin: text('origin').notNull(),
  markedAt: timestamp('marked_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * 0234 · a picture generated from a mood board's notes: the `image_generations` receipt (model, prompt, tokens, cost),
 * the board it was drawn for, its framing, and the notes it was built from by identity — and (0239) which of them a
 * person changed before drawing. Append-only for the app; its bytes are marked reference-only by trigger.
 * `moodboard_images` stays human-only.
 */
export const moodboardGenerations = pgTable('moodboard_generations', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  moodboardId: uuid('moodboard_id').notNull().references(() => moodboards.id, { onDelete: 'cascade' }),
  generationId: uuid('generation_id').notNull().references(() => imageGenerations.id, { onDelete: 'no action' }),
  framing: text('framing').notNull(),
  notesUsed: jsonb('notes_used').notNull(),
  notesOmitted: integer('notes_omitted').notNull(),
  notesRepeated: integer('notes_repeated').notNull(),
  /** 0239 · the notes a person changed before this picture was drawn, by identity, as `notesUsed` names them. */
  pointsChanged: jsonb('points_changed').notNull().default(sql`'[]'::jsonb`),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
}, (t) => [
  unique('moodboard_generations_one_board').on(t.generationId),
  index('moodboard_generations_board').on(t.moodboardId, t.createdAt, t.id),
  index('moodboard_generations_org_idx').on(t.orgId),
  check('moodboard_generations_framing_valid', sql`${t.framing} in ('whole', 'detail', 'cloth', 'form')`),
  check('moodboard_generations_notes_used_listed',
    sql`case when jsonb_typeof(${t.notesUsed}) = 'array' then jsonb_array_length(${t.notesUsed}) > 0 else false end`),
  check('moodboard_generations_counts_valid', sql`${t.notesOmitted} >= 0 and ${t.notesRepeated} >= 0`),
  check('moodboard_generations_points_changed_used', sql`case when ${t.pointsChanged} is not null and jsonb_typeof(${t.pointsChanged}) = 'array'
    then not jsonb_path_exists(${t.pointsChanged}, '$[*] ? (@.type() != "object" || !(exists(@.pictureId)) || !(exists(@.source)) || !(exists(@.sourceId)))')
      and ${t.notesUsed} @> ${t.pointsChanged}
    else false end`),
]);

/** 0227 · the consent form: once per person and studio, per version of its words. Never edited or deleted by the app. */
export const referenceConsents = pgTable('reference_consents', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  version: text('version').notNull(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: 'reference_consents_pk', columns: [t.orgId, t.userId, t.version] }),
  check('reference_consents_version_shape', sql`${t.version} ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'`),
]);

/** 0227 · a Pinterest pin, board or profile a person keeps, shown with Pinterest's own embed. Only the address is kept. */
export const pinterestLinks = pgTable('pinterest_links', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  addedBy: uuid('added_by').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** The Pinterest mood board's board it is shown on; NULL is the person's own Pinterest tab on Moodboards. */
  referenceBoardId: uuid('reference_board_id').references((): AnyPgColumn => referenceBoards.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  url: text('url').notNull(),
  createdAt,
}, (t) => [
  uniqueIndex('pinterest_links_once_on_board').on(t.referenceBoardId, t.url).where(sql`${t.referenceBoardId} is not null`),
  uniqueIndex('pinterest_links_once_for_person').on(t.orgId, t.addedBy, t.url).where(sql`${t.referenceBoardId} is null`),
  check('pinterest_links_kind_valid', sql`${t.kind} in ('pin', 'board', 'profile')`),
]);

/**
 * 0228 · the words of sir's designed pages (the Home page, About us, Innovations), typed in place in Live editing:
 * only the texts that differ from the design's own, by the key the page gives each text. `draft` is NULL when there is
 * no draft. Functions only: anyone reads the published words through app.site_words, an admin with Content saves.
 */
export const siteWords = pgTable('site_words', {
  page: text('page').primaryKey(),
  words: jsonb('words').notNull().default(sql`'{}'::jsonb`),
  draft: jsonb('draft'),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  publishedAt: timestamp('published_at', { withTimezone: true }),
});

/*
 * 0229 · SIR'S FASHION LAW LIBRARY (16 December 2026): what one person keeps while they use it. The library itself is
 * sir's text in the API (apps/api/src/fashion-law/library-data.ts); a chapter is named by its code. Every table is the
 * studio AND the acting user (app.actor()), so nothing here is a colleague's to read.
 */

/** 0229 · the design being filed (with its matter), the notice letter and the "If someone copies you" checklist. */
export const lawDrafts = pgTable('law_drafts', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  body: jsonb('body').notNull(),
  updatedAt,
}, (t) => [
  primaryKey({ name: 'law_drafts_pk', columns: [t.orgId, t.userId, t.kind] }),
  check('law_drafts_kind_valid', sql`${t.kind} in ('dossier', 'letter', 'checks')`),
  check('law_drafts_body_object', sql`jsonb_typeof(${t.body}) = 'object'`),
]);

/** 0229 · a matter put aside by "Start a new design", under the id it was started with. Always named. */
export const lawMatters = pgTable('law_matters', {
  id: uuid('id').primaryKey(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  matter: jsonb('matter').notNull(),
  putAsideAt: timestamp('put_aside_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('law_matters_matter_named', sql`jsonb_typeof(${t.matter}) = 'object'
    and coalesce(jsonb_typeof(${t.matter} -> 'name'), '') = 'string'
    and btrim(coalesce(${t.matter} ->> 'name', '')) <> ''`),
]);

/** 0229 · an answer saved from the thread: who wrote it (the library, or which model) and the chapters it came from. */
export const lawAnswers = pgTable('law_answers', {
  id: uuid('id').primaryKey(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  chapters: text('chapters').array().notNull(),
  matter: text('matter').notNull().default(''),
  writtenBy: text('written_by').notNull(),
  modelLabel: text('model_label'),
  askedOn: date('asked_on').notNull(),
  savedAt: timestamp('saved_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('law_answers_person').on(t.orgId, t.userId, t.savedAt.desc()),
  check('law_answers_question_usable', sql`btrim(${t.question}) <> '' and length(${t.question}) <= 1000`),
  check('law_answers_answer_usable', sql`btrim(${t.answer}) <> '' and length(${t.answer}) <= 8000`),
  check('law_answers_chapters_are_codes', sql`cardinality(${t.chapters}) between 1 and 8
    and coalesce(array_ndims(${t.chapters}), 0) = 1
    and cardinality(string_to_array(array_to_string(${t.chapters}, '|'), '|')) = cardinality(${t.chapters})
    and array_to_string(${t.chapters}, '|') ~ '^[A-Z]{2}-[0-9A-Za-z-]{1,12}(\\|[A-Z]{2}-[0-9A-Za-z-]{1,12})*$'`),
  check('law_answers_matter_short', sql`length(${t.matter}) <= 200`),
  check('law_answers_written_by_valid', sql`${t.writtenBy} in ('library', 'model')`),
  check('law_answers_model_named_iff_model', sql`(${t.writtenBy} <> 'model' or (${t.modelLabel} is not null and btrim(${t.modelLabel}) <> ''))
    and (${t.writtenBy} <> 'library' or ${t.modelLabel} is null)`),
]);

/** 0229 · a picture added to a dossier or a matter, by its bytes' sha256; the bytes are in storage under fashion-law/<org>/<sha256>. */
export const lawImages = pgTable('law_images', {
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sha256: text('sha256').notNull(),
  mediaType: text('media_type').notNull(),
  bytes: integer('bytes').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  /** Where the picture is stored, derived: a studio's closing deletes it with every other storage_key. */
  storageKey: text('storage_key').generatedAlwaysAs(
    (): ReturnType<typeof sql> => sql`'fashion-law/' || org_id::text || '/' || sha256`,
  ),
}, (t) => [
  primaryKey({ name: 'law_images_pk', columns: [t.orgId, t.userId, t.sha256] }),
  check('law_images_sha256_shape', sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
  check('law_images_media_type_valid', sql`${t.mediaType} = 'image/jpeg'`),
  check('law_images_size_sane', sql`${t.bytes} between 1 and 4194304 and ${t.width} between 1 and 4000 and ${t.height} between 1 and 4000`),
]);

/**
 * 0229 · a dossier sent for review — to the Styleit team or the Admin, who answer it in the CMS's Consult us — or
 * downloaded to hand a lawyer, which is recorded only. The sender never edits it (UPDATE is revoked); the reply goes
 * through app.cms_law_review_move.
 */
export const lawReviews = pgTable('law_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  recipient: text('recipient').notNull(),
  matterName: text('matter_name').notNull(),
  title: text('title').notNull().default(''),
  note: text('note').notNull().default(''),
  dossier: jsonb('dossier').notNull(),
  status: text('status').notNull(),
  reply: text('reply'),
  repliedAt: timestamp('replied_at', { withTimezone: true }),
  repliedBy: uuid('replied_by').references(() => users.id, { onDelete: 'set null' }),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('law_reviews_person').on(t.orgId, t.userId, t.sentAt.desc()),
  index('law_reviews_inbox').on(t.sentAt.desc()).where(sql`${t.recipient} <> 'lawyer'`),
  check('law_reviews_recipient_valid', sql`${t.recipient} in ('styleit', 'admin', 'lawyer')`),
  check('law_reviews_matter_named', sql`btrim(${t.matterName}) <> '' and length(${t.matterName}) <= 200`),
  check('law_reviews_words_short', sql`length(${t.title}) <= 200 and length(${t.note}) <= 2000`),
  check('law_reviews_dossier_object', sql`jsonb_typeof(${t.dossier}) = 'object'`),
  check('law_reviews_status_valid', sql`${t.status} in ('sent', 'in_review', 'reviewed', 'downloaded')`),
  check('law_reviews_lawyer_is_downloaded', sql`(${t.recipient} = 'lawyer') = (${t.status} = 'downloaded')`),
  check('law_reviews_reply_iff_reviewed', sql`(${t.status} = 'reviewed' and ${t.reply} is not null and btrim(${t.reply}) <> '' and length(${t.reply}) <= 4000
      and ${t.repliedAt} is not null and ${t.repliedBy} is not null)
    or (${t.status} <> 'reviewed' and ${t.reply} is null and ${t.repliedAt} is null and ${t.repliedBy} is null)`),
]);

/*
 * 0232 · SIR'S COSTUME ASSISTANT, VERSION 1 (design/uploads/assistant-v1-19-dec.html). The platform's, not an
 * organisation's: one library, one set of menus and one bot that every visitor talks to. Functions only: the chat reads
 * app.assistant_snapshot, and every admin read and write is an app.cms_assistant_* function. The CHECKs are in the
 * migration and proved in constraints.test.ts.
 */

/**
 * 0242 · A WEBSITE THE ASSISTANT SERVES (sir's RAG blueprint §11). The first, `home`, is this app ("Costume AI"), with
 * no address of its own (NULL: the app's, which the API knows). Every other has an origin, the origins allowed to show
 * it, an opaque public id for the embed line and a secret key kept only as its sha256. Settings, menus, lanes, page
 * openings and library projects are each a website's.
 */
export const assistantWebsites = pgTable('assistant_websites', {
  id: uuid('id').primaryKey().defaultRandom(),
  publicId: text('public_id').notNull(),
  name: text('name').notNull(),
  address: text('address'),
  origins: text('origins').array().notNull(),
  home: boolean('home').notNull(),
  status: text('status').notNull(),
  keyHash: text('key_hash'),
  keyHint: text('key_hint'),
  keyMadeAt: timestamp('key_made_at', { withTimezone: true }),
  dailyLimit: integer('daily_limit').notNull(),
  usageDay: date('usage_day'),
  usageCount: integer('usage_count').notNull(),
  position: integer('position').notNull(),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt,
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
}, (t) => [
  uniqueIndex('assistant_websites_public_id_once').on(t.publicId),
  uniqueIndex('assistant_websites_name_once').on(sql`lower(btrim(${t.name}))`),
  uniqueIndex('assistant_websites_one_home').on(t.home).where(sql`${t.home}`),
]);

/** 0242 · "Publish": a website's settings, lines, menus, lanes and page openings frozen as version N. Never changed. */
export const assistantWebsiteVersions = pgTable('assistant_website_versions', {
  websiteId: uuid('website_id').notNull().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  config: jsonb('config').notNull(),
  digest: text('digest').notNull(),
  publishedBy: uuid('published_by').references(() => users.id, { onDelete: 'set null' }),
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: 'assistant_website_versions_pkey', columns: [t.websiteId, t.version] }),
]);

/** 0232 · his tab 06 Basics, whether the bot is on the site, and his tab 05 lines by key. 0242: one row per website. */
export const assistantSettings = pgTable('assistant_settings', {
  websiteId: uuid('website_id').primaryKey().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
  bot: text('bot').notNull(),
  idleSeconds: integer('idle_seconds').notNull(),
  contactHref: text('contact_href').notNull(),
  maxFileMb: integer('max_file_mb').notNull(),
  topicWords: text('topic_words').notNull(),
  onSite: boolean('on_site').notNull(),
  messages: jsonb('messages').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
});

/**
 * 0245 · sir's tab 07 "Output and letterhead", one row per website (made on its first save or first written answer):
 * whether answers are written from the sources by the model, how a long one is delivered, the PDF's letterhead, and
 * the month's AI spend against the website's cap. Read and written by functions only.
 */
export const assistantOutputs = pgTable('assistant_outputs', {
  websiteId: uuid('website_id').primaryKey().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
  aiAnswers: boolean('ai_answers').notNull(),
  longAs: text('long_as').notNull(),
  longPages: integer('long_pages').notNull(),
  company: text('company').notNull(),
  tagline: text('tagline').notNull(),
  address: text('address').notNull(),
  web: text('web').notNull(),
  accent: text('accent').notNull(),
  paper: text('paper').notNull(),
  pageNumbers: boolean('page_numbers').notNull(),
  sourcesTable: boolean('sources_table').notNull(),
  footer: text('footer').notNull(),
  signOff: text('sign_off').notNull(),
  confidential: text('confidential').notNull(),
  aiCapUsd: numeric('ai_cap_usd', { precision: 10, scale: 2 }).notNull(),
  aiMonth: date('ai_month'),
  aiSpentUsd: numeric('ai_spent_usd', { precision: 14, scale: 6 }).notNull(),
  aiCalls: integer('ai_calls').notNull(),
  aiUnpriced: integer('ai_unpriced').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
});

/** 0232 · every library item belongs to one project; the first by position is the default. */
export const assistantProjects = pgTable('assistant_projects', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  position: integer('position').notNull(),
  createdAt,
  /** 0242 · the website whose library this is. */
  websiteId: uuid('website_id').notNull().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
}, (t) => [
  uniqueIndex('assistant_projects_name_once').on(t.websiteId, sql`lower(btrim(${t.name}))`),
]);

/** 0232 · his tab 03: a menu path ("Group › Page"), the keywords that link to it, and an address in this app. */
export const assistantMenus = pgTable('assistant_menus', {
  id: uuid('id').primaryKey().defaultRandom(),
  path: text('path').notNull(),
  keywords: text('keywords').notNull().default(''),
  href: text('href').notNull(),
  position: integer('position').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
  /** 0242 · the website this is a menu of. */
  websiteId: uuid('website_id').notNull().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
}, (t) => [
  uniqueIndex('assistant_menus_on_website').on(t.websiteId, t.id),
]);

/** 0232 · a lane reads the items under its menus (and those in all places), or everything. */
export const assistantLanes = pgTable('assistant_lanes', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  everything: boolean('everything').notNull(),
  menuIds: uuid('menu_ids').array().notNull().default(sql`'{}'::uuid[]`),
  position: integer('position').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
  /** 0242 · the website whose lane this is; its menus are that website's (a trigger refuses another's). */
  websiteId: uuid('website_id').notNull().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
});

/** 0232 · his tab 04: what the bot says first on a pathname (`match`), its quick questions, and the page's menu. */
export const assistantPages = pgTable('assistant_pages', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  match: text('match').notNull(),
  /** 0242 · a menu of the page's own website: the composite key below, which empties only this column. */
  menuId: uuid('menu_id'),
  opening: text('opening').notNull(),
  quick: text('quick').array().notNull().default(sql`'{}'::text[]`),
  position: integer('position').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
  /** 0242 · the website this page is on. */
  websiteId: uuid('website_id').notNull().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
}, (t) => [
  uniqueIndex('assistant_pages_match_once').on(t.websiteId, t.match),
  // ON DELETE SET NULL (menu_id) — the column list is in the migration; drizzle cannot spell it.
  foreignKey({ name: 'assistant_pages_menu_on_website_fk', columns: [t.websiteId, t.menuId], foreignColumns: [assistantMenus.websiteId, assistantMenus.id] }),
]);

/**
 * 0232 · the library: a note or a file's text, where it belongs (`everywhere`, or `menuIds`), and its passages, cut
 * once when it was added. `source` is `guide:<page key>` for a note imported from the app's own help.
 */
export const assistantItems = pgTable('assistant_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  projectId: uuid('project_id').notNull().references(() => assistantProjects.id, { onDelete: 'restrict' }),
  title: text('title').notNull(),
  kind: text('kind').notNull(),
  everywhere: boolean('everywhere').notNull(),
  menuIds: uuid('menu_ids').array().notNull().default(sql`'{}'::uuid[]`),
  status: text('status').notNull(),
  bytes: integer('bytes').notNull(),
  source: text('source'),
  body: text('body').notNull().default(''),
  passages: text('passages').array().notNull().default(sql`'{}'::text[]`),
  /** A PDF's: the page of each passage, one for one with `passages`; null for an item that names no pages. */
  passagePages: integer('passage_pages').array(),
  /** A read file's: lines left out for repeating down its pages, and passages left out for repeating; null for a note. */
  cleanedLines: integer('cleaned_lines'),
  cleanedPassages: integer('cleaned_passages'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt,
  updatedAt,
  /** 0247 · who may be answered from it: 'everyone', 'members' (signed in) or 'staff'. Removed before the search for anyone else. */
  visibility: text('visibility').notNull().default('everyone'),
}, (t) => [
  uniqueIndex('assistant_items_source_once').on(t.source).where(sql`${t.source} is not null`),
  index('assistant_items_library').on(t.projectId, t.createdAt.desc()),
]);

/** 0244 · a website's choices for saved chats, a visitor's files, where answers come from, and the chat's look. No row: the defaults. */
export const assistantChatSettings = pgTable('assistant_chat_settings', {
  websiteId: uuid('website_id').primaryKey().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
  chatsPer: text('chats_per').notNull(),
  keepDays: integer('keep_days').notNull(),
  filesOn: text('files_on').notNull(),
  answerFrom: text('answer_from').notNull(),
  visitorFileMb: integer('visitor_file_mb').notNull(),
  memberFileMb: integer('member_file_mb').notNull(),
  look: jsonb('look').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
});

/** 0244 · one saved conversation: a signed-in user's OR a visitor's (the sha256 of their browser's random id), on one page or the whole website. */
export const assistantChats = pgTable('assistant_chats', {
  id: uuid('id').primaryKey().defaultRandom(),
  websiteId: uuid('website_id').notNull().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  visitorHash: text('visitor_hash'),
  pageKey: text('page_key').notNull(),
  title: text('title').notNull(),
  createdAt,
  updatedAt,
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
}, (t) => [
  index('assistant_chats_expiry').on(t.expiresAt),
]);

/** 0244 · a chat's lines in order; a bot line keeps what its reply showed. */
export const assistantChatMessages = pgTable('assistant_chat_messages', {
  chatId: uuid('chat_id').notNull().references(() => assistantChats.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  role: text('role').notNull(),
  text: text('text').notNull(),
  sources: jsonb('sources'),
  createdAt,
}, (t) => [
  primaryKey({ name: 'assistant_chat_messages_pkey', columns: [t.chatId, t.position] }),
]);

/** 0244 · a file a visitor added to a chat, read in the background page by page. */
export const assistantChatFiles = pgTable('assistant_chat_files', {
  id: uuid('id').primaryKey(),
  chatId: uuid('chat_id').notNull().references(() => assistantChats.id, { onDelete: 'cascade' }),
  pageKey: text('page_key').notNull(),
  name: text('name').notNull(),
  kind: text('kind').notNull(),
  bytes: bigint('bytes', { mode: 'number' }).notNull(),
  storageKey: text('storage_key').notNull(),
  status: text('status').notNull(),
  reason: text('reason'),
  pagesDone: integer('pages_done').notNull(),
  pagesTotal: integer('pages_total'),
  passages: integer('passages').notNull(),
  createdAt,
  updatedAt,
  /** 0246 · a voice note's length in whole seconds, once known; NULL for every other kind. */
  seconds: integer('seconds'),
});

/** The full-text vector of a passage: generated by Postgres from its text, never written. */
const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

/** 0244 · a read file's passages with their pages; `tsv` is generated ('simple') and searched through its GIN index. */
export const assistantChatChunks = pgTable('assistant_chat_chunks', {
  fileId: uuid('file_id').notNull().references(() => assistantChatFiles.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  pageNo: integer('page_no').notNull(),
  text: text('text').notNull(),
  tsv: tsvector('tsv').generatedAlwaysAs(sql`to_tsvector('simple'::regconfig, text)`),
}, (t) => [
  primaryKey({ name: 'assistant_chat_chunks_pkey', columns: [t.fileId, t.position] }),
]);

/**
 * 0243 · THE HUMAN ASSISTANT (the client's assistant v2, tab 08): the voice at the bottom of the chat corner, her name,
 * her lines, how she sounds and what she may do. One row per website, as assistant_settings (0242): every website has
 * one from the moment it is made (a trigger on assistant_websites), and loses it with the website. Every other column
 * NOT NULL with his default. Functions only: the corner reads app.human_assistant(website), the admin
 * app.cms_human_assistant*. The CHECKs are in the migration and proved in constraints.test.ts.
 */
export const humanAssistant = pgTable('human_assistant', {
  websiteId: uuid('website_id').primaryKey().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
  name: text('name').notNull().default('Meera'),
  greeting: text('greeting').notNull()
    .default('Hello, I am {name}. Take your time. Ask me anything, or tell me what you would like to do.'),
  quietLine: text('quiet_line').notNull()
    .default('Take your time. I am still here. I can say that again, make a PDF report, or connect you with our team.'),
  lang: text('lang').notNull().default('en-IN'),
  voice: text('voice').notNull().default(''),
  rate: numeric('rate', { precision: 3, scale: 2 }).notNull().default('0.9'),
  pitch: numeric('pitch', { precision: 3, scale: 2 }).notNull().default('1'),
  pauseMs: integer('pause_ms').notNull().default(600),
  patienceSeconds: integer('patience_seconds').notNull().default(12),
  mayOpen: boolean('may_open').notNull().default(true),
  mayReport: boolean('may_report').notNull().default(true),
  mayTeam: boolean('may_team').notNull().default(true),
  showText: boolean('show_text').notNull().default(true),
  updatedAt,
  /** 0246 · 'browser' (free) or 'natural' (the speech service's voice, while the platform's switch is on). */
  voiceSource: text('voice_source').notNull().default('browser'),
});

/**
 * 0246 · A WEBSITE'S VOICE NOTES (the client's assistant v2, tab 10): the largest (MB) and longest (minutes) note a
 * person may send in the chat, and whether an anonymous visitor and a signed-in member may. No row: his defaults
 * (5 MB, 10 minutes, visitors off, members on). Functions only; the CHECKs are in the migration.
 */
export const assistantVoiceNotes = pgTable('assistant_voice_notes', {
  websiteId: uuid('website_id').primaryKey().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
  maxMb: integer('max_mb').notNull(),
  maxMinutes: integer('max_minutes').notNull(),
  forVisitors: boolean('for_visitors').notNull(),
  forMembers: boolean('for_members').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
});

/**
 * 0247 · MENU LINKS (the client's assistant v2, tab 11): two menus of one website joined, with a name and the reason
 * they belong together. A lane that reads one reads the other, and a menu offered under "You could also visit" brings
 * the menu linked to it. Never a menu with itself, one link per pair in either order (a unique index over the least
 * and the greatest), and both menus of the link's own website (composite foreign keys, cascading). Functions only.
 */
export const assistantMenuLinks = pgTable('assistant_menu_links', {
  id: uuid('id').primaryKey().defaultRandom(),
  websiteId: uuid('website_id').notNull().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
  menuA: uuid('menu_a').notNull(),
  menuB: uuid('menu_b').notNull(),
  name: text('name').notNull(),
  reason: text('reason').notNull(),
  position: integer('position').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
});

/**
 * 0247 · A WEBSITE'S ANSWER OPTIONS AND ITS RULES (tabs 09 and 10), one row per website, made on its first save. No row
 * is the defaults (app.assistant_rules_default): every option on, and the client's own steps as the rules. Functions only.
 */
export const assistantRules = pgTable('assistant_rules', {
  websiteId: uuid('website_id').primaryKey().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
  pageFirst: boolean('page_first').notNull(),
  menuSuggestions: boolean('menu_suggestions').notNull(),
  menuLinks: boolean('menu_links').notNull(),
  followUps: boolean('follow_ups').notNull(),
  visitorFiles: boolean('visitor_files').notNull(),
  voiceNotes: boolean('voice_notes').notNull(),
  pastedLinks: boolean('pasted_links').notNull(),
  rulesText: text('rules_text').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
});

/**
 * 0248 · SHARE AND THE DEMO PAGE (the client's assistant v2, tabs 13 and 15): one row per website once its admin saves
 * the tab (none reads as the defaults), the demo page's video tutorials in their order, and a visitor's demo request,
 * which is also a lead in cms_leads. Functions only; the CHECKs are in the migration and proved in constraints.test.ts.
 */
export const assistantShare = pgTable('assistant_share', {
  websiteId: uuid('website_id').primaryKey().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
  teamEmail: text('team_email').notNull(),
  teamWhatsapp: text('team_whatsapp').notNull(),
  buttons: text('buttons').array().notNull(),
  layout: text('layout').notNull(),
  demoHeading: text('demo_heading').notNull(),
  demoIntro: text('demo_intro').notNull(),
  demoSlots: text('demo_slots').array().notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt,
});

/** 0248 · a video on the demo page: YouTube or Vimeo, never an upload. Its identity is its id; `position` is only its order. */
export const assistantTutorials = pgTable('assistant_tutorials', {
  id: uuid('id').primaryKey().defaultRandom(),
  websiteId: uuid('website_id').notNull().references(() => assistantWebsites.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  duration: text('duration').notNull(),
  menu: text('menu').notNull(),
  url: text('url').notNull(),
  description: text('description').notNull(),
  position: integer('position').notNull(),
  createdAt,
  updatedAt,
}, (t) => [
  index('assistant_tutorials_order').on(t.websiteId, t.position, t.createdAt, t.id),
]);

/** 0248 · a visitor's request from a website's demo page; the website is kept by name too, for after it is removed. */
export const assistantDemoRequests = pgTable('assistant_demo_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  websiteId: uuid('website_id').references(() => assistantWebsites.id, { onDelete: 'set null' }),
  websiteName: text('website_name').notNull(),
  name: text('name').notNull(),
  email: text('email'),
  phone: text('phone'),
  slot: text('slot').notNull(),
  interest: text('interest'),
  note: text('note'),
  createdAt,
});

/** 0248 · a web page a person pasted the link of in a chat, read once, kept with the chat for its later questions. */
export const assistantChatLinks = pgTable('assistant_chat_links', {
  chatId: uuid('chat_id').notNull().references(() => assistantChats.id, { onDelete: 'cascade' }),
  url: text('url').notNull(),
  title: text('title').notNull(),
  text: text('text').notNull(),
  readAt: timestamp('read_at', { withTimezone: true }).notNull(),
}, (t) => [
  primaryKey({ name: 'assistant_chat_links_pkey', columns: [t.chatId, t.url] }),
]);
