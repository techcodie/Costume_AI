/**
 * SIR'S VIDEO ANALYSIS — WHAT IS COUNTED (lib/video-analysis.ts), AND WHAT THE PAGE SAYS (lib/video-analysis-content.ts).
 *
 * The counts are fixed rules over the person's own text, so each is asserted to the number: words said (never a
 * time or a label), lines, the length from the transcript's times or the video's own, pace only where a length is
 * known, the speakers the labels name, and the garment words. Then the caption import, the YouTube id, the body the
 * page sends, and the page's sentences, read with tests/no-model-claims.spec.ts's patterns.
 */
import { describe, expect, it } from 'vitest';

import {
  latestAnalysis,
  EMPTY_CURATION, GARMENT_WORDS, TOP_WORDS, VA_FORMATS, VA_TABS, bodyOf, countTiles, dayOf, draftDiffers, draftOf, filterLines, fmtTime,
  framesIn, garmentLine, garmentTag, importCaptions, lineAt, looksOf, moodCsv, moodFolders, mostTalkative, nameOf, parseTime,
  parseTranscript, plotRows, sceneAt, sceneLabel, sceneRanges, sceneSpeakers, sceneTitleAt, scriptText, speakerFacts, speakerLabels,
  timecode, transcriptStats, vaTabOf, wishPlace, writtenBy, youTubeIdOf,
  type SavedAnalysis, type SavedAnalysisItem, type VaCuration, type VaFrame, type VaScene,
} from '../lib/video-analysis';
import { VA_ALL_COPY, VA_COPY, VA_EXAMPLE, VA_STAGES } from '../lib/video-analysis-content';

/* tests/no-model-claims.spec.ts, verbatim, as unit/about-copy.test.ts copies it. */
const MODEL = String.raw`(?:\bAI\b|\bA\.I\.|artificial intelligence|\ban? model\b|\bthe model\b|\bGPT\b|\bLLM\b)`;
const BUILDS = String.raw`(?:builds?|generates?|creates?|writes?|produces?|detects?|extracts?|breaks? down|figures? out|works? out)`;
const OWNED = String.raw`(?:breakdown|scene[- ]by[- ]scene|scenes?|scene boundaries|scene numbers|page ranges|speaking cast|cast list|characters?)`;
const NEGATION = String.raw`(?:nothing|never|neither|\bnot\b|\bno\b|\bnone\b|n't)`;
const gap = (n: number): string => String.raw`(?:(?!${NEGATION})[^.]){0,${n}}`;
const FORBIDDEN: RegExp[] = [
  new RegExp(`${MODEL}${gap(80)}${BUILDS}${gap(80)}${OWNED}`, 'i'),
  new RegExp(`${OWNED}${gap(80)}(?:generated|built|created|written|produced)${gap(40)}by${gap(40)}${MODEL}`, 'i'),
];

const LABELLED = [
  '[00:03] VESNA: The wool coat is too heavy.',
  '[00:10] DRAGUTIN MILOSAVLJEVIC: Try the linen jackets then.',
  'and the scarf, the grey one',
  '[01:05] VESNA: Fine.',
].join('\n');

describe('times', () => {
  it('reads a leading time with or without brackets, hours optional', () => {
    expect(parseTime('[01:23] VESNA: hello')).toEqual({ t: 83, rest: 'VESNA: hello' });
    expect(parseTime('1:02:09 later')).toEqual({ t: 3729, rest: 'later' });
    expect(parseTime('[00:04.500] x')).toEqual({ t: 4, rest: 'x' });
    expect(parseTime('no time here')).toEqual({ t: null, rest: 'no time here' });
  });
  it('writes a time as his page does', () => {
    expect(fmtTime(0)).toBe('0:00');
    expect(fmtTime(65)).toBe('1:05');
    expect(fmtTime(3729)).toBe('1:02:09');
    expect(fmtTime(-3)).toBe('0:00');
  });
});

