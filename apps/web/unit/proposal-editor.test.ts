/**
 * SIR'S 7 DECEMBER SEND PROPOSAL — the rules behind his editor (lib/proposal-editor.ts).
 *
 * Pinned here:
 *   - a clause is present only when the document has a heading for it; a word
 *     in passing never ticks one; a blank to fill makes it "Tighten";
 *   - every starter clause ticks its own clause and no other, so "Add" moves
 *     the score by exactly one clause;
 *   - the score is clauses present ÷ clauses; the two sides are plain ratios;
 *   - a starting document is built from the production's facts, escaped, and
 *     carries none of his invented prices or durations — the investment is the
 *     budget plan's own totals, or words saying there is none;
 *   - "Read the contract" reads only what the pages say;
 *   - the page allowlist the editor rebuilds from is the one the API admits.
 */
import { describe, expect, it } from 'vitest';

import { PAGE_TAGS as API_TAGS } from '../../api/src/proposal-body';
import {
  CLAUSES, TEMPLATES, analyze, buildDocument, compareLines, introBlock, investmentBlock, level, maskText, privateFinds, readContract,
  templateFor, timelineBlock, type Block, type ProposalFacts,
} from '../lib/proposal-editor';
import { PAGE_TAGS as WEB_TAGS } from '../lib/proposal-page';

