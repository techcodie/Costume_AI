/**
 * DESIGN CUSTOMIZATIONS AND STYLING — the pure parts of sir's 7 December page
 * (components/customize/), kept here so they are tested without a browser.
 *
 * His vocabulary is copied as he wrote it: the five ways to customise
 * (`OPTS`), the seven studio tools (`TOOLS`), his sixteen garment colours
 * (`COLS`), six all-over prints (`PAT`), ten drawings (`ART`, six of them also
 * embroidered, `EMB`) and four lettering styles (`FONTS`). His prices for a
 * print, an embroidery, an all-over print and a fabric are NOT here: nobody
 * has set them, so the page says the workshop quotes them.
 */

export type CustomiseOption = 'Print' | 'Embroidery' | 'Text' | 'Colours' | 'Fabric';
export type Tool = 'garment' | 'fabric' | 'color' | 'print' | 'text' | 'emb' | 'edit';
export type Side = 'front' | 'back';
export type ArtKey = 'sun' | 'bolt' | 'wave' | 'smile' | 'star' | 'heart' | 'snow' | 'clap' | 'leaf' | 'crest';
export type PatternKey = 'dots' | 'stripes' | 'plaid' | 'check' | 'wave' | 'bloom';
export type FontKey = 'serif' | 'bold' | 'hand' | 'type';

export interface PlacedItem {
  id: number; k: 'art' | 'text' | 'img'; a?: ArtKey; t?: string; f?: FontKey; file?: string; ar?: number;
  x: number; y: number; s: number; r: number; m: 'print' | 'emb'; c?: string;
}
export interface Items { front: PlacedItem[]; back: PlacedItem[] }

export interface Product {
  id: string; ref: string; title: string; price: number; description: string | null; sizes: string[] | null;
  customiseWith: CustomiseOption[] | null; fabrics: string[] | null; minPieces: number | null;
  img: string | null; imgUrl: string | null; cardImgUrl: string | null; savedFolder: string | null;
}
export interface Production { id: string; title: string; characters: { id: string; name: string }[] }
export interface SavedDesign {
  id: string; productId: string | null; productTitle: string; name: string; garmentHex: string | null; fabric: string | null;
  pattern: PatternKey | null; patternHex: string | null; items: Items; madeFor: 'general' | 'character';
  projectId: string | null; projectTitle: string | null; characterId: string | null; characterName: string | null;
  scene: string | null; by: string; createdAt: string; updatedAt: string;
}

/** A design as the studio holds it while it is being made; `id` is null until it is first saved. */
export interface Draft {
  id: string | null; productId: string; name: string; garmentHex: string | null; fabric: string | null;
  pattern: { k: PatternKey; c: string } | null; items: Items;
  madeFor: 'general' | 'character'; projectId: string | null; characterId: string | null; scene: string | null;
}

/** His `OPTS`, in his order, with the colour pair each chip is drawn in (`OC`). */
export const OPTIONS: readonly { key: CustomiseOption; icon: 'print' | 'emb' | 'text' | 'palette' | 'fabric'; fg: string; bg: string }[] = [
  { key: 'Print', icon: 'print', fg: '#e8590c', bg: '#ffe8d6' },
  { key: 'Embroidery', icon: 'emb', fg: '#c2255c', bg: '#ffdeeb' },
  { key: 'Text', icon: 'text', fg: '#1971c2', bg: '#d0ebff' },
  { key: 'Colours', icon: 'palette', fg: '#7048e8', bg: '#e5dbff' },
  { key: 'Fabric', icon: 'fabric', fg: '#2b8a3e', bg: '#d3f9d8' },
];

/** His `TOOLS`: the studio's rail, and the option each one needs (Garment and Edit need none). */
export const TOOLS: readonly { key: Tool; label: string; icon: 'shirt' | 'fabric' | 'palette' | 'print' | 'text' | 'emb' | 'edit'; needs: CustomiseOption | null }[] = [
  { key: 'garment', label: 'Garment', icon: 'shirt', needs: null },
  { key: 'fabric', label: 'Fabric', icon: 'fabric', needs: 'Fabric' },
  { key: 'color', label: 'Colors', icon: 'palette', needs: 'Colours' },
  { key: 'print', label: 'Print', icon: 'print', needs: 'Print' },
  { key: 'text', label: 'Text', icon: 'text', needs: 'Text' },
  { key: 'emb', label: 'Embroidery', icon: 'emb', needs: 'Embroidery' },
  { key: 'edit', label: 'Edit', icon: 'edit', needs: null },
];

/** His `COLS`. White is the garment as photographed: no tint. */
export const COLOURS = ['#ffffff', '#f2ead9', '#e8d9b0', '#c9a566', '#e2703a', '#c0392b', '#7a1d3d', '#f08db0',
  '#7e97ad', '#2a6fb0', '#1b3a5c', '#0a6b4a', '#8fb59a', '#5c5a52', '#2b2b34', '#111111'] as const;
export const PATTERN_KEYS: readonly PatternKey[] = ['dots', 'stripes', 'plaid', 'check', 'wave', 'bloom'];
export const ART_KEYS: readonly ArtKey[] = ['sun', 'bolt', 'wave', 'smile', 'star', 'heart', 'snow', 'clap', 'leaf', 'crest'];
/** His `EMB`: the drawings he offers stitched. */
export const EMB_KEYS: readonly ArtKey[] = ['sun', 'crest', 'star', 'leaf', 'heart', 'snow'];
/** His `FONTS`: the family, and the word under it. */
export const FONTS: Readonly<Record<FontKey, { family: string; label: string }>> = {
  serif: { family: 'Georgia, serif', label: 'Serif' },
  bold: { family: 'Impact, "Arial Black", sans-serif', label: 'Bold' },
  hand: { family: '"Segoe Print","Bradley Hand","Comic Sans MS",cursive', label: 'Hand' },
  type: { family: '"Courier New", monospace', label: 'Type' },
};
export const FONT_KEYS: readonly FontKey[] = ['serif', 'bold', 'hand', 'type'];
/** His card's two extra colourways (`SLC`). Which pair a product gets follows from its id, never from its place in the list. */
const COLOURWAYS: readonly (readonly [string, string])[] = [['#f08db0', '#8fb59a'], ['#7e97ad', '#e8d9b0'], ['#e2703a', '#bcd0e8'], ['#c9a566', '#f08db0'], ['#8fb59a', '#7e97ad']];

