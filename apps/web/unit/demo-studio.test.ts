/**
 * DEMO STUDIO'S WORDS (lib/demo-studio.ts), HELD TO WHAT THE APP DOES.
 *
 * Every demo's text, steps and labels are public copy about the product, so
 * they are scanned as unit/about-copy.test.ts scans the other About pages:
 * no sentence says a model builds the breakdown (tests/no-model-claims.spec.ts's
 * patterns), and no claim the 8 December check found false comes back. Then
 * the structure: every demo sits in one of his modules; a demo with steps has
 * a stage and an "Open" that is a page of this app; a Coming soon demo has
 * neither steps nor a stage, and says it is not built.
 */
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { ABOUT_NAV } from '../lib/about';
import {
  DEMO_BANNER, DEMO_COUNTS, DEMO_GROUPS, DEMOS, demosOf, hitsStep, inRange, isStaged, type Demo,
} from '../lib/demo-studio';
import { SOON, SOON_BUILT, STUDIO_TOP } from '../lib/studio';
import { STAGES } from '../components/about/demo/stages';

/* tests/no-model-claims.spec.ts, verbatim, as unit/about-copy.test.ts copies it. */
const MODEL = String.raw`(?:\bAI\b|\bA\.I\.|artificial intelligence|\ban? model\b|\bthe model\b|\bGPT\b|\bLLM\b)`;
const BUILDS = String.raw`(?:builds?|generates?|creates?|writes?|produces?|detects?|extracts?|breaks? down|figures? out|works? out)`;
const OWNED = String.raw`(?:breakdown|scene[- ]by[- ]scene|scenes?|scene boundaries|scene numbers|page ranges|speaking cast|cast list|characters?)`;
const NEGATION = String.raw`(?:nothing|never|neither|\bnot\b|\bno\b|\bnone\b|n't)`;
const gap = (n: number): string => String.raw`(?:(?!${NEGATION})[^.]){0,${n}}`;
const FORBIDDEN: RegExp[] = [
  new RegExp(`${MODEL}${gap(80)}${BUILDS}${gap(80)}${OWNED}`, 'i'),
  new RegExp(`${OWNED}${gap(80)}(?:generated|built|created|written|produced)${gap(40)}by${gap(40)}${MODEL}`, 'i'),
  /AI builds the scene-by-scene breakdown/i,
  /Scene Generator/i,
];

/* unit/about-copy.test.ts's retired claims, and the ones his demos made that the check of the app found false. */
const RETIRED: readonly RegExp[] = [
  /speaker/i, /scene boundar/i, /\bchapter\b/i, /look ?books?\b/i, /accountant/i, /letterhead/i, /approve,? (?:or )?reject/i,
  /period military|royal court|earth tones/i, /converts? between/i, /shoot day/i, /image boards?/i,
  /% match/i, /\bpatch(?:es)?\b/i, /issue (?:them |it )?to (?:a )?scenes?/i, /category fills itself/i,
  /drafts? the proposal/i, /AI drafts/i, /AI suggests/i, /the AI reads/i, /in one tap/i,
  /in the same screens/i, /\bsynced\b/i, /credits? per image/i,
];

const stepWords = (d: Demo): string[] => (isStaged(d) ? [...d.steps.flatMap((s) => [s.title, s.line]), d.open.label] : [d.near?.label ?? '']);

/** Every string the page draws from lib/demo-studio.ts: the stage's sample content is in the stages, and is labelled. */
const COPY: readonly string[] = [
  ...DEMOS.flatMap((d) => [d.tab, d.title, d.text, d.where, ...stepWords(d)]),
  ...DEMO_GROUPS.flatMap((g) => [g.name, ...g.side]),
  DEMO_BANNER.eyebrow, DEMO_BANNER.lead, DEMO_BANNER.still, DEMO_BANNER.sample, ...DEMO_BANNER.flow, ...Object.values(DEMO_BANNER.stats),
].filter((s) => s !== '');

/*
 * What the page presents as WORKING: every demo with a stage, the modules and the banner. A Coming soon demo's line
 * names what is missing ("… is not built yet"), so the retired-phrase scan, which
 * matches words and cannot read a negation, does not run over it: the line is the honest denial, not the claim.
 */
