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
  GARMENT_WORDS, TOP_WORDS, VA_FORMATS, VA_STEPS, bodyOf, dayOf, draftDiffers, draftOf, fmtTime, importCaptions, mostTalkative,
  parseTime, parseTranscript, transcriptStats, vaStepOf, writtenBy, youTubeIdOf, type SavedAnalysis,
} from '../lib/video-analysis';
import { VA_ALL_COPY, VA_COPY, VA_EXAMPLE, VA_MODULES } from '../lib/video-analysis-content';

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

describe('the steps and the address', () => {
  it('are his six, keyed, and an unknown key opens the first', () => {
    expect(VA_STEPS.map(([, l]) => l)).toEqual(['Video', 'Transcript', 'Analysis', 'Speakers', 'Garments', 'Script']);
    expect(vaStepOf('spk')).toBe('spk');
    expect(vaStepOf('nope')).toBe('src');
    expect(vaStepOf(null)).toBe('src');
  });
  it('his module switch links his three modules', () => {
    expect(VA_MODULES.map((m) => m.href)).toEqual(['/scene-research', '/scene-research?mod=design', '/video-analysis']);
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
  it('the counted parts say they are counted, and the garments seen on screen say they are not read', () => {
    expect(VA_COPY.counted).toBe('Counted from your text, no AI.');
    expect(VA_COPY.garmentsSeen).toMatch(/^Not available yet\./);
  });
});