describe('parseTranscript', () => {
  it('takes a label of up to three words, and an unlabelled line is said by the last label above it', () => {
    const items = parseTranscript(LABELLED);
    expect(items.map((i) => [i.t, i.speaker, i.labelled, i.text])).toEqual([
      [3, 'VESNA', true, 'The wool coat is too heavy.'],
      [10, 'DRAGUTIN MILOSAVLJEVIC', true, 'Try the linen jackets then.'],
      [null, 'DRAGUTIN MILOSAVLJEVIC', false, 'and the scarf, the grey one'],
      [65, 'VESNA', true, 'Fine.'],
    ]);
  });
  it('is not fooled by a colon in a sentence, a long lead-in or a lower-case start', () => {
    const items = parseTranscript('one two three four: not a label\nnote: lower case\nBefore any label');
    expect(items.map((i) => [i.speaker, i.labelled])).toEqual([[null, false], [null, false], [null, false]]);
  });
  it('skips blank lines', () => {
    expect(parseTranscript('\n\n  \nVESNA: hi\n\n')).toHaveLength(1);
  });
});

describe('transcriptStats', () => {
  it('counts words SAID: a time and a label are not words', () => {
    const s = transcriptStats(LABELLED);
    // 6 + 5 + 6 + 1: "The wool coat is too heavy." / "Try the linen jackets then." / "and the scarf, the grey one" / "Fine."
    expect(s.words).toBe(18);
    expect(s.lines).toBe(4);
    expect(s.top.some(([w]) => w === 'vesna' || w === 'dragutin')).toBe(false);
  });
  it('takes the length from the times, and pace from the length', () => {
    const s = transcriptStats(LABELLED);
    expect(s.timed).toBe(true);
    expect([s.length, s.lengthFrom]).toEqual([65, 'times']);
    expect(s.pace).toBe(Math.round(18 / (65 / 60)));
  });
  it('takes the video’s own length where the transcript has no times, and has no pace without either', () => {
    const plain = 'VESNA: one two three\nDRAGUTIN MILOSAVLJEVIC: four five';
    expect([transcriptStats(plain, 120).length, transcriptStats(plain, 120).lengthFrom, transcriptStats(plain, 120).pace]).toEqual([120, 'video', 3]);
    const none = transcriptStats(plain);
    // His page estimated the length at 150 words a minute and divided by it: 150 wpm for every untimed transcript.
    expect([none.length, none.lengthFrom, none.pace]).toEqual([null, null, null]);
    expect(none.perMinute).toEqual([]);
  });
  it('counts the speakers the labels name, in the order they first speak, with turns and words', () => {
    expect(transcriptStats(LABELLED).speakers).toEqual([
      { name: 'VESNA', turns: 2, words: 7 },
      { name: 'DRAGUTIN MILOSAVLJEVIC', turns: 1, words: 11 },
    ]);
    expect(transcriptStats('no labels at all\njust words').speakers).toEqual([]);
  });
  it('finds garment words with a plural s, most first, with the text around the first', () => {
    const g = transcriptStats(LABELLED).garments;
    // Ties keep his lexicon's order: coat, jacket, scarf … wool, linen (fabrics are his garment words too).
    expect(g.map((x) => [x.word, x.n])).toEqual([['coat', 1], ['jacket', 1], ['scarf', 1], ['wool', 1], ['linen', 1]]);
    expect(g.find((x) => x.word === 'jacket')?.context).toContain('linen jackets');
    const many = transcriptStats('coat coats COAT boots boot').garments;
    expect(many.map((x) => [x.word, x.n])).toEqual([['coat', 3], ['boots', 1]]);
  });
  it('counts words in each minute of the video where the transcript has times', () => {
    expect(transcriptStats(LABELLED).perMinute).toEqual([11, 1]);
  });
  it('lists at most his fourteen most used words, stop words left out', () => {
    const text = Array.from({ length: 20 }, (_, i) => `word${String.fromCharCode(97 + i)}x`).join(' ');
    const s = transcriptStats(`${text} the and of`);
    expect(s.top).toHaveLength(TOP_WORDS);
    expect(s.top.some(([w]) => w === 'the' || w === 'and')).toBe(false);
  });
  it('the example counts as a fitting room should: two speakers, garments, times', () => {
    const s = transcriptStats(VA_EXAMPLE);
    expect(s.speakers.map((x) => x.name)).toEqual(['VESNA', 'DRAGUTIN MILOSAVLJEVIC']);
    expect(s.garments.map((x) => x.word)).toEqual(expect.arrayContaining(['coat', 'jacket', 'scarf', 'wool', 'linen']));
    expect(s.lengthFrom).toBe('times');
  });
});

