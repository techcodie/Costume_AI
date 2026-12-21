/**
 * THE BREAKDOWN SENT FOR APPROVAL, AS A PDF FILE (lib/approval-pdf.ts, lib/approval-pdf-render.ts, lib/pdf-text.ts,
 * lib/pdf-fonts.ts) — without a browser or a database.
 *
 * What is pinned, and why each is the claim worth checking:
 *   - the file is named for the production, the version and the day, and a Devanagari title survives in the
 *     UTF-8 name while the ASCII name never carries a mangled one;
 *   - on a spec script every number we counted carries `(our count)` — the Scene cell, the Pages cell, "continues
 *     from scene" and the list of changes — and on a numbered script none does: everywhere or nowhere;
 *   - nothing the parser read is credited to a model, and every brief and garment list carries the model mark;
 *   - the page's caveats and the PDF's are one set of sentences (the HTML is rendered and compared);
 *   - no character is lost when text is broken into lines, vowel signs stay with their letters, and each script
 *     gets its own typeface, read from the font's own character map;
 *   - the rendered file: every page says "Page x of y" with the true total, every page of the table repeats its
 *     header, every scene's row is on some page, a row taller than a page continues under its own name, Hindi
 *     prints with no unprintable characters, and a character no font holds is counted and said on the cover.
 */
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';

import { approvalPdfFileName, approvalPdfModel, contentDisposition, modelText, type ApprovalPdfModel } from '../lib/approval-pdf';
import { renderApprovalPdf } from '../lib/approval-pdf-render';
import { cmapCoverage, PDF_FONT_FAMILIES, scriptFamilyOf } from '../lib/pdf-fonts';
import { clusters, fontRuns, lineText, wrapSpans, type FontChooser } from '../lib/pdf-text';
import { breakdownCaveats } from '../lib/breakdown-sheet-words';
import { BreakdownCaveats } from '../components/breakdown/BreakdownSheet';
import { MODEL_BRIEF, MODEL_GARMENTS } from '../lib/model-marks';
import type { DocumentProvenance, FrozenBreakdown, FrozenScene, OneVersion } from '../lib/breakdown-approval';

const FONTS = path.join(__dirname, '..', 'assets', 'fonts', 'noto');

/* The guard tests/no-model-claims.spec.ts and unit/breakdown-approval.test.ts apply, applied to the PDF's words. */
const MODEL = String.raw`(?:\bAI\b|\bA\.I\.|artificial intelligence|\ban? model\b|\bthe model\b|\bGPT\b|\bLLM\b)`;
const BUILDS = String.raw`(?:builds?|generates?|creates?|writes?|produces?|detects?|extracts?|breaks? down|figures? out|works? out)`;
const OWNED = String.raw`(?:breakdown|scene[- ]by[- ]scene|scenes?|scene boundaries|scene numbers|page ranges|speaking cast|cast list|characters?)`;
const NEGATION = String.raw`(?:nothing|never|neither|\bnot\b|\bno\b|\bnone\b|n't)`;
const gap = (n: number): string => String.raw`(?:(?!${NEGATION})[^.]){0,${n}}`;
const FORBIDDEN = [
  new RegExp(`${MODEL}${gap(80)}${BUILDS}${gap(80)}${OWNED}`, 'i'),
  new RegExp(`${OWNED}${gap(80)}(?:generated|built|created|written|produced)${gap(40)}by${gap(40)}${MODEL}`, 'i'),
];

