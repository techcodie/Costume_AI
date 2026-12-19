import { NO_NUMBER } from './format';

/**
 * ONE REGISTRY OF EVERY KIND OF RECORD (Update 5, Prompt 15a; D53).
 *
 * Every link to a record is built here, by the record's IDENTITY, and nowhere
 * else. A hand-written `/characters/${id}` in a page is a second spelling of a
 * route: it drifts when the route moves, it can carry a position instead of an
 * identity, and nothing reads it as a link to a CHARACTER — so nothing can say
 * that character was removed. `tests/links-from-registry.spec.ts` fails on any
 * template-literal href to one of these routes outside this file.
 *
 * ── WHAT AN IDENTITY MUST LOOK LIKE ──
 *
 * A record is a uuid; a scene is a scene key (`p:` / `m:` / `a:`, CLAUDE.md's
 * glossary), never a scene row id, which a re-parse replaces. `hrefFor` refuses
 * anything else by throwing: a link built from a label, an index or an empty
 * string is a bug to find where it is written, not a URL to send somebody to.
 *
 * ── A PARENT, WHERE THE ROUTE NEEDS ONE ──
 *
 * A costume's sheet lives under its character, a product under its
 * collection. The parent is another identity, checked the same way.
 *
 * ── SCENES GO INTO SCENE STUDIO BY KEY ──
 *
 * Scene Studio is Ritik's and is not changed (D53). It selects a scene by the
 * row id it was given, so a scene link goes to `/scenes/<key>`, which resolves
 * the key against the script's current scenes and opens Scene Studio there —
 * or says plainly that the scene is no longer in the script.
 *
 * ── ONE SCENE LABEL ──
 *
 * `sceneLabel` is the one spelling of a scene's label: the number the script
 * prints; `#N` — our count, marked as ours — on a script that prints none;
 * "no number" for a scene left unnumbered in a script that numbers the rest.
 * Never a fourth spelling (CLAUDE.md, the fifth shape).
 */

export type EntityKey =
  | 'production' | 'character' | 'performer' | 'costume' | 'vendor' | 'tailor-request'
  | 'moodboard' | 'specification' | 'scene' | 'script'
  | 'lead' | 'own-lead' | 'house' | 'talent' | 'listing' | 'assignment' | 'design-request'
  | 'merch-collection' | 'merch-product' | 'merch-bundle' | 'merch-design'
  | 'tech-pack' | 'voucher' | 'sales-bill' | 'purchase-order' | 'shipment' | 'pattern'
  | 'kb-article' | 'glossary-term' | 'discussion-group' | 'transcript'
  | 'location' | 'song' | 'brand-deal' | 'team-member' | 'family'
  /* Update 5, Prompt 16a: a member of the studio, as the control room's people changes name them. */
  | 'member'
  | 'material-request' | 'inventory-item' | 'quote' | 'styling' | 'law' | 'research-note' | 'client' | 'closet-item'
  | 'brand' | 'shop-bookmark' | 'saved-article';

