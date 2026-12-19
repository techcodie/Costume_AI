/**
 * PROMO RECORDER, THE PARTS THAT NEED NO BROWSER: the subtitle clock and file,
 * the refusals (where a video may be written, which site may be filmed, a
 * frame too small to make the video it is for), and the sample book's PDF.
 */
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { bookPdf, pdfString, wrap } from '../../../scripts/promo/book';
import {
  baseUrlProblem, frameProblem, jpegSize, outputDirProblem, redact, videoBaseName,
} from '../../../scripts/promo/guards';
import { captionHtml, escapeHtml, titleCardHtml } from '../../../scripts/promo/overlay';
import { FORMATS } from '../../../scripts/promo/formats';
import { CueClock, srt, srtTime, type Cue } from '../../../scripts/promo/timeline';
import { stepsFor } from '../../../scripts/promo/tour';
import { TOURS } from '../../../scripts/promo/tours/index';

describe('SubRip times and files', () => {
  it('writes hours, minutes, seconds and milliseconds', () => {
    expect(srtTime(0)).toBe('00:00:00,000');
    expect(srtTime(3_723_004)).toBe('01:02:03,004');
    expect(srtTime(59_999)).toBe('00:00:59,999');
  });

  it('refuses a time no clock can produce', () => {
    expect(() => srtTime(-1)).toThrow('impossible');
    expect(() => srtTime(1.5)).toThrow('impossible');
  });

  it('numbers the cues and joins them with a blank line', () => {
    const cues: Cue[] = [
      { kind: 'card', text: 'Scene Studio', startMs: 0, endMs: 2600 },
      { kind: 'caption', text: 'Drop in a screenplay', startMs: 2600, endMs: 5100.4 },
    ];
    expect(srt(cues)).toBe('1\n00:00:00,000 --> 00:00:02,600\nScene Studio\n\n2\n00:00:02,600 --> 00:00:05,100\nDrop in a screenplay\n');
  });

  it.each([
    ['ends before it starts', { kind: 'caption', text: 'A', startMs: 500, endMs: 500 }],
    ['starts before the video', { kind: 'caption', text: 'A', startMs: -40, endMs: 500 }],
    ['has no text', { kind: 'caption', text: ' ', startMs: 0, endMs: 500 }],
  ] as const)('throws on a cue that %s', (_why, cue) => {
    expect(() => srt([cue])).toThrow('impossible cue 1');
  });

  it('throws on overlapping cues: the recorder shows one at a time', () => {
    expect(() => srt([
      { kind: 'caption', text: 'A', startMs: 0, endMs: 1000 },
      { kind: 'caption', text: 'B', startMs: 900, endMs: 2000 },
    ])).toThrow('impossible cue 2');
  });
});

describe('the cue clock', () => {
  function clock(): { tick: (ms: number) => void; cues: CueClock } {
    let now = 0;
    return { tick: (ms) => { now += ms; }, cues: new CueClock(() => now) };
  }

  it('closes the open caption when the next cue starts, so nothing overlaps', () => {
    const { tick, cues } = clock();
    cues.start('caption', 'First');
    tick(1500);
    cues.start('card', 'A card');
    tick(2000);
    cues.end();
    tick(100);
    cues.end();
    expect(cues.finish()).toEqual([
      { kind: 'caption', text: 'First', startMs: 0, endMs: 1500 },
      { kind: 'card', text: 'A card', startMs: 1500, endMs: 3500 },
    ]);
  });

  it('drops a cue that was up for less than a frame, and counts it', () => {
    const { tick, cues } = clock();
    cues.start('caption', 'Gone at once');
    tick(10);
    cues.start('caption', 'Stays');
    tick(2000);
    const out = cues.finish();
    expect(out.map((c) => c.text)).toEqual(['Stays']);
    expect(cues.dropped).toBe(1);
  });

  it('gives the subtitle file the same words the overlays draw, in order', () => {
    const tour = TOURS.find((t) => t.id === 'scene-studio');
    expect(tour).toBeDefined();
    const steps = stepsFor(tour?.steps ?? [], 'reel');
    const { tick, cues } = clock();
    const drawn: string[] = [];
    for (const s of steps) {
      if (s.kind === 'card') { cues.start('card', s.title); drawn.push(titleCardHtml(FORMATS.reel, s.title, s.subtitle)); tick(s.ms); cues.end(); }
      if (s.kind === 'caption') { cues.start('caption', s.text); drawn.push(captionHtml(FORMATS.reel, s.text)); tick(2000); }
    }
    const file = srt(cues.finish());
    const lines = file.split('\n\n').map((block) => block.split('\n')[2] ?? '');
    expect(lines.length).toBeGreaterThan(2);
    // Each subtitle line is drawn, escaped, by the overlay at the same position in the sequence.
    lines.forEach((line, i) => expect(drawn[i]).toContain(escapeHtml(line)));
  });
});

