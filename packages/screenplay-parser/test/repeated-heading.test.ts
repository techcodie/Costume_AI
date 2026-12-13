/**
 * ONE HEADING PRINTED TWICE IS ONE SCENE.
 *
 * A series script's export printed one scene heading alone at the foot of a
 * page and again at the top of the next, where the scene starts. Read
 * literally that was two scenes with the same number, the first one empty, and
 * a count one higher than the script's own. See the rule in src/scenes.ts.
 *
 * The neighbouring cases are pinned too, because the rule must not reach them:
 * a number that really is printed on two scenes stays two scenes (and is now
 * SAID — the warning was declared and never raised), and so does an empty
 * heading followed by a DIFFERENT heading with the same number.
 *
 * Names are the corpus's own vocabulary; nothing here comes from the script.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import { baseDocOptions } from './tools/render-pdf.js';

interface Planned {
  n: number;
  place: string;
  /** Printed alone at the foot of a page, then again at the top of the next. */
  footOfPage?: boolean;
  /** A heading with no body under it. */
  empty?: boolean;
}

const OFFICE = 'HARBOUR OFFICE';
const BRIDGE = 'RIVER BRIDGE';
const PLACES = [OFFICE, 'TRAM DEPOT', BRIDGE, "VESNA'S APARTMENT", 'CUSTOMS HOUSE'];

/*
 * Twenty scenes of two beats each, about eleven pages — the shape of a real
 * episode, and it has to be. Shorter, and two copies of one line at page edges
 * pass the running-header rule's 40% share (src/layout/cleanup.ts); denser,
 * and the density gate (at most 2.5 scenes a page, src/profile.ts) correctly
 * refuses the headings. Both are the fixture's problem, not the rules'.
 */
const SCENES = 20;
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
/** 1..20 with `n` printed twice. */
const twice = (n: number) => [...upTo(n), ...upTo(SCENES - 1).slice(n - 1)];
const strings = (numbers: number[]) => numbers.map(String);

const plan = (overrides: Record<number, Partial<Planned>>, numbers = upTo(SCENES)): Planned[] =>
  numbers.map((n, i) => ({ n, place: PLACES[i % PLACES.length] ?? OFFICE, ...overrides[i] }));