/* ── a version, built as the API freezes one (corpus vocabulary and invented names only) ── */
const NAMES = ['VESNA', 'DRAGUTIN MILOSAVLJEVIC', 'ALEXEI', 'मीना', 'MASTER FEBUP OF THE OLD CITY TAILORING HOUSE', 'রানা', 'లక్ష్మి'];
function scene(i: number, opts: { numbered: boolean; garments: number; brief: string | null }): FrozenScene {
  const name = NAMES[i % NAMES.length] ?? 'VESNA';
  const first = i % 3 === 0;
  return {
    key: `p:fp-${i}`,
    identifier: opts.numbered ? `${i + 1}${i % 9 === 8 ? 'A' : ''}` : String(i + 1),
    identifierFrom: opts.numbered ? 'printed' : 'position',
    slug: `INT. WAR ROOM - NIGHT`,
    intExt: i % 4 === 0 ? 'EXT.' : 'INT.',
    location: i % 5 === 0 ? 'मीना का घर, सिलाई का कमरा — THE LONG HYPHENATED-LOCATION/WORKSHOP-AND-STORE' : 'WAR ROOM',
    timeOfDayRaw: i % 2 === 0 ? 'NIGHT' : null,
    timeOfDay: 'night',
    timeOfDayInherited: i % 6 === 0,
    printedPageStart: opts.numbered ? String(i + 1) : null,
    pageStart: i + 1,
    pageFrom: opts.numbered ? 'printed' : 'physical',
    eighths: 3 + (i % 13),
    eighthsSource: 'measured',
    omitted: false,
    storyDay: i % 7 === 6 ? null : { index: 1 + Math.floor(i / 10), provenance: i % 3 === 0 ? 'observed' : 'assumed', openTransitions: i % 11 === 0 ? 1 : 0, settledTransitions: 0 },
    cast: [{ name, speaking: true }, { name: 'VESNA', speaking: true }],
    costumes: [{
      key: `c-${name}-${Math.floor(i / 3)}`, character: name, ordinal: 1 + Math.floor(i / 21), ofTotal: 6,
      firstSceneIdentifier: String(i - (i % 3) + 1), firstSceneFrom: opts.numbered ? 'printed' : 'position', isFirstScene: first,
      sceneCount: 3, question: i % 8 === 0 ? { fromDay: 1, toDay: 2, boundary: 'exposed', saw: 'a night' } : null,
      garments: Array.from({ length: opts.garments }, (_, g) => ({
        item: `garment ${g} — wool overcoat with a long description of its lining`,
        specified: g % 2 === 0 ? [{ kind: 'colour', word: 'navy' }] : [],
        chosen: g % 3 === 0 ? [{ kind: 'colour', word: 'oxblood' }] : [],
        states: g === 1 ? ['bloodied'] : [],
        contingent: false,
      })),
      note: null, described: true,
    }],
    brief: opts.brief,
    analysed: opts.brief !== null || i % 4 !== 3,
    elements: i % 4 === 0 ? [{ category: 'props', items: [{ text: 'brass lamp', propagated: false, seq: i * 10 + 1 }] }] : [],
  };
}

function version(n: number, opts: { numbered: boolean; garments?: number; brief?: string | null; title?: string; giant?: boolean }): { one: OneVersion; doc: FrozenBreakdown } {
  const scenes = Array.from({ length: n }, (_, i) => scene(i, { numbered: opts.numbered, garments: opts.garments ?? 3, brief: opts.brief === undefined ? 'Rain; hems wet.' : opts.brief }));
  if (opts.giant === true && scenes[2] !== undefined) {
    // One row taller than a whole page: four hundred garments on one costume.
    const c = scenes[2].costumes[0];
    if (c !== undefined) scenes[2] = { ...scenes[2], costumes: [{ ...c, isFirstScene: true, garments: Array.from({ length: 400 }, (_, g) => ({ item: `piece ${g}`, specified: [], chosen: [], states: [], contingent: false })) }] };
  }
  const doc: FrozenBreakdown = {
    schema: 1, studioName: 'Lantern Costume Studio', sample: false, projectTitle: opts.title ?? 'The Long Monsoon Wedding', scriptFilename: 'feature.pdf',
    parserVersion: '0.6.2', builtAt: '2026-12-20T10:00:00.000Z', headingsTimed: { printed: 60, resolved: 50, scenes: n }, storyDayCount: 4,
    scenesNotAnalysed: 2, unresolvableSpanKeys: 0, allEighthsMeasured: true,
    elementCategories: [{ key: 'props', label: 'Props', scenes: 3, elements: 3 }], scenes,
  };
  const provenance: DocumentProvenance = {
    scenes: n, numbersPrinted: opts.numbered ? n : 0, pagesPrinted: opts.numbered ? n : 0, scenesWithCast: n, addedByHand: 0, mergedByHand: 0,
    storyDays: { observed: Math.min(10, n), assumed: Math.max(0, n - 10), chosen: 0, none: 0 }, taggedElements: 3, taggedScenes: 3, chosenAttributes: 2, states: 1,
    costumes: 4, costumesDescribed: 4, briefs: n, analysed: n,
  };
  const one: OneVersion = {
    summary: {
      id: 'a1', projectId: 'p1', projectTitle: doc.projectTitle, version: 2, scriptId: 's1', scriptDeleted: false, scriptFilename: 'feature.pdf',
      sceneCount: n, sentAt: '2026-12-20T09:30:00.000Z', sentBy: { name: 'Vesna' }, message: 'The coat is darker now.', to: [],
      links: [{ id: 'l1', name: 'Dragutin Milosavljevic', expiresAt: '2027-01-03T09:30:00.000Z', firstOpenedAt: null, revokedAt: null }],
      decisions: [{ id: 'd1', kind: 'changes', by: { userId: null, name: 'Dragutin Milosavljevic' }, viaLink: true, asRole: 'director', comment: 'Darker coat.', at: '2026-12-19T09:00:00.000Z' }],
      state: 'changes', newer: null,
    },
    document: doc, provenance,
    changesSincePrevious: { added: [{ key: 'p:fp-1', identifier: '2', identifierFrom: opts.numbered ? 'printed' : 'position' }], removed: [], changed: [{ key: 'p:fp-3', identifier: '4', identifierFrom: opts.numbered ? 'printed' : 'position', parts: ['brief'] }], unchanged: n - 2 },
    previous: { id: 'a0', version: 1 }, viewer: 'link', link: { name: 'Dragutin Milosavljevic', expiresAt: '2027-01-03T09:30:00.000Z' }, canDecide: true, decideRefusal: null,
  };
  return { one, doc };
}

