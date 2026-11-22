/**
 * THE API'S TWIN OF THE WEB REGISTRY (Update 5, Prompt 15a; D53).
 *
 * `apps/web/lib/entities.ts` builds every link to a record. This file says,
 * for the same kinds, where each record lives: its table, the column a person
 * knows it by, the production it belongs to, and the record a link to it is
 * addressed under. Search (15c), the Connected rails (15b) and a chip's read
 * all come from here, so a kind cannot be findable under one name and linked
 * under another.
 *
 * ── THE KEYS ARE THE WEB'S KEYS ──
 *
 * The two files are separate because the web's Next build compiles nothing
 * outside apps/web. `test/entities.test.ts` holds the two key lists equal.
 *
 * ── NO org_id PREDICATE, ANYWHERE ──
 *
 * Every table here carries the one org-isolation policy (packages/db
 * test/rls.test.ts), so each read is inside the caller's organisation with no
 * extra predicate — and a record of another organisation is absent, exactly as
 * one that never existed. The published copies (leads) are readable across
 * studios by design (D15) and only while published.
 *
 * ── SQL BUILT FROM CONSTANTS ONLY ──
 *
 * The fragments below are fixed text in this file. Values — an id, a query —
 * always travel as bound parameters ($1, $2), never inside the text.
 */
import type { OrgTx } from './org-context.js';

export const ENTITY_KEYS = [
  'production', 'character', 'performer', 'costume', 'vendor', 'tailor-request',
  'moodboard', 'specification', 'scene', 'script',
  'lead', 'own-lead', 'house', 'talent', 'listing', 'assignment', 'design-request',
  'merch-collection', 'merch-product', 'merch-bundle', 'merch-design',
  'tech-pack', 'voucher', 'sales-bill', 'purchase-order', 'shipment', 'pattern',
  'kb-article', 'glossary-term', 'discussion-group', 'transcript',
  'location', 'song', 'brand-deal', 'team-member', 'family',
  // Update 5, Prompt 16a: a member of the studio, for the control room's people changes in the activity log.
  'member',
  // Update 5, Prompt 15c: the kinds ⌘K used to fetch as whole lists in the browser.
  'material-request', 'inventory-item', 'quote', 'styling', 'law', 'research-note', 'client', 'closet-item', 'brand',
  'shop-bookmark', 'saved-article',
] as const;

export type EntityKey = (typeof ENTITY_KEYS)[number];