/** The editor's simple pages as blocks, the way the page reads them (headings, paragraphs, list items, rows). */
function blocksOf(pages: readonly string[]): Block[] {
  const out: Block[] = [];
  const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  pages.forEach((html, page) => {
    for (const m of html.matchAll(/<(h1|h2|h3|p|li|tr)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
      const t = text(m[2] ?? '');
      if (t !== '') out.push({ page, tag: m[1] ?? 'p', text: t });
    }
  });
  return out;
}

const FACTS: ProposalFacts = {
  title: 'Monsoon Letters',
  typeLabel: 'Feature Film',
  director: 'Ira Sen',
  house: 'Harbour Films',
  studio: 'Letters Studio',
  preparedBy: 'Meera',
  note: '',
  cast: [{ id: 'c1', name: 'VESNA', actor: null, scenes: 12 }, { id: 'c2', name: 'DRAGUTIN MILOSAVLJEVIC', actor: 'A. Actor', scenes: 1 }],
  castWhy: null,
  scenes: { count: 40, script: 'draft.fdx' },
  looks: 3,
  budget: { rows: [{ label: 'Costumes', amount: '₹2,40,000' }, { label: 'Alterations', amount: '₹30,000' }], total: '₹2,70,000', costumes: 9 },
  budgetWhy: null,
  fee: null,
  timeline: [],
  shoot: { start: null, end: null, release: null },
};

describe('the contract check reads headings', () => {
  it('a heading ticks its clause; a blank makes it Tighten; a word in passing ticks nothing', () => {
    const a = analyze([
      { page: 0, tag: 'h2', text: 'Scope of work' },
      { page: 0, tag: 'li', text: 'Fittings on set' },
      { page: 1, tag: 'h2', text: 'Payment terms' },
      { page: 1, tag: 'p', text: 'An advance of ___% is due before work begins.' },
      { page: 1, tag: 'p', text: 'We keep everything confidential and credit the team.' },
    ]);
    const state = new Map(a.items.map((i) => [i.clause.id, i]));
    expect(state.get('scope')).toMatchObject({ state: 'ok', page: 0 });
    expect(state.get('pay')).toMatchObject({ state: 'weak', page: 1 });
    expect(state.get('conf')?.state).toBe('miss');
    expect(state.get('credit')?.state).toBe('miss');
    expect([a.ok, a.weak, a.miss]).toEqual([1, 1, 12]);
    expect(a.score).toBe(Math.round((2 / 14) * 100));
    expect(level(a.score).words).toBe('Loose threads');
  });

  it('the h1 title never ticks a clause, and a blank in the next section does not reach back', () => {
    const a = analyze([
      { page: 0, tag: 'h1', text: 'Fitting schedule proposal' },
      { page: 0, tag: 'h2', text: 'Credit' },
      { page: 0, tag: 'p', text: 'Costume Design credit, on screen.' },
      { page: 0, tag: 'h2', text: 'Overview' },
      { page: 0, tag: 'p', text: 'Fill in ___ later.' },
    ]);
    const state = new Map(a.items.map((i) => [i.clause.id, i.state]));
    expect(state.get('time')).toBe('miss');
    expect(state.get('credit')).toBe('ok');
  });

  it('every starter clause ticks its own clause and no other', () => {
    expect(CLAUSES).toHaveLength(14);
    for (const c of CLAUSES) {
      const a = analyze(blocksOf([c.starter({ studio: 'Letters Studio' })]));
      const present = a.items.filter((i) => i.state !== 'miss').map((i) => i.clause.id);
      expect(present, c.id).toEqual([c.id]);
    }
  });

  it('with every clause added, the score is 100 and both sides are covered; blanks stay to tighten', () => {
    const all = analyze(blocksOf([CLAUSES.map((c) => c.starter({ studio: null })).join('')]));
    expect(all.score).toBe(100);
    expect(all.miss).toBe(0);
    expect([all.designer, all.producer]).toEqual([100, 100]);
    expect(all.items.filter((i) => i.state === 'weak').map((i) => i.clause.id).sort()).toEqual(['cancel', 'law', 'pay', 'rev']);
    expect(level(all.score).words).toBe('Well stitched');
  });

  it('the sides are plain ratios of the clauses that protect each', () => {
    // Schedule & delays protects the producer only: present alone, it is 1 of the producer's 8 and none of the designer's 12.
    const a = analyze([{ page: 0, tag: 'h2', text: 'Schedule & delays' }]);
    expect(a.producer).toBe(Math.round((1 / 8) * 100));
    expect(a.designer).toBe(0);
  });
});

describe('a starting document, from the production’s records', () => {
  it('fills the template with the production, escapes every fact, and draws none of his invented figures', () => {
    for (const t of TEMPLATES) {
      const pages = buildDocument(t.key, { ...FACTS, title: 'Night <script>alert(1)</script> & Co', budget: null, budgetWhy: 'No budget plan yet.' }, '8 December 2026');
      const html = pages.join('');
      expect(html, t.key).toContain(`<h1>${t.name.replace(/&/g, '&amp;')} proposal</h1>`);
      expect(html).toContain('Night &lt;script&gt;alert(1)&lt;/script&gt; &amp; Co · prepared for Harbour Films · 8 December 2026');
      expect(html).not.toContain('<script>');
      expect(html, 'no price is drawn without a budget plan').not.toContain('₹');
      expect(html, 'no duration nobody set').not.toMatch(/\d+\s*(weeks?|days?)\b(?! to)/);
      expect(html).toContain('No budget plan yet. Write the amounts here, or build the budget plan first.');
    }
  });

  it('the investment is the budget plan’s own categories and total, and the cast is the roster', () => {
    const html = buildDocument('film', FACTS, '8 December 2026').join('');
    expect(html).toContain('<tr><td>Costumes</td><td>₹2,40,000</td></tr><tr><td>Alterations</td><td>₹30,000</td></tr><tr><td><b>Total</b></td><td><b>₹2,70,000</b></td></tr>');
    expect(html).toContain('From the costume budget plan for Monsoon Letters: 9 costumes.');
    expect(html).toContain('<li><b>VESNA</b> · cast to be confirmed · 12 scenes</li><li><b>DRAGUTIN MILOSAVLJEVIC</b> · A. Actor · 1 scene</li>');
    expect(investmentBlock({ ...FACTS, budget: null, budgetWhy: null })).toContain('The budget plan could not be read just now, so no amounts are filled in.');
  });

  it('the introduction carries the parser’s counts only when they were read', () => {
    expect(introBlock(FACTS)).toBe('<h2>Introduction</h2><p>Letters Studio proposes the costume design for Monsoon Letters, a Feature Film directed by Ira Sen. The script has 40 scenes and 2 characters. So far 3 looks have been designed. This proposal covers research, design, sourcing, tailoring and support on set, for Harbour Films.</p>');
    expect(introBlock({ ...FACTS, studio: null, scenes: null, looks: 0, typeLabel: 'OTT Original', director: null, house: null }))
      .toBe('<h2>Introduction</h2><p>We propose the costume design for Monsoon Letters, an OTT Original. This proposal covers research, design, sourcing, tailoring and support on set.</p>');
  });

  it('the timeline is the proposal’s own steps; else the phases, to be agreed, with the shoot dates that are set', () => {
    const film = TEMPLATES[0];
    if (film === undefined) throw new Error('no templates');
    expect(timelineBlock({ ...FACTS, timeline: [{ id: 's1', when: 'Week of 4 Jan', what: 'Fittings' }, { id: 's2', when: '', what: 'Look test' }] }, film))
      .toBe('<h2>Timeline</h2><ul><li><b>Week of 4 Jan</b> · Fittings</li><li><b>Date to be agreed</b> · Look test</li></ul>');
    expect(timelineBlock({ ...FACTS, shoot: { start: '4 Jan 2027', end: '20 Feb 2027', release: null } }, film))
      .toBe('<h2>Timeline</h2><ul><li><b>Pre-production</b> · to be agreed</li><li><b>Fittings</b> · to be agreed</li><li><b>Shoot support</b> · to be agreed</li><li><b>Shoot</b> · 4 Jan 2027 – 20 Feb 2027</li></ul>');
  });

  it('a production starts from the template for its type', () => {
    expect(templateFor('series')).toBe('ott');
    expect(templateFor('tv_commercial')).toBe('ad');
    expect(templateFor('wedding')).toBe('bridal');
    expect(templateFor(null)).toBe('film');
  });
});

describe('his tools, on the document’s own words', () => {
  it('Read the contract reads the total, the advance and the validity from the pages, and nothing else', () => {
    const blocks = blocksOf(buildDocument('film', FACTS, '8 December 2026'));
    expect(readContract(blocks)).toMatchObject({ value: '₹2,70,000', advance: null, valid: null });
    const filled = readContract([...blocks, { page: 1, tag: 'p', text: 'An advance of 40% is due before work begins. This proposal is valid for 30 days.' }]);
    expect(filled).toMatchObject({ advance: '40%', valid: '30 days' });
    expect(filled.deliverables).toEqual(['Script breakdown and character looks', 'Research, mood boards and colour palette', 'Sourcing, rentals and custom tailoring', 'Fittings, alterations and continuity on set']);
    expect(filled.dates).toEqual(['Pre-production · to be agreed', 'Fittings · to be agreed', 'Shoot support · to be agreed']);
  });

  it('finds private data and masks every match', () => {
    const text = 'Call 9876543210 or mail ira@letters.test; waist 32 in.';
    expect(privateFinds(text).map((f) => [f.label, f.n])).toEqual([['Phone number', 1], ['Email address', 1], ['Body measurement', 1]]);
    expect(maskText(text)).toEqual({ text: 'Call •••••••• or mail ••••••••; ••••••••.', n: 3 });
  });

  it('compares two versions line by line', () => {
    expect(compareLines(['a', 'b', 'd'], ['a', 'c'])).toEqual({ added: ['b', 'd'], removed: ['c'] });
  });
});

describe('the page allowlist', () => {
  it('the editor rebuilds pages from exactly the list the API admits', () => {
    expect(Object.keys(WEB_TAGS).sort()).toEqual(Object.keys(API_TAGS).sort());
    const samples: Record<string, string[]> = {
      'data-align': ['left', 'center', 'right', 'justify', 'middle', ''],
      class: ['meta', 'cont', 'evil', ''],
      'data-cont': ['1', '2', ''],
      'data-size': ['12', '14', '28', '13', ''],
      href: ['https://x.test/a', 'http://x.test', 'mailto:a@b.test', 'javascript:alert(1)', 'ftp://x', 'https://x y'],
      'data-image': ['0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', 'not-an-id', ''],
      alt: ['Monsoon greys', '<b>', 'x'.repeat(301)],
    };
    for (const [tag, attrs] of Object.entries(WEB_TAGS)) {
      const api = API_TAGS[tag] ?? {};
      expect(Object.keys(attrs).sort(), tag).toEqual(Object.keys(api).sort());
      for (const [name, test] of Object.entries(attrs)) {
        for (const v of samples[name] ?? []) expect(test(v), `${tag} ${name}="${v}"`).toBe(api[name]?.(v));
      }
    }
  });
});
