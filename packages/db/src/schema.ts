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
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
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
   * the tool past draft two. When draft 4 arrives, `user_overrides` is
   * reattached by: fingerprint, then (slug_fingerprint, slug_occurrence), then
   * position. `scene_index` cannot do this — inserting one scene on page 10
   * shifts every index after it.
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
  userOverrides: jsonb('user_overrides').notNull().default(sql`'{}'::jsonb`),

  /** parsed | manual | merged. How this row came to exist. */
  origin: text('origin').notNull().default('parsed'),
  mergedFrom: uuid('merged_from').array(),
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
  check('scenes_origin_valid', sql`${t.origin} in ('parsed','manual','merged')`),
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
  firstSceneId: uuid('first_scene_id').references(() => scenes.id, { onDelete: 'set null' }),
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
  sceneId: uuid('scene_id').notNull().references(() => scenes.id, { onDelete: 'cascade' }),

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
  createdAt,
}, (t) => [
  index('scene_analyses_org_idx').on(t.orgId),
  index('scene_analyses_scene_idx').on(t.sceneId),
  uniqueIndex('scene_analyses_one_current')
    .on(t.sceneId)
    .where(sql`${t.isCurrent}`),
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

export const ALL_TABLES = [
  orgs, users, memberships, projects, scripts, scenes,
  characters, characterAliases, sceneCharacters, characterMeasurements, costumes,
  sceneAnalyses, jobsAudit, usageEvents,
] as const;
