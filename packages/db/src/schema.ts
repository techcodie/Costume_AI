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
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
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
  createdAt,
}, (t) => [
  check('orgs_org_id_is_self', sql`${t.orgId} = ${t.id}`),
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
}, (t) => [
  uniqueIndex('users_email_key').on(t.email),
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

export const projects = pgTable('projects', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  productionHouse: text('production_house'),
  format: text('format'),
  genre: text('genre').array(),
  /** Cast list the production typed in. Seeds alias resolution; never authoritative. */
  castInput: text('cast_input').array(),
  songsCount: integer('songs_count'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('projects_org_idx').on(t.orgId),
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

  createdAt,
  updatedAt,
}, (t) => [
  index('character_measurements_org_idx').on(t.orgId),
  uniqueIndex('character_measurements_character_key').on(t.characterId),
  check('character_measurements_unit_valid', sql`${t.preferredUnit} in ('cm','in')`),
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
    and (${t.thighCm} is null or ${t.thighCm} >= 0)`,
  ),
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
   * Optional. A costume can be a general character look with no single scene,
   * or tied to one — set null (not cascaded) if the scene is later removed,
   * because the costume itself is still real work product.
   */
  sceneId: uuid('scene_id').references(() => scenes.id, { onDelete: 'set null' }),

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
       'knee','ankle','length')`,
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
  sceneId: uuid('scene_id').references(() => scenes.id, { onDelete: 'set null' }),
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
       'knee','ankle','length')`,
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
       'knee','ankle','length')`,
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
       'knee','ankle','length')`,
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
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
}, (t) => [
  index('moodboards_org_idx').on(t.orgId),
  index('moodboards_project_idx').on(t.projectId),
  index('moodboards_character_idx').on(t.characterId),
  index('moodboards_script_idx').on(t.scriptId),
  check('moodboards_subject_kind_valid', sql`${t.subjectKind} in ('character','costume')`),
  /** TOTAL BY CONSTRUCTION: `subjectKind` is NOT NULL, and `is null`/
   * `is not null` never themselves evaluate to UNKNOWN — every leaf is TRUE
   * or FALSE, so no "is null or" arm is needed for this one to be sound. */
  check('moodboards_subject_matches_kind', sql`
    (${t.subjectKind} = 'character' and ${t.characterId} is not null
      and ${t.scriptId} is null and ${t.costumeKey} is null)
    or (${t.subjectKind} = 'costume' and ${t.characterId} is null
      and ${t.scriptId} is not null and ${t.costumeKey} is not null)`),
  /** NULL first: a character board has no costume key, and that is not the
   * row this exists to refuse. */
  check('moodboards_costume_key_shape',
    sql`${t.costumeKey} is null or ${t.costumeKey} ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'`),
  check('moodboards_name_present',
    sql`length(btrim(${t.name})) > 0 and length(${t.name}) <= 120`),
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

/** The five product types the brief named — closed, so a web-layer lookup
 * (icon, template garment) can never miss a case silently. */
export const MERCHANDISE_PRODUCT_TYPES = ['tshirt', 'hoodie', 'sweatshirt', 'pyjama', 'bag'] as const;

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
    sql`${t.productType} in ('tshirt', 'hoodie', 'sweatshirt', 'pyjama', 'bag')`),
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