/** 9pt three-part heading labels over a 12pt body, as in small-scene-headings.test.ts. */
async function render(outPath: string, scenes: Planned[]): Promise<void> {
  const doc = new PDFDocument(baseDocOptions());
  const stream = createWriteStream(outPath);
  doc.pipe(stream);
  const LEFT = 72;
  const LINE = 14;
  const BOTTOM = 700;
  let y = 0;

  const newPage = (): void => {
    doc.addPage({ size: 'LETTER', margin: 0 });
    y = 90;
  };
  const body = (text: string): void => {
    if (y > BOTTOM) newPage();
    doc.font('Courier').fontSize(12).text(text, LEFT, y, { lineBreak: false });
    y += LINE;
  };
  const heading = (scene: Planned, at: number): void => {
    doc.font('Helvetica-Bold').fontSize(9).text(`Scene ${scene.n}`, LEFT, at, { lineBreak: false });
    doc.font('Helvetica').fontSize(9).text(`DAY ${scene.n}`, LEFT + 60, at, { lineBreak: false });
    doc.font('Helvetica').fontSize(9).text(scene.place, LEFT + 110, at, { lineBreak: false });
  };

  newPage();
  body('FADE IN:');
  scenes.forEach((scene, i) => {
    if (scene.footOfPage) {
      if (y > 640) newPage();
      heading(scene, 690);
      newPage();
    } else if (y > BOTTOM - 12 * LINE) {
      newPage();
    }
    y += LINE * 2;
    heading(scene, y);
    y += LINE * 2;
    if (scene.empty) return;
    for (let beat = 0; beat < 2; beat += 1) {
      body('Rain on the glass. A kettle starts to sing in the');
      body('next room, and nobody moves to take it off the');
      body('flame. The radio mutters the shipping forecast.');
      body('');
      body(i % 2 === 0 ? 'VESNA' : 'DRAGUTIN MILOSAVLJEVIC');
      body('Nobody sleeps tonight. Not you, not me, not');
      body('the man downstairs with the dog.');
      body('');
      body('The light goes out across the water, one window');
      body('at a time.');
    }
  });

  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

type Result = Awaited<ReturnType<typeof parseScreenplay>>;
const codes = (result: Result, code: string) => result.warnings.filter((w) => w.code === code);
const bodyLines = (text: string) => text.split('\n').filter((l) => l.trim() !== '').length;

describe('scene headings printed twice, or numbers printed twice', () => {
  let dir = '';
  const results = new Map<string, Result>();

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'repeated-heading-'));
    const cases: Record<string, Planned[]> = {
      // Scene 10's heading alone at the foot of a page, and again on the next.
      repeat: plan({ 9: { footOfPage: true } }),
      // Scene 10 really is printed twice, each with its own body.
      duplicate: plan({}, twice(10)),
      // An empty "Scene 10" followed by a DIFFERENT "Scene 10": not one heading.
      different: plan({ 9: { empty: true, place: OFFICE }, 10: { place: BRIDGE } }, twice(10)),
    };
    for (const [name, scenes] of Object.entries(cases)) {
      const pdf = path.join(dir, `${name}.pdf`);
      await render(pdf, scenes);
      results.set(name, await parseScreenplay(new Uint8Array(await readFile(pdf))));
    }
  });
  afterAll(async () => {
    if (dir !== '') await rm(dir, { recursive: true, force: true });
  });

  const get = (name: string): Result => {
    const result = results.get(name);
    if (result === undefined) throw new Error(`no result for ${name}`);
    return result;
  };

  it('reads a heading repeated across a page break as ONE scene, and says so', () => {
    const result = get('repeat');
    expect(result.scenes.map((s) => s.displayNumber)).toEqual(strings(upTo(SCENES)));
    const scene10 = result.scenes[9];
    if (scene10 === undefined) throw new Error('no tenth scene');
    expect(bodyLines(scene10.body)).toBeGreaterThan(0);
    expect(scene10.characters.length).toBe(1);

    const repeated = codes(result, 'repeated_heading');
    expect(repeated).toHaveLength(1);
    // The copy that was set aside is the one at the foot of the page before.
    expect(repeated[0]?.page).toBe(scene10.pageStart - 1);
    expect(codes(result, 'duplicate_scene_number')).toEqual([]);
  });

  it('does not hand the set-aside heading to the scene before it', () => {
    const result = get('repeat');
    expect(result.scenes).toHaveLength(SCENES);
    const [scene8, scene9] = [result.scenes[7], result.scenes[8]];
    if (scene8 === undefined || scene9 === undefined) throw new Error('missing scenes');
    // Printed with the same body text, so the same count of body lines: the
    // heading copy did not become stray action at the end of scene 9.
    expect(bodyLines(scene9.body)).toBe(bodyLines(scene8.body));
  });

  it('keeps a number printed on two real scenes as two scenes, and warns once', () => {
    const result = get('duplicate');
    expect(result.scenes.map((s) => s.displayNumber)).toEqual(strings(twice(10)));
    const duplicate = codes(result, 'duplicate_scene_number');
    expect(duplicate).toHaveLength(1);
    expect(duplicate[0]?.page).toBe(result.scenes[10]?.pageStart);
    expect(codes(result, 'repeated_heading')).toEqual([]);
  });

  it('keeps an empty heading followed by a DIFFERENT heading with the same number', () => {
    const result = get('different');
    expect(result.scenes.map((s) => s.displayNumber)).toEqual(strings(twice(10)));
    expect(result.scenes[9]?.location).toBe(OFFICE);
    expect(result.scenes[10]?.location).toBe(BRIDGE);
    expect(codes(result, 'repeated_heading')).toEqual([]);
    expect(codes(result, 'duplicate_scene_number')).toHaveLength(1);
  });

  it('raises neither warning on a script that has neither', async () => {
    const pdf = path.join(dir, 'clean.pdf');
    await render(pdf, plan({}));
    const result = await parseScreenplay(new Uint8Array(await readFile(pdf)));
    expect(result.scenes.map((s) => s.displayNumber)).toEqual(strings(upTo(SCENES)));
    expect(codes(result, 'repeated_heading')).toEqual([]);
    expect(codes(result, 'duplicate_scene_number')).toEqual([]);
  });
});
