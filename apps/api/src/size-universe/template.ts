/**
 * THE TEACHER'S SIZE UNIVERSE TEMPLATE — copied from his "Production Houses,
 * Budget & Size Universe" (2 December 2026): `SZ_COUNTRIES`, `SZ_F`, `SZ_L`,
 * `SZ_COL`, `SZ_CAT`, `SZ_THEMES`.
 *
 * ── WHAT THESE NUMBERS ARE ──
 *
 * His file holds ONE table of body measurements ("values in cm for the India
 * chart") and multiplies it by a factor per country (`SZ_F`: Japan 0.965, the
 * US 1.02…). Under every chart it draws he writes: "Starting values …
 * adjusted per country. Check them against your own fit block before
 * production." They are a template, not any country's published sizes, and
 * nothing here presents them as one: a chart holds a value only when a person
 * typed it or chose to start from these (routes/size-universe-charts.ts), and
 * each started cell stays marked as such until somebody types over it.
 *
 * The size LABELS per country (US 0–14, UK 6–20, EU 34–48…) are his too, as
 * his file draws them.
 */

export const GENDERS = ['women', 'men', 'kids'] as const;
export type Gender = (typeof GENDERS)[number];

/** His countries: code, name, the short mark drawn beside it. */
export const COUNTRIES = [
  ['US', 'United States', 'US'], ['UK', 'United Kingdom', 'UK'], ['EU', 'Europe', 'EU'], ['IN', 'India', 'IN'], ['JP', 'Japan', 'JP'],
  ['KR', 'Korea', 'KR'], ['CN', 'China', 'CN'], ['ID', 'Indonesia', 'ID'], ['AF', 'Africa', 'AF'],
] as const;
export type Country = (typeof COUNTRIES)[number][0];

/** His per-country factor on the Indian table (`SZ_F`). Height is never scaled. */
const FACTOR: Readonly<Record<Country, number>> = { US: 1.02, UK: 1, EU: 1, IN: 1, JP: 0.965, KR: 0.97, CN: 0.98, ID: 0.955, AF: 1.035 };

const AL = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'];
const AGES = ['2-3Y', '4-5Y', '6-7Y', '8-9Y', '10-11Y', '12-13Y', '14-15Y', '16Y'];
const CM = ['90', '100', '110', '120', '130', '140', '150', '160'];
/** His size labels, per gender and country (`SZ_L`): eight sizes each. */
export const SIZE_LABELS: Readonly<Record<Gender, Readonly<Record<Country, readonly string[]>>>> = {
  women: {
    US: ['0', '2', '4', '6', '8', '10', '12', '14'], UK: ['6', '8', '10', '12', '14', '16', '18', '20'], EU: ['34', '36', '38', '40', '42', '44', '46', '48'],
    IN: AL, JP: ['5', '7', '9', '11', '13', '15', '17', '19'], KR: ['44', '55', '66', '77', '88', '99', '110', '120'],
    CN: ['155/80A', '160/84A', '165/88A', '170/92A', '175/96A', '180/100A', '185/104A', '190/108A'], ID: ['S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL'], AF: AL,
  },
  men: {
    US: AL, UK: ['34', '36', '38', '40', '42', '44', '46', '48'], EU: ['44', '46', '48', '50', '52', '54', '56', '58'], IN: AL,
    JP: ['S', 'M', 'L', 'LL', '3L', '4L', '5L', '6L'], KR: ['90', '95', '100', '105', '110', '115', '120', '125'],
    CN: ['165/84A', '170/88A', '175/92A', '180/96A', '185/100A', '190/104A', '195/108A', '200/112A'], ID: ['S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL'], AF: AL,
  },
  kids: {
    US: ['2T', '4T', '5', '6', '8', '10', '12', '14'], UK: AGES, EU: ['92', '104', '116', '128', '140', '152', '164', '176'], IN: AGES,
    JP: CM, KR: CM, CN: CM, ID: AGES, AF: AGES,
  },
};

