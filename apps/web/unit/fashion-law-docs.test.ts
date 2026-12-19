import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { LAW_BOOKS } from '../../api/src/fashion-law/library-data';
import { blankDossier, blankLetter } from '../lib/fashion-law/contract';
import type { BookRead, ChapterRead, Dossier, LibraryIndex } from '../lib/fashion-law/contract';
import { DOSSIER_STEPS, FIT_CHOICES, LAW_DISCLAIMER } from '../lib/fashion-law/design-data';
import {
  answerDoc, bookDoc, chapterDoc, checks, dossierDoc, fitResult, formatDate, imageKeys, letterDoc, NAME_ONLY, readinessPercent,
  routes, rupee, savedDoc, sourceLookup, sumCost, sumHours,
} from '../lib/fashion-law/docs';
import type { DocBlock, LawDoc } from '../lib/fashion-law/docs';

const CODES = new Set(LAW_BOOKS.flatMap((b) => b.chapters.map((c) => c.code)));
const INDEX: LibraryIndex = {
  books: LAW_BOOKS.map((b) => ({ ...b, chapters: b.chapters.map(({ code, title, summary, keywords, source }) => ({ code, title, summary, keywords, source })) })),
};
const lookup = sourceLookup(INDEX);

const h2s = (doc: LawDoc): string[] => doc.blocks.flatMap((b) => (b.t === 'h2' ? [b.x] : []));
const texts = (doc: LawDoc, t: 'p' | 'li' | 'note'): string[] => doc.blocks.flatMap((b) => (b.t === t ? [b.x] : []));
const kv = (doc: LawDoc, k: string): string | undefined => {
  const b = doc.blocks.find((x): x is Extract<DocBlock, { t: 'kv' }> => x.t === 'kv' && x.k === k);
  return b?.v;
};

function filled(over: Partial<Dossier> = {}): Dossier {
  const d = blankDossier('m-1');
  return {
    ...d,
    matter: { ...d.matter, name: 'Festive 2027 marigold kurta', date: '2026-11-02', event: 'Buyer preview', notes: 'Check novelty',
      files: [{ n: 'concept.pdf', type: 'application/pdf', size: 1200, sha: null, w: null, h: null }] },
    title: 'Marigold block-print kurta', applicant: 'Studio Asha', creators: 'Asha and Ravi', cls: '02',
    started: '2026-09-01', completed: '2026-10-15', disclosed: '2026-11-20', venue: 'Instagram', volume: '500', logo: true,
    views: [
      { sha: 'sha-front', w: 3, h: 2, label: 'Front', cap: 'full length' },
      { sha: 'sha-back', w: 3, h: 2, label: 'Back', cap: '' },
      { sha: 'sha-detail', w: 3, h: 2, label: 'Detail', cap: 'border' },
      { sha: 'sha-flat', w: 3, h: 2, label: 'Technical flat', cap: '' },
    ],
    story: 'From the marigold garlands of a temple town.', novel: 'A four-colour marigold block print with an asymmetric border.',
    wearer: 'Festive wear for women',
    hours: { Research: '4', Sketching: '6.5', Patternmaking: '3', Sampling: '', 'Print or embroidery': '10', Finishing: 'x' },
    mats: [{ m: 'Cotton mul', s: 'Jaipur mill', q: '3 m', c: '₹1,200' }, { m: '', s: '', q: '', c: '50' }, { m: 'Dye', s: 'Local', q: '1 kg', c: '300.5' }],
    tools: 'Hand block printing', team: 'Ravi cut the blocks',
    log: [{ d: '2026-09-01', t: 'First sketch saved' }, { d: '2026-10-15', t: 'Sample approved' }, { d: '', t: '' }],
    ...over,
  };
}

describe('formatDate', () => {
  const tz = process.env.TZ;
  afterEach(() => { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; });

  it('is sir\'s en-IN day, short month and year', () => {
    expect(formatDate('2026-12-16')).toBe('16 Dec 2026');
    expect(formatDate('')).toBe('');
  });
  it('prints the stored day whatever the machine\'s timezone', () => {
    for (const zone of ['America/Los_Angeles', 'Asia/Kolkata', 'Pacific/Kiritimati', 'UTC']) {
      process.env.TZ = zone;
      expect(formatDate('2026-12-16'), zone).toBe('16 Dec 2026');
      expect(formatDate('2027-01-01'), zone).toBe('1 Jan 2027');
    }
  });
  it('prints anything that is not a real day as it was typed, never a neighbouring day', () => {
    expect(formatDate('2026-02-30')).toBe('2026-02-30');
    expect(formatDate('not a date')).toBe('not a date');
    expect(formatDate('2026-1-5')).toBe('2026-1-5');
  });
});

