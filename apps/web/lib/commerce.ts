/**
 * SIR'S 7 DECEMBER COMMERCE PAGES — the words, money and dates of his
 * Marketplace, Shop and My Library, as pure functions (unit/commerce.test.ts).
 * Every stored figure is the API's; what is worked out here is what his page
 * shows before anything is stored (a booking's summary while dates are being
 * picked), from the listing's own prices and the rule the API reads from the
 * database (app.market_rental_rules()).
 */

/** Indian grouping, whole rupees when the amount is whole: ₹22,900. */
export function inr(minor: number): string {
  const rupees = minor / 100;
  const whole = Number.isInteger(rupees);
  return `₹${rupees.toLocaleString('en-IN', { maximumFractionDigits: whole ? 0 : 2, minimumFractionDigits: whole ? 0 : 2 })}`;
}

/** His eight categories in his order (the keys the API stores), then the app's three he has no tile for. */
export const MARKET_CATEGORIES: readonly { key: string; label: string; icon: 'shirt' | 'gem' | 'scissors' | 'star' | 'layers' | 'spark' | 'tag' | 'bag' }[] = [
  { key: 'period', label: 'Period & historical', icon: 'shirt' },
  { key: 'royal', label: 'Royal & Mughal', icon: 'gem' },
  { key: 'bridal', label: 'Bridal & wedding', icon: 'scissors' },
  { key: 'modern', label: 'Contemporary', icon: 'star' },
  { key: 'folk', label: 'Folk & regional', icon: 'layers' },
  { key: 'fantasy', label: 'Fantasy & sci-fi', icon: 'spark' },
  { key: 'uniforms', label: 'Uniforms', icon: 'tag' },
  { key: 'props', label: 'Props & accessories', icon: 'bag' },
];
export const OTHER_CATEGORIES: readonly { key: string; label: string }[] = [
  { key: 'heritage', label: 'Heritage' }, { key: 'embroidered', label: 'Embroidered' }, { key: 'other', label: 'Other' },
];
export function categoryLabel(key: string): string {
  return MARKET_CATEGORIES.find((c) => c.key === key)?.label ?? OTHER_CATEGORIES.find((c) => c.key === key)?.label ?? key;
}

export const CONDITIONS: readonly { key: string; label: string }[] = [
  { key: 'like_new', label: 'Like new' }, { key: 'good', label: 'Good' }, { key: 'worn_in', label: 'Worn-in' },
];
export const conditionLabel = (key: string | null): string | null => (key === null ? null : CONDITIONS.find((c) => c.key === key)?.label ?? key);

export const SELLER_KINDS: readonly { key: string; label: string }[] = [
  { key: 'production_house', label: 'Production house' }, { key: 'rental_house', label: 'Rental house' }, { key: 'private_seller', label: 'Private seller' },
];
export const sellerKindLabel = (key: string | null): string | null => (key === null ? null : SELLER_KINDS.find((c) => c.key === key)?.label ?? key);

export type Offer = 'rent' | 'sell' | 'both';
/** What a listing costs, as his card prints it: the day rate for anything rented, else the price to buy. */
export function priceLine(offer: Offer, priceMinor: number, salePriceMinor: number | null): { amount: string; unit: string } {
  if (offer === 'sell') return { amount: inr(priceMinor), unit: 'to buy' };
  if (offer === 'rent') return { amount: inr(priceMinor), unit: 'per day' };
  return { amount: inr(priceMinor), unit: salePriceMinor === null ? 'per day' : `per day · or buy ${inr(salePriceMinor)}` };
}

/** The rule the database states (app.market_rental_rules()), as the API sends it. */
export interface RentalRules { minDays: number; coverPercent: number; lateDayRateTimes: number; freeCancelHours: number; maxDays: number }

/** Whole days from one ISO date to another, both ends counted: 10 to 12 is 3. */
export function daysBetween(startsOn: string, endsOn: string): number {
  const a = Date.UTC(Number(startsOn.slice(0, 4)), Number(startsOn.slice(5, 7)) - 1, Number(startsOn.slice(8, 10)));
  const b = Date.UTC(Number(endsOn.slice(0, 4)), Number(endsOn.slice(5, 7)) - 1, Number(endsOn.slice(8, 10)));
  return Math.round((b - a) / 86_400_000) + 1;
}

/**
 * His booking summary while dates are picked: the days at the day rate, the cover if taken, the deposit, and what
 * is paid. The same arithmetic the database does when the request is stored (fee = days × rate; cover rounded to
 * the rupee-paisa from coverPercent of the fee); what is stored is the database's, and the page then shows that.
 */
export function rentalQuote(days: number, dayRateMinor: number, depositMinor: number, coverPercent: number, cover: boolean): { feeMinor: number; coverMinor: number; totalMinor: number } {
  const feeMinor = days * dayRateMinor;
  const coverMinor = cover ? Math.round((feeMinor * coverPercent) / 100) : 0;
  return { feeMinor, coverMinor, totalMinor: feeMinor + coverMinor + depositMinor };
}

/** One month of his calendar, Monday first: leading blanks (null), then each day as an ISO date. */
export function monthCells(year: number, month: number): (string | null)[] {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d += 1) cells.push(`${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  return cells;
}

/** Whether a day falls in any booked range (both ends booked). */
export function isBooked(day: string, ranges: readonly { startsOn: string; endsOn: string }[]): boolean {
  return ranges.some((r) => day >= r.startsOn && day <= r.endsOn);
}

/** Whether a chosen span runs over a booked day: his "Struck-through dates are already booked". */
export function spanHitsBooked(startsOn: string, endsOn: string, ranges: readonly { startsOn: string; endsOn: string }[]): boolean {
  return ranges.some((r) => r.startsOn <= endsOn && r.endsOn >= startsOn);
}

/** A stored size as his library prints it (MB under a GB, else GB to one place); unknown is no size at all. */
export function sizeWords(bytes: number | null): string {
  if (bytes === null) return '';
  const mb = bytes / 1024 / 1024;
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  if (mb >= 1) return `${Math.round(mb)} MB`;
  if (bytes === 0) return '0 MB';
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** How long ago, as his folders say it: 8 min ago, 3 h ago, 2 d ago. Nothing used yet is never. */
export function agoWords(iso: string | null, now: number): string {
  if (iso === null) return 'Never';
  const minutes = Math.max(1, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  return `${Math.round(minutes / 1440)} d ago`;
}

/** An Instagram profile's address from a stored handle. A handle nobody stored is never made up from a name. */
export const instagramUrl = (handle: string): string => `https://www.instagram.com/${encodeURIComponent(handle)}/`;
/** A map search for a seller's city. */
export const mapsUrl = (name: string, city: string): string => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${city}`)}`;
/** A stored link as an address: what the seller typed, with https:// when they left it off. */
export const linkUrl = (typed: string): string => (/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