export function isEntityKey(value: string): value is EntityKey {
  return (ENTITY_KEYS as readonly string[]).includes(value);
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SCENE_KEY = /^(p|m|a):[0-9a-z]+$/;

/** Where one kind of record lives. Every string is SQL over the alias `t`. */
export interface EntitySource {
  kind: EntityKey;
  /** The table, aliased `t` (a join where the record's production is a hop away). */
  from: string;
  /** What a person knows the record by. */
  label: string;
  /** The production it belongs to, or null for a studio-wide record. */
  project: string | null;
  /** The identity a link to it is addressed under (registry `parent`), or null. */
  parent: string | null;
  /** What "newest" means for it: `updated_at`, or `created_at` where a row is never edited. */
  updated: string;
  /** The column ⌘K searches, with a trigram index in 0132 (Appendix H "Searched on"). Null: not searched. */
  search: string | null;
  /** A condition every read adds (a retired workshop is still readable; a hidden lead is not). */
  where?: string;
}

/** Scenes are not here: a scene is a key into a script's breakdown, resolved by the scene routes. */
export const ENTITY_SOURCES: Readonly<Record<Exclude<EntityKey, 'scene'>, EntitySource>> = {
  production: { kind: 'production', from: 'projects t', label: 't.title', project: 't.id', parent: null, updated: 't.updated_at', search: 't.title' },
  character: { kind: 'character', from: 'characters t', label: 't.canonical_name', project: 't.project_id', parent: null, updated: 't.created_at', search: 't.canonical_name' },
  performer: { kind: 'performer', from: 'performers t', label: 't.name', project: null, parent: null, updated: 't.updated_at', search: 't.name' },
  costume: {
    kind: 'costume', from: 'costumes t',
    label: "t.name || coalesce(' · ' || t.variation_label, '')", project: 't.project_id', parent: 't.character_id::text',
    updated: 't.updated_at', search: 't.name',
  },
  vendor: { kind: 'vendor', from: 'vendors t', label: 't.name', project: null, parent: null, updated: 't.updated_at', search: 't.name' },
  'tailor-request': { kind: 'tailor-request', from: 'tailor_requests t', label: 't.subject', project: 't.project_id', parent: null, updated: 't.updated_at', search: 't.subject' },
  moodboard: { kind: 'moodboard', from: 'moodboards t', label: 't.name', project: 't.project_id', parent: null, updated: 't.updated_at', search: 't.name' },
  specification: { kind: 'specification', from: 'measurement_specifications t', label: 't.name', project: 't.project_id', parent: null, updated: 't.updated_at', search: 't.name' },
  script: {
    kind: 'script', from: 'scripts t', label: "coalesce(t.filename, 'Untitled script')", project: 't.project_id', parent: null,
    updated: 't.updated_at', search: 't.filename',
  },
  lead: { kind: 'lead', from: 'public_leads t', label: 't.title', project: null, parent: null, updated: 't.updated_at', search: 't.title' },
  'own-lead': { kind: 'own-lead', from: 'leads t', label: 't.title', project: null, parent: null, updated: 't.updated_at', search: 't.title' },
  house: { kind: 'house', from: 'production_houses t', label: 't.name', project: null, parent: null, updated: 't.updated_at', search: 't.name' },
  talent: { kind: 'talent', from: 'talent_profiles t', label: 't.name', project: null, parent: null, updated: 't.updated_at', search: 't.name' },
  listing: { kind: 'listing', from: 'market_listings t', label: 't.title', project: null, parent: null, updated: 't.updated_at', search: 't.title' },
  assignment: { kind: 'assignment', from: 'assignments t', label: 't.title', project: 't.project_id', parent: null, updated: 't.updated_at', search: 't.title' },
  'design-request': {
    kind: 'design-request', from: 'design_requests t', label: "'Design request · ' || left(t.requested_changes, 60)", project: 't.project_id', parent: null,
    updated: 't.updated_at', search: null,
  },
  'merch-collection': { kind: 'merch-collection', from: 'merchandise_collections t', label: 't.name', project: 't.project_id', parent: null, updated: 't.updated_at', search: null },
  'merch-product': {
    kind: 'merch-product', from: 'merchandise_products t join merchandise_collections c on c.id = t.collection_id',
    label: 't.name', project: 'c.project_id', parent: 't.collection_id::text', updated: 't.created_at', search: 't.name',
  },
  'merch-bundle': {
    kind: 'merch-bundle', from: 'merchandise_bundles t join merchandise_collections c on c.id = t.collection_id',
    label: 't.name', project: 'c.project_id', parent: 't.collection_id::text', updated: 't.updated_at', search: null,
  },
  'merch-design': {
    kind: 'merch-design', from: 'merchandise_designs t join merchandise_products p on p.id = t.product_id join merchandise_collections c on c.id = p.collection_id',
    label: 't.name', project: 'c.project_id', parent: null, updated: 't.updated_at', search: 't.name',
  },
  'tech-pack': { kind: 'tech-pack', from: 'tech_packs t', label: 't.title', project: 't.project_id', parent: null, updated: 't.updated_at', search: 't.title' },
  voucher: {
    kind: 'voucher', from: 'wardrobe_spend t join scripts s on s.id = t.script_id',
    label: "coalesce(t.reference, t.payee, 'Invoice')", project: 's.project_id', parent: 't.script_id::text', updated: 't.created_at', search: null,
  },
  'sales-bill': {
    kind: 'sales-bill',
    from: 'sales_bills t left join personal_clients pc on pc.id = t.personal_client_id left join production_houses ph on ph.id = t.production_house_id',
    label: "'Sales bill · ' || coalesce(pc.name, ph.name, 'no client') || ' · ' || to_char(t.issued_on, 'DD Mon YYYY')",
    project: 't.project_id', parent: null, updated: 't.updated_at', search: 'coalesce(pc.name, ph.name)',
  },
  'purchase-order': { kind: 'purchase-order', from: 'purchase_orders t', label: 't.title', project: 't.project_id', parent: null, updated: 't.updated_at', search: 't.title' },
  shipment: { kind: 'shipment', from: 'shipments t', label: 't.title', project: 't.project_id', parent: 't.vendor_id::text', updated: 't.updated_at', search: 't.title' },
  pattern: { kind: 'pattern', from: 'patterns t', label: 't.name', project: 't.project_id', parent: 't.vendor_id::text', updated: 't.updated_at', search: 't.name' },
  'kb-article': { kind: 'kb-article', from: 'kb_articles t', label: 't.title', project: null, parent: null, updated: 't.updated_at', search: 't.title' },
  'glossary-term': { kind: 'glossary-term', from: 'glossary_terms t', label: 't.term', project: null, parent: null, updated: 't.updated_at', search: 't.term' },
  'discussion-group': { kind: 'discussion-group', from: 'discussion_groups t', label: 't.name', project: 't.project_id', parent: null, updated: 't.updated_at', search: 't.name' },
  transcript: { kind: 'transcript', from: 'transcripts t', label: 't.title', project: null, parent: null, updated: 't.updated_at', search: 't.title' },
  location: { kind: 'location', from: 'project_locations t', label: 't.name', project: 't.project_id', parent: 't.project_id::text', updated: 't.updated_at', search: 't.name' },
  song: { kind: 'song', from: 'project_songs t', label: 't.title', project: 't.project_id', parent: 't.project_id::text', updated: 't.updated_at', search: 't.title' },
  'brand-deal': { kind: 'brand-deal', from: 'brand_deals t', label: 't.brand', project: 't.project_id', parent: 't.project_id::text', updated: 't.updated_at', search: 't.brand' },
  'team-member': { kind: 'team-member', from: 'project_team_members t', label: 't.name', project: 't.project_id', parent: 't.project_id::text', updated: 't.updated_at', search: 't.name' },
  family: { kind: 'family', from: 'performer_groups t', label: 't.name', project: null, parent: null, updated: 't.updated_at', search: 't.name' },
  // Prompt 16a: a person who is a member of this studio (the users policy shows only members). Not searched.
  member: { kind: 'member', from: 'users t join memberships m on m.user_id = t.id', label: 'coalesce(t.display_name, t.email)', project: null, parent: null, updated: 't.created_at', search: null },
  /*
   * The kinds ⌘K fetched as whole lists in the browser until Update 5, Prompt
   * 15c. Searched without trigram indexes: their tables are small, and 0132 is
   * already applied on other branches' databases, so an index for them is a new
   * migration's work, not an edit to that one.
   */
  'material-request': { kind: 'material-request', from: 'material_requests t', label: 't.title', project: 't.project_id', parent: 't.vendor_id::text', updated: 't.updated_at', search: 't.title' },
  'inventory-item': { kind: 'inventory-item', from: 'inventory_items t', label: 't.name', project: null, parent: 't.vendor_id::text', updated: 't.updated_at', search: 't.name' },
  quote: { kind: 'quote', from: 'style_quotes t', label: 't.title', project: 't.project_id', parent: 't.vendor_id::text', updated: 't.updated_at', search: 't.title' },
  styling: { kind: 'styling', from: 'library_items t', label: 't.title', project: null, parent: null, updated: 't.updated_at', search: 't.title', where: "t.library = 'styling'" },
  law: { kind: 'law', from: 'law_articles t', label: 't.title', project: null, parent: null, updated: 't.updated_at', search: 't.title' },
  'research-note': { kind: 'research-note', from: 'research_notes t', label: 't.title', project: 't.project_id', parent: null, updated: 't.updated_at', search: 't.title' },
  client: { kind: 'client', from: 'personal_clients t', label: 't.name', project: null, parent: null, updated: 't.updated_at', search: 't.name' },
  'closet-item': { kind: 'closet-item', from: 'library_items t', label: 't.title', project: null, parent: null, updated: 't.updated_at', search: 't.title', where: "t.library = 'closet'" },
  brand: { kind: 'brand', from: 'brands t', label: 't.name', project: null, parent: null, updated: 't.updated_at', search: 't.name' },
  'shop-bookmark': { kind: 'shop-bookmark', from: 'shop_bookmarks t', label: 't.name', project: null, parent: null, updated: 't.updated_at', search: 't.name' },
  'saved-article': { kind: 'saved-article', from: 'saved_articles t', label: 't.title', project: 't.project_id', parent: null, updated: 't.updated_at', search: 't.title' },
};

/** One record as a chip, a search result or a rail item reads it. */
export interface EntityRef {
  kind: EntityKey;
  id: string;
  label: string;
  /** The identity a link to it is addressed under, when its kind has one. */
  parent: string | null;
  /** The production it belongs to, when it belongs to one. */
  projectId: string | null;
}

interface RefRow { id: string; label: string; parent: string | null; project_id: string | null }

/** The SELECT list every read of a kind shares. */
export function refColumns(source: EntitySource): string {
  return `t.id::text as id, ${source.label} as label, ${source.parent ?? 'null::text'} as parent, `
    + `${source.project === null ? 'null::text' : `${source.project}::text`} as project_id`;
}

export function toRef(kind: EntityKey, row: RefRow): EntityRef {
  return { kind, id: row.id, label: row.label, parent: row.parent, projectId: row.project_id };
}

/**
 * Read one record by identity, or null when the caller's organisation has no
 * such record (removed, never existed, or another organisation's — alike).
 */
export async function readEntity(tx: OrgTx, kind: Exclude<EntityKey, 'scene'>, id: string): Promise<EntityRef | null> {
  if (!UUID.test(id)) return null;
  const source = ENTITY_SOURCES[kind];
  const rows = await tx.unsafe<RefRow[]>(
    `select ${refColumns(source)} from ${source.from} where t.id = $1::uuid${source.where === undefined ? '' : ` and ${source.where}`}`,
    [id],
  );
  const row = rows[0];
  return row === undefined ? null : toRef(kind, row);
}