export interface EntityKind {
  kind: EntityKey;
  noun: [singular: string, plural: string];
  /** A NavIcon name (components/NavIcon.tsx). */
  icon: string;
  /** What an identity must look like; `hrefFor` refuses anything else. */
  identity: 'uuid' | 'scene-key';
  /** The record a route is addressed under, when it needs one. */
  parent?: { kind: EntityKey; required: boolean };
  /** Named pages under the record's own path (`/projects/<id>/<view>`). */
  views?: readonly string[];
  href(identity: string, parent?: string): string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The derived scene keys, as `*_scene_key_is_derived` CHECKs them in the database. */
const SCENE_KEY = /^(p|m|a):[0-9a-z]+$/;

export function isUuid(value: string): boolean { return UUID.test(value); }
export function isSceneKey(value: string): boolean { return SCENE_KEY.test(value); }

const e = encodeURIComponent;

/** The production profile's tabs and pages (lib/project-tabs.ts lists the tabs). */
const PRODUCTION_VIEWS = [
  'team', 'cast', 'looks', 'locations', 'songs', 'scenes', 'budget', 'proposal', 'proposal/print',
  'vendors', 'tailors', 'brands', 'merch', 'merch/print', 'glossary', 'house', 'edit', 'activity', 'brief',
] as const;
const CHARACTER_VIEWS = ['identity', 'gallery', 'spec', 'measurements', 'moodboard', 'hair-makeup', 'palettes', 'co-stars', 'fit-card'] as const;
const VENDOR_VIEWS = [
  'clientele', 'guide', 'moodboard', 'patterns', 'requests', 'inventory', 'budgeting', 'budgeting/print',
  'shipping', 'glossary', 'raw-material', 'catalogue/print',
] as const;

function kind(k: EntityKind): EntityKind { return k; }

export const ENTITY_KINDS: Readonly<Record<EntityKey, EntityKind>> = {
  production: kind({
    kind: 'production', noun: ['Production', 'Productions'], icon: 'projects', identity: 'uuid',
    views: PRODUCTION_VIEWS, href: (id) => `/projects/${e(id)}`,
  }),
  character: kind({
    kind: 'character', noun: ['Character', 'Characters'], icon: 'characters', identity: 'uuid',
    views: CHARACTER_VIEWS, href: (id) => `/characters/${e(id)}`,
  }),
  performer: kind({
    kind: 'performer', noun: ['Actor', 'Actors'], icon: 'cast', identity: 'uuid', href: (id) => `/actors/${e(id)}`,
  }),
  costume: kind({
    kind: 'costume', noun: ['Costume', 'Costumes'], icon: 'costume', identity: 'uuid',
    parent: { kind: 'character', required: true },
    href: (id, character) => `/characters/${e(character ?? '')}/costumes/${e(id)}/sheet`,
  }),
  vendor: kind({
    kind: 'vendor', noun: ['Workshop', 'Workshops'], icon: 'vendors', identity: 'uuid',
    views: VENDOR_VIEWS, href: (id) => `/vendors/${e(id)}`,
  }),
  'tailor-request': kind({
    kind: 'tailor-request', noun: ['Tailor request', 'Tailor requests'], icon: 'tailor-requests', identity: 'uuid',
    views: ['print'], href: (id) => `/tailor-requests/${e(id)}`,
  }),
  moodboard: kind({
    kind: 'moodboard', noun: ['Moodboard', 'Moodboards'], icon: 'moodboard', identity: 'uuid',
    href: (id) => `/moodboards?board=${e(id)}`,
  }),
  specification: kind({
    kind: 'specification', noun: ['Specification', 'Specifications'], icon: 'sizes', identity: 'uuid',
    views: ['print'], href: (id) => `/measurements/specs/${e(id)}`,
  }),
  scene: kind({
    kind: 'scene', noun: ['Scene', 'Scenes'], icon: 'scene', identity: 'scene-key',
    parent: { kind: 'script', required: false },
    href: (key, script) => `/scenes/${e(key)}${script === undefined ? '' : `?script=${e(script)}`}`,
  }),
  script: kind({
    kind: 'script', noun: ['Script', 'Scripts'], icon: 'content-studio', identity: 'uuid',
    href: (id) => `/content-studio/${e(id)}`,
  }),
  lead: kind({
    kind: 'lead', noun: ['Lead', 'Leads'], icon: 'people', identity: 'uuid', href: (id) => `/gigs/${e(id)}`,
  }),
  'own-lead': kind({
    kind: 'own-lead', noun: ['Your lead', 'Your leads'], icon: 'people', identity: 'uuid',
    href: (id) => `/gigs?lead=${e(id)}`,
  }),
  house: kind({
    kind: 'house', noun: ['Production house', 'Production houses'], icon: 'houses', identity: 'uuid',
    href: (id) => `/houses/${e(id)}`,
  }),
  talent: kind({
    kind: 'talent', noun: ['Talent', 'Talent'], icon: 'graphic-designers', identity: 'uuid',
    href: (id) => `/graphic-designers/${e(id)}`,
  }),
  listing: kind({
    kind: 'listing', noun: ['Listing', 'Listings'], icon: 'marketplace', identity: 'uuid',
    href: (id) => `/marketplace/${e(id)}`,
  }),
  assignment: kind({
    kind: 'assignment', noun: ['Assignment', 'Assignments'], icon: 'student-assignments', identity: 'uuid',
    href: (id) => `/students/assignments/${e(id)}`,
  }),
  'design-request': kind({
    kind: 'design-request', noun: ['Design request', 'Design requests'], icon: 'design-requests', identity: 'uuid',
    href: (id) => `/design-requests/${e(id)}`,
  }),
  'merch-collection': kind({
    kind: 'merch-collection', noun: ['Collection', 'Collections'], icon: 'merchandise', identity: 'uuid',
    href: (id) => `/merchandise/${e(id)}`,
  }),
  'merch-product': kind({
    kind: 'merch-product', noun: ['Product', 'Products'], icon: 'merchandise', identity: 'uuid',
    parent: { kind: 'merch-collection', required: true },
    href: (id, collection) => `/merchandise/${e(collection ?? '')}/products/${e(id)}`,
  }),
  'merch-bundle': kind({
    kind: 'merch-bundle', noun: ['Bundle', 'Bundles'], icon: 'merchandise', identity: 'uuid',
    parent: { kind: 'merch-collection', required: true },
    href: (id, collection) => `/merchandise/${e(collection ?? '')}/bundles/${e(id)}`,
  }),
  'merch-design': kind({
    kind: 'merch-design', noun: ['Design', 'Designs'], icon: 'merchandise', identity: 'uuid',
    href: (id) => `/merchandise/designs?design=${e(id)}`,
  }),
  'tech-pack': kind({
    kind: 'tech-pack', noun: ['Tech pack', 'Tech packs'], icon: 'dh-tech-packs', identity: 'uuid',
    href: (id) => `/designer/tech-packs/${e(id)}/print`,
  }),
  voucher: kind({
    kind: 'voucher', noun: ['Payment voucher', 'Payment vouchers'], icon: 'billing', identity: 'uuid',
    // A voucher is one invoice on a costume's ledger, read through its script's spend.
    parent: { kind: 'script', required: true },
    href: (id, script) => `/budget/voucher/${e(id)}?script=${e(script ?? '')}`,
  }),
  'sales-bill': kind({
    kind: 'sales-bill', noun: ['Sales bill', 'Sales bills'], icon: 'billing', identity: 'uuid',
    href: (id) => `/designer/billing/sales/${e(id)}/print`,
  }),
  'purchase-order': kind({
    kind: 'purchase-order', noun: ['Purchase order', 'Purchase orders'], icon: 'billing', identity: 'uuid',
    href: (id) => `/designer/billing/orders/${e(id)}/print`,
  }),
  shipment: kind({
    kind: 'shipment', noun: ['Shipment', 'Shipments'], icon: 'couriers', identity: 'uuid',
    // Its label is printed from the workshop it goes to; one with no workshop is listed on the network.
    parent: { kind: 'vendor', required: false },
    href: (id, vendor) => (vendor === undefined ? `/vendors?shipment=${e(id)}` : `/vendors/${e(vendor)}/shipping/${e(id)}/label`),
  }),
  pattern: kind({
    kind: 'pattern', noun: ['Pattern', 'Patterns'], icon: 'patterns', identity: 'uuid',
    parent: { kind: 'vendor', required: false },
    href: (id, vendor) => (vendor === undefined ? `/designer/patterns?pattern=${e(id)}` : `/vendors/${e(vendor)}/patterns?pattern=${e(id)}`),
  }),
  'kb-article': kind({
    kind: 'kb-article', noun: ['Article', 'Articles'], icon: 'dh-articles', identity: 'uuid',
    href: (id) => `/designer/articles?article=${e(id)}`,
  }),
  'glossary-term': kind({
    kind: 'glossary-term', noun: ['Glossary term', 'Glossary terms'], icon: 'dh-glossary', identity: 'uuid',
    href: (id) => `/designer/articles?tab=glossary&term=${e(id)}`,
  }),
  'discussion-group': kind({
    kind: 'discussion-group', noun: ['Discussion group', 'Discussion groups'], icon: 'discussion', identity: 'uuid',
    href: (id) => `/discussion?group=${e(id)}`,
  }),
  transcript: kind({
    kind: 'transcript', noun: ['Transcript', 'Transcripts'], icon: 'transcription', identity: 'uuid',
    href: (id) => `/transcription?transcript=${e(id)}`,
  }),
  location: kind({
    kind: 'location', noun: ['Location', 'Locations'], icon: 'projects', identity: 'uuid',
    parent: { kind: 'production', required: true },
    href: (id, production) => `/projects/${e(production ?? '')}/locations?location=${e(id)}`,
  }),
  song: kind({
    kind: 'song', noun: ['Song', 'Songs'], icon: 'projects', identity: 'uuid',
    parent: { kind: 'production', required: true },
    href: (id, production) => `/projects/${e(production ?? '')}/songs?song=${e(id)}`,
  }),
  'brand-deal': kind({
    kind: 'brand-deal', noun: ['Brand deal', 'Brand deals'], icon: 'projects', identity: 'uuid',
    parent: { kind: 'production', required: true },
    href: (id, production) => `/projects/${e(production ?? '')}/brands?deal=${e(id)}`,
  }),
  'team-member': kind({
    kind: 'team-member', noun: ['Team member', 'Team'], icon: 'people', identity: 'uuid',
    parent: { kind: 'production', required: true },
    href: (id, production) => `/projects/${e(production ?? '')}?member=${e(id)}`,
  }),
  family: kind({
    kind: 'family', noun: ['Family', 'Families'], icon: 'people', identity: 'uuid',
    href: (id) => `/measurements/families?family=${e(id)}`,
  }),
  /* Prompt 16a: the studio's people are listed in Settings' control room. */
  member: kind({
    kind: 'member', noun: ['Member', 'Members'], icon: 'people', identity: 'uuid',
    href: (id) => `/settings?tab=people&person=${e(id)}`,
  }),
  /* Update 5, Prompt 15c: the kinds ⌘K used to fetch as whole lists, each opening the page that holds it. */
  'material-request': kind({
    kind: 'material-request', noun: ['Material request', 'Material requests'], icon: 'inventory', identity: 'uuid',
    parent: { kind: 'vendor', required: true },
    href: (id, vendor) => `/vendors/${e(vendor ?? '')}/raw-material?request=${e(id)}`,
  }),
  'inventory-item': kind({
    kind: 'inventory-item', noun: ['Inventory item', 'Inventory'], icon: 'inventory', identity: 'uuid',
    parent: { kind: 'vendor', required: false },
    href: (id, vendor) => (vendor === undefined ? `/designer/inventory/master?item=${e(id)}` : `/vendors/${e(vendor)}/inventory?item=${e(id)}`),
  }),
  quote: kind({
    kind: 'quote', noun: ['Quote', 'Quotes'], icon: 'budget', identity: 'uuid',
    parent: { kind: 'vendor', required: true },
    href: (id, vendor) => `/vendors/${e(vendor ?? '')}/budgeting?quote=${e(id)}`,
  }),
  styling: kind({ kind: 'styling', noun: ['Styling save', 'Styling saves'], icon: 'dh-styling', identity: 'uuid', href: (id) => `/designer/styling?item=${e(id)}` }),
  law: kind({ kind: 'law', noun: ['Fashion law', 'Fashion laws'], icon: 'student-laws', identity: 'uuid', href: (id) => `/students/laws/sources?law=${e(id)}` }),
  'research-note': kind({ kind: 'research-note', noun: ['Research note', 'Research notes'], icon: 'dh-articles', identity: 'uuid', href: (id) => `/designer/research?note=${e(id)}` }),
  client: kind({ kind: 'client', noun: ['Personal client', 'Personal clients'], icon: 'dh-clients', identity: 'uuid', href: (id) => `/designer/clients?client=${e(id)}` }),
  'closet-item': kind({ kind: 'closet-item', noun: ['Closet piece', 'Closet'], icon: 'dh-closet', identity: 'uuid', href: (id) => `/designer/closet?item=${e(id)}` }),
  brand: kind({ kind: 'brand', noun: ['Brand', 'Brands'], icon: 'dh-brands', identity: 'uuid', href: (id) => `/designer/brands?brand=${e(id)}` }),
  'shop-bookmark': kind({ kind: 'shop-bookmark', noun: ['Shop bookmark', 'Shop bookmarks'], icon: 'dh-shops', identity: 'uuid', href: (id) => `/designer/shops?shop=${e(id)}` }),
  'saved-article': kind({ kind: 'saved-article', noun: ['Saved article', 'Saved articles'], icon: 'dh-articles', identity: 'uuid', href: (id) => `/designer/articles?saved=${e(id)}` }),
};

export class EntityIdentityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EntityIdentityError';
  }
}

