/**
 * A PROPOSAL PAGE, REBUILT FROM AN ALLOWLIST (sir's 7 December Send proposal).
 *
 * His editor is a contenteditable page; what a browser puts in one (and what
 * a paste brings) is any HTML at all. Every page is rebuilt here, element by
 * element, from the same list the API admits (apps/api/src/proposal-body.ts,
 * checked against this one in unit/proposal-editor.test.ts): before it is
 * saved, and again before a saved page is drawn — in the editor and on the
 * printed proposal the production house opens.
 *
 * Rebuilding, not filtering: the source is parsed with DOMParser (an inert
 * document: nothing in it runs), and a fresh element is created for each
 * allowed one, carrying only allowed attributes whose values pass their test.
 * An unknown wrapper is unwrapped (its words kept); a script, style or frame
 * is dropped whole.
 *
 * Two of his editor's habits are translated on the way: the Size menu's
 * `<font size>` becomes `<span data-size>`, and the align buttons'
 * `style="text-align"` becomes `data-align`. A picture is kept by its moodboard
 * image id; its address is filled in only when it is drawn.
 *
 * Browser only (DOMParser).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALIGN = (v: string): boolean => ['left', 'center', 'right', 'justify'].includes(v);
const BLOCK = { 'data-align': ALIGN };

/** The tags a page may hold and each one's attributes — the API's list, word for word. */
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

/** Dropped with everything inside them. */
const DROP = new Set(['script', 'style', 'iframe', 'frame', 'object', 'embed', 'template', 'svg', 'math', 'head', 'meta', 'link', 'title',
  'noscript', 'input', 'button', 'select', 'textarea', 'form', 'video', 'audio', 'canvas', 'picture', 'source']);
/** `<font size>` 1–7, as his Size menu writes it (12 → 2, 14 → 3, 16 → 4, 18 → 5). */
const FONT_SIZE: Record<string, string> = { 1: '12', 2: '12', 3: '14', 4: '16', 5: '18', 6: '24', 7: '28' };

export interface PageImage { id: string; url: string; label: string }

/** A picture the boards no longer hold, drawn as words in a frame rather than a broken image. */
const GONE = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="80"><rect width="100%" height="100%" fill="#f5f2e8" stroke="#d8d4c6"/><text x="50%" y="50%" font-family="sans-serif" font-size="13" fill="#6b6659" text-anchor="middle" dominant-baseline="middle">This picture is no longer on its board</text></svg>')}`;

function rebuild(src: Node, dst: Node, mode: 'store' | 'display', images: ReadonlyMap<string, PageImage>): void {
  for (const child of Array.from(src.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      dst.appendChild(document.createTextNode(child.textContent ?? ''));
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue; // comments and the rest
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    if (DROP.has(tag)) continue;
    if (tag === 'font') {
      const size = FONT_SIZE[el.getAttribute('size') ?? ''];
      if (size === undefined) { rebuild(el, dst, mode, images); continue; }
      const span = document.createElement('span');
      span.setAttribute('data-size', size);
      rebuild(el, span, mode, images);
      dst.appendChild(span);
      continue;
    }
    const allowed = PAGE_TAGS[tag];
    if (allowed === undefined) { rebuild(el, dst, mode, images); continue; }
    if (tag === 'img') {
      const id = el.getAttribute('data-image') ?? '';
      if (!UUID.test(id)) continue; // a picture from elsewhere is not kept: only this production's boards
      const img = document.createElement('img');
      img.setAttribute('data-image', id);
      const known = images.get(id);
      const alt = (el.getAttribute('alt') ?? known?.label ?? '').replace(/[<>]/g, '').slice(0, 300);
      if (alt !== '') img.setAttribute('alt', alt);
      if (mode === 'display') img.setAttribute('src', known?.url ?? GONE);
      dst.appendChild(img);
      continue;
    }
    if (tag === 'a') {
      const href = el.getAttribute('href') ?? '';
      if (!(allowed['href']?.(href) ?? false)) { rebuild(el, dst, mode, images); continue; }
    }
    const out = document.createElement(tag);
    for (const [name, test] of Object.entries(allowed)) {
      const v = el.getAttribute(name);
      if (v !== null && test(v)) out.setAttribute(name, v);
    }
    if ('data-align' in allowed) {
      // The align buttons write `style`; what they wrote last wins over an older data-align.
      const align = (el as HTMLElement).style?.textAlign ?? '';
      if (ALIGN(align)) out.setAttribute('data-align', align);
    }
    if (tag === 'a' && mode === 'display') { out.setAttribute('target', '_blank'); out.setAttribute('rel', 'noopener noreferrer'); }
    rebuild(el, out, mode, images);
    dst.appendChild(out);
  }
}

/**
 * One page, rebuilt. `store`: what is saved (no picture addresses, no link
 * targets). `display`: what is drawn (each picture's current address).
 */
export function cleanPage(html: string, mode: 'store' | 'display', images: ReadonlyMap<string, PageImage> = new Map()): string {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, 'text/html');
  const out = document.createElement('div');
  rebuild(doc.body, out, mode, images);
  return out.innerHTML;
}

