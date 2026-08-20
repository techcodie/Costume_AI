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
  sceneId: uuid('scene_id').references(() => scenes.id, { onDelete: 'set null' }),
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
  index('scene_analyses_scene_idx').on(t.sceneId),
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

export const ALL_TABLES = [
  orgs, users, memberships, projects, scripts, scenes,
  characters, characterAliases, sceneCharacters, sceneAnalyses,
  jobsAudit, usageEvents, breakdownOperations, rateCards, scriptParseEvents,
] as const;