/** His measurements (`SZ_COL`): label, and his Indian table for women, men and kids (empty where he has none). */
export const MEASURES = {
  chest: ['Chest round', [80, 85, 90, 95, 100, 106, 112, 118], [86, 91, 96, 101, 106, 112, 118, 124], [53, 57, 61, 65, 70, 76, 82, 88]],
  bust: ['Bust round', [80, 85, 90, 95, 100, 106, 112, 118], [86, 91, 96, 101, 106, 112, 118, 124], [53, 57, 61, 65, 70, 76, 82, 88]],
  waist: ['Waist round', [62, 67, 72, 77, 82, 88, 94, 100], [72, 77, 82, 87, 92, 98, 104, 110], [51, 53, 55, 57, 60, 64, 68, 72]],
  hip: ['Hip round', [88, 93, 98, 103, 108, 114, 120, 126], [90, 95, 100, 105, 110, 116, 122, 128], [55, 59, 64, 69, 75, 81, 88, 94]],
  shoulder: ['Shoulder', [36, 37, 38.5, 39.5, 41, 42, 43, 44.5], [42, 43.5, 45, 46.5, 48, 49.5, 51, 52.5], [24, 27, 30, 33, 36, 39, 41, 43]],
  sleeve: ['Sleeve length', [57, 57.5, 58.5, 59, 60, 60.5, 61, 62], [60, 61.5, 63, 64.5, 66, 67, 68, 69], [34, 40, 46, 52, 58, 63, 66, 68]],
  toplen: ['Top length', [60, 61, 62.5, 63.5, 65, 66, 67, 68.5], [68, 70, 72, 74, 76, 78, 80, 82], [38, 42, 46, 50, 54, 58, 62, 65]],
  neck: ['Neck round', [33, 34, 35, 36, 37, 38.5, 40, 41.5], [37, 38, 39.5, 41, 42.5, 44, 45.5, 47], [28, 29, 30, 31, 32, 33, 34, 35]],
  underbust: ['Under-bust', [68, 72, 76, 80, 84, 89, 94, 99], [], []],
  thigh: ['Thigh round', [50, 52, 54, 57, 60, 63, 66, 69], [54, 56, 58, 60.5, 63, 66, 69, 72], [30, 33, 36, 39, 42, 46, 50, 54]],
  rise: ['Front rise', [24, 25, 26, 27, 28, 29, 30, 31], [26, 27, 28, 29, 30, 31, 32, 33], [19, 21, 22, 24, 25, 26, 27, 28]],
  inseam: ['Inseam', [76, 76, 77, 77, 78, 78, 79, 79], [78, 79, 80, 81, 82, 82, 83, 83], [38, 49, 56, 63, 70, 76, 80, 83]],
  outseam: ['Outseam', [98, 99, 100, 101, 102, 103, 104, 105], [100, 102, 104, 106, 108, 110, 112, 114], [52, 66, 76, 86, 96, 104, 110, 114]],
  dresslen: ['Dress length', [90, 92, 94, 96, 98, 100, 102, 104], [], [52, 60, 68, 76, 84, 90, 95, 98]],
  kurtalen: ['Kurta length', [100, 102, 104, 106, 108, 110, 112, 114], [92, 95, 98, 101, 104, 107, 110, 113], []],
  skirtlen: ['Skirt length', [55, 56, 57, 58, 59, 60, 61, 62], [], [28, 32, 36, 40, 44, 48, 52, 55]],
  lehlen: ['Lehenga length', [100, 102, 104, 106, 108, 110, 112, 114], [], []],
  jacketlen: ['Jacket length', [62, 63, 64, 65, 66, 67, 68, 69], [68, 70, 72, 74, 76, 78, 80, 82], []],
  shortlen: ['Shorts length', [36, 37, 38, 39, 40, 41, 42, 43], [42, 43, 44, 45, 46, 47, 48, 49], [26, 29, 32, 35, 38, 41, 44, 46]],
  height: ['Height', [152, 155, 158, 161, 164, 167, 170, 173], [165, 168, 171, 174, 177, 180, 183, 186], [92, 110, 122, 134, 146, 158, 166, 172]],
} as const satisfies Record<string, readonly [string, readonly number[], readonly number[], readonly number[]]>;
export type Measure = keyof typeof MEASURES;
export const MEASURE_KEYS = Object.keys(MEASURES) as Measure[];

const G = { women: 1, men: 2, kids: 3 } as const;