const CLAIMS: readonly string[] = [
  ...DEMOS.filter(isStaged).flatMap((d) => [d.tab, d.title, d.text, d.where, ...stepWords(d)]),
  ...DEMO_GROUPS.flatMap((g) => [g.name, ...g.side]),
  DEMO_BANNER.eyebrow, DEMO_BANNER.lead, DEMO_BANNER.still, DEMO_BANNER.sample, ...DEMO_BANNER.flow, ...Object.values(DEMO_BANNER.stats),
];

describe('the demos claim no model builds the breakdown', () => {
  it('has something to check', () => {
    expect(COPY.length).toBeGreaterThan(300);
  });
  it('no string pairs a model word, a build verb and something the parser owns', () => {
    const hits = COPY.flatMap((s) => FORBIDDEN.filter((p) => p.test(s)).map((p) => `${s}  ⟵  ${String(p).slice(0, 40)}`));
    expect(hits).toEqual([]);
  });
  it('the scan is live: his own sentence is caught, and its denial is not', () => {
    expect(FORBIDDEN.some((p) => p.test('Paste a script and AI builds the scene-by-scene breakdown automatically.'))).toBe(true);
    expect(FORBIDDEN.some((p) => p.test('Upload a script and the AI detects every scene and character for you.'))).toBe(true);
    expect(FORBIDDEN.some((p) => p.test('Scenes come from the parser, and nothing in them is written by a model.'))).toBe(false);
  });
  it('the parser is named for the parser’s work: the script demos say so', () => {
    for (const id of ['ss-script', 'my-characters', 'cs-write']) {
      const d = DEMOS.find((x) => x.id === id);
      expect(d === undefined ? '' : [d.text, ...stepWords(d)].join(' '), id).toMatch(/\bparser\b/);
    }
  });
});

describe('the claims the check of the app found false do not come back', () => {
  it('none of the retired phrases is in what the page says works', () => {
    expect(CLAIMS.length).toBeGreaterThan(250);
    const hits = CLAIMS.flatMap((s) => RETIRED.filter((r) => r.test(s)).map((r) => `${s}  ⟵  ${String(r)}`));
    expect(hits).toEqual([]);
  });
  it('the retired scan is live: his own sentences are caught', () => {
    for (const his of ['The AI drafts the proposal for you.', 'Pieces that fit the palette, each scored for the scene: 94% match.']) {
      expect(RETIRED.some((r) => r.test(his)), his).toBe(true);
    }
  });
  it('the words carry no typed figure: a demo’s text, steps and place are sentences, not numbers', () => {
    const words = DEMOS.flatMap((d) => [d.title, d.text, d.where, ...stepWords(d)]);
    expect(words.length).toBeGreaterThan(200);
    for (const s of words) expect(s, s).not.toMatch(/\d/);
  });
});

describe('the modules and the demos', () => {
  it('are his: eleven modules and forty-four demos, as his file draws them', () => {
    /* His `G` has 11 modules and his `LIST` 44 demos (41 named, 3 from his Components helper); the banner counts the same lists. */
    expect(DEMO_GROUPS).toHaveLength(11);
    expect(DEMOS).toHaveLength(44);
    expect(DEMO_COUNTS.groups).toBe(DEMO_GROUPS.length);
    expect(DEMO_COUNTS.staged + DEMO_COUNTS.soon).toBe(DEMOS.length);
  });
  it('every demo is keyed by an id of its own and sits in one module that exists', () => {
    expect(new Set(DEMOS.map((d) => d.id)).size).toBe(DEMOS.length);
    const keys = new Set<string>(DEMO_GROUPS.map((g) => g.key));
    for (const d of DEMOS) {
      expect(keys.has(d.group), d.id).toBe(true);
      expect(d.id.startsWith(`${d.group}-`), d.id).toBe(true);
    }
    for (const g of DEMO_GROUPS) expect(demosOf(g.key).length, g.key).toBeGreaterThan(0);
  });
  it('a demo with a stage has steps, lights an item of its own module’s menu, and its stage exists', () => {
    const staged = DEMOS.filter(isStaged);
    expect(staged.length).toBeGreaterThan(30);
    for (const d of staged) {
      expect(d.steps.length, d.id).toBeGreaterThanOrEqual(3);
      for (const s of d.steps) { expect(s.title.trim(), d.id).not.toBe(''); expect(s.line.trim(), d.id).not.toBe(''); }
      const group = DEMO_GROUPS.find((g) => g.key === d.group);
      expect((group?.side ?? []) as readonly string[], d.id).toContain(d.side);
    }
    expect(Object.keys(STAGES).sort()).toEqual(staged.map((d) => d.id).sort());
  });
  it('none of his demos is Coming soon any more; one that ever is again has no steps and no stage, and says it is not built', () => {
    // His last three (Leads, Wish list, MOU) were built on 9 December 2026: the list is empty, said outright.
    const soon = DEMOS.filter((d) => d.status === 'soon');
    expect(soon.map((d) => d.id).sort()).toEqual([]);
    expect(DEMO_COUNTS.soon).toBe(0);
    for (const d of soon) {
      expect('steps' in d, d.id).toBe(false);
      expect(Object.keys(STAGES), d.id).not.toContain(d.id);
      expect(d.text, d.id).toMatch(/not built yet|is not built|does not/);
    }
  });
});

