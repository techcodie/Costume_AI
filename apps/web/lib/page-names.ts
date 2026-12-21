/**
 * ONE PAGE, ONE NAME AT ITS TOP — data and comparisons, with no React in it.
 *
 * The client's complaint (20 December 2026): open a page and the same thing is said four times across its top. The
 * mood boards' read "Mood board" in the breadcrumb, "Moodboards" in the head line, "Boards" in a tab row,
 * "Moodboard Studio" in a heading, and "Boards" again in a second tab row — five spellings of one name, and the
 * content started a third of the way down the screen.
 *
 * Two places use what is here:
 *
 *   - components/PageCrumbs.tsx drops a crumb that names what the page's title already names (`sameName`);
 *   - tests/page-tops.spec.ts opens the pages and fails on any name said twice across a page's top
 *     (`repeatedNames`).
 *
 * ── WHAT COUNTS AS THE SAME NAME ──
 *
 * The spellings the app actually uses for one page, measured on the live site: "Mood board" / "Moodboards" /
 * "Moodboard Studio", "Costume Workspace" / "Costume workspace", "Sizes & Measurements" over its own heading. So a
 * name is compared by its KEY (`nameKey`): letters only, case folded, accents dropped, "&" read as "and", a count
 * ("Characters 31", "0/21") left out, each word singular, a trailing "studio", "workspace" or "library" dropped (a
 * Moodboard Studio is the mood board), and the spaces closed up ("Mood board" is "Moodboard").
 *
 * The trailing word is dropped from ONE side of a comparison, never from both: "Moodboard Studio" against "Moodboards"
 * is one name, but "Image workspace" against "Image library" is a workspace and a part of it, and dropping both
 * suffixes would make them one (the guard's first run on the fixed pages, 20 December 2026).
 *
 * A second form catches a heading that carries a chip or a count after the name ("Sizes & Measurements Production
 * library"): one name that STARTS the other, word for word, when the shorter has at least two words. One word is not
 * enough — "Characters" starting "Characters with no costume" is a section of that page, not its name again.
 *
 * ── WHAT IS DELIBERATELY NOT A REPEAT ──
 *
 * The selected tab of a row with several tabs. A row of tabs is a control, and its selected tab says which one you
 * are on; taking the current tab out of the row would move the other tabs under the pointer. Such a row is compared
 * only with the other rows, so two rows that both select "Boards" are caught (a second row repeating the first),
 * while the one row of Scene Studio's tabs with "Costume workspace" lit is not. A row with ONE tab is not a control
 * (there is nothing to choose), so its tab is just the name said again, and it counts.
 *
 * A production's own name is not a page name: the breadcrumb's first crumb is the production and its switcher.
 */

/** Words that, at the end of a name, name the same thing as the name without them: "Moodboard Studio" is the mood board. */
const SUFFIXES: ReadonlySet<string> = new Set(['studio', 'workspace', 'library']);

/** One word in the singular, by the plain English rules the app's names need (boards, categories, dresses). */
function singular(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.endsWith('sses')) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}

/** A name's words before any trailing suffix is dropped. */
function allWords(text: string): string[] {
  return text
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/[&+]/g, ' and ')
    .split(/[^a-z0-9]+/)
    .filter((w) => w !== '' && !/\d/.test(w))
    .map(singular);
}

/** Each key a name has as its trailing suffixes are dropped one by one: "Design Studio library" is also "Design Studio". */
function shortenedKeys(words: readonly string[]): string[] {
  const out: string[] = [];
  const left = [...words];
  while (left.length > 1 && SUFFIXES.has(left[left.length - 1] ?? '')) {
    left.pop();
    out.push(left.join(''));
  }
  return out;
}

/** A name's words, as compared: see the note above. Empty when the text holds no name (a count, an icon). */
export function nameWords(text: string): string[] {
  const words = allWords(text);
  while (words.length > 1 && SUFFIXES.has(words[words.length - 1] ?? '')) words.pop();
  return words;
}

/** The comparison key: the words closed up, so "Mood board" and "Moodboards" are one key. */
export function nameKey(text: string): string {
  return nameWords(text).join('');
}

/**
 * Whether two texts name the same thing: one key with every word kept, one name with its trailing studio, workspace or
 * library dropped being the other whole, or one name starting the other word for word (two words or more).
 */
export function sameName(a: string, b: string): boolean {
  const wa = allWords(a);
  const wb = allWords(b);
  const ka = wa.join('');
  const kb = wb.join('');
  if (ka === '' || kb === '') return false;
  if (ka === kb) return true;
  if (shortenedKeys(wa).includes(kb) || shortenedKeys(wb).includes(ka)) return true;
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  return short.length >= 2 && short.every((w, i) => long[i] === w);
}

/** The parts of one text that each name something: a head line's "Budgeting · My first production" names two. */
export function segments(text: string): string[] {
  return text.split(/\s+[·•|›—–]\s+/).map((s) => s.trim()).filter((s) => nameKey(s) !== '');
}

export interface TopTabs {
  tabs: readonly string[];
  selected: string | null;
}

/** A page's top, as tests/page-tops-read.ts reads it. */
export interface PageTop {
  /** The breadcrumb's crumbs after the production, in order. */
  crumbs: readonly string[];
  /** The page's one title: the head line's, or the page's own <h1>. */
  title: string | null;
  /** The first heading in <main> after the title, above the fold. */
  heading: string | null;
  /** The rows of tabs above the fold, in order. */
  tabRows: readonly TopTabs[];
}

export interface Repeat {
  /** The name as first said. */
  name: string;
  /** Where it was said, in order: `crumb 1`, `title`, `heading`, `tabs 2`, `tabs 2 (selected)`. */
  where: string[];
}

/**
 * Every name said in two places across a page's top. Empty is the goal.
 *
 * A place says a name once however it is spelled inside itself; the same place cannot repeat itself. Selected tabs
 * of rows with several tabs are compared with each other only (see the note at the top).
 */
export function repeatedNames(top: PageTop): Repeat[] {
  interface Said { text: string; where: string; selectedOnly: boolean }
  const said: Said[] = [];
  const add = (text: string | null, where: string, selectedOnly = false): void => {
    if (text === null) return;
    for (const s of segments(text)) said.push({ text: s, where, selectedOnly });
  };
  top.crumbs.forEach((c, i) => add(c, `crumb ${i + 1}`));
  add(top.title, 'title');
  add(top.heading, 'heading');
  top.tabRows.forEach((row, i) => {
    if (row.tabs.length === 1) add(row.tabs[0] ?? null, `tabs ${i + 1}`);
    else add(row.selected, `tabs ${i + 1} (selected)`, true);
  });

  const repeats: Repeat[] = [];
  const used = new Set<number>();
  said.forEach((first, i) => {
    if (used.has(i)) return;
    const where = [first.where];
    said.forEach((other, j) => {
      if (j <= i || used.has(j) || other.where === first.where) return;
      // A selected tab is a control's state: it is weighed only against another row's selected tab.
      if (first.selectedOnly !== other.selectedOnly) return;
      if (!sameName(first.text, other.text)) return;
      used.add(j);
      if (!where.includes(other.where)) where.push(other.where);
    });
    if (where.length > 1) repeats.push({ name: first.text, where });
  });
  return repeats;
}
