/**
 * WHAT A PROPOSAL'S EDITED PAGE MAY HOLD (sir's 7 December Send proposal, 0182).
 *
 * A page is HTML written in the browser's editor and later opened by the
 * production house through the mailed link. So the API admits a page only
 * when every tag and every attribute is on this list; anything else is
 * REFUSED, with what was found, never quietly cleaned. The editor rebuilds
 * each page from the same list before it saves (apps/web/lib/proposal-page.ts),
 * so a page from the editor always passes; a page that does not came from
 * somewhere else.
 *
 * Refusing rather than repairing is deliberate: a repair on the server would
 * store something different from what the designer saw, and the two would
 * read identically in a diff.
 *
 * What is allowed:
 *   - text blocks, lists and tables (p, h1–h3, ul, ol, li, table and its parts)
 *   - inline marks (b, strong, i, em, u, s, mark, sub, sup, br, span)
 *   - a link, only to http(s) or mailto
 *   - a picture, only as a moodboard image id (`data-image`); its address is
 *     looked up when it is drawn, so no URL is stored and none can expire
 *   - `data-align` (his left / centre buttons), `data-size` (his Size menu),
 *     `class="meta"` (the line under the title), `class="cont"` and
 *     `data-cont="1"` (his paging engine's continuation of a paragraph or list)
 *
 * No `style`, no `src`, no `on…` handler, no comment, no script.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tag → the attributes it may carry, each with the test its value must pass. */
const ALIGN = (v: string): boolean => ['left', 'center', 'right', 'justify'].includes(v);
const BLOCK = { 'data-align': ALIGN };
export const PAGE_TAGS: Record<string, Record<string, (value: string) => boolean>> = {
  p: { ...BLOCK, class: (v) => v === 'meta' || v === 'cont' },
  div: BLOCK,
  h1: BLOCK,
  h2: BLOCK,
  h3: BLOCK,
  blockquote: BLOCK,
  ul: { 'data-cont': (v) => v === '1' },
  ol: { 'data-cont': (v) => v === '1' },
  li: BLOCK,
  table: {},
  thead: {},
  tbody: {},
  tr: {},
  th: BLOCK,
  td: BLOCK,
  b: {},
  strong: {},
  i: {},
  em: {},
  u: {},
  s: {},
  strike: {},
  mark: {},
  sub: {},
  sup: {},
  br: {},
  hr: {},
  span: { 'data-size': (v) => ['12', '14', '16', '18', '20', '24', '28'].includes(v) },
  a: { href: (v) => /^(https?:\/\/|mailto:)[^\s"<>]+$/i.test(v) && v.length <= 2000 },
  img: { 'data-image': (v) => UUID.test(v), alt: (v) => v.length <= 300 && !/[<>]/.test(v) },
};

export const MAX_PAGES = 60;
export const MAX_PAGE_CHARS = 60_000;

/** One tag: `<name attrs>` or `</name>`, attribute values double-quoted (the shape a browser serialises). */
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z_:][-a-zA-Z0-9_:.]*(?:\s*=\s*"[^"]*")?)*)\s*(\/?)>/y;
const ATTR = /\s+([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*"([^"]*)")?/g;

/**
 * Why a page is not admitted, or null when it is. The reason names the first
 * thing found that is not on the list, so the person can be told what it was.
 */
export function pageProblem(html: string): string | null {
  if (html.length > MAX_PAGE_CHARS) return `a page may hold at most ${MAX_PAGE_CHARS} characters`;
  let at = 0;
  for (;;) {
    const lt = html.indexOf('<', at);
    if (lt < 0) return null;
    TAG.lastIndex = lt;
    const m = TAG.exec(html);
    if (m === null) return `"${html.slice(lt, lt + 24)}" is not a tag a page may hold`;
    const name = (m[2] ?? '').toLowerCase();
    const allowed = PAGE_TAGS[name];
    if (allowed === undefined) return `<${name}> is not allowed on a page`;
    if (m[1] === '/' && (m[3] ?? '').trim() !== '') return `</${name}> carries attributes`;
    for (const a of (m[3] ?? '').matchAll(ATTR)) {
      const attr = (a[1] ?? '').toLowerCase();
      const test = allowed[attr];
      if (test === undefined) return `${attr} is not allowed on <${name}>`;
      const value = decode(a[2] ?? '');
      if (!test(value)) return `${attr}="${value.slice(0, 60)}" is not allowed on <${name}>`;
    }
    at = TAG.lastIndex;
  }
}

/** The entities a browser writes inside an attribute value, decoded before the value is judged. */
function decode(v: string): string {
  return v.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}

/** Why a document (a list of pages) is not admitted, or null. */
export function pagesProblem(pages: unknown): string | null {
  if (!Array.isArray(pages)) return 'body must be a list of pages';
  if (pages.length === 0) return 'body needs at least one page';
  if (pages.length > MAX_PAGES) return `body may have at most ${MAX_PAGES} pages`;
  for (const [i, page] of pages.entries()) {
    if (typeof page !== 'string') return `page ${i + 1} must be text`;
    const why = pageProblem(page);
    if (why !== null) return `page ${i + 1}: ${why}`;
  }
  return null;
}