export function colourwaysOf(id: string): readonly [string, string] {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return COLOURWAYS[h % COLOURWAYS.length] ?? ['#f08db0', '#8fb59a'];
}

/** Rupees, grouped the Indian way (his `inr`). */
export const rupees = (n: number): string => `₹${Math.round(n).toLocaleString('en-IN')}`;

/** The sizes as his card prints them, one after another: "S M L XL XXL", "26 28 30". */
export const sizeLine = (sizes: readonly string[] | null): string | null => (sizes === null || sizes.length === 0 ? null : sizes.join(' '));

/**
 * GST on a garment, by its price per piece — the rule his studio applies: 5% on a
 * garment of ₹2,500 or less a piece, 18% above (India's GST on apparel from
 * 22 September 2025).
 */
export const gstRate = (perPiece: number): number => (perPiece <= 2500 ? 0.05 : 0.18);

/** His studio's sums for a quantity, never below the product's minimum. Prices before customisation. */
export function quote(price: number, qty: number, minPieces: number | null): { pieces: number; subtotal: number; gst: number; rate: number } {
  const pieces = Math.max(Number.isFinite(qty) ? Math.floor(qty) : 1, minPieces ?? 1, 1);
  const subtotal = price * pieces;
  const rate = gstRate(price);
  return { pieces, subtotal, gst: Math.round(subtotal * rate), rate };
}

/** What a product lets the studio do. A product whose options nobody has listed offers nothing yet. */
export const offers = (p: Pick<Product, 'customiseWith'>, o: CustomiseOption): boolean => (p.customiseWith ?? []).includes(o);
export const toolOpen = (p: Pick<Product, 'customiseWith'>, t: Tool): boolean => {
  const needs = TOOLS.find((x) => x.key === t)?.needs ?? null;
  return needs === null || offers(p, needs);
};

/** The next item's id: one more than any on either side, so an id names one item across the garment (his `addItem`). */
export const nextId = (items: Items): number => Math.max(0, ...items.front.map((x) => x.id), ...items.back.map((x) => x.id)) + 1;

/**
 * Where his studio puts a new item: the middle, at chest height.
 * His photographed garments were drawn with tops at 72, jackets at 76, bottoms at 62 and dresses at 70; a product
 * here does not say which it is, so a new item lands at chest height on the stage and is dragged from there.
 */
export const DROP = { x: 100, y: 84 } as const;

/** The design as the API keeps it (POST/PUT /api/customize/designs). */
export function toBody(d: Draft): Record<string, unknown> {
  return {
    productId: d.productId, name: d.name.trim(), garmentHex: d.garmentHex, fabric: d.fabric,
    pattern: d.pattern?.k ?? null, patternHex: d.pattern?.c ?? null, items: d.items,
    madeFor: d.madeFor, projectId: d.projectId, characterId: d.madeFor === 'character' ? d.characterId : null,
    scene: d.scene === null || d.scene.trim() === '' ? null : d.scene.trim(),
  };
}

/** A saved design, opened again in the studio. */
export function fromSaved(s: SavedDesign, productId: string): Draft {
  return {
    id: s.id, productId, name: s.name, garmentHex: s.garmentHex, fabric: s.fabric,
    pattern: s.pattern === null || s.patternHex === null ? null : { k: s.pattern, c: s.patternHex },
    items: { front: [...s.items.front], back: [...s.items.back] },
    madeFor: s.madeFor, projectId: s.projectId, characterId: s.characterId, scene: s.scene,
  };
}

/** A new design of a product (his `newDesign`): named after it, as it comes, tagged with the production chosen on its card. */
export function newDraft(p: Pick<Product, 'id' | 'title'>, projectId: string | null): Draft {
  return {
    id: null, productId: p.id, name: `${p.title} design`, garmentHex: null, fabric: null, pattern: null,
    items: { front: [], back: [] }, madeFor: 'general', projectId, characterId: null, scene: null,
  };
}

/** The tint his photograph render multiplies in; white is none. */
export const tintOf = (hex: string | null): string | null => (hex === null || hex.toLowerCase() === '#ffffff' ? null : hex.toLowerCase());

/** His fabric textures (`tex`), chosen by what the fabric is called. A fabric with none of these words keeps the photograph's. */
export function textureOf(fabric: string | null): 'fleece' | 'denim' | 'linen' | 'wool' | null {
  if (fabric === null) return null;
  const f = fabric.toLowerCase();
  if (f.includes('fleece')) return 'fleece';
  if (f.includes('denim')) return 'denim';
  if (f.includes('linen') || f.includes('canvas')) return 'linen';
  if (f.includes('wool') || f.includes('melton') || f.includes('tweed')) return 'wool';
  return null;
}

/** Split an admin's comma-separated words into the list the CMS keeps; blanks dropped, NULL when none. */
export function wordList(raw: string): string[] | null {
  const out = raw.split(',').map((w) => w.trim()).filter((w) => w !== '');
  return out.length === 0 ? null : out;
}