export interface HrefOptions {
  /** A record's own named page (`edit`, `measurements`, `print` …), from its kind's `views`. */
  view?: string;
  /** The identity the route is addressed under, for a kind with a `parent`. */
  parent?: string;
  /** Query parameters added to the link (a list filter, the script a scene is in). */
  query?: Readonly<Record<string, string>>;
  /** A section of the page (`orders`). */
  hash?: string;
}

function checkIdentity(k: EntityKind, identity: string): void {
  const ok = k.identity === 'uuid' ? isUuid(identity) : isSceneKey(identity);
  if (!ok) {
    throw new EntityIdentityError(
      `a ${k.kind} link needs a ${k.identity === 'uuid' ? 'uuid' : 'scene key (p:/m:/a:)'}, `
      + `and was given ${JSON.stringify(identity)}`,
    );
  }
}

/**
 * The one way a link to a record is built.
 *
 * Throws `EntityIdentityError` for an identity of the wrong shape, a missing
 * required parent, or a view the kind does not have.
 */
export function hrefFor(kindKey: EntityKey, identity: string, options: HrefOptions = {}): string {
  const k = ENTITY_KINDS[kindKey];
  checkIdentity(k, identity);
  const { parent } = options;
  if (k.parent === undefined && parent !== undefined) {
    throw new EntityIdentityError(`a ${k.kind} link takes no parent`);
  }
  if (k.parent !== undefined) {
    if (parent === undefined) {
      if (k.parent.required) throw new EntityIdentityError(`a ${k.kind} link needs its ${k.parent.kind}`);
    } else {
      checkIdentity(ENTITY_KINDS[k.parent.kind], parent);
    }
  }
  let href = k.href(identity, parent);
  if (options.view !== undefined) {
    if (k.views === undefined || !k.views.includes(options.view)) {
      throw new EntityIdentityError(`a ${k.kind} has no page called ${JSON.stringify(options.view)}`);
    }
    const at = href.search(/[?#]/);
    href = at < 0 ? `${href}/${options.view}` : `${href.slice(0, at)}/${options.view}${href.slice(at)}`;
  }
  const query = Object.entries(options.query ?? {});
  if (query.length > 0) {
    const qs = new URLSearchParams(query).toString();
    href = `${href}${href.includes('?') ? '&' : '?'}${qs}`;
  }
  if (options.hash !== undefined) href = `${href}#${e(options.hash)}`;
  return href;
}

/**
 * A tab's path (`''`, `/cast`) as the options that open it — for the profile
 * frames, whose tab lists carry a path beside each label.
 */
export function viewOptions(path: string): HrefOptions {
  return path === '' ? {} : { view: path.replace(/^\//, '') };
}

/** The kind's noun, singular or plural, for a count. */
export function nounFor(kindKey: EntityKey, count = 1): string {
  const [one, many] = ENTITY_KINDS[kindKey].noun;
  return count === 1 ? one : many;
}

/** "<Noun> removed": what a link to a record that is gone renders instead (D53). */
export function removedLabel(kindKey: EntityKey): string {
  return `${ENTITY_KINDS[kindKey].noun[0]} removed`;
}

/** True when `value` is one of the registry's kinds. */
export function isEntityKey(value: string): value is EntityKey {
  return Object.prototype.hasOwnProperty.call(ENTITY_KINDS, value);
}

/**
 * A scene's label, in either of the two shapes the app reads a scene in.
 *
 * The parse's own (`displayNumber`, and its position `index`), or the
 * breakdown export's (`identifier`, `identifierFrom`). A printed number is the
 * production's and is shown as printed; a script that prints none gets `#N`,
 * where N is OUR count and the `#` says so (CLAUDE.md, the fifth shape).
 */
export type SceneLabelInput =
  | { displayNumber: string | null; index: number }
  | { identifier: string; identifierFrom: 'printed' | 'position' };

/** Is this scene's number printed by the script? '' counts as not printed, as in `frameLabel`. */
function printedNumberOf(scene: SceneLabelInput): string | null {
  if ('identifierFrom' in scene) return scene.identifierFrom === 'printed' ? scene.identifier : null;
  return scene.displayNumber !== null && scene.displayNumber !== '' ? scene.displayNumber : null;
}

/**
 * The scheme `frameLabel` (lib/scene-frame.ts) and `paperSceneNumber`
 * (lib/format.ts) use, in one string:
 *
 * - printed: as printed;
 * - a script that numbers no scene: `#N`, our count, the `#` saying so;
 * - a scene left unnumbered in a script that numbers its scenes: NO_NUMBER.
 *   `#N` there reads as a printed number and can equal one.
 *
 * `scriptNumbersScenes` is REQUIRED and is a fact about the WHOLE script. A
 * caller holding a subset of its scenes (one character's appearances, one
 * costume's span) cannot read it from that subset — every scene of the subset
 * can be unnumbered in a numbered script — so it comes from the API.
 */
export function sceneLabel(scene: SceneLabelInput, scriptNumbersScenes: boolean): string {
  const printed = printedNumberOf(scene);
  if (printed !== null) return printed;
  if (scriptNumbersScenes) return NO_NUMBER;
  return 'identifierFrom' in scene ? `#${scene.identifier}` : `#${scene.index + 1}`;
}

/** Whether a scene's label is our count (`#N`) rather than a number the script prints or NO_NUMBER. */
export function sceneLabelIsOurs(scene: SceneLabelInput, scriptNumbersScenes: boolean): boolean {
  return printedNumberOf(scene) === null && !scriptNumbersScenes;
}

/**
 * Does this script print a number for any scene? Pass EVERY scene of the
 * script — never a subset (see `sceneLabel`).
 */
export function printsAnySceneNumber(allScenesOfTheScript: readonly SceneLabelInput[]): boolean {
  return allScenesOfTheScript.some((s) => printedNumberOf(s) !== null);
}