describe('mostTalkative', () => {
  it('names every speaker of a tie, and nobody where nothing was said', () => {
    expect(mostTalkative([{ name: 'A', turns: 1, words: 4 }, { name: 'B', turns: 2, words: 4 }, { name: 'C', turns: 1, words: 1 }])).toEqual(['A', 'B']);
    expect(mostTalkative([{ name: 'A', turns: 1, words: 0 }])).toEqual([]);
    expect(mostTalkative([])).toEqual([]);
  });
});

describe('importCaptions', () => {
  it('turns .srt cues into timed lines, tags and cue numbers gone', () => {
    const srt = '1\n00:00:03,000 --> 00:00:05,000\n<i>The coat</i> is heavy.\n\n2\n00:01:10,500 --> 00:01:12,000\nTry the\nlinen one.\n';
    expect(importCaptions(srt)).toBe('[00:00:03] The coat is heavy.\n[00:01:10] Try the linen one.');
  });
  it('turns .vtt cues into timed lines, its header and notes gone', () => {
    const vtt = 'WEBVTT\n\nNOTE made here\n\n00:03.000 --> 00:05.000\nVESNA: The coat.\n\n01:02:03.000 --> 01:02:04.000\nFine.\n';
    expect(importCaptions(vtt)).toBe('[00:03] VESNA: The coat.\n[01:02:03] Fine.');
    expect(parseTranscript(importCaptions(vtt)).map((i) => [i.t, i.speaker])).toEqual([[3, 'VESNA'], [3723, 'VESNA']]);
  });
  it('takes a plain transcript as it is', () => {
    expect(importCaptions('VESNA: hello\nno times')).toBe('VESNA: hello\nno times');
  });
});

describe('youTubeIdOf', () => {
  it('reads the eleven-character id from every form of link', () => {
    for (const url of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?t=4', 'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      'https://www.youtube.com/embed/dQw4w9WgXcQ', 'https://www.youtube.com/live/dQw4w9WgXcQ', 'https://www.youtube.com/watch?list=x&v=dQw4w9WgXcQ']) {
      expect(youTubeIdOf(url), url).toBe('dQw4w9WgXcQ');
    }
  });
  it('is null for anything else, and for an id of the wrong length', () => {
    expect(youTubeIdOf('https://example.com/clip')).toBeNull();
    expect(youTubeIdOf('https://www.youtube.com/watch?v=short')).toBeNull();
    expect(youTubeIdOf('https://www.youtube.com/watch?v=dQw4w9WgXcQtoolong')).toBeNull();
  });
});

describe('the tabs and the address', () => {
  it('are his 10 December eight, in his order, numbered as he numbers them', () => {
    expect(VA_TABS.map(([, n, l]) => `${n} ${l}`.trim())).toEqual([
      '1 Analyse', '2 Script', '3 Name characters', '4 Costumes', '5 Scene boards', '6 Mood board', '7 Wish list', 'How it works',
    ]);
  });
  it('?tab= names a tab; an old ?step= opens where that work now lives; anything else opens Analyse', () => {
    expect(vaTabOf('boards')).toBe('boards');
    expect(vaTabOf(null, 'scr')).toBe('script');
    expect(vaTabOf(null, 'gar')).toBe('costumes');
    expect(vaTabOf(null, 'tr')).toBe('analyse');
    expect(vaTabOf('wish', 'scr')).toBe('wish');
    expect(vaTabOf('nope', 'nope')).toBe('analyse');
    expect(vaTabOf(null)).toBe('analyse');
  });
  it('his nine formats, and his garment words', () => {
    expect(VA_FORMATS).toHaveLength(9);
    expect(GARMENT_WORDS).toContain('dupatta');
  });
});

const SAVED: SavedAnalysis = {
  id: '00000000-0000-4000-8000-000000000001', title: 'Fitting', sourceKind: 'youtube', youtubeId: 'dQw4w9WgXcQ', fileName: null,
  transcript: 'VESNA: hi', format: 'Song', remarks: 'darker', script: 'A script.', scriptBy: null, analysis: null, speakers: null,
  by: 'someone', createdAt: '2026-12-09T05:00:00.000Z', updatedAt: '2026-12-09T05:00:00.000Z',
};

