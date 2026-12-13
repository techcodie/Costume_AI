/**
 * FORMATTED TEXT IN A CMS PAGE SECTION (lib/rich-text.ts): the editor's starting
 * HTML, the walk that reads the editor's DOM back, and the reader of a stored
 * document.
 *
 * The unit tests run in node, with no DOM. The walk reads a small interface
 * (`WalkNode`) that a real DOM node satisfies; `parse` below builds one from an
 * HTML string, enough of HTML for what a browser's editor writes.
 *
 * Pinned:
 *   - the starting HTML escapes every word and attribute, and carries only
 *     the tags and styles from the lists; a bad link or colour never reaches it;
 *   - a document survives the round trip document → HTML → DOM → document;
 *   - the walk reads what a browser's editor writes (inline styles from
 *     styleWithCSS, <b>/<i>/<u>, <font>, rgb() colours, <div> and <br> lines,
 *     lists) and keeps only the words of anything it does not know;
 *   - a stored document that the API would refuse is read as no document, and
 *     the field falls back to its plain words;
 *   - the fonts, sizes, alignments, bounds and link rule are the API's.
 */
import { describe, expect, it } from 'vitest';

import {
  ALIGNS as API_ALIGNS, FONT_KEYS as API_FONTS, MAX_RICH_BLOCKS as API_MAX_BLOCKS, MAX_RICH_RUNS as API_MAX_RUNS, RICH_LINK as API_LINK, SIZE_KEYS as API_SIZES,
} from '../../api/src/cms/rich';
import {
  ALIGNS, FONT_KEYS, FONTS, MAX_RICH_BLOCKS, MAX_RICH_RUNS, RICH_LINK, SIZE_KEYS, asRichDoc, colourOf, docOfPlain, escapeHtml, isPlainDoc, richPlain,
  richToHtml, walkRich, type RichDoc, type WalkNode, type WalkStyle,
} from '../lib/rich-text';
import { asBlocks } from '../lib/site-blocks';

// ── a small HTML reader, for the walk ──

