/**
 * CLOSET — the vocabulary of sir's prototype closet: the garment categories and their types (with his colour for
 * each), occasions, weekdays, moods, and the drawing shown for a piece that has no photo.
 */
export const GROUPS = [
  { name: 'Fashion Casuals', colour: '#2a3cff', types: ['T-Shirts', 'Casual Shirts', 'Formal Shirts', 'Jackets', 'Blazers', 'Suits', 'Jeans', 'Trousers', 'Dresses', 'Skirts'] },
  { name: 'Fashion Couture', colour: '#c2185b', types: ['Bridal saree', 'Bridal gown', 'Reception gown', 'Sherwani', 'Bandhgala', 'Tuxedo', 'Mehendi outfit', 'Haldi outfit', 'Sangeet outfit'] },
  { name: 'Fashion Ethnic', colour: '#d97706', types: ['Anarkali', 'Kurta', 'Sarees', 'Lehenga choli', 'Sharara set', 'Nehru jacket', 'Dhoti', 'Blouses'] },
  { name: 'Fashion Basics', colour: '#0f8a6a', types: ['Polos', 'Vests', 'Joggers', 'Shorts', 'Pyjamas', 'Leggings', 'Track pants'] },
  { name: 'Accessories', colour: '#6b46d6', types: ['Dupatta', 'Stole', 'Shawl', 'Clutch', 'Potli', 'Belt', 'Eyewear'] },
  { name: 'Footwear & headwear', colour: '#4a4a46', types: ['Jutti', 'Mojari', 'Heels', 'Sneakers', 'Loafers', 'Turban', 'Safa', 'Hats'] },
  { name: 'Jewellery', colour: '#b8832a', types: ['Kundan', 'Polki', 'Jhumka', 'Necklace', 'Bangles', 'Maang tikka'] },
] as const;

export const PIECE_OCCASIONS = ['Wedding', 'Sangeet', 'Haldi', 'Festive', 'Weekend', 'Work', 'Travel', 'Party'] as const;
/** The occasions his work canvas starts with; a studio adds its own. */
export const CANVAS_OCCASIONS = ['Wedding day', 'Sangeet', 'Haldi', 'Interview', 'Date night'] as const;
export const DAYS = [
  ['Mon', 'Monday'], ['Tue', 'Tuesday'], ['Wed', 'Wednesday'], ['Thu', 'Thursday'], ['Fri', 'Friday'], ['Sat', 'Saturday'], ['Sun', 'Sunday'],
] as const;
export const MOODS = ['Regal', 'Minimal', 'Festive', 'Vintage', 'Bold', 'Soft'] as const;

export const slotLabel = (slot: string): string =>
  slot.startsWith('d:') ? DAYS.find(([k]) => k === slot.slice(2))?.[1] ?? slot.slice(2) : slot.slice(2);

/** The colour a piece is drawn in when none was recorded, and the picker's starting point. */
export const NO_COLOUR = '#8a8576';
/** The rail's mark beside "All garments". */
export const ALL_COLOUR = '#1a1a1a';
export const PICKER_COLOUR = '#8a6d3b';

/** Pieces kept before the closet had his categories carry one of these. */
export const EARLIER: Readonly<Record<string, string>> = {
  outerwear: 'Outerwear', top: 'Top', bottom: 'Bottom', dress: 'Dress', footwear: 'Footwear', accessory: 'Accessory', other: 'Other',
};

export interface Piece {
  id: string; title: string; brand: string | null; year: number | null; category: string | null;
  group: string | null; type: string | null; colour: string | null; occasions: string[];
  imageUrl: string | null; createdAt: string | null; createdBy: string;
}
export interface Place { itemId: string; x: number; y: number; scale: number; z: number }
export interface Look { id: string; name: string; slot: string | null; tags: string[]; notes: string | null; updatedAt: string; items: Place[] }
export interface ClosetBoard { plan: { slot: string; itemId: string }[]; occasions: string[]; looks: Look[] }

type Shape = 'top' | 'jacket' | 'trs' | 'dress' | 'shoe' | 'jewel' | 'stole' | 'hat';