/* Every page under apps/web/app, as a pattern: a `[param]` segment matches any one segment. */
const APP_DIR = fileURLToPath(new URL('../app', import.meta.url));
const PAGES: readonly RegExp[] = readdirSync(APP_DIR, { recursive: true, encoding: 'utf8' })
  .filter((f) => /(^|[/\\])page\.tsx$/.test(f))
  .map((f) => {
    const route = `/${f.replace(/\\/g, '/').replace(/(^|\/)page\.tsx$/, '')}`.replace(/\/$/, '') || '/';
    const pattern = route.split('/').map((seg) => (/^\[.+\]$/.test(seg) ? '[^/]+' : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/');
    return new RegExp(`^${pattern === '' ? '/' : pattern}$`);
  });
const isPage = (href: string): boolean => {
  const path = href.split(/[?#]/)[0] ?? '';
  if (path.startsWith('/soon/')) return SOON[path.slice('/soon/'.length)] !== undefined;
  return PAGES.some((p) => p.test(path));
};

describe('every "Open" goes to a page of the app', () => {
  it('the walk found the app’s pages', () => {
    expect(PAGES.length).toBeGreaterThan(100);
    expect(isPage('/about/demo')).toBe(true);
    expect(isPage('/no-such-page')).toBe(false);
  });
  it('each demo’s Open, and each Coming soon demo’s nearest page, is a page under apps/web/app', () => {
    const links = DEMOS.flatMap((d) => (isStaged(d) ? [{ id: d.id, href: d.open.href }] : d.near === null ? [] : [{ id: d.id, href: d.near.href }]));
    expect(links.length).toBeGreaterThan(30);
    for (const l of links) expect(isPage(l.href), `${l.id} → ${l.href}`).toBe(true);
  });
});

describe('the menus open the page', () => {
  it('About us’s nav, his About menu and the old Coming soon address all go to /about/demo', () => {
    expect(ABOUT_NAV.find((x) => x.key === 'demo')?.href).toBe('/about/demo');
    expect(STUDIO_TOP['abt']?.items.find((i) => i.key === 'about-demo')?.href).toBe('/about/demo');
    expect(SOON['demo-studio']).toBeUndefined();
    expect(SOON_BUILT['demo-studio']).toBe('/about/demo');
  });
});

describe('his step ranges', () => {
  it('a single step and an open range run from that step on; a closed range ends; a list joins', () => {
    expect([0, 1, 2, 3].map((k) => inRange('2', k))).toEqual([false, false, true, true]);
    expect([0, 1, 2, 3].map((k) => inRange('2-', k))).toEqual([false, false, true, true]);
    expect([0, 1, 2, 3].map((k) => inRange('1-2', k))).toEqual([false, true, true, false]);
    expect([0, 1, 2, 3, 4].map((k) => inRange('0-0,3', k))).toEqual([true, false, false, true, true]);
  });
  it('a highlight is on its exact steps only', () => {
    expect([0, 1, 2, 3].map((k) => hitsStep('1,3', k))).toEqual([false, true, false, true]);
  });
});