describe('the body the page sends, and whether the draft differs', () => {
  it('sends blank words as null, trims what the API trims, and the source’s own field only', () => {
    const d = { ...draftOf(null), title: '  Fitting  ', remarks: '   ', script: '  \n ', sourceKind: 'file' as const, fileName: 'clip.mp4', youtubeId: 'dQw4w9WgXcQ' };
    expect(bodyOf(d)).toEqual({ title: 'Fitting', sourceKind: 'file', fileName: 'clip.mp4', transcript: '', format: 'Web series episode', remarks: null, script: null });
    expect(bodyOf({ ...d, sourceKind: 'none' })).not.toHaveProperty('fileName');
    expect(bodyOf({ ...d, sourceKind: 'youtube' })).toHaveProperty('youtubeId', 'dQw4w9WgXcQ');
  });
  it('a new draft with nothing in it has nothing to save; one word is a change', () => {
    expect(draftDiffers(draftOf(null), null)).toBe(false);
    expect(draftDiffers({ ...draftOf(null), transcript: 'VESNA: hi' }, null)).toBe(true);
  });
  it('a saved analysis’s own draft does not differ, and does after an edit, even of a title’s spaces only where kept', () => {
    expect(draftDiffers(draftOf(SAVED), SAVED)).toBe(false);
    expect(draftDiffers({ ...draftOf(SAVED), title: 'Fitting ' }, SAVED)).toBe(false);
    expect(draftDiffers({ ...draftOf(SAVED), script: 'A script. More.' }, SAVED)).toBe(true);
    expect(draftDiffers({ ...draftOf(SAVED), format: 'Short film' }, SAVED)).toBe(true);
  });
  it('a format the page does not know opens as the first of his', () => {
    expect(draftOf({ ...SAVED, format: 'Opera' }).format).toBe('Web series episode');
  });
});

describe('provenance', () => {
  it('names the writer and the day, in India’s time', () => {
    expect(dayOf('2026-12-08T20:00:00.000Z')).toBe('9 Dec 2026');
    expect(writtenBy({ modelLabel: 'the FAKE provider (no model ran)', at: '2026-12-09T05:00:00.000Z' })).toBe('Written by the FAKE provider (no model ran) on 9 Dec 2026');
    expect(writtenBy({ modelLabel: 'x', at: 'not a date' })).toBe('Written by x');
  });
});

describe('the page’s words', () => {
  it('has something to read', () => {
    expect(VA_ALL_COPY.length).toBeGreaterThan(40);
  });
  it('no sentence pairs a model word, a build verb and something the parser owns', () => {
    const hits = VA_ALL_COPY.flatMap((s) => FORBIDDEN.filter((p) => p.test(s)).map((p) => `${s}  ⟵  ${String(p).slice(0, 40)}`));
    expect(hits).toEqual([]);
  });
  it('the scan is live: a claim is caught, its denial is not', () => {
    expect(FORBIDDEN.some((p) => p.test('A model reads the video and works out the characters.'))).toBe(true);
    expect(FORBIDDEN.some((p) => p.test('The speakers come from your labels; nothing in them is written by a model.'))).toBe(false);
  });
  it('the counted parts say they are counted, the model’s stages say so, and garment tags say who tagged them', () => {
    expect(VA_COPY.counted).toBe('Counted from your text, no AI.');
    expect(VA_STAGES.map((st) => st.label).filter((l) => /model/.test(l))).toHaveLength(2);
    expect(VA_STAGES.find((st) => st.key === 'count')?.label).toMatch(/counted, no AI/);
    expect(VA_COPY.tagManual).toBe('Tagged by you. Nothing reads garments from the picture.');
  });
});

/* ── sir's 10 December page: what a person kept, read back ─────────────── */