export const SHAPES: Readonly<Record<Shape, readonly { d: string; line?: boolean; wide?: boolean }[]>> = {
  top: [{ d: 'M20 10l-12 8 6 9 6-4v27h24V23l6 4 6-9-12-8c-2 5-6 7-12 7s-10-2-12-7z' }],
  jacket: [{ d: 'M20 10l-12 8 6 9 6-4v27h24V23l6 4 6-9-12-8c-2 5-6 7-12 7s-10-2-12-7z' }, { d: 'M32 17v40M26 17l6 10 6-10', line: true }],
  trs: [{ d: 'M18 8h28l4 50H35l-3-30-3 30H14z' }, { d: 'M18 8h28', line: true }],
  dress: [{ d: 'M24 7h16l2 15 11 36H11l11-36z' }, { d: 'M22 22h20', line: true }],
  shoe: [{ d: 'M8 44c0-4 4-4 6-8l4-14c6 2 10 8 14 12 6 2 18 2 24 6v6c0 2-2 4-4 4H12c-3 0-4-3-4-6z' }],
  jewel: [{ d: 'M14 16c4 26 32 26 36 0', line: true, wide: true }, { d: 'M26 44a6 6 0 1 0 12 0a6 6 0 1 0-12 0z' }, { d: 'M32 33v5', line: true }],
  stole: [{ d: 'M16 8h32v6c0 8-4 12-4 22s4 14 4 22H16c0-8 4-12 4-22s-4-14-4-22z' }],
  hat: [{ d: 'M12 40c0-14 8-24 20-24s20 10 20 24z' }, { d: 'M8 44h48', line: true, wide: true }],
};

const RULES: readonly (readonly [RegExp, Shape])[] = [
  [/jewel|kundan|polki|jhumka|necklace|bangle|tikka/, 'jewel'],
  [/jutti|mojari|heels|sneaker|loafer|footwear$/, 'shoe'],
  [/turban|safa|\bhats?\b/, 'hat'],
  [/stole|dupatta|shawl|clutch|potli|belt|eyewear|accessor/, 'stole'],
  [/jean|trouser|jogger|short|pyjama|legging|track|dhoti|sharara|bottom/, 'trs'],
  [/anarkali|saree|lehenga|gown|dress|skirt|mehendi|sangeet|haldi|bridal/, 'dress'],
  [/jacket|blazer|sherwani|bandhgala|nehru|suit|tuxedo|outerwear/, 'jacket'],
];

export function shapeOf(p: Pick<Piece, 'type' | 'group' | 'category'>): Shape {
  const t = `${p.type ?? ''} ${p.group ?? p.category ?? ''}`.trim().toLowerCase();
  return RULES.find(([re]) => re.test(t))?.[1] ?? 'top';
}

/** Jewellery, footwear and stoles sit apart from the outfit on the board. */
export const isAccessory = (p: Pick<Piece, 'group' | 'category'>): boolean =>
  p.group === 'Accessories' || p.group === 'Footwear & headwear' || p.group === 'Jewellery'
  || (p.group === null && (p.category === 'accessory' || p.category === 'footwear'));

/** Where pieces first land on an empty board: the outfit on the left in rows of two, accessories down the right. The board
 * beside the app's side menu is narrower than his, so the two together stay within 460px. */
export function firstPlaces(pieces: readonly Piece[]): Place[] {
  let outfit = 0;
  let extra = 0;
  return pieces.map((p, n) => {
    if (isAccessory(p)) { const k = extra++; return { itemId: p.id, x: 340 + (k % 2) * 20, y: 30 + k * 130, scale: 80, z: n + 1 }; }
    const k = outfit++;
    return { itemId: p.id, x: 24 + (k % 2) * 150, y: 40 + Math.floor(k / 2) * 180, scale: 110, z: n + 1 };
  });
}

/** The average colour of a photo's pixels, leaving out transparent ones and the near-white backdrop. */
export function averageColour(rgba: ArrayLike<number>): string | null {
  let r = 0; let g = 0; let b = 0; let n = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const [pr, pg, pb, pa] = [rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0, rgba[i + 3] ?? 0];
    if (pa < 200 || (Math.max(pr, pg, pb) > 240 && Math.min(pr, pg, pb) > 230)) continue;
    r += pr; g += pg; b += pb; n += 1;
  }
  if (n === 0) return null;
  return `#${[r, g, b].map((v) => Math.round(v / n).toString(16).padStart(2, '0')).join('')}`;
}
