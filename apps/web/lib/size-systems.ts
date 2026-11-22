/**
 * SIZE SYSTEMS — Size Universe's conversion tables (D21; Update 5, Prompt
 * 13f). No React here.
 *
 * ── A TABLE WITHOUT A SOURCE IS NOT SHIPPED ──
 *
 * Each table converts sizes across India, the UK, the US, the EU and Japan
 * for one category — women's, men's or children's apparel, or footwear — and
 * names, under it, the published standard it comes from: its name, number and
 * year. A category with no published Indian standard shows UK sizing as used
 * by Indian retail, labelled so.
 *
 * A table enters this list only once its every figure has been read from the
 * standard it names. On 22 November 2026 none could be: the standards are sold,
 * not published openly (JIS L 4005:2023 and JIS L 4004:2023 through the
 * Japanese Standards Association, whose free preview stops before the tables;
 * the BIS size-designation standards, ISO's and ASTM's likewise), and a table
 * typed from memory or from a retailer's chart would be a guess presented as a
 * standard. So the list is empty and the page says so; the build log records
 * which standards were looked for and how far each could be read.
 */

export type SizeSystem = 'India' | 'UK' | 'US' | 'EU' | 'Japan';
export type SizeCategory = 'womens' | 'mens' | 'childrens' | 'footwear';

export interface SizeSource {
  /** The standard's name, as published. */
  name: string;
  /** Its number, e.g. "JIS L 4005". */
  number: string;
  year: number;
  /** Where a column follows retail practice rather than a standard, the label that says so. */
  note?: string;
}

export interface SizeTable {
  id: string;
  category: SizeCategory;
  title: string;
  columns: readonly SizeSystem[];
  /** One row per size, a cell per column; '' where a system has no equivalent size. */
  rows: readonly (readonly string[])[];
  /** Every table names at least one source; a column drawn from another standard names its own. */
  sources: readonly SizeSource[];
}

export const SIZE_CATEGORY_NAME: Record<SizeCategory, string> = {
  womens: 'Women’s apparel',
  mens: 'Men’s apparel',
  childrens: 'Children’s apparel',
  footwear: 'Footwear',
};

/** The tables, each with its sources. Empty until a table can be read from the standard it names (see above). */
export const SIZE_TABLES: readonly SizeTable[] = [];

/** "JIS L 4005:2023 — Sizing systems for women's garments": a source as it is printed under its table. */
export function sourceLine(s: SizeSource): string {
  return `${s.number}:${s.year} — ${s.name}${s.note === undefined ? '' : ` (${s.note})`}`;
}

/** A table may be shown only with a source whose name, number and year are all there. */
export function hasSource(t: SizeTable): boolean {
  return t.sources.length > 0 && t.sources.every((s) => s.name.trim() !== '' && s.number.trim() !== '' && Number.isInteger(s.year) && s.year > 1900);
}
