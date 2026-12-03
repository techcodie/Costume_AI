/**
 * THE CONNECTED RAILS, AS THE PAGE NAMES THEM (Update 5, Prompt 15b; Appendix H).
 *
 * The API (`apps/api/src/connections/`) answers each hub's sections by key, in
 * Appendix H's order; this file gives each key its title and its "See all"
 * link — the list filtered to this record, with the filter in the URL (15g).
 * A section the API names in `failed` is drawn here in its place as "Could not
 * be read", so the order a person learns never shifts when one read fails.
 */
import { hrefFor, type EntityKey } from './entities';

export interface RailItem {
  key: string;
  kind: EntityKey | null;
  id: string | null;
  label: string;
  parent: string | null;
  view: string | null;
  detail: string | null;
}
export interface CurrencyTotal { currency: string; planned: number | null; actual: number | null }
export interface RailSection { key: string; count: number; items: RailItem[]; more: boolean; of?: number; totals?: CurrencyTotal[] }
export interface Rail { sections: RailSection[]; failed: string[] }

export interface SectionLabel {
  key: string;
  title: string;
  /** The list this section is a part of, filtered to the hub record. */
  seeAll?: (id: string) => string;
  /** How the section's money reads: what was planned, what was paid. */
  money?: 'planned-actual' | 'actual' | 'planned';
}

const q = (path: string, key: string, id: string): string => `${path}?${new URLSearchParams({ [key]: id }).toString()}`;