const SCRIPT = [
  '[00:02] VESNA: The wool coat is too heavy.',
  '[00:08] DRAGUTIN MILOSAVLJEVIC: Then the linen jacket.',
  'and a scarf',
  '[01:10] VESNA: Better.',
  '[02:05] DRAGUTIN MILOSAVLJEVIC: Done.',
].join('\n');
const ITEMS = parseTranscript(SCRIPT);
const scene = (id: string, startMs: number, title: string, boardAt: string | null = null): VaScene => ({ id, startMs, title, boardAt });
const frame = (id: string, atMs: number, over: Partial<VaFrame> = {}): VaFrame => ({
  id, fileId: `file-${id}`, atMs, speakerLabel: null, look: null, garments: [], era: null, remark: null, pushedAt: null,
  by: 'someone', createdAt: '2026-12-10T05:00:00.000Z', ...over,
});
// Marked out of order on purpose: the page orders scenes by where they start, never by when they were marked.
const SCENES = [scene('s-b', 60_000, 'Second'), scene('s-a', 0, 'First')];

describe('timecodes, names and speakers', () => {
  it('writes his hh:mm:ss timecode', () => {
    expect(timecode(0)).toBe('00:00:00');
    expect(timecode(83.9)).toBe('00:01:23');
    expect(timecode(3729)).toBe('01:02:09');
    expect(sceneTitleAt(83)).toBe('Scene at 00:01:23');
  });
  it('a stored name replaces its label; an unnamed label prints as itself; no label says so', () => {
    const names = [{ label: 'VESNA', name: 'Vesna Petrova' }];
    expect(nameOf(names, 'VESNA')).toBe('Vesna Petrova');
    expect(nameOf(names, 'DRAGUTIN MILOSAVLJEVIC')).toBe('DRAGUTIN MILOSAVLJEVIC');
    expect(nameOf(names, null)).toBe('No speaker set');
  });
  it('speakers are the labels in the order they first speak, then a label only a frame still carries', () => {
    expect(speakerLabels(ITEMS, [frame('f1', 1000, { speakerLabel: 'CROWD' }), frame('f2', 2000, { speakerLabel: 'VESNA' })]))
      .toEqual(['VESNA', 'DRAGUTIN MILOSAVLJEVIC', 'CROWD']);
  });
  it('counts each speaker’s lines (an unlabelled line is the last speaker’s), frames and first time', () => {
    const facts = speakerFacts(ITEMS, [frame('f1', 1000, { speakerLabel: 'VESNA' })]);
    expect(facts).toEqual([
      { label: 'VESNA', lines: 2, frames: 1, firstAt: 2 },
      { label: 'DRAGUTIN MILOSAVLJEVIC', lines: 3, frames: 0, firstAt: 8 },
    ]);
  });
});

describe('the line playing, and the scenes', () => {
  it('the line at a time is the last timed line at or before it; none before the first', () => {
    expect(lineAt(ITEMS, 1)).toBe(-1);
    expect(lineAt(ITEMS, 2)).toBe(0);
    expect(lineAt(ITEMS, 30)).toBe(1);
    expect(lineAt(ITEMS, 70)).toBe(3);
    expect(lineAt(ITEMS, 9999)).toBe(4);
  });
  it('orders scenes by start, numbers them from 1, and runs each to the next (the last to a known end, else on)', () => {
    const open = sceneRanges(SCENES, null);
    expect(open.map((r) => [r.scene.id, r.n, r.startMs, r.endMs])).toEqual([['s-a', 1, 0, 60_000], ['s-b', 2, 60_000, null]]);
    expect(sceneRanges(SCENES, 150).map((r) => r.endMs)).toEqual([60_000, 150_000]);
    // A known end at or before the last start is not an end for it.
    expect(sceneRanges(SCENES, 30).map((r) => r.endMs)).toEqual([60_000, null]);
    expect(sceneLabel(open[1] ?? open[0] ?? (() => { throw new Error('no range'); })())).toBe('#2 Second');
  });
  it('a moment falls in the scene that has started and not ended; before the first, in none', () => {
    const r = sceneRanges([scene('s-late', 5000, 'Late')], 10);
    expect(sceneAt(r, 4999)).toBeNull();
    expect(sceneAt(r, 5000)?.scene.id).toBe('s-late');
    expect(sceneAt(r, 10_000)).toBeNull();
  });
  it('a scene’s speakers say a timed line inside it; its frames are taken inside it', () => {
    const [a, b] = sceneRanges(SCENES, null);
    if (a === undefined || b === undefined) throw new Error('two ranges');
    expect(sceneSpeakers(ITEMS, a)).toEqual(['VESNA', 'DRAGUTIN MILOSAVLJEVIC']);
    expect(sceneSpeakers(ITEMS, b)).toEqual(['VESNA', 'DRAGUTIN MILOSAVLJEVIC']);
    const fs = [frame('f2', 61_000), frame('f1', 59_999), frame('f3', 60_000)];
    expect(framesIn(fs, a).map((f) => f.id)).toEqual(['f1']);
    expect(framesIn(fs, b).map((f) => f.id)).toEqual(['f3', 'f2']);
  });
  it('the scene filter keeps timed lines inside the scene, and search reads the text and the name', () => {
    const [a] = sceneRanges(SCENES, null);
    if (a === undefined) throw new Error('a range');
    const names = [{ label: 'VESNA', name: 'Vesna Petrova' }];
    expect(filterLines(ITEMS, names, a, '')).toEqual([0, 1]);
    expect(filterLines(ITEMS, names, null, 'petrova')).toEqual([0, 3]);
    expect(filterLines(ITEMS, names, null, 'SCARF')).toEqual([2]);
    expect(filterLines(ITEMS, names, null, 'nowhere')).toEqual([]);
  });
  it('copies the script with timecodes and names, a line with no time without one', () => {
    expect(scriptText(ITEMS.slice(1, 3), [{ label: 'DRAGUTIN MILOSAVLJEVIC', name: 'Dragutin' }]))
      .toBe('[00:00:08] Dragutin: Then the linen jacket.\nDragutin: and a scarf');
  });
});

