/**
 * FILE A DESIGN'S EDITS (lib/fashion-law/dossier-edit.ts): every row is found by its row id, never by where it sits
 * or what it says, and no row id reaches what is stored.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { blankDossier, LAW_TEXT_MAX, REVIEW_NOTE_MAX, type Dossier } from '../lib/fashion-law/contract';
import { DOSSIER_VIEW_LABELS } from '../lib/fashion-law/design-data';
import {
  changeLogLine, changeMaterial, changeView, DOSSIER_LIMITS, editable, nextViewLabel, rowIdMinter, stored, withFile,
  withLogLine, withMaterial, withoutFile, withoutLogLine, withoutMaterial, withoutView, withView,
} from '../lib/fashion-law/dossier-edit';

const MATTER = '3b8f5d0e-1c2a-4f6e-9a7b-2d4c6e8f0a1b';
const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

describe('a dossier made editable', () => {
  it('gives every row its own row id, and stored() gives back exactly what was loaded', () => {
    const mint = rowIdMinter();
    const d: Dossier = {
      ...blankDossier(MATTER),
      matter: { ...blankDossier(MATTER).matter, name: 'Festive kurta', files: [{ n: 'notes.pdf', type: 'application/pdf', size: 12, sha: null, w: null, h: null }] },
      views: [{ sha: SHA_A, w: 900, h: 600, label: 'Front', cap: '' }, { sha: SHA_A, w: 900, h: 600, label: 'Back', cap: 'same picture' }],
      mats: [{ m: 'Cotton', s: 'Mill', q: '2 m', c: '400' }, { m: 'Cotton', s: 'Mill', q: '2 m', c: '400' }],
      log: [{ d: '2026-12-01', t: 'Sketch saved' }],
    };
    const e = editable(d, mint);
    const rids = [...e.matter.files, ...e.views, ...e.mats, ...e.log].map((r) => r.rid);
    expect(rids).toHaveLength(6);
    // Two identical pictures and two identical materials are still two rows.
    expect(new Set(rids).size).toBe(6);
    expect(stored(e)).toEqual(d);
    expect(JSON.stringify(stored(e))).not.toContain('rid');
  });
});

describe('pictures', () => {
  it('are labelled from his list in the order they are added, then Reference', () => {
    expect(DOSSIER_VIEW_LABELS[0]).toBe('Front');
    expect(nextViewLabel(0)).toBe('Front');
    expect(nextViewLabel(1)).toBe('Back');
    expect(nextViewLabel(DOSSIER_VIEW_LABELS.length - 1)).toBe('Reference');
    expect(nextViewLabel(11)).toBe('Reference');

    const mint = rowIdMinter();
    let e = editable(blankDossier(MATTER), mint);
    e = withView(e, { sha: SHA_A, w: 10, h: 10 }, mint);
    e = withView(e, { sha: SHA_A, w: 10, h: 10 }, mint);
    expect(e.views.map((v) => v.label)).toEqual(['Front', 'Back']);
    const [front, back] = e.views;
    if (front === undefined || back === undefined) throw new Error('two views were added');
    expect(front.rid).not.toBe(back.rid);

    // The same sha twice: changing or removing one leaves the other alone.
    e = changeView(e, back.rid, { cap: 'hem detail' });
    expect(e.views.map((v) => v.cap)).toEqual(['', 'hem detail']);
    e = withoutView(e, front.rid);
    expect(e.views).toHaveLength(1);
    expect(e.views[0]?.rid).toBe(back.rid);
    expect(e.views[0]?.label).toBe('Back');
  });

  it('stop at twelve, the most the API keeps', () => {
    const mint = rowIdMinter();
    let e = editable(blankDossier(MATTER), mint);
    for (let i = 0; i < 14; i += 1) e = withView(e, { sha: i % 2 === 0 ? SHA_A : SHA_B, w: 10, h: 10 }, mint);
    expect(e.views).toHaveLength(DOSSIER_LIMITS.views);
    expect(DOSSIER_LIMITS.views).toBe(12);
  });
});

describe('materials and the evidence log', () => {
  it('change and remove the row named, wherever it sits, and the last one removed leaves a blank row', () => {
    const mint = rowIdMinter();
    let e = editable(blankDossier(MATTER), mint);
    e = withMaterial(e, mint);
    e = withMaterial(e, mint);
    const [a, b, c] = e.mats;
    if (a === undefined || b === undefined || c === undefined) throw new Error('three rows');
    e = changeMaterial(e, c.rid, { m: 'Silk' });
    e = changeMaterial(e, a.rid, { m: 'Silk' });
    e = withoutMaterial(e, a.rid, mint);
    expect(e.mats.map((x) => x.rid)).toEqual([b.rid, c.rid]);
    expect(e.mats.map((x) => x.m)).toEqual(['', 'Silk']);
    e = withoutMaterial(e, b.rid, mint);
    e = withoutMaterial(e, c.rid, mint);
    expect(e.mats).toHaveLength(1);
    expect(e.mats[0]?.m).toBe('');
    expect([a.rid, b.rid, c.rid]).not.toContain(e.mats[0]?.rid);

    e = withLogLine(e, mint);
    const [l1, l2] = e.log;
    if (l1 === undefined || l2 === undefined) throw new Error('two lines');
    e = changeLogLine(e, l2.rid, { d: '2026-12-02', t: 'Sample approved' });
    e = withoutLogLine(e, l1.rid, mint);
    expect(stored(e).log).toEqual([{ d: '2026-12-02', t: 'Sample approved' }]);
    e = withoutLogLine(e, l2.rid, mint);
    expect(stored(e).log).toEqual([{ d: '', t: '' }]);
  });

  it('stop at the API’s limits rather than draw a row it would not keep', () => {
    const mint = rowIdMinter();
    let e = editable(blankDossier(MATTER), mint);
    for (let i = 0; i < DOSSIER_LIMITS.mats + 5; i += 1) e = withMaterial(e, mint);
    for (let i = 0; i < DOSSIER_LIMITS.log + 5; i += 1) e = withLogLine(e, mint);
    for (let i = 0; i < DOSSIER_LIMITS.files + 5; i += 1) e = withFile(e, { n: `f${i}`, type: '', size: 1, sha: null, w: null, h: null }, mint);
    expect(e.mats).toHaveLength(DOSSIER_LIMITS.mats);
    expect(e.log).toHaveLength(DOSSIER_LIMITS.log);
    expect(e.matter.files).toHaveLength(DOSSIER_LIMITS.files);
    const second = e.matter.files[1];
    if (second === undefined) throw new Error('files were added');
    e = withoutFile(e, second.rid);
    expect(e.matter.files.map((f) => f.n).slice(0, 3)).toEqual(['f0', 'f2', 'f3']);
  });

  it('are the limits the API itself keeps (two lists that drift lose rows without a word)', () => {
    const src = readFileSync(join(__dirname, '../../api/src/fashion-law/drafts.ts'), 'utf8');
    const api = (name: string): number => Number(new RegExp(`export const ${name} = (\\d+);`).exec(src)?.[1] ?? Number.NaN);
    expect({ views: api('MAX_VIEWS'), files: api('MAX_FILES'), mats: api('MAX_MATS'), log: api('MAX_LOG') }).toEqual(DOSSIER_LIMITS);
  });

  it('a file’s name and type are kept as the API keeps them: cut to its limits, so the chip never shows more than is stored', () => {
    const mint = rowIdMinter();
    const long = `${'é'.repeat(LAW_TEXT_MAX.file.name)}.pdf`;
    const e = withFile(editable(blankDossier(MATTER), mint), { n: long, type: 'x'.repeat(150), size: 1, sha: null, w: null, h: null }, mint);
    expect(Array.from(e.matter.files[0]?.n ?? '')).toHaveLength(LAW_TEXT_MAX.file.name);
    expect(e.matter.files[0]?.type).toHaveLength(LAW_TEXT_MAX.file.type);
  });
});

describe('the most characters a field takes', () => {
  const src = readFileSync(join(__dirname, '../../api/src/fashion-law/drafts.ts'), 'utf8');
  /** Every limit's path in an object of limits, e.g. dossier.title → 200. */
  const leaves = (o: unknown, at = ''): [string, unknown][] => (typeof o === 'object' && o !== null
    ? Object.entries(o).flatMap(([k, v]) => leaves(v, at === '' ? k : `${at}.${k}`))
    : [[at, o]]);

  it('is the API’s own, limit for limit (a field that takes more says “Saved” and loses its tail on the next read)', () => {
    const block = /export const TEXT_MAX = (\{[\s\S]*?\n\}) as const;/.exec(src)?.[1];
    if (block === undefined) throw new Error('apps/api/src/fashion-law/drafts.ts no longer names its limits in TEXT_MAX');
    const api: unknown = JSON.parse(block.replace(/([A-Za-z_]\w*)\s*:/g, '"$1":').replace(/,(\s*[}\]])/g, '$1'));
    expect(api).toEqual(LAW_TEXT_MAX);
  });

  it('is what the API cuts by: every cut names a TEXT_MAX limit, and every limit is a cut', () => {
    // Each `words(value, limit)` in drafts.ts but its own definition.
    const calls = [...src.matchAll(/\bwords\(([^()]*)\)/g)].map((m) => m[1] ?? '').filter((args) => !args.includes(': unknown'));
    expect(calls.length, 'the API cuts words somewhere').toBeGreaterThan(20);
    const named = calls.map((args) => /,\s*TEXT_MAX\.([\w.]+)\s*$/.exec(args)?.[1] ?? `a bare limit: words(${args})`);
    const limits = new Map(leaves(LAW_TEXT_MAX));
    for (const path of named) expect(limits.get(path), path).toEqual(expect.any(Number));
    expect(new Set(named)).toEqual(new Set(limits.keys()));
  });
});

describe('a review’s note', () => {
  it('stops at the most the API takes (a longer note is refused whole when sent)', () => {
    const route = readFileSync(join(__dirname, '../../api/src/routes/fashion-law.ts'), 'utf8');
    const limit = /note\.length > (\d+)\) return reply\.code\(400\)/.exec(route)?.[1];
    if (limit === undefined) throw new Error('apps/api/src/routes/fashion-law.ts no longer refuses a long review note as this test reads it');
    expect(Number(limit)).toBe(REVIEW_NOTE_MAX);
  });
});