/** Text a person pasted, as safe page HTML: their HTML rebuilt, or their plain text as paragraphs. */
export function pasted(html: string, text: string, images: ReadonlyMap<string, PageImage>): string {
  if (html.trim() !== '') return cleanPage(html, 'display', images);
  const div = document.createElement('div');
  for (const line of text.split(/\r?\n/)) {
    const p = document.createElement('p');
    p.textContent = line;
    if (line === '') p.appendChild(document.createElement('br'));
    div.appendChild(p);
  }
  return div.innerHTML;
}

/** The blocks his checks read, in document order: a heading, a paragraph, a list item, a table row. */
export function blocksOfPages(pages: readonly Element[]): { page: number; tag: string; text: string }[] {
  const out: { page: number; tag: string; text: string }[] = [];
  pages.forEach((p, page) => {
    for (const el of Array.from(p.querySelectorAll('h1,h2,h3,p,li,tr,blockquote'))) {
      const tag = el.tagName.toLowerCase();
      const text = tag === 'tr'
        ? Array.from(el.children).map((c) => (c.textContent ?? '').replace(/ /g, ' ').trim()).join(' ')
        : (el.textContent ?? '').replace(/ /g, ' ').trim();
      if (text !== '') out.push({ page, tag, text });
    }
  });
  return out;
}

/** The same blocks, from saved pages (for Compare drafts). */
export function blocksOfHtml(pages: readonly string[]): { page: number; tag: string; text: string }[] {
  return blocksOfPages(pages.map((h) => {
    const d = document.createElement('div');
    d.innerHTML = cleanPage(h, 'store');
    return d;
  }));
}

/** His Word download: the pages as a document Word opens, a page break between pages, pictures named in words. */
export function wordFile(title: string, pages: readonly string[], watermark: string | null): Blob {
  const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
  const body = pages.map((h) => {
    const d = document.createElement('div');
    d.innerHTML = cleanPage(h, 'store');
    for (const img of Array.from(d.querySelectorAll('img'))) img.replaceWith(document.createTextNode(`[Picture: ${img.getAttribute('alt') ?? 'from the mood board'}]`));
    const mark = watermark === null ? '' : `<p style="text-align:center;color:#c8c8c8;font-size:36pt;letter-spacing:6pt">${esc(watermark)}</p>`;
    return mark + d.innerHTML;
  }).join('<br clear="all" style="page-break-before:always">');
  return new Blob([`<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#222}h1{font-size:22pt}h2{font-size:13pt;margin-top:14pt}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px 8px;text-align:left}.meta{color:#666}</style></head><body>${body}</body></html>`], { type: 'application/msword' });
}

/** Save a file in the browser. */
export function download(name: string, blob: Blob): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 600);
}