describe('sums and money', () => {
  it('adds the hours typed, a word counting as nothing', () => {
    expect(sumHours(filled())).toBe(23.5);
  });
  it('adds the costs with the rupee sign and commas taken off', () => {
    expect(sumCost(filled())).toBe(1550.5);
    expect(rupee(sumCost(filled()))).toBe('₹1,551');
    expect(rupee(1234567)).toBe('₹12,34,567');
  });
});

describe('checks and readiness', () => {
  it('keeps sir\'s ten checks in his order, each with its own id', () => {
    const c = checks(filled());
    expect(c.map((x) => x.id)).toEqual(['matter', 'basics', 'article', 'views', 'images', 'novelty', 'disclosure', 'hours', 'materials', 'evidence']);
    expect(c.map((x) => x.label)).toEqual([
      'Matter named and dated', 'Design title and applicant named', 'Article and class chosen', 'Front and back views added',
      'At least four images', 'Statement of novelty written', 'First disclosure date recorded or marked not shown',
      'Creation hours entered', 'Materials listed', 'Dated evidence logged',
    ]);
  });
  it('sends each "Fix" to the step that fixes it, by the step\'s name', () => {
    const step = Object.fromEntries(checks(filled()).map((x) => [x.id, DOSSIER_STEPS[x.step]]));
    expect(step).toEqual({
      matter: 'Your matter', basics: 'Basics', article: 'Basics', views: 'Images', images: 'Images', novelty: 'Concept',
      disclosure: 'Basics', hours: 'Creation record', materials: 'Creation record', evidence: 'Creation record',
    });
  });
  it('a filled dossier is all done and 100% ready', () => {
    expect(checks(filled()).every((x) => x.done)).toBe(true);
    expect(readinessPercent(filled())).toBe(100);
  });
  it('a blank dossier has only the article (defaulted) and the disclosure check done: 20%', () => {
    const blank = blankDossier('m-2');
    expect(checks(blank).filter((x) => x.done).map((x) => x.id)).toEqual(['article', 'disclosure']);
    expect(readinessPercent(blank)).toBe(20);
  });
  it('counts what is missing, by id', () => {
    const d = filled({ views: filled().views.filter((v) => v.label !== 'Back'), log: [{ d: '2026-09-01', t: 'Sketch' }, { d: '', t: 'undated' }] });
    expect(checks(d).filter((x) => !x.done).map((x) => x.id)).toEqual(['views', 'images', 'evidence']);
    expect(readinessPercent(d)).toBe(70);
  });
});

describe('routes', () => {
  it('a disclosed, 500-piece, logo, two-creator design gets sir\'s levels and warnings', () => {
    const r = routes(filled());
    expect(r.map((x) => [x.id, x.name, x.level, x.tone])).toEqual([
      ['design', 'Registered design', 'Best fit', 'warn'],
      ['copyright', 'Copyright', 'Automatic', 'warn'],
      ['trademark', 'Trade mark', 'Best fit', 'go'],
      ['ownership', 'Ownership paperwork', 'Do this now', 'warn'],
      ['abroad', 'Protecting abroad', 'Plan', 'go'],
    ]);
    expect(r[0]?.text).toBe('You first showed this on 20 Nov 2026 (Instagram). A publication before filing can block registration under DA-4. Stop further disclosure and speak to a design attorney this week about whether you can still file.');
  });
  it('an unshown 20-piece design by one person without a logo', () => {
    const r = routes(filled({ disclosed: '', volume: '20', logo: false, creators: 'Asha', team: '' }));
    expect(r.map((x) => [x.id, x.level, x.tone])).toEqual([
      ['design', 'Optional', 'go'], ['copyright', 'Automatic', 'go'], ['trademark', 'Optional', 'go'], ['ownership', 'Check', 'go'], ['abroad', 'Plan', 'go'],
    ]);
    expect(r[0]?.text).toBe('Not shown yet, so novelty is intact. File before launch, and before any show, post or buyer preview (FD-1). Class 02.');
  });
  it('no volume stated reads as a registered design being the best fit, as sir has it', () => {
    expect(routes(filled({ volume: '' }))[0]?.level).toBe('Best fit');
  });
  it('a team named, or "&" between creators, means paperwork now', () => {
    expect(routes(filled({ creators: 'Asha', team: 'Ravi' }))[3]?.level).toBe('Do this now');
    expect(routes(filled({ creators: 'Asha & Ravi', team: '' }))[3]?.level).toBe('Do this now');
  });
  it('cites only chapters the library holds', () => {
    for (const r of routes(filled())) for (const c of r.chapters) expect(CODES.has(c), c).toBe(true);
  });
});

