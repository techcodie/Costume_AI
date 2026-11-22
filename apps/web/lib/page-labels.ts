/**
 * WHICH NUMBER A PAGE CARRIES: THE SCRIPT'S PRINTED ONE, OR OUR COUNT, MARKED.
 *
 * ── TWO NUMBERS, NEVER RECONCILED ──
 *
 * A screenplay prints its page number at the top right of each page; a
 * revised shooting script prints inserted pages as `12A`, and an extract
 * starts wherever the full script was — its first page may print `22`. The
 * parser keeps that PRINTED label on every scene as it read it
 * (`printedPageStart` / `printedPageEnd`), beside its own physical page, the
 * 1-based position in the file (`bodyElements[].page`, `pageStart`). The
 * physical page is OUR COUNT. `lib/format.ts` already prefers the printed
 * number for a person and keeps ours for arithmetic, and the breakdown sheet
 * marks ours "(our count)" wherever it prints one (Update 4's provenance rule).
 *
 * This file answers, for a book page, which of the two it may print:
 *
 *   - the printed label, where a scene starting or ending on that page carries
 *     one — a fact the parser read off that page;
 *   - otherwise our count, and a page that shows our count says so.
 *
 * ── NOTHING IS INFERRED ──
 *
 * A page that only continues a long scene has no scene starting or ending on
 * it, so no printed label reaches it. Counting on from the page before would
 * be arithmetic over a numbering that skips (`12`, `12A`, `13`), so that page
 * shows our count, marked, rather than a guessed printed number. Two scenes
 * that disagree about one page's printed label leave it unknown for the same
 * reason.
 *
 * No React here.
 */
import type { Scene } from './api';

/** Physical page → the label printed on it, where the parser read one. */
export function printedLabels(scenes: readonly Pick<Scene, 'pageStart' | 'pageEnd' | 'printedPageStart' | 'printedPageEnd'>[]): Map<number, string> {
  const out = new Map<number, string>();
  const clash = new Set<number>();
  const put = (page: number | null, label: string | null): void => {
    if (page === null || label === null) return;
    const text = label.trim();
    if (text === '') return;
    const was = out.get(page);
    if (was !== undefined && was !== text) clash.add(page);
    else out.set(page, text);
  };
  for (const s of scenes) {
    put(s.pageStart, s.printedPageStart);
    put(s.pageEnd, s.printedPageEnd);
  }
  for (const page of clash) out.delete(page);
  return out;
}

export interface PageLabel {
  /** The parser's physical page: our count. */
  page: number;
  /** The script's printed label for it, or null when none reached this page. */
  printed: string | null;
}

export const labelOf = (page: number, printed: ReadonlyMap<number, string>): PageLabel => ({ page, printed: printed.get(page) ?? null });

/** What a page's corner prints: "22." for a printed page; "3." marked as our count otherwise. */
export function folio(label: PageLabel): { number: string; ours: boolean } {
  return label.printed === null ? { number: `${label.page}.`, ours: true } : { number: `${label.printed}.`, ours: false };
}

/**
 * The line under the book: "Page 22" / "Pages 22–23" on printed pages;
 * "Page 3 of 40 (our count)" / "Pages 3–4 of 40 (our count)" on ours; and both,
 * each said for itself, when a spread holds one of each.
 */
export function indicator(shown: readonly PageLabel[], total: number): string {
  if (shown.length === 0) return '—';
  const printed = shown.every((l) => l.printed !== null);
  const ours = shown.every((l) => l.printed === null);
  const [first, second] = shown;
  if (first === undefined) return '—';
  if (second === undefined) {
    return first.printed !== null ? `Page ${first.printed}` : `Page ${first.page} of ${total} (our count)`;
  }
  if (printed) return `Pages ${first.printed ?? ''}–${second.printed ?? ''}`;
  if (ours) return `Pages ${first.page}–${second.page} of ${total} (our count)`;
  const say = (l: PageLabel): string => (l.printed !== null ? `page ${l.printed}` : `page ${l.page} of ${total} (our count)`);
  const text = `${say(first)} · ${say(second)}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
