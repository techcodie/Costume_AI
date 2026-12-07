/**
 * THE ABOUT PAGES' WORDS (lib/about.ts), HELD TO WHAT THE APP DOES.
 *
 * The About pages are public and are the first thing a production reads, so
 * three rules are checked against the copy itself, before anything renders:
 *
 *   1. No sentence says a model builds the breakdown. The patterns are
 *      tests/no-model-claims.spec.ts's, copied (a Playwright spec cannot be
 *      imported here), including its refusal to match across a negation.
 *   2. No claim the 8 December check of the app found false comes back:
 *      speaker turns, scene boundaries found in a video, chapters, a look
 *      book, an accountant, a letterhead, his named presets, a cast member
 *      who approves or rejects.
 *   3. No quotation credited to somebody: the problems on Home and the
 *      changes on Innovations are statements, and the banner's figures are
 *      the app's own counts.
 */
import { describe, expect, it } from 'vitest';

import { DOT_ICONS, GLOBE_ICONS } from '../lib/about-globe';
import {
  BANNER_IDEAS, BELIEFS, CHANGES, CHANGES_LEAD, CHANGES_NOTE, CONTENT_TYPE_COUNT, DOT_CAPTIONS, DOT_GROWING, DOT_ORGANISED, DOT_TABS,
  FAQ, GAPS, GAPS_EYEBROW, GAPS_NOTE, HORIZONS, IDEA_MAP, IMPACT_EMPTY, IMPACT_MODES, INNOVATIONS, MOVES, OPEN_QUESTIONS,
  RESEARCH_OUTPUTS, ROLE_LOGIN_COUNT, SERVICES, STORY, type BannerVisual,
} from '../lib/about';
import { MERCH_PRODUCT_TYPES } from '../lib/merch-garments';

/* tests/no-model-claims.spec.ts, verbatim. */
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

function visualWords(v: BannerVisual): string[] {
  switch (v.kind) {
    case 'lines': return [...(v.query === undefined ? [] : [v.query]), ...v.rows.flatMap((r) => [r.text, r.tag])];
    case 'search': return [v.query, ...v.sources, ...v.results.flatMap((r) => [r.text, r.tag])];
    case 'board': return v.items.flatMap((i) => [i.label, i.pin ?? '']);
    case 'garment': return [...v.list, v.print ?? ''];
    case 'transcript': return [...v.steps, ...v.rows.map((r) => r.text), v.last, v.lastTag];
    case 'tree': return [v.root, ...v.kids];
    case 'swatches': return v.tiles.map((t) => t.tag);
    case 'cast': return v.people.flatMap((p) => [p.name, p.billing, p.line]);
    case 'stamp': return [v.look, ...v.chain.flatMap((a) => [a.role, a.done])];
  }
}

/** Every sentence the three About pages draw from lib/about.ts. */
const COPY: readonly string[] = [
  ...INNOVATIONS.flatMap((x) => [x.title, x.lead, ...x.bullets]),
  ...IDEA_MAP.flatMap((x) => [x.title, x.text]),
  ...STORY.flatMap((x) => [x.title, x.body]),
  ...BELIEFS.flatMap((x) => [x.title, x.body]),
  ...HORIZONS.flatMap((x) => [x.title, x.body, ...x.points]),
  ...SERVICES.flatMap((x) => [x.title, x.lead, ...x.points]),
  ...MOVES.flatMap((x) => [x.head, ...x.points]),
  ...OPEN_QUESTIONS.flatMap((x) => [x.question, x.body]),
  ...FAQ.flatMap((t) => [t.title, t.lead, ...t.questions.flatMap((q) => [q.q, q.a])]),
  ...DOT_TABS, ...DOT_CAPTIONS, ...[...DOT_ORGANISED, ...DOT_GROWING].flatMap((n) => [n.name, n.line]),
  GAPS_EYEBROW, GAPS_NOTE, ...GAPS.flatMap((g) => [g.text, g.forWhom]),
  CHANGES_LEAD, CHANGES_NOTE, ...CHANGES.flatMap((c) => [c.text, c.area]),
  ...BANNER_IDEAS.flatMap((b) => [b.text, b.stat.label, ...('words' in b.stat ? [b.stat.words] : []), ...b.chips, ...visualWords(b.visual)]),
  ...IMPACT_MODES.flatMap((m) => [m.label, m.title, ...m.rows]), IMPACT_EMPTY,
];

describe('the About copy claims no model builds the breakdown', () => {
  it('has something to check', () => {
    expect(COPY.length).toBeGreaterThan(300);
  });
  it('no sentence pairs a model word, a build verb and something the parser owns', () => {
    const hits = COPY.flatMap((s) => FORBIDDEN.filter((p) => p.test(s)).map((p) => `${s}  ⟵  ${String(p).slice(0, 40)}`));
    expect(hits).toEqual([]);
  });
  it('the scan is live: the sentence that shipped once is caught, and its denial is not', () => {
    expect(FORBIDDEN.some((p) => p.test('Paste a script and AI builds the scene-by-scene breakdown automatically.'))).toBe(true);
    expect(FORBIDDEN.some((p) => p.test('Scene boundaries come from the parser, and nothing is written by a model.'))).toBe(false);
  });
});

