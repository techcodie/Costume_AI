/**
 * SIR'S MARKETING, THE PARTS WITHOUT A SERVER (components/cms/marketing/):
 * the email designer's HTML and the CSV reader behind "Import a CSV list".
 *
 * Pinned:
 *   - every word typed into a block is escaped into the email, and a link
 *     that is not http(s), mailto, the unsubscribe fill-in or our own picture
 *     address never reaches it;
 *   - a colour that is not a colour never reaches a style attribute;
 *   - every designed email carries the unsubscribe fill-in in its footer, and
 *     the canvas hints for empty blocks are never part of the email;
 *   - a design read back from the server keeps only real blocks;
 *   - the CSV reader takes quoted commas, finds columns by heading, and
 *     without headings takes either order the dialog and his file use;
 *     bad and repeated addresses are counted, not kept.
 */
import { describe, expect, it } from 'vitest';

import { asDesign, blankDesign, designHtml, makeBlock, renderBlock, safeLink, starter, type Design } from '../components/cms/marketing/email-blocks';
import { mapCsv, previewHtml, readCsv, sample } from '../components/cms/marketing/model';

const SITE = 'https://studio.example';
const withBlocks = (...blocks: Design['blocks']): Design => ({ ...blankDesign(), blocks });

describe('the email designer\'s HTML', () => {
  it('escapes what is typed into a block', () => {
    const b = { ...makeBlock('heading', SITE), text: '<script>alert(1)</script> & "quoted"' };
    const html = designHtml(withBlocks(b));
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quoted&quot;');
  });

  it('drops a link that a mail must not carry, and keeps the ones it may', () => {
    expect(safeLink('javascript:alert(1)')).toBe('');
    expect(safeLink('data:text/html,hi')).toBe('');
    expect(safeLink('//evil.example')).toBe('');
    expect(safeLink('https://studio.example/plans')).toBe('https://studio.example/plans');
    expect(safeLink('mailto:team@studio.example')).toBe('mailto:team@studio.example');
    expect(safeLink(`/api/cms-image/${'a'.repeat(64)}`)).toBe(`/api/cms-image/${'a'.repeat(64)}`);
    expect(safeLink('/api/cms-image/not-a-sha')).toBe('');
    const b = { ...makeBlock('button', SITE), link: 'javascript:alert(1)', text: 'Open' };
    expect(designHtml(withBlocks(b))).not.toContain('javascript:');
  });

  it('never puts a value that is not a colour into a style', () => {
    const b = { ...makeBlock('text', SITE), color: 'red;background:url(https://evil.example/x)', text: 'Hello there' };
    const html = renderBlock(b, blankDesign(), false);
    expect(html).not.toContain('evil.example');
    expect(html).toContain('color:#444444');
  });

  it('carries the unsubscribe fill-in in every starter that has a footer, and no canvas hints', () => {
    for (const k of ['news', 'promo', 'welcome', 'launch']) {
      const d = withBlocks(...starter(k, SITE));
      expect(d.blocks.length).toBeGreaterThan(0);
      const html = designHtml(d);
      expect(html, k).toContain('href="{unsubscribe}"');
      expect(html, k).not.toContain('dashed #c9bdf3');
    }
    const empty = makeBlock('image', SITE);
    expect(renderBlock(empty, blankDesign(), true)).toContain('dashed #c9bdf3');
    expect(renderBlock(empty, blankDesign(), false)).not.toContain('dashed #c9bdf3');
  });

  it('shows the preview\'s sample values and never a real address', () => {
    expect(sample('Hi {name} from {city}, <a href="{unsubscribe}">x</a>')).toBe('Hi Aanya from Mumbai, <a href="#">x</a>');
  });

  it('gives a preview frame no script to refuse: script blocks and on… handlers are dropped, the rest kept', () => {
    expect(previewHtml('<p>Hi {name}</p><script>alert(1)</script><p>bye</p>')).toBe('<p>Hi Aanya</p><p>bye</p>');
    expect(previewHtml('<img src="a.png" onerror="alert(1)" alt="x">')).toBe('<img src="a.png" alt="x">');
    expect(previewHtml("<p onclick='go()' class=a>t</p>")).toBe('<p class=a>t</p>');
    expect(previewHtml('<p>an onion = a vegetable</p>')).toBe('<p>an onion = a vegetable</p>');
    expect(previewHtml('<svg/onload=alert(1)><circle/></svg>')).toBe('<svg><circle/></svg>');
  });

  it('reads a design back keeping only real blocks', () => {
    expect(asDesign(null)).toBeNull();
    expect(asDesign({ blocks: 'no' })).toBeNull();
    const d = asDesign({ bg: '#ffffff', blocks: [{ id: 'b1', t: 'text', text: 'Kept words' }, { id: 'b2', t: 'iframe' }, { t: 'text' }, 'x'] });
    expect(d?.blocks.map((b) => b.id)).toEqual(['b1']);
    expect(d?.w).toBe(600);
  });
});

describe('Import a CSV list', () => {
  it('reads quoted commas and both line endings', () => {
    expect(readCsv('a,"b, c",d\r\n"say ""hi""",e\n')).toEqual([['a', 'b, c', 'd'], ['say "hi"', 'e']]);
  });

  it('finds the columns by heading, in any order', () => {
    const m = mapCsv('City,Email,Name,WhatsApp\nPune,VESNA@studio.example,Vesna,98\nMumbai,dragutin@studio.example,Dragutin Milosavljevic,97\n');
    expect(m.rows).toEqual([
      { name: 'Vesna', email: 'vesna@studio.example', phone: '98', city: 'Pune' },
      { name: 'Dragutin Milosavljevic', email: 'dragutin@studio.example', phone: '97', city: 'Mumbai' },
    ]);
  });

  it('without headings, takes name first (the dialog\'s order) or email first (his file\'s)', () => {
    expect(mapCsv('Vesna,vesna@studio.example,98,Pune').rows).toEqual([{ name: 'Vesna', email: 'vesna@studio.example', phone: '98', city: 'Pune' }]);
    expect(mapCsv('vesna@studio.example,Vesna,98,Pune').rows).toEqual([{ name: 'Vesna', email: 'vesna@studio.example', phone: '98', city: 'Pune' }]);
  });

  it('counts bad and repeated addresses instead of keeping them', () => {
    const m = mapCsv('Name,Email\nVesna,vesna@studio.example\nAgain,VESNA@studio.example\nNobody,not-an-address\n');
    expect(m.rows.map((r) => r.email)).toEqual(['vesna@studio.example']);
    expect(m.dup).toBe(1);
    expect(m.bad).toBe(1);
  });
});