describe('fitResult', () => {
  it('every combination of FIT_CHOICES answers, citing only chapters the library holds', () => {
    let combos = 0;
    for (const [t] of FIT_CHOICES.t) for (const [v] of FIT_CHOICES.v) for (const [s] of FIT_CHOICES.s) {
      combos += 1;
      const rows = fitResult({ t, v, s });
      expect(rows.length, `${t}/${v}/${s}`).toBeGreaterThanOrEqual(2);
      expect(new Set(rows.map((r) => r.name)).size, `${t}/${v}/${s} names unique`).toBe(rows.length);
      for (const r of rows) for (const c of r.chapters) expect(CODES.has(c), `${t}/${v}/${s} cites ${c}`).toBe(true);
    }
    expect(combos).toBe(6 * 3 * 2);
  });
  it('a big print already shown: best fit, always on, careful', () => {
    expect(fitResult({ t: 'print', v: 'big', s: 'yes' }).map((r) => [r.level, r.name])).toEqual([
      ['Best fit', 'Registered design'], ['Always on', 'Copyright'], ['Careful', 'Novelty already at risk'],
    ]);
  });
  it('a one-off cut not yet shown adds the one-off row; a logo never warns about novelty', () => {
    expect(fitResult({ t: 'cut', v: 'one', s: 'no' }).map((r) => r.name)).toEqual(['Registered design', 'Copyright', 'One-off pieces']);
    expect(fitResult({ t: 'logo', v: 'big', s: 'yes' }).map((r) => r.name)).toEqual(['Trade mark', 'Copyright']);
  });
});

describe('dossierDoc', () => {
  it('has sir\'s sections, in his order', () => {
    expect(h2s(dossierDoc(filled()))).toEqual([
      'Matter', 'Design details', 'Design images', 'Concept', 'Statement of novelty', 'Creation record', 'Dated evidence log',
      'Recommended protection route', 'Filing readiness', 'Declaration',
    ]);
  });
  it('carries each picture by its key, with its size and caption, never its bytes', () => {
    const doc = dossierDoc(filled());
    const imgs = doc.blocks.find((b): b is Extract<DocBlock, { t: 'imgs' }> => b.t === 'imgs');
    expect(imgs?.list).toEqual([
      { key: 'sha-front', w: 3, h: 2, c: 'Front: full length' }, { key: 'sha-back', w: 3, h: 2, c: 'Back' },
      { key: 'sha-detail', w: 3, h: 2, c: 'Detail: border' }, { key: 'sha-flat', w: 3, h: 2, c: 'Technical flat' },
    ]);
    expect(imageKeys(doc)).toEqual(['sha-front', 'sha-back', 'sha-detail', 'sha-flat']);
  });
  it('fills the rows with sir\'s words, and "-" for what is blank', () => {
    const doc = dossierDoc(filled({ applicant: '' }));
    expect(doc.title).toBe('Design filing dossier');
    expect(doc.sub).toBe('Marigold block-print kurta');
    expect(kv(doc, 'Subject')).toBe('Festive 2027 marigold kurta');
    // A file kept by its name alone says so; it is not attached the way a picture is (docs.ts NAME_ONLY).
    expect(kv(doc, 'Attached files')).toBe('concept.pdf (listed by name only, not uploaded)');
    // Every file says what it is, a picture uploaded or a name only: the marker is on all of them or it misleads.
    const mixed = dossierDoc(filled({ matter: { ...filled().matter, files: [
      { n: 'swatch.jpg', type: 'image/jpeg', size: 9, sha: 'a'.repeat(64), w: 320, h: 240 },
      { n: 'brief.pdf', type: 'application/pdf', size: 9, sha: null, w: null, h: null },
      { n: 'unreadable.heic', type: 'image/heic', size: 9, sha: null, w: null, h: null },
    ] } }));
    expect(kv(mixed, 'Attached files')).toBe(
      'swatch.jpg, brief.pdf (listed by name only, not uploaded), unreadable.heic (listed by name only, not uploaded)');
    // The API tells a model the same, in the same words.
    const api = readFileSync(join(__dirname, '../../api/src/routes/fashion-law.ts'), 'utf8');
    expect(/export const NAME_ONLY = '([^']+)';/.exec(api)?.[1]).toBe(NAME_ONLY);
    expect(kv(doc, 'Applicant')).toBe('-');
    expect(kv(doc, 'Planned volume')).toBe('500 pieces');
    expect(kv(doc, 'First public disclosure')).toBe('20 Nov 2026 (Instagram)');
    expect(kv(doc, 'Intended use')).toBe('Festive wear for women');
    expect(texts(doc, 'li')).toContain('Missing: Design title and applicant named');
    expect(texts(doc, 'note')).toEqual([LAW_DISCLAIMER]);
  });
  it('writes the hours and materials tables with their totals', () => {
    const tables = dossierDoc(filled()).blocks.filter((b): b is Extract<DocBlock, { t: 'tbl' }> => b.t === 'tbl');
    expect(tables.map((t) => t.head)).toEqual([['Phase', 'Hours'], ['Material', 'Supplier', 'Quantity', 'Cost'], ['Date', 'What happened']]);
    expect(tables[0]?.rows).toEqual([['Research', '4'], ['Sketching', '6.5'], ['Patternmaking', '3'], ['Sampling', '0'], ['Print or embroidery', '10'], ['Finishing', 'x'], ['Total', '23.5']]);
    expect(tables[1]?.rows).toEqual([['Cotton mul', 'Jaipur mill', '3 m', '₹1,200'], ['Dye', 'Local', '1 kg', '300.5'], ['Total material cost', '', '', '₹1,551']]);
    expect(tables[2]?.rows).toEqual([['1 Sept 2026', 'First sketch saved'], ['15 Oct 2026', 'Sample approved']]);
  });
  it('a blank dossier says so, and has no evidence log', () => {
    const doc = dossierDoc(blankDossier('m-3'));
    expect(doc.sub).toBe('Untitled design');
    expect(h2s(doc)).not.toContain('Dated evidence log');
    expect(texts(doc, 'p')).toContain('No images added yet.');
    expect(kv(doc, 'First public disclosure')).toBe('Not yet shown');
    expect(kv(doc, 'Planned volume')).toBe('Not stated');
  });
});