describe('the claims the check of the app found false do not come back', () => {
  const RETIRED: readonly RegExp[] = [
    /speaker/i, /scene boundar/i, /send straight to scene analysis/i, /\bchapter\b/i,
    /* A look book is what the cast panel replaces ("look books on WhatsApp"), not something the app has. */
    /look ?books?\b(?! on WhatsApp)/i, /accountant/i, /letterhead/i,
    /period military|royal court|earth tones/i, /approve,? (?:or )?reject/i, /approves or remarks/i, /structured research/i,
    /understands costume language/i, /cost shown first/i, /converts between sizing systems/i, /shoot day/i, /image boards?/i,
  ];
  it('none of the retired phrases is in the copy', () => {
    const hits = COPY.flatMap((s) => RETIRED.filter((r) => r.test(s)).map((r) => `${s}  ⟵  ${String(r)}`));
    expect(hits).toEqual([]);
  });
});

describe('nothing is a quotation credited to somebody', () => {
  it('the problems and the changes are statements, without quotation marks or a credit', () => {
    expect(GAPS.length).toBeGreaterThan(0);
    expect(CHANGES.length).toBeGreaterThan(0);
    for (const t of [...GAPS.map((g) => g.text), ...CHANGES.map((c) => c.text)]) {
      expect(t, t).not.toMatch(/[“”"]/);
      expect(t, t).not.toMatch(/—\s*[A-Z][a-z]+(?:\s[a-z]+)*,\s/);
    }
    /* Each card names whom the problem is for, or which part of the studio, never a person or a job title as a speaker. */
    for (const g of GAPS) expect(g.forWhom, g.id).toMatch(/^For /);
    for (const c of CHANGES) expect(INNOVATIONS.some((i) => i.title === c.area) || /^[A-Z]/.test(c.area), c.id).toBe(true);
  });
  it('his credited quotations are not in the copy', () => {
    const CREDITS = ['Director, feature film', 'Producer, OTT original', 'Costume designer, period drama', 'Actor, feature film',
      'Assistant director, TV drama', 'Costume supervisor, OTT series', 'Wardrobe head, web series', 'Master tailor, Mumbai', 'Stylist, ad films'];
    const hits = COPY.filter((s) => CREDITS.some((c) => s.includes(c)));
    expect(hits).toEqual([]);
  });
});

describe('the banner', () => {
  it('has one stage per idea, in the ideas’ own order, keyed by the idea', () => {
    expect(BANNER_IDEAS.map((b) => b.id)).toEqual(INNOVATIONS.map((i) => i.id));
  });
  it('every figure it counts up to is a count the app defines', () => {
    const APP_COUNTS = new Set([CONTENT_TYPE_COUNT, ROLE_LOGIN_COUNT, RESEARCH_OUTPUTS.length, MERCH_PRODUCT_TYPES.length]);
    const counts = BANNER_IDEAS.flatMap((b) => ('count' in b.stat ? [{ id: b.id, n: b.stat.count }] : []));
    expect(counts.length).toBeGreaterThan(0);
    for (const { id, n } of counts) {
      /* Content Studio's is its own list of parts, counted where it is defined: the ready rows of its own picture. */
      const own = id === 'cs' ? BANNER_IDEAS.find((b) => b.id === 'cs')?.visual : undefined;
      const ready = own?.kind === 'lines' ? own.rows.filter((r) => r.tag === 'ready').length : -1;
      expect(APP_COUNTS.has(n) || n === ready, `${id}: ${n}`).toBe(true);
    }
  });
  it('its sentences, figure labels and chips carry no typed number', () => {
    for (const b of BANNER_IDEAS) {
      for (const s of [b.text, b.stat.label, ...('words' in b.stat ? [b.stat.words] : []), ...b.chips]) expect(s, `${b.id}: ${s}`).not.toMatch(/\d/);
    }
    for (const m of IMPACT_MODES) for (const s of [m.title, ...m.rows]) expect(s).not.toMatch(/\d/);
    expect(IMPACT_EMPTY).not.toMatch(/\d/);
  });
  it('every “Open …” goes to a page of the app', () => {
    for (const b of BANNER_IDEAS) expect(b.href, b.id).toMatch(/^\/[a-z]/);
  });
});

describe('the icons model and the globe icons', () => {
  it('three tabs, three captions; seven nodes a view, each drawn with an icon that exists', () => {
    expect(DOT_TABS).toHaveLength(3);
    expect(DOT_CAPTIONS).toHaveLength(3);
    for (const nodes of [DOT_ORGANISED, DOT_GROWING]) {
      expect(nodes).toHaveLength(7);
      for (const n of nodes) expect(n.icon < DOT_ICONS.length && n.icon >= 0, n.name).toBe(true);
    }
    expect(GLOBE_ICONS.length).toBeGreaterThan(0);
  });
});
