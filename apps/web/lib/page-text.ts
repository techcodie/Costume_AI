/**
 * THE PAGE A QUESTION IS ASKED ON, AS WORDS (0244): what a person can read on it, for the chat to answer from that
 * page first. Read when a question is sent, never stored: the API searches it for that one question.
 *
 * What is read: the page's <main> (else its <body>), as it is shown — hidden parts, form fields, menus, the footer,
 * scripts and the chat itself are left out, and a password field never. public/embed.js reads a website's page the
 * same way, in plain script, and the two are kept alike.
 */

/** The most a question carries: the API reads no more (apps/api/src/assistant/chats.ts PAGE_TEXT_MAX). */
export const PAGE_TEXT_MAX = 20_000;

/** Never read: what a person types or picks, the page's menus and footer, code, and the chat (in this app and on a website). */
export const PAGE_TEXT_SKIP = [
  'input', 'textarea', 'select', '[contenteditable]', '[type=password]', 'script', 'style', 'noscript', 'template', 'svg',
  'nav', 'footer', '[hidden]', '[aria-hidden="true"]', '[data-chat]', '[data-costumeai-assistant]', 'iframe',
].join(',');

const BLOCK = /^(block|flex|grid|list-item|table|table-row|table-cell|flow-root)$/;

/** Runs of spaces made one, blank lines dropped, and the whole cut to `max` characters at a word. */
export function tidyPageText(raw: string, max: number = PAGE_TEXT_MAX): string {
  const lines = raw.split('\n').map((l) => l.replace(/[ \t\f\v\r\u00a0]+/g, ' ').trim()).filter((l) => l !== '');
  const text = lines.join('\n');
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.search(/\s\S*$/);
  return space > max * 0.8 ? cut.slice(0, space) : cut;
}

/**
 * How the reader sees one node of a page: its text when it is text, else whether it is skipped, a block (a heading,
 * a paragraph, a list item, a cell, a line break) or inline, and its children. The DOM is one; the unit tests another.
 */
export interface PageNodes<N> {
  text: (node: N) => string | null;
  kind: (node: N) => 'skip' | 'block' | 'inline';
  children: (node: N) => readonly N[];
}

/** Closing punctuation: a block that ends with one is a sentence already, quotes and brackets after it allowed. */
const CLOSED = /[.!?:;\u2026\u0964\u3002]["'\u201d\u2019)\]]*$/u;

/**
 * The words under `root`, blocks on lines of their own. A block whose words do not end a sentence (a heading, a
 * list item, a button's label) is ended with a full stop, so the API's sentence split (engine.ts `split`) never runs
 * it into the next block: "Fittings" over "Fittings start at nine." reads as two sentences, not "Fittings Fittings…".
 */
export function readPageText<N>(root: N, nodes: PageNodes<N>, max: number = PAGE_TEXT_MAX): string {
  const out: string[] = [];
  let size = 0;
  /** The last character written since `from` that is not a space; '' when only spaces were. */
  const lastSince = (from: number): string => {
    for (let i = out.length - 1; i >= from; i -= 1) {
      const t = (out[i] ?? '').trimEnd();
      if (t !== '') return t;
    }
    return '';
  };
  const walk = (node: N): void => {
    for (const child of nodes.children(node)) {
      if (size > max) return;
      const t = nodes.text(child);
      if (t !== null) {
        // A space between two words in their own tags is a text of its own: kept, as one space.
        if (t !== '') { out.push(t.trim() === '' ? ' ' : t); size += t.length; }
        continue;
      }
      const kind = nodes.kind(child);
      if (kind === 'skip') continue;
      if (kind === 'inline') { walk(child); continue; }
      out.push('\n');
      const from = out.length;
      walk(child);
      const said = lastSince(from);
      if (said !== '' && !CLOSED.test(said)) out.push('.');
      out.push('\n');
    }
  };
  walk(root);
  return tidyPageText(out.join(''), max);
}

/** The DOM as the reader sees it: what PAGE_TEXT_SKIP names and what is not shown are skipped. */
const DOM: PageNodes<Node> = {
  text: (n) => (n.nodeType === Node.TEXT_NODE ? n.nodeValue ?? '' : null),
  kind: (n) => {
    if (!(n instanceof Element) || n.matches(PAGE_TEXT_SKIP)) return 'skip';
    const css = window.getComputedStyle(n);
    if (css.display === 'none' || css.visibility === 'hidden') return 'skip';
    return BLOCK.test(css.display) || n.tagName === 'BR' ? 'block' : 'inline';
  },
  children: (n) => Array.from(n.childNodes),
};

/** The words of `root` as shown, without what PAGE_TEXT_SKIP names; null when there is nothing to read. */
export function pageText(root: Element | null, max: number = PAGE_TEXT_MAX): string | null {
  if (root === null) return null;
  const text = readPageText<Node>(root, DOM, max);
  return text === '' ? null : text;
}