describe('looks, the plot, the mood board and the tiles', () => {
  const coat = { category: 'Outerwear' as const, type: 'Coat', colour: 'Navy', pattern: 'plain', fabric: 'wool' };
  const shoes = { category: 'Footwear' as const, type: null, colour: null, pattern: null, fabric: null };
  const FRAMES = [
    frame('f1', 10_000, { speakerLabel: 'VESNA', look: 1, garments: [coat], pushedAt: '2026-12-10T06:00:00.000Z', remark: 'Keep the "worn" cuff' }),
    frame('f2', 70_000, { speakerLabel: 'VESNA', look: 2 }),
    frame('f3', 75_000, { speakerLabel: 'VESNA', look: 2 }),
    frame('f4', 20_000, { speakerLabel: 'DRAGUTIN MILOSAVLJEVIC' }),
    frame('f5', 500, { look: 3 }),
  ];
  it('a garment reads as his line and his short tag; one with only a category says the category', () => {
    expect(garmentLine(coat)).toBe('Outerwear: navy coat');
    expect(garmentTag(coat)).toBe('Navy Coat');
    expect(garmentLine(shoes)).toBe('Footwear');
    expect(garmentTag(shoes)).toBe('Footwear');
  });
  it('a look is a speaker and a look number; frames with neither are in none', () => {
    expect(looksOf(FRAMES).map((l) => [l.label, l.look, l.frames.map((f) => f.id)])).toEqual([['VESNA', 1, ['f1']], ['VESNA', 2, ['f2', 'f3']]]);
  });
  it('the plot: a cell per scene with the look worn, 0 for frames with no look, null for none; sorted by identity on ties', () => {
    const ranges = sceneRanges(SCENES, null);
    const rows = plotRows(FRAMES, ranges, 'frames');
    expect(rows.map((r) => [r.label, r.cells, r.frames, r.looks])).toEqual([
      ['VESNA', [1, 2], 3, 2], ['DRAGUTIN MILOSAVLJEVIC', [0, null], 1, 0],
    ]);
    expect(plotRows(FRAMES, ranges, 'looks').map((r) => r.label)).toEqual(['VESNA', 'DRAGUTIN MILOSAVLJEVIC']);
    const tie = plotRows([frame('x', 1, { speakerLabel: 'ZED' }), frame('y', 2, { speakerLabel: 'ABE' })], ranges, 'frames');
    expect(tie.map((r) => r.label)).toEqual(['ABE', 'ZED']);
  });
  it('the mood board: pushed frames only, a folder per scene in order, then those in no marked scene', () => {
    const late = [scene('s-late', 5_000, 'Late')];
    const ranges = sceneRanges(late, null);
    const pushed = [...FRAMES, frame('f6', 1_000, { pushedAt: '2026-12-10T06:00:00.000Z' })];
    const folders = moodFolders(pushed, ranges);
    expect(folders.map((g) => [g.range?.scene.id ?? null, g.frames.map((f) => f.id)])).toEqual([['s-late', ['f1']], [null, ['f6']]]);
    expect(moodFolders(FRAMES.filter((f) => f.pushedAt === null), ranges)).toEqual([]);
  });
  it('the CSV has his six columns, every field quoted and quotes doubled', () => {
    const csv = moodCsv(moodFolders(FRAMES, sceneRanges(SCENES, null)), [{ label: 'VESNA', name: 'Vesna Petrova' }]);
    expect(csv.split('\n')).toEqual([
      '"scene","timecode","character","look","tags","remark"',
      '"#1 First","00:00:10","Vesna Petrova","Look 1","Navy Coat","Keep the ""worn"" cuff"',
    ]);
  });
  it('the tiles count what is kept, and a count of none is a dash with the reason, never 0', () => {
    const c: VaCuration = { ...EMPTY_CURATION, names: [{ label: 'VESNA', name: 'Vesna Petrova' }], scenes: SCENES, frames: FRAMES };
    expect(countTiles(ITEMS, c).map((t) => [t.key, t.value])).toEqual([
      ['characters', 1], ['speakers', 2], ['lines', 5], ['scenes', 2], ['costumes', 2], ['frames', 5],
    ]);
    const none = countTiles([], EMPTY_CURATION);
    expect(none.map((t) => t.value)).toEqual([null, null, null, null, null, null]);
    expect(none.map((t) => t.from)).toEqual(['no speaker labels yet', 'no speaker labels yet', 'no transcript yet', 'none marked yet', 'no looks numbered yet', 'none captured yet']);
    expect(countTiles(ITEMS, EMPTY_CURATION)[0]?.from).toBe('none named yet');
  });
  it('a scene or a frame is in at most one folder, found by its id', () => {
    const c: VaCuration = {
      ...EMPTY_CURATION, folders: [{ id: 'fo-1', name: 'Favourites' }, { id: 'fo-2', name: 'Night' }],
      wish: [{ id: 'w1', folderId: 'fo-2', sceneId: 's-a', frameId: null }, { id: 'w2', folderId: 'fo-1', sceneId: null, frameId: 'f1' }],
    };
    expect(wishPlace(c, { sceneId: 's-a' })?.folder.name).toBe('Night');
    expect(wishPlace(c, { frameId: 'f1' })?.item.id).toBe('w2');
    expect(wishPlace(c, { sceneId: 's-b' })).toBeNull();
  });
});