export const HUB_SECTIONS: Readonly<Partial<Record<EntityKey, readonly SectionLabel[]>>> = {
  production: [
    { key: 'scripts', title: 'Scripts', seeAll: (id) => q('/content-studio', 'project', id) },
    { key: 'scenes', title: 'Scenes', seeAll: (id) => hrefFor('production', id, { view: 'scenes' }) },
    { key: 'characters', title: 'Characters', seeAll: (id) => hrefFor('production', id, { view: 'cast' }) },
    { key: 'actors', title: 'Actors', seeAll: (id) => hrefFor('production', id, { view: 'cast' }) },
    { key: 'costumes', title: 'Costumes', seeAll: (id) => hrefFor('production', id, { view: 'looks' }) },
    { key: 'measured', title: 'Measured', seeAll: () => '/measurements' },
    { key: 'specifications', title: 'Specifications', seeAll: (id) => q('/measurements/specs', 'project', id) },
    { key: 'moodboards', title: 'Moodboards', seeAll: (id) => q('/moodboards', 'project', id) },
    { key: 'tailor-requests', title: 'Tailor requests', seeAll: (id) => hrefFor('production', id, { view: 'tailors' }) },
    { key: 'budget', title: 'Budget', seeAll: (id) => hrefFor('production', id, { view: 'budget' }), money: 'planned-actual' },
    { key: 'team', title: 'Team', seeAll: (id) => hrefFor('production', id, { view: 'team' }) },
    { key: 'locations', title: 'Locations', seeAll: (id) => hrefFor('production', id, { view: 'locations' }) },
    { key: 'songs', title: 'Songs', seeAll: (id) => hrefFor('production', id, { view: 'songs' }) },
    { key: 'merchandise', title: 'Merchandise', seeAll: (id) => hrefFor('production', id, { view: 'merch' }) },
    { key: 'brand-deals', title: 'Brand deals', seeAll: (id) => hrefFor('production', id, { view: 'brands' }) },
    { key: 'proposal', title: 'Proposal', seeAll: (id) => hrefFor('production', id, { view: 'proposal' }) },
    { key: 'look-reviews', title: 'Look reviews waiting', seeAll: (id) => hrefFor('production', id, { view: 'looks' }) },
    { key: 'discussion', title: 'Discussion groups', seeAll: (id) => q('/discussion', 'project', id) },
    { key: 'research', title: 'Research tagged to it', seeAll: (id) => q('/designer/articles', 'project', id) },
  ],
  character: [
    { key: 'production', title: 'Production' },
    { key: 'scenes', title: 'Scenes', seeAll: (id) => hrefFor('character', id, { view: 'identity' }) },
    { key: 'actor', title: 'Actor' },
    { key: 'costumes', title: 'Costumes', seeAll: (id) => hrefFor('character', id) },
    { key: 'specifications', title: 'Specifications', seeAll: (id) => q('/measurements/specs', 'character', id) },
    { key: 'moodboard', title: 'Moodboard', seeAll: (id) => hrefFor('character', id, { view: 'moodboard' }) },
    { key: 'palettes', title: 'Palettes', seeAll: (id) => hrefFor('character', id, { view: 'palettes' }) },
    { key: 'hair-makeup', title: 'Hair & makeup', seeAll: (id) => hrefFor('character', id, { view: 'hair-makeup' }) },
    { key: 'tailor-requests', title: 'Tailor requests', seeAll: (id) => q('/tailor-requests', 'character', id) },
    { key: 'ledger', title: 'The ledger', money: 'actual' },
    { key: 'look-reviews', title: 'Look reviews' },
    { key: 'brand-deals', title: 'Brand deals' },
    { key: 'co-stars', title: 'Co-stars', seeAll: (id) => hrefFor('character', id, { view: 'co-stars' }) },
  ],
  performer: [
    { key: 'characters', title: 'Characters played' },
    { key: 'body', title: 'Body (saved sizes)' },
    { key: 'families', title: 'Families', seeAll: () => '/measurements/families' },
    { key: 'gallery', title: 'Gallery' },
    { key: 'contact', title: 'Contact' },
  ],
  costume: [
    { key: 'character', title: 'Character' },
    { key: 'production', title: 'Production' },
    { key: 'scenes', title: 'Scenes worn' },
    { key: 'garments', title: 'Garments' },
    { key: 'specifications', title: 'Specification and fit check' },
    { key: 'tailor-requests', title: 'Tailor requests' },
    { key: 'look-review', title: 'Look review' },
    { key: 'ledger', title: 'The ledger', money: 'actual' },
    { key: 'moodboard-pins', title: 'Moodboard pins' },
    { key: 'palette', title: 'Palette' },
  ],
  vendor: [
    { key: 'productions', title: 'Productions worked on' },
    { key: 'tailor-requests', title: 'Tailor requests', seeAll: (id) => q('/tailor-requests', 'vendorId', id) },
    { key: 'purchase-orders', title: 'Purchase orders', seeAll: (id) => hrefFor('vendor', id, { query: { details: 'open' }, hash: 'workshop-details' }) },
    { key: 'quotes', title: 'Quotes', seeAll: (id) => hrefFor('vendor', id, { view: 'budgeting' }) },
    { key: 'shipments', title: 'Shipments', seeAll: (id) => hrefFor('vendor', id, { view: 'shipping' }) },
    { key: 'paid', title: 'What was paid to it', money: 'actual' },
    { key: 'catalogue', title: 'Catalogue', seeAll: (id) => hrefFor('vendor', id) },
    { key: 'patterns', title: 'Patterns', seeAll: (id) => hrefFor('vendor', id, { view: 'patterns' }) },
  ],
  'tailor-request': [
    { key: 'production', title: 'Production' },
    { key: 'workshop', title: 'Workshop' },
    { key: 'characters', title: 'Characters (their fit cards)' },
    { key: 'costumes', title: 'Costumes' },
    { key: 'scenes', title: 'Scenes' },
    { key: 'specification', title: 'Specification' },
    { key: 'budget-line', title: 'Budget line', money: 'planned' },
    { key: 'messages', title: 'Messages' },
  ],
  moodboard: [
    { key: 'production', title: 'Production' },
    { key: 'characters', title: 'Characters' },
    { key: 'looks', title: 'Looks that use its pins' },
    { key: 'workshops', title: 'Workshops it was sent to' },
  ],
  specification: [
    { key: 'character', title: 'Character' },
    { key: 'production', title: 'Production' },
    { key: 'costumes', title: 'Costumes that use its garments' },
    { key: 'scenes', title: 'Scenes' },
    { key: 'workshops', title: 'Workshops it was sent to' },
    { key: 'print', title: 'Its print sheet' },
  ],
};
