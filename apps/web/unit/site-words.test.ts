/**
 * THE WORDS OF SIR'S DESIGNED PAGES (0228; lib/site-words.ts).
 *
 * A text's key is what its saved words are found by. If the way a key is made
 * ever changes, every word sir has published stops matching its text and the
 * design's own words come back without a sound — so the key is pinned to
 * values worked out separately (FNV-1a, 32 bits, base 36), and every section
 * name the pages use is held to the shape the database accepts.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { INNOVATIONS } from '../lib/about';
import { DESIGNED_PAGES, WORDS_PAGES, asWords, designedHref, designedPageOf, textKey } from '../lib/site-words';

/* 0228's app.site_words_check and routes/cms-live.ts readWords: the shape of a key. */
const DB_KEY = /^[a-z0-9][a-z0-9._-]{0,119}$/;

const ROOT = join(__dirname, '..');
const SOURCES = [
  'app/about/page.tsx', 'app/about/us/page.tsx', 'app/about/innovations/page.tsx',
  'components/about/AboutFrame.tsx', 'components/about/BuiltToChange.tsx', 'components/about/FaqCards.tsx',
  'components/about/HomeParts.tsx', 'components/about/IdeaMap.tsx', 'components/about/IdeasBanner.tsx',
  'components/about/ServicesSection.tsx',
];

describe('a text’s key', () => {
  it('is its section and the FNV-1a of the design’s words, and never changes', () => {
    expect(textKey('us.hero', 'Consult us')).toBe('us.hero.1x3263l');
    expect(textKey('inn.close', 'Put together')).toBe('inn.close.dikzww');
  });

  it('differs for the same words in two sections, and for two texts in one', () => {
    expect(textKey('frame.end', 'Consult us')).not.toBe(textKey('us.hero', 'Consult us'));
    expect(textKey('us.hero', 'Consult us')).not.toBe(textKey('us.hero', 'Consult us.'));
  });

  it('has the shape the database keeps, for every section the pages name', () => {
    const sections = new Set<string>();
    for (const file of SOURCES) {
      const src = readFileSync(join(ROOT, file), 'utf8');
      for (const m of src.matchAll(/<W(?:Initial)? s="([^"]+)"/g)) sections.add(m[1] ?? '');
      // useWord('us.faq', …) and a list's word('home.flag', …).
      for (const m of src.matchAll(/[wW]ord\('([^']+)'/g)) sections.add(m[1] ?? '');
    }
    for (const f of INNOVATIONS) sections.add(`inn.idea.${f.id}`);
    // Non-vacuous: the pages name dozens of sections; a scan that found none would pass the loop below.
    expect(sections.size).toBeGreaterThan(30);
    for (const s of sections) {
      expect(s, `section "${s}"`).toMatch(/^[a-z0-9]+([.-][a-z0-9]+)*$/);
      expect(textKey(s, 'The longest words any text on these pages has, and then some more.'), `section "${s}"`).toMatch(DB_KEY);
    }
  });
});

describe('saved words as the API sends them', () => {
  it('keeps texts by key, and drops anything that is not a text of the right shape', () => {
    expect(asWords({ 'us.hero.1x3263l': 'Talk to us', 'Bad Key': 'x', 'us.a.b': 3, 'us.c.d': '   ' })).toEqual({ 'us.hero.1x3263l': 'Talk to us' });
    expect(asWords(null)).toEqual({});
    expect(asWords(['x'])).toEqual({});
  });
});

describe('the designed pages', () => {
  it('are found by their CMS address, with or without its slash, and no other', () => {
    expect(designedPageOf('/about-us')?.path).toBe('/about/us');
    expect(designedPageOf('innovations')?.path).toBe('/about/innovations');
    expect(designedPageOf('home')?.path).toBe('/about');
    expect(designedPageOf('terms')).toBeNull();
    expect(designedPageOf('fitting-notes')).toBeNull();
  });

  it('open the page the app draws, at the section a CMS page names inside another', () => {
    expect(designedPageOf('shop')?.path).toBe('/shop');
    expect(designedPageOf('/community')?.path).toBe('/graphic-designers');
    const faq = designedPageOf('faq');
    expect(faq?.key).toBe('about-us');
    expect(faq === null ? 'none' : designedHref(faq, '?words=edit')).toBe('/about/us?words=edit#faq');
    const shop = designedPageOf('shop');
    expect(shop === null ? 'none' : designedHref(shop)).toBe('/shop');
  });

  it('keep words only under keys the API accepts, and the API accepts no others', () => {
    // The API's list is its own source (apps/api/src/routes/cms-live.ts); two lists that drift save words nobody reads.
    const src = readFileSync(join(__dirname, '../../api/src/routes/cms-live.ts'), 'utf8');
    const block = /DESIGNED_PAGES: ReadonlySet<string> = new Set\(\[([\s\S]*?)\]\)/.exec(src)?.[1] ?? '';
    const api = [...block.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1] ?? '').sort();
    expect(api.length).toBeGreaterThan(2);
    expect(api).toEqual([...WORDS_PAGES]);
    for (const d of Object.values(DESIGNED_PAGES)) expect(d.key).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
});