const NOW = '2026-12-20T12:00:00.000Z';
const cellText = (model: ApprovalPdfModel, column: string): string[] => {
  const i = model.table.columns.findIndex((c) => c.key === column);
  expect(i, `no ${column} column`).toBeGreaterThanOrEqual(0);
  return model.table.rows.map((r) => (r.cells[i] ?? []).map((par) => par.spans.map((s) => s.text).join('')).join('\n'));
};

describe('the file name', () => {
  it('names the production, the version and the day it was sent', () => {
    expect(approvalPdfFileName('The Long Monsoon Wedding', 2, '2026-12-20T09:30:00.000Z'))
      .toEqual({ full: 'The Long Monsoon Wedding - Costume breakdown v2 - 2026-12-20.pdf', ascii: 'The Long Monsoon Wedding - Costume breakdown v2 - 2026-12-20.pdf' });
  });
  it('keeps a Devanagari title in the UTF-8 name and leaves it out of the ASCII one rather than mangling it', () => {
    const name = approvalPdfFileName('सिलाई का कमरा', 1, '2026-12-20T09:30:00.000Z');
    expect(name.full).toBe('सिलाई का कमरा - Costume breakdown v1 - 2026-12-20.pdf');
    expect(name.ascii).toBe('Costume breakdown v1 - 2026-12-20.pdf');
    const header = contentDisposition(name);
    expect(header).toMatch(/^attachment; filename="Costume breakdown v1 - 2026-12-20\.pdf"; filename\*=UTF-8''/);
    expect(decodeURIComponent(header.split("UTF-8''")[1] ?? '')).toBe(name.full);
  });
  it('drops what a file system refuses, and shortens a very long title at a whole letter', () => {
    expect(approvalPdfFileName('A/B: "C"?*<D>|', 3, '2026-01-02T00:00:00.000Z').full).toBe('A B C D - Costume breakdown v3 - 2026-01-02.pdf');
    const long = approvalPdfFileName('क्षत्रिय '.repeat(30), 1, '2026-01-02T00:00:00.000Z').full;
    expect(long.endsWith('… - Costume breakdown v1 - 2026-01-02.pdf')).toBe(true);
    // Cut at a grapheme cluster, never between a consonant and its vowel sign.
    const kept = long.split('…')[0] ?? '';
    expect(clusters(kept).join('')).toBe(kept);
    expect(/[ा-्]$/u.test(kept) || /[क-ह]$/u.test(kept) || /\s$/u.test(kept)).toBe(true);
  });
});