describe('reading a JPEG\'s size', () => {
  /** A JPEG's first bytes: SOI, an APP0 segment, then a frame header of the given kind. */
  function jpeg(sof: number, width: number, height: number): Uint8Array {
    const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
    const frame = [0xff, sof, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01];
    return Uint8Array.from([0xff, 0xd8, ...app0, ...frame, 0xff, 0xda]);
  }

  it('reads a baseline (SOF0) frame header', () => {
    expect(jpegSize(jpeg(0xc0, 1080, 1920))).toEqual({ width: 1080, height: 1920 });
  });

  it('reads a progressive (SOF2) frame header', () => {
    expect(jpegSize(jpeg(0xc2, 1920, 1080))).toEqual({ width: 1920, height: 1080 });
  });

  it('says null for a PNG, for a scan before any frame header, and for a truncated file', () => {
    expect(jpegSize(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBeNull();
    expect(jpegSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08]))).toBeNull();
    expect(jpegSize(jpeg(0xc0, 1080, 1920).slice(0, 26))).toBeNull();
  });

  it('refuses a first frame smaller than the video, and passes one that fits', () => {
    expect(frameProblem({ width: 360, height: 640 }, { width: 1080, height: 1920 })).toContain('pad them with grey');
    expect(frameProblem(null, { width: 1080, height: 1920 })).toContain('not a JPEG');
    expect(frameProblem({ width: 1080, height: 1920 }, { width: 1080, height: 1920 })).toBeNull();
  });
});

describe('where a video may be written', () => {
  const repo = resolve('/work/costume-ai');

  it.each([
    ['the repository itself', repo],
    ['a folder in it', `${repo}/videos`],
    ['a path that climbs out and back in', `${repo}/apps/../scripts/promo/out`],
    ['a folder merely named like a climb', `${repo}/..videos`],
  ])('refuses %s', (_why, out) => {
    expect(outputDirProblem(repo, out)).toContain('is inside the repository');
  });

  it.each([
    ['a folder beside it', resolve(`${repo}/../promo-videos`)],
    ['a sibling whose name starts the same', `${repo}-videos`],
    ['the home folder', '/Users/someone/costume-promo-videos'],
  ])('accepts %s', (_why, out) => {
    expect(outputDirProblem(repo, out)).toBeNull();
  });

  it('follows a symlink into the repository', () => {
    const real = (p: string): string => (p === '/tmp/looks-outside' ? `${repo}/inside` : p);
    expect(outputDirProblem(repo, '/tmp/looks-outside', real)).toContain('is inside the repository');
  });
});

describe('which site may be filmed', () => {
  it.each(['http://localhost:3000', 'http://127.0.0.1:3100', 'http://[::1]:3000'])('accepts %s', (url) => {
    expect(baseUrlProblem(url, false)).toBeNull();
  });

  it('refuses a remote site unless asked, and then only over https', () => {
    expect(baseUrlProblem('https://studio.example', false)).toContain('--allow-remote');
    expect(baseUrlProblem('http://studio.example', true)).toContain('must be https');
    expect(baseUrlProblem('https://studio.example', true)).toBeNull();
  });

  it.each([
    ['credentials in the URL', 'https://me:secret@studio.example', 'never in the URL'],
    ['a path', 'http://localhost:3000/scene', 'origin only'],
    ['another scheme', 'ftp://localhost', 'only http or https'],
    ['not a URL', 'localhost:3000', ''],
  ])('refuses %s', (_why, url, says) => {
    const problem = baseUrlProblem(url, true);
    expect(problem).not.toBeNull();
    expect(problem ?? '').toContain(says);
  });
});

describe('names and secrets', () => {
  it('names a video by tour, format and UTC time', () => {
    expect(videoBaseName('scene-studio', 'reel', new Date('2026-12-19T03:15:02.123Z'))).toBe('scene-studio-reel-20261219T031502Z');
    expect(() => videoBaseName('../x', 'reel', new Date())).toThrow('not file-name safe');
  });

  it('shows only the last four characters of a secret', () => {
    expect(redact('EAAG-very-secret-token-9f3a')).toBe('…9f3a');
    expect(redact('abc')).toBe('****');
    expect(redact('EAAG-very-secret-token-9f3a')).not.toContain('secret');
  });
});

describe('the sample book', () => {
  const pages = ['Page one (sample).', 'Page two: the farthingale, with a back\\slash.', 'Page three.'];
  const text = new TextDecoder().decode(bookPdf(pages));

  it('is a PDF with one page object per page', () => {
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('/Count 3');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  it('points every cross-reference entry at its own object', () => {
    const table = /xref\n0 (\d+)\n0000000000 65535 f \n((?:\d{10} 00000 n \n)+)/.exec(text);
    expect(table).not.toBeNull();
    const offsets = (table?.[2] ?? '').trim().split('\n').map((l) => Number(l.slice(0, 10)));
    expect(offsets.length).toBe(Number(table?.[1] ?? 0) - 1);
    expect(offsets.length).toBeGreaterThan(pages.length * 2);
    offsets.forEach((o, i) => expect(text.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    const startxref = Number(/startxref\n(\d+)\n/.exec(text)?.[1] ?? -1);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
  });

  it('escapes parentheses and backslashes in the text', () => {
    expect(pdfString('a (b) c\\d')).toBe('(a \\(b\\) c\\\\d)');
    expect(text).toContain('(Page one \\(sample\\).) Tj');
    expect(text).toContain('back\\\\slash');
  });

  it('gives each stream its true length', () => {
    // COUNT FIRST: one content stream per page. A header this regex stopped matching would loop zero times and pass.
    const streams = [...text.matchAll(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)];
    expect(streams).toHaveLength(pages.length);
    for (const m of streams) expect(Number(m[1])).toBe((m[2] ?? '').length);
  });

  it('refuses text it would have to drop, and a book with no pages', () => {
    expect(() => bookPdf(['Café notes'])).toThrow('printable ASCII');
    expect(() => bookPdf([])).toThrow('at least one page');
  });

  it('wraps lines at word boundaries, none wider than the page', () => {
    const lines = wrap('word '.repeat(60).trim(), 78);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(78);
    expect(lines.join(' ')).toBe('word '.repeat(60).trim());
  });
});
