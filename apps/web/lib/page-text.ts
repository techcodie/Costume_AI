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

/** The words of `root` as shown, without what PAGE_TEXT_SKIP names; null when there is nothing to read. */
export function pageText(root: Element | null, max: number = PAGE_TEXT_MAX): string | null {
  if (root === null) return null;
  const out: string[] = [];
  let size = 0;
  const walk = (el: Element): void => {
    for (const child of Array.from(el.childNodes)) {
      if (size > max) return;
      if (child.nodeType === Node.TEXT_NODE) {
        const t = child.nodeValue ?? '';
        // A space between two words in their own tags is a text of its own: kept, as one space.
        if (t !== '') { out.push(t.trim() === '' ? ' ' : t); size += t.length; }
        continue;
      }
      if (!(child instanceof Element) || child.matches(PAGE_TEXT_SKIP)) continue;
      const css = window.getComputedStyle(child);
      if (css.display === 'none' || css.visibility === 'hidden') continue;
      const block = BLOCK.test(css.display) || child.tagName === 'BR';
      if (block) out.push('\n');
      walk(child);
      if (block) out.push('\n');
    }
  };
  walk(root);
  const text = tidyPageText(out.join(''), max);
  return text === '' ? null : text;
}