describe('letterDoc', () => {
  it('a blank letter is all sir\'s [placeholders], ten days to reply', () => {
    const doc = letterDoc({ ...blankLetter(), right: 'un' }, '2026-12-16');
    const p = texts(doc, 'p');
    expect(doc.sub).toBe('Draft');
    expect(p[0]).toBe('16 Dec 2026');
    expect(p).toContain('To: [Name of the other party]');
    expect(p).toContain('From: [Your name or company]');
    expect(h2s(doc)).toEqual(['Subject: Notice of infringement of [product name]']);
    expect(p).toContain('We write on behalf of [your name or company] about the product at [link or description of the copied product].');
    expect(p).toContain('Our client owns the original design, first created on [date] and first sold or shown on [date], and has used the design on genuine goods since [date].');
    expect(p).toContain('We require that, within 10 days of this notice, you:');
    expect(p.at(-1)).toBe('[Name and signature]');
    expect(texts(doc, 'li')).toHaveLength(4);
  });
  it('a registered design without its number asks for the number', () => {
    expect(texts(letterDoc({ ...blankLetter(), right: 'rd' }, '2026-12-16'), 'p'))
      .toContain('Our client owns registered design no. [number], and has used the design on genuine goods since [date].');
  });
  it('a filled letter reads as written', () => {
    const doc = letterDoc({ me: 'Studio Asha', them: 'Copy Co', product: 'Marigold kurta', url: 'https://shop.example/x', right: 'tm', regno: '1234567',
      created: '2026-09-01', first: '2026-10-01', days: '7' }, '2026-12-16');
    const p = texts(doc, 'p');
    expect(doc.sub).toBe('Marigold kurta');
    expect(p).toContain('Our client owns registered trade mark no. 1234567, and has used the design on genuine goods since 1 Oct 2026.');
    expect(p).toContain('We require that, within 7 days of this notice, you:');
    expect(p.at(-1)).toBe('Studio Asha');
  });
});