describe('the words on the pages', () => {
  it('on a spec script, marks every number we counted — every scene, every page, every "continues from", every change', () => {
    const { one, doc } = version(30, { numbered: false });
    const model = approvalPdfModel(one, doc, NOW);
    const scenes = cellText(model, 'scene');
    expect(scenes).toHaveLength(30);
    expect(scenes.every((s) => s.includes('(our count)'))).toBe(true);
    expect(cellText(model, 'pages').every((s) => s.includes('(our count)'))).toBe(true);
    const continues = cellText(model, 'costume').flatMap((s) => s.split('\n')).filter((l) => l.startsWith('continues from scene'));
    expect(continues.length).toBeGreaterThan(0);
    expect(continues.every((l) => l.endsWith('(our count)'))).toBe(true);
    const changes = model.sections.find((s) => s.key === 'changes')?.paragraphs.filter((p) => p.bullet === true).map((p) => p.spans.map((s) => s.text).join('')) ?? [];
    expect(changes).toHaveLength(2);
    expect(changes.every((l) => l.includes('(our count)'))).toBe(true);
    expect(model.table.rows.every((r) => r.label.endsWith('(our count)'))).toBe(true);
  });

  it('on a numbered script, marks none of them, and the legend does not explain a mark nobody will meet', () => {
    const { one, doc } = version(30, { numbered: true });
    const model = approvalPdfModel(one, doc, NOW);
    for (const column of ['scene', 'pages', 'costume']) expect(cellText(model, column).join('\n')).not.toContain('(our count)');
    expect(model.table.rows.some((r) => r.label.includes('(our count)'))).toBe(false);
    const sections = model.sections.filter((s) => s.key === 'changes' || s.key === 'legend').flatMap((s) => s.paragraphs).map((p) => p.spans.map((x) => x.text).join(''));
    expect(sections.join('\n')).not.toContain('(our count)');
  });

  it('credits nothing the parser read to a model, and marks every brief and garment list a model wrote', () => {
    const { one, doc } = version(30, { numbered: false });
    const model = approvalPdfModel(one, doc, NOW);
    const text = modelText(model);
    for (const pattern of FORBIDDEN) expect(text).not.toMatch(pattern);
    const costume = cellText(model, 'costume').join('\n');
    expect(costume.split(`${MODEL_BRIEF}:`).length - 1).toBe(doc.scenes.filter((s) => s.brief !== null).length);
    const lists = doc.scenes.flatMap((s) => s.costumes).filter((c) => c.isFirstScene && c.described).length;
    expect(costume.split(`(${MODEL_GARMENTS})`).length - 1).toBe(lists);
  });

  it('prints the decision as recorded, and the moment this copy was made', () => {
    const { one, doc } = version(5, { numbered: false });
    const model = approvalPdfModel(one, doc, NOW);
    expect(model.cover.decision.headline).toBe('Changes requested');
    const words = model.cover.decision.paragraphs.map((p) => p.spans.map((s) => s.text).join('')).join('\n');
    expect(words).toContain('Changes requested by Dragutin Milosavljevic (director, through the link sent to them) on 2026-12-19 09:00 UTC: “Darker coat.”');
    expect(words).toContain('as it stood when it was downloaded, 2026-12-20 12:00 UTC');
    expect(model.running.right).toBe('Costume breakdown · version 2 · Changes requested');
  });

  it('says the same caveats the page says: the HTML is the shared sentences, word for word', () => {
    const { doc } = version(8, { numbered: false });
    const html = renderToStaticMarkup(createElement(BreakdownCaveats, { data: doc }));
    const items = [...html.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((m) => (m[1] ?? '').replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'"));
    expect(items).toEqual(breakdownCaveats(doc).map((c) => `${c.strong}${c.rest}`));
    // The PDF names its own layout: one column for tagged elements, not one per category.
    const pdf = breakdownCaveats(doc, 'one column').find((c) => c.key === 'elements');
    expect(pdf?.rest).toContain('The Elements (tagged) column lists, under Props,');
  });
});

describe('text into lines', () => {
  const families = PDF_FONT_FAMILIES.map((f) => ({ key: f.key, covers: (() => { const set = cmapCoverage(new Uint8Array(readFileSync(path.join(FONTS, f.regular)))); return (cp: number) => set.has(cp); })() }));
  const chooser: FontChooser = { families, scriptFamilyOf: (cp) => scriptFamilyOf(cp) };
  const measure = (text: string): number => clusters(text).length * 5;

  it('reads each font’s own character map', () => {
    const body = families[0];
    expect(body?.covers('A'.codePointAt(0) ?? 0)).toBe(true);
    expect(body?.covers('क'.codePointAt(0) ?? 0)).toBe(true);
    expect(body?.covers('₹'.codePointAt(0) ?? 0)).toBe(true);
    expect(body?.covers('ć'.codePointAt(0) ?? 0)).toBe(true);
    expect(body?.covers('க'.codePointAt(0) ?? 0)).toBe(false);
    expect(families.find((f) => f.key === 'tamil')?.covers('க'.codePointAt(0) ?? 0)).toBe(true);
  });

  it('gives each script its own typeface, keeps punctuation in the run it sits in, and never splits a vowel sign from its letter', () => {
    const { runs, missing } = fontRuns('সুস্মিতা, রীনা (V.O.) मीना శ్రీ', chooser);
    expect(missing).toEqual([]);
    expect(runs.map((r) => r.family)).toEqual(['bengali', 'body', 'telugu']);
    expect(runs.map((r) => r.text).join('')).toBe('সুস্মিতা, রীনা (V.O.) मीना శ్రీ');
    for (const r of runs) for (const c of clusters(r.text)) expect(c.normalize('NFC')).toBe(c);
  });

  it('counts what no font holds instead of hiding it', () => {
    expect(fontRuns('VESNA بشير', chooser).missing).toHaveLength(4);
  });

  it('loses no character, breaks after a hyphen before cutting a word, and cuts only a string wider than the column', () => {
    const text = 'INT. MEENA’S HOUSE - SEWING-ROOM/CUTTING-ROOM - DAY मीना का घर, सिलाई का कमरा AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    const { lines } = wrapSpans([{ text, style: 0 }], 60, chooser, measure, (a, b) => a === b);
    expect(lines.length).toBeGreaterThan(3);
    for (const l of lines) expect(l.width).toBeLessThanOrEqual(60);
    expect(lines.map(lineText).join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
    // Broken after the slash, never inside SEWING or ROOM.
    expect(lines.map(lineText)).toContain('SEWING-ROOM/');
    // Each line ends on a whole cluster.
    for (const l of lines) expect(clusters(lineText(l)).join('')).toBe(lineText(l));
  });
});

describe('the rendered file', () => {
  it('117 scenes: numbered pages with the true total, the header on every table page, every scene on paper, and Hindi printable', async () => {
    const { one, doc } = version(117, { numbered: false, giant: true });
    const model = approvalPdfModel(one, doc, NOW);
    const started = performance.now();
    const r = await renderApprovalPdf(model, { fontDir: FONTS, now: new Date(NOW) });
    const ms = performance.now() - started;
    console.log(`rendered 117 scenes: ${r.pages} pages, ${r.bytes.length} bytes, ${ms.toFixed(0)} ms, ${r.splitRows} row(s) split, ${r.unshaped} run(s) unshaped`);
    expect(r.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(r.pages).toBeGreaterThan(5);
    expect(r.pageText).toHaveLength(r.pages);
    r.pageText.forEach((lines, i) => { expect(lines, `page ${i + 1}`).toContain(`Page ${i + 1} of ${r.pages}`); });
    const tablePages = r.pageText.filter((lines) => lines.includes('SCENE'));
    const firstTable = r.pageText.findIndex((lines) => lines.includes('SCENE'));
    expect(tablePages).toHaveLength(r.pages - firstTable);
    // Every scene's own label is on paper (rows are found by their label in the Scene cell, which carries the mark).
    const all = r.pageText.flat();
    for (const s of doc.scenes) expect(all, `scene ${s.key}`).toContain(s.identifier);
    expect(r.unprintable).toEqual([]);
    // The giant row ran onto the next page, under its own name.
    expect(r.splitRows).toBe(1);
    // The Scene column is narrow, so both wrap: read them as running text.
    const running = all.join(' ');
    expect(running).toContain('continued from the page before');
    expect(running).toContain('Scene 3 (our count) continued from the page before');
  }, 60_000);

  it('says on the cover how many characters no font holds', async () => {
    const { one, doc } = version(3, { numbered: true, title: 'VESNA بشير' });
    const r = await renderApprovalPdf(approvalPdfModel(one, doc, NOW), { fontDir: FONTS, now: new Date(NOW) });
    expect(r.unprintable).toEqual(['ب', 'ش', 'ي', 'ر']);
    expect((r.pageText[0] ?? []).join(' ')).toContain('4 different characters are in a script no font in this file holds');
  }, 30_000);

  it('shapes the Telugu and Gurmukhi conjunct for Sri with its marks placed (the fontkit null-anchor patch)', async () => {
    // Unpatched, fontkit throws on a GPOS anchor the font leaves NULL; the renderer then draws the run
    // with mark positioning switched off and counts it. Patched, nothing falls back.
    const { one, doc } = version(3, { numbered: true, title: 'శ్రీ లక్ష్మి · ਸ੍ਰੀ' });
    const r = await renderApprovalPdf(approvalPdfModel(one, doc, NOW), { fontDir: FONTS, now: new Date(NOW) });
    expect(r.unprintable).toEqual([]);
    expect(r.unshaped).toBe(0);
  }, 30_000);
});