interface FakeNode { nodeType: number; nodeName: string; nodeValue: string | null; childNodes: FakeNode[]; getAttribute?: (name: string) => string | null; style?: WalkStyle }
const VOID = new Set(['BR', 'IMG', 'HR', 'INPUT', 'META', 'LINK']);
const decode = (s: string): string =>
  s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function styleOf(css: string | undefined): WalkStyle {
  const out: Record<string, string> = {};
  for (const decl of (css ?? '').split(';')) {
    const at = decl.indexOf(':');
    if (at < 0) continue;
    const prop = decl.slice(0, at).trim().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    out[prop] = decl.slice(at + 1).trim();
  }
  return out;
}
function parse(html: string): FakeNode {
  const root: FakeNode = { nodeType: 1, nodeName: 'DIV', nodeValue: null, childNodes: [] };
  const stack: FakeNode[] = [root];
  for (const m of html.matchAll(/<(\/?)([a-zA-Z0-9]+)((?:\s+[a-zA-Z-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g)) {
    const top = stack[stack.length - 1] ?? root;
    if (m[4] !== undefined) {
      top.childNodes.push({ nodeType: 3, nodeName: '#text', nodeValue: decode(m[4]), childNodes: [] });
      continue;
    }
    const tag = (m[2] ?? '').toUpperCase();
    if (m[1] === '/') {
      const at = stack.map((n) => n.nodeName).lastIndexOf(tag);
      if (at > 0) stack.length = at;
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of (m[3] ?? '').matchAll(/([a-zA-Z-]+)(?:="([^"]*)")?/g)) attrs[(a[1] ?? '').toLowerCase()] = decode(a[2] ?? '');
    const node: FakeNode = { nodeType: 1, nodeName: tag, nodeValue: null, childNodes: [], getAttribute: (n) => attrs[n] ?? null, style: styleOf(attrs['style']) };
    top.childNodes.push(node);
    if (!VOID.has(tag)) stack.push(node);
  }
  return root;
}
const walk = (html: string): RichDoc => walkRich(parse(html) satisfies WalkNode);

const DOC: RichDoc = [
  { t: 'h3', runs: [{ text: 'Fittings for VESNA' }] },
  { t: 'p', align: 'center', runs: [{ text: 'Bring ' }, { text: 'the shoes', b: true, font: 'serif', size: 'lg', color: '#6a4fd0' }, { text: ' you wear.', i: true, u: true }] },
  { t: 'p', runs: [] },
  { t: 'ul', items: [[{ text: 'Shoes', font: 'typewriter' }], [{ text: 'Belts & ties', href: 'https://example.com/a?b=1&c="2"' }]] },
  { t: 'ol', items: [[{ text: 'Book', href: '/consult' }], [{ text: 'Write', href: 'mailto:desk@example.com', b: true }]] },
  { t: 'p', align: 'right', runs: [{ text: '<script>alert(1)</script> & "quotes"', size: 'sm', font: 'display' }] },
];

describe('the starting HTML', () => {
  it('escapes every word and every attribute', () => {
    const html = richToHtml([{ t: 'p', runs: [{ text: '<img src=x onerror=alert(1)> & "it\'s"', href: '/a"b' }] }]);
    expect(html).toBe('<p><a href="/a&quot;b">&lt;img src=x onerror=alert(1)&gt; &amp; &quot;it&#39;s&quot;</a></p>');
    expect(escapeHtml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;');
  });

  it('carries only the tags and styles from the lists', () => {
    expect(richToHtml([{ t: 'p', align: 'center', runs: [{ text: 'x', b: true, i: true, u: true, font: 'serif', size: 'xl', color: '#aa0000' }] }]))
      .toBe(`<p style="text-align: center"><span style="font-family: &#39;Instrument Serif&#39;, Georgia, serif; font-size: 1.75rem; color: #aa0000"><b><i><u>x</u></i></b></span></p>`);
    expect(richToHtml([{ t: 'ul', items: [[{ text: 'a' }], []] }, { t: 'h3', runs: [] }])).toBe('<ul><li>a</li><li><br></li></ul><h3><br></h3>');
  });

  it('never writes a link, colour, font or size outside the lists, whatever the document says', () => {
    const bad = JSON.parse(JSON.stringify([{ t: 'p', align: 'justify', runs: [
      { text: 'a', href: 'javascript:alert(1)', color: 'red;background:url(x)', font: 'constructor', size: '9px' },
    ] }])) as RichDoc;
    expect(richToHtml(bad)).toBe('<p>a</p>');
  });
});

describe('the walk over the editor’s DOM', () => {
  it('reads back the document its starting HTML came from', () => {
    expect(walk(richToHtml(DOC))).toEqual(DOC);
    expect(walk(richToHtml(docOfPlain('One\n\nTwo')))).toEqual(docOfPlain('One\n\nTwo'));
  });

  it('reads the lines a browser makes: a first line outside any block, <div> lines, and <br>', () => {
    expect(walk('First<div>Second</div><div><br></div><div>Fourth<br></div>')).toEqual([
      { t: 'p', runs: [{ text: 'First' }] }, { t: 'p', runs: [{ text: 'Second' }] }, { t: 'p', runs: [] }, { t: 'p', runs: [{ text: 'Fourth' }] },
    ]);
    expect(walk('<p>a<br>b<br><br></p>')).toEqual([
      { t: 'p', runs: [{ text: 'a' }] }, { t: 'p', runs: [{ text: 'b' }] }, { t: 'p', runs: [] },
    ]);
  });

  it('reads styleWithCSS spans, rgb() colours, a face in double quotes, and <font>', () => {
    const doc = walk('<p>a<span style="font-weight: bold; font-style: italic; text-decoration-line: underline; color: rgb(170, 0, 0);">b</span>'
      + '<span style="font-family: &quot;Courier Prime&quot;, &quot;Courier New&quot;, monospace; font-size: 1.25rem;">c</span>'
      + '<font face="Georgia" color="#0a0">d</font></p>');
    expect(doc).toEqual([{ t: 'p', runs: [
      { text: 'a' }, { text: 'b', b: true, i: true, u: true, color: '#aa0000' }, { text: 'c', font: 'typewriter', size: 'lg' }, { text: 'd', font: 'georgia', color: '#00aa00' },
    ] }]);
  });

  it('lets a child turn bold, italic and underline back off', () => {
    expect(walk('<p><b>a<span style="font-weight: normal">b</span></b><i>c<span style="font-style: normal">d</span></i></p>')).toEqual([{ t: 'p', runs: [
      { text: 'a', b: true }, { text: 'b' }, { text: 'c', i: true }, { text: 'd' },
    ] }]);
  });

  it('joins neighbouring words of one style into one run, and reads a non-breaking space as a space', () => {
    expect(walk('<p><b>one</b><strong>&nbsp;two</strong> three</p>')).toEqual([{ t: 'p', runs: [{ text: 'one two', b: true }, { text: ' three' }] }]);
  });

  it('reads alignment from a style or an align attribute, and a subheading', () => {
    expect(walk('<h3 style="text-align: right">Head</h3><div align="center">Mid</div><p style="text-align: justify">Even</p>')).toEqual([
      { t: 'h3', align: 'right', runs: [{ text: 'Head' }] }, { t: 'p', align: 'center', runs: [{ text: 'Mid' }] }, { t: 'p', runs: [{ text: 'Even' }] },
    ]);
  });

  it('reads lists, keeps two lists apart, and continues a list inside a list', () => {
    expect(walk('<ul>\n<li>a</li>\n<li>b<ul><li>b1</li></ul></li></ul><ol><li>c</li></ol><ul><li>d</li></ul>')).toEqual([
      { t: 'ul', items: [[{ text: 'a' }], [{ text: 'b' }], [{ text: 'b1' }]] }, { t: 'ol', items: [[{ text: 'c' }]] }, { t: 'ul', items: [[{ text: 'd' }]] },
    ]);
  });

  it('keeps a link it can keep, and keeps only the words of one it cannot', () => {
    expect(walk('<p><a href="/consult">ok</a> <a href="javascript:alert(1)">bad</a> <a href="https://example.com">out</a></p>')).toEqual([{ t: 'p', runs: [
      { text: 'ok', href: '/consult' }, { text: ' bad ' }, { text: 'out', href: 'https://example.com' },
    ] }]);
  });

  it('keeps only the words of anything it does not know, and drops what is not words', () => {
    const doc = walk('<p><marquee style="font-family: Papyrus; font-size: 40px; color: hsl(0 50% 50%)">moving</marquee> <img src="x"><script>alert(1)</script>'
      + '<span style="color: rgba(10, 20, 30, 0.5)">faint</span><style>p{}</style></p><table><tr><td>cell</td></tr></table>');
    expect(doc).toEqual([{ t: 'p', runs: [{ text: 'moving faint' }] }, { t: 'p', runs: [{ text: 'cell' }] }]);
  });
});

describe('a stored document read back', () => {
  it('keeps a document the API would keep', () => {
    expect(asRichDoc(DOC)).toEqual(DOC);
  });

  it('is no document for anything the API would refuse', () => {
    const p = (run: Record<string, unknown>): unknown => [{ t: 'p', runs: [run] }];
    for (const bad of [
      p({ text: 'x', font: 'Comic Sans MS' }), p({ text: 'x', size: '40px' }), p({ text: 'x', color: 'red' }), p({ text: 'x', href: 'javascript:alert(1)' }),
      p({ text: 'x', style: 'color:red' }), p({ text: 'x', b: 'yes' }), p({ text: 'a\nb' }), [{ t: 'p', runs: [], html: '<b>' }], [{ t: 'h1', runs: [] }],
      [{ t: 'p', align: 'justify', runs: [] }], [{ t: 'p', runs: Array.from({ length: MAX_RICH_RUNS + 1 }, () => ({ text: 'x' })) }],
      Array.from({ length: MAX_RICH_BLOCKS + 1 }, () => ({ t: 'p', runs: [] })), '<p>x</p>', null, undefined,
    ]) expect(asRichDoc(bad)).toBeNull();
  });

  it('draws a malformed document’s field from its plain words, and keeps a sound one', () => {
    const blocks = asBlocks([
      { t: 'text', h: 'A', body: 'Plain words.', bodyRich: [{ t: 'p', runs: [{ text: 'x', href: 'javascript:alert(1)' }] }] },
      { t: 'faq', h: '', items: [{ q: 'Q', a: 'Made to measure', aRich: [{ t: 'p', runs: [{ text: 'Made to ' }, { text: 'measure', i: true }] }] }] },
    ]);
    expect(blocks).toEqual([
      { t: 'text', h: 'A', body: 'Plain words.' },
      { t: 'faq', h: '', items: [{ q: 'Q', a: 'Made to measure', aRich: [{ t: 'p', runs: [{ text: 'Made to ' }, { text: 'measure', i: true }] }] }] },
    ]);
  });
});

describe('the words of a document', () => {
  it('are a paragraph per line and a list item per line, as the API derives them', () => {
    expect(richPlain(DOC)).toBe('Fittings for VESNA\nBring the shoes you wear.\n\nShoes\nBelts & ties\nBook\nWrite\n<script>alert(1)</script> & "quotes"');
  });
  it('a document of plain paragraphs is stored as its words alone; any formatting keeps it a document', () => {
    expect(isPlainDoc(docOfPlain('a\n\nb'))).toBe(true);
    expect(isPlainDoc([{ t: 'p', align: 'left', runs: [] }])).toBe(false);
    expect(isPlainDoc([{ t: 'p', runs: [{ text: 'a', b: true }] }])).toBe(false);
    expect(isPlainDoc([{ t: 'ul', items: [] }])).toBe(false);
  });
});

describe('colours a browser writes', () => {
  it('are read as #rrggbb, and a see-through or named colour is not read at all', () => {
    expect(['#ABCDEF', '#abc', 'rgb(1, 2, 3)', 'rgb(1 2 3)', 'rgba(255, 0, 0, 1)'].map(colourOf)).toEqual(['#abcdef', '#aabbcc', '#010203', '#010203', '#ff0000']);
    expect(['red', 'rgba(255, 0, 0, 0.4)', 'rgb(300, 0, 0)', 'hsl(0 50% 50%)', ''].map(colourOf)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});

describe('the lists are the API’s', () => {
  it('the same fonts, sizes, alignments, bounds and link rule', () => {
    expect(FONT_KEYS).toEqual([...API_FONTS]);
    expect(SIZE_KEYS).toEqual([...API_SIZES]);
    expect([...ALIGNS]).toEqual([...API_ALIGNS]);
    expect([MAX_RICH_BLOCKS, MAX_RICH_RUNS]).toEqual([API_MAX_BLOCKS, API_MAX_RUNS]);
    expect(RICH_LINK.source).toBe(API_LINK.source);
  });
  it('each font names a face first that no other font names', () => {
    const firsts = FONT_KEYS.map((k) => FONTS[k].family.toLowerCase());
    expect(new Set(firsts).size).toBe(FONT_KEYS.length);
    for (const k of FONT_KEYS) expect(FONTS[k].stack.split(',')[0]?.replace(/'/g, '').trim()).toBe(FONTS[k].family);
  });
});