/** His categories (`SZ_CAT`): name, icon, group, and the measurements it shows. */
export const CATEGORIES: Readonly<Record<Gender, readonly (readonly [string, string, string, readonly Measure[]])[]>> = {
  women: [
    ['Tops', '👚', 'Casuals', ['bust', 'waist', 'shoulder', 'sleeve', 'toplen']], ['T-Shirts', '👕', 'Casuals', ['bust', 'waist', 'shoulder', 'toplen']],
    ['Jeans', '👖', 'Casuals', ['waist', 'hip', 'thigh', 'rise', 'inseam', 'outseam']], ['Trousers', '🩳', 'Casuals', ['waist', 'hip', 'thigh', 'inseam', 'outseam']],
    ['Dresses', '👗', 'Casuals', ['bust', 'waist', 'hip', 'shoulder', 'dresslen']], ['Skirts', '🧵', 'Casuals', ['waist', 'hip', 'skirtlen']],
    ['Jackets', '🧥', 'Casuals', ['bust', 'shoulder', 'sleeve', 'jacketlen']], ['Gowns & Couture', '👰', 'Couture', ['bust', 'underbust', 'waist', 'hip', 'dresslen']],
    ['Blazers', '🥼', 'Couture', ['bust', 'shoulder', 'sleeve', 'jacketlen']], ['Kurtas', '🪔', 'Ethnic', ['bust', 'waist', 'hip', 'shoulder', 'kurtalen']],
    ['Lehenga', '💃', 'Ethnic', ['waist', 'hip', 'lehlen']], ['Bra & Briefs', '🎀', 'Basics', ['underbust', 'bust', 'waist', 'hip']],
    ['Shapewear', '⏳', 'Essentials', ['bust', 'waist', 'hip']],
  ],
  men: [
    ['Shirts', '👔', 'Casuals', ['chest', 'neck', 'shoulder', 'sleeve', 'toplen', 'waist']], ['T-Shirts', '👕', 'Casuals', ['chest', 'shoulder', 'sleeve', 'toplen']],
    ['Jeans', '👖', 'Casuals', ['waist', 'hip', 'thigh', 'rise', 'inseam']], ['Trousers', '🩳', 'Casuals', ['waist', 'hip', 'thigh', 'rise', 'inseam', 'outseam']],
    ['Shorts', '🩲', 'Casuals', ['waist', 'hip', 'shortlen']], ['Jackets', '🧥', 'Casuals', ['chest', 'shoulder', 'sleeve', 'jacketlen']],
    ['Suits & Blazers', '🤵', 'Couture', ['chest', 'shoulder', 'sleeve', 'jacketlen', 'waist']], ['Kurtas', '🪔', 'Ethnic', ['chest', 'shoulder', 'sleeve', 'kurtalen']],
    ['Innerwear', '🩱', 'Basics', ['waist', 'hip']],
  ],
  kids: [
    ['Tops', '👚', 'Casuals', ['height', 'chest', 'waist', 'shoulder', 'toplen']], ['Bottoms', '👖', 'Casuals', ['waist', 'hip', 'inseam', 'outseam']],
    ['Dresses', '👗', 'Casuals', ['height', 'chest', 'waist', 'dresslen']], ['Ethnic', '🪔', 'Ethnic', ['height', 'chest', 'waist', 'hip']],
    ['Uniforms', '🎒', 'Basics', ['height', 'chest', 'waist', 'hip', 'inseam']],
  ],
};

/** His chart colours (`SZ_THEMES`). His default is his primary, #4a3a8a. */
export const THEMES = [['Electric', '#2b3df0'], ['Noir', '#1f1b2e'], ['Blush', '#c2557a'], ['Emerald', '#1f7a5c'], ['Saffron', '#d1773b'], ['Lavender', '#6a57b5'], ['Lime', '#6a9a4f']] as const;
export const DEFAULT_THEME = '#4a3a8a';

/** The measurements a gender's chart may show: his rule — women have a bust, not a chest; men and kids the reverse. */
export function measuresFor(gender: Gender): Measure[] {
  return MEASURE_KEYS.filter((k) => MEASURES[k][G[gender]].length > 0 && !(gender === 'women' && k === 'chest') && !(gender !== 'women' && k === 'bust'));
}

/** His `szVal` with no override: his Indian value × the country's factor, to the half centimetre. Null where he has none. */
export function startingValue(country: Country, gender: Gender, measure: Measure, size: number): number | null {
  const raw = MEASURES[measure][G[gender]][size];
  if (raw === undefined) return null;
  const f = measure === 'height' ? 1 : FACTOR[country];
  return Math.round(raw * f * 2) / 2;
}

export const isCountry = (v: unknown): v is Country => typeof v === 'string' && COUNTRIES.some(([c]) => c === v);
export const isGender = (v: unknown): v is Gender => typeof v === 'string' && (GENDERS as readonly string[]).includes(v);
export const isMeasure = (v: unknown): v is Measure => typeof v === 'string' && Object.prototype.hasOwnProperty.call(MEASURES, v);
export const categoryOf = (gender: Gender, name: unknown): (typeof CATEGORIES)[Gender][number] | undefined =>
  typeof name === 'string' ? CATEGORIES[gender].find(([n]) => n === name) : undefined;
