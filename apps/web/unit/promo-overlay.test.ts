/**
 * PROMO OVERLAYS AND FORMATS: the words drawn over the video, and the two shapes
 * of video they are drawn on.
 *
 * An overlay is HTML built from a caption somebody typed into a tour file, so
 * it is escaped; its colours are the app's tokens and nothing else; and the two
 * formats' geometry is the arithmetic the recorder's resolution check relies on.
 */
import { describe, expect, it } from 'vitest';

import { BRAND, COLOR } from '../lib/tokens';
import { FORMATS, LIMITS, REEL_PLAN_LIMIT_MS, formatProblems, type VideoFormat } from '../../../scripts/promo/formats';
import {
  OVERLAY_COLORS, captionHtml, endCardHtml, escapeHtml, highlightHtml, titleCardHtml,
} from '../../../scripts/promo/overlay';

const reel = FORMATS.reel;
const wide = FORMATS.landscape;

const count = (haystack: string, needle: string): number => haystack.split(needle).length - 1;

describe('escaping', () => {
  it('turns markup and both quotes into text', () => {
    expect(escapeHtml(`<script>alert("x")</script> & it's`)).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; it&#39;s');
  });

  it.each([
    ['caption', (t: string) => captionHtml(reel, t)],
    ['title card', (t: string) => titleCardHtml(reel, t, 'a line')],
    ['highlight label', (t: string) => highlightHtml(reel, { x: 10, y: 20, width: 100, height: 40 }, t)],
    ['end card', (t: string) => endCardHtml(reel, t, 'a line', 'costume.example')],
  ])('a %s carries a hostile string as text, exactly once', (_what, render) => {
    const hostile = '<img src=x onerror="alert(1)"> "quoted"';
    const html = render(hostile);
    expect(html).not.toContain('<img');
    expect(html).not.toContain('onerror="');
    expect(count(html, escapeHtml(hostile))).toBe(1);
  });
});

describe('colours', () => {
  const tokenHexes = new Set<string>([...Object.values(COLOR), ...Object.values(BRAND)].filter((v) => /^#[0-9a-f]{6}$/i.test(v)).map((v) => v.toLowerCase()));

  it('come from the tokens file', () => {
    expect(tokenHexes.size).toBeGreaterThan(0);
    for (const [name, hex] of Object.entries(OVERLAY_COLORS)) expect(tokenHexes.has(hex.toLowerCase()), `${name} ${hex} is not a token`).toBe(true);
  });

  it('are the only colours any overlay writes', () => {
    const html = [
      titleCardHtml(wide, 'Scene Studio', 'From a screenplay to a breakdown'),
      captionHtml(wide, 'Every scene'),
      highlightHtml(wide, { x: 1, y: 2, width: 3, height: 4 }, 'Here'),
      endCardHtml(wide, 'Costume AI', 'For film and TV', 'costume.example'),
    ].join('');
    const hexes = html.match(/#[0-9a-f]{3,8}\b/gi) ?? [];
    expect(hexes.length).toBeGreaterThan(0);
    for (const h of hexes) expect(tokenHexes.has(h.toLowerCase()), `${h} is not a token`).toBe(true);
    // A colour written any other way would dodge the check above.
    expect(html).not.toMatch(/\b(?:rgba?|hsla?|hwb|lab|lch|oklch)\(/i);
  });
});

describe('where the words sit', () => {
  it('keeps a reel caption above the bottom fifth, where the platform draws its own controls', () => {
    const html = captionHtml(reel, 'Every scene');
    expect(html).toContain(`bottom:${Math.round(reel.safe.bottom * 1000) / 10}%`);
    expect(reel.safe.bottom).toBeGreaterThanOrEqual(0.2);
  });

  it('draws the highlight round the box it was given', () => {
    const html = highlightHtml(reel, { x: 40, y: 100, width: 200, height: 50 });
    expect(html).toContain('left:34px;top:94px;width:212px;height:62px');
    expect(html).not.toContain('class="cai-ring__label"');
  });

  it('leaves out an empty subtitle and an absent site rather than drawing an empty box', () => {
    expect(titleCardHtml(reel, 'Scene Studio')).not.toContain('class="cai-card__sub"');
    expect(endCardHtml(reel, 'Costume AI', 'For film and TV')).not.toContain('class="cai-end__site"');
  });

  it('animates only opacity and transform', () => {
    const html = [titleCardHtml(reel, 'A'), captionHtml(reel, 'B'), highlightHtml(reel, { x: 0, y: 0, width: 1, height: 1 }, 'C'), endCardHtml(reel, 'D', 'E')].join('');
    const frames = html.match(/@keyframes[^{]+\{(?:[^{}]*\{[^}]*\})+\}/g) ?? [];
    expect(frames.length).toBeGreaterThan(0);
    for (const f of frames) {
      for (const [, prop] of f.matchAll(/[{;]([a-z-]+):/g)) expect(['opacity', 'transform']).toContain(prop);
    }
    expect(html).toContain('prefers-reduced-motion: reduce');
  });
});

describe('the two formats', () => {
  it.each([['reel', reel], ['landscape', wide]] as const)('%s: viewport x scale is the video size, with even sides', (_id, f) => {
    expect(formatProblems(f)).toEqual([]);
    expect(f.viewport.width * f.deviceScaleFactor).toBe(f.video.width);
  });

  it('are 1080 x 1920 and 1920 x 1080', () => {
    expect(reel.video).toEqual({ width: 1080, height: 1920 });
    expect(wide.video).toEqual({ width: 1920, height: 1080 });
  });

  it('films the reel in the app\'s phone layout, under its 700 px breakpoint', () => {
    expect(reel.viewport.width).toBeLessThan(700);
    expect(wide.viewport.width).toBeGreaterThan(700);
  });

  it('reports a format whose arithmetic is wrong', () => {
    const broken: VideoFormat = { ...reel, deviceScaleFactor: 2 };
    expect(formatProblems(broken).join('\n')).toContain('viewport x scale is 720x1280');
  });

  it('plans a reel with room under the three-minute Short', () => {
    expect(REEL_PLAN_LIMIT_MS).toBeLessThan(LIMITS.youtubeShort.maxSeconds * 1000);
  });

  it('keeps every platform limit with the page it came from', () => {
    for (const [name, l] of Object.entries(LIMITS)) {
      expect(l.source, name).toMatch(/^https:\/\//);
      expect(l.minSeconds, name).toBeLessThan(l.maxSeconds);
    }
    expect(LIMITS.instagramReel.containers).not.toContain('webm');
  });
});