describe('latestAnalysis', () => {
  const item = (id: string, updatedAt: string): SavedAnalysisItem => ({
    id, title: null, sourceKind: 'file', youtubeId: null, fileName: null, hasTranscript: true, hasAnalysis: false,
    hasSpeakers: false, hasScript: false, by: 'someone', updatedAt,
  });
  it('picks by its own time, wherever it sits in the list', () => {
    const newest = item('b', '2026-12-10T09:00:00.000Z');
    expect(latestAnalysis([item('a', '2026-12-09T09:00:00.000Z'), newest, item('c', '2026-12-01T00:00:00.000Z')])).toBe(newest);
    expect(latestAnalysis([newest, item('a', '2026-12-09T09:00:00.000Z')])).toBe(newest);
  });
  it('breaks a tie on the id, so the order of the list never decides', () => {
    const at = '2026-12-10T09:00:00.000Z';
    expect(latestAnalysis([item('a', at), item('z', at)])?.id).toBe('z');
    expect(latestAnalysis([item('z', at), item('a', at)])?.id).toBe('z');
  });
  it('skips an unreadable time, and has no answer for nothing saved', () => {
    expect(latestAnalysis([item('x', 'not a time'), item('y', '2026-12-10T09:00:00.000Z')])?.id).toBe('y');
    expect(latestAnalysis([item('x', 'not a time')])).toBeNull();
    expect(latestAnalysis([])).toBeNull();
  });
});