describe('answers', () => {
  const library = {
    question: 'How do I protect a new print?', matter: 'Festive 2027', askedOn: '2026-12-16', writtenBy: 'library' as const, modelLabel: null,
    answer: 'Here is what the library says on this.\n- **Registration:** File before you show it. [FD-1]\n\n• Second point\nNext step: tag the chapters.',
    chapters: ['FD-1', 'XX-9', 'CA-13'],
  };
  it('answerDoc: the question, when, who wrote it, the answer\'s lines, and the sources the library holds', () => {
    const doc = answerDoc(library, lookup);
    expect(doc.title).toBe('Fashion law answer');
    expect(doc.sub).toBe(library.question);
    expect(kv(doc, 'Question')).toBe(library.question);
    expect(kv(doc, 'Matter')).toBe('Festive 2027');
    expect(kv(doc, 'Asked on')).toBe('16 Dec 2026');
    expect(kv(doc, 'Answered by')).toBe('The library text');
    expect(h2s(doc)).toEqual(['Answer', 'Sources used']);
    expect(texts(doc, 'p')).toEqual(['Here is what the library says on this.', 'Next step: tag the chapters.']);
    const fd1 = LAW_BOOKS.flatMap((b) => b.chapters.map((c) => ({ c, b }))).find((x) => x.c.code === 'FD-1');
    expect(texts(doc, 'li')).toEqual(['Registration: File before you show it. [FD-1]', 'Second point',
      `FD-1  ${fd1?.c.title ?? 'missing'} (${fd1?.b.name ?? 'missing'})`, expect.stringMatching(/^CA-13 {2}/)]);
  });
  it('a model\'s answer names the model', () => {
    expect(kv(answerDoc({ ...library, writtenBy: 'model', modelLabel: 'model-x (test label)' }, lookup), 'Answered by'))
      .toBe('model-x (test label), from the sources used');
  });
  it('savedDoc numbers the answers and lists each one\'s sources', () => {
    const doc = savedDoc([library, { ...library, question: 'Second?', matter: '', writtenBy: 'model', modelLabel: 'm1' }], lookup);
    expect(doc.sub).toBe('2 answers');
    expect(h2s(doc)).toEqual(['1. How do I protect a new print?', '2. Second?']);
    expect(texts(doc, 'p').filter((x) => x.startsWith('Sources: '))).toEqual(['Sources: FD-1, CA-13', 'Sources: FD-1, CA-13']);
    expect(doc.blocks.filter((b) => b.t === 'kv' && b.k === 'Answered by').map((b) => (b.t === 'kv' ? b.v : ''))).toEqual(['The library text', 'm1, from the sources used']);
  });
});

describe('chapters and books', () => {
  const first = LAW_BOOKS[0];
  if (first === undefined) throw new Error('The library has no books.');
  const book = { id: first.id, name: first.name, kind: first.kind, cat: first.cat, scope: first.scope };

  it('chapterDoc: the book, the source, the text, the key points', () => {
    const ch = first.chapters.find((c) => c.points.length > 0 && c.source !== '');
    if (ch === undefined) throw new Error('No chapter with points and a source.');
    const read: ChapterRead = { chapter: ch, book, index: 0, count: first.chapters.length, prev: null, next: null, related: [] };
    const doc = chapterDoc(read);
    expect(doc.title).toBe(ch.title);
    expect(doc.sub).toBe(`${ch.code}  |  ${first.name}`);
    expect(kv(doc, 'Book')).toBe(`${first.name} (${first.kind})`);
    expect(kv(doc, 'Source')).toBe(ch.source);
    expect(texts(doc, 'p')).toEqual([ch.summary, ...ch.body]);
    expect(texts(doc, 'li')).toEqual([...ch.points]);
    expect(h2s(doc)).toEqual(['Key points']);
  });
  it('bookDoc: blurb, contents, then every chapter under its code', () => {
    const read: BookRead = { book: { id: first.id, cat: first.cat, kind: first.kind, name: first.name, scope: first.scope, blurb: first.blurb, chapters: first.chapters } };
    const doc = bookDoc(read);
    expect(doc.sub).toBe(`${first.chapters.length} chapters  |  ${first.kind}  |  ${first.scope}`);
    expect(texts(doc, 'p')[0]).toBe(first.blurb);
    const heads = h2s(doc).filter((x) => x !== 'Key points');
    expect(heads).toEqual(['Contents', ...first.chapters.map((c) => `${c.code}  ${c.title}`)]);
    expect(doc.blocks.filter((b) => b.t === 'kv')).toHaveLength(0);
  });
});
