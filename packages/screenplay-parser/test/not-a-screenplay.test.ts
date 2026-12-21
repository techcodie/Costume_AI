/**
 * TWO FORMATS THAT ARE NOT SCREENPLAYS ARE REFUSED BY NAME, NOT READ AS ONE.
 *
 * Scene Studio reads screenplays. Handed a two-column audio/visual script (the
 * VIDEO | AUDIO table agencies send for a commercial, the VISUAL | AUDIO table
 * of a documentary) or a stage play, the parser used to read it as a
 * screenplay anyway — and a screenplay reading of those layouts INVENTS CAST:
 * the column label AUDIO, the title, a line of narration and a running time
 * all became people in the roster of the synthetic scripts i-ad-av,
 * l-documentary-av and k-stage-play, while not one real speaker was found.
 *
 * Whether to SUPPORT these formats is a product decision. What the parser
 * owes now is honesty: zero scenes, no cast, and one plain warning naming the
 * format — the same refusal the music-video and run-of-show scripts already
 * get, with a reason a reader can act on.
 *
 * The recognisers test the format's own structure, not a proxy:
 *   - AV: a row naming BOTH columns — VIDEO or VISUAL, then AUDIO — which is
 *     the table's header. No screenplay prints one.
 *   - Stage play: speech written after the speaker's name on the same line
 *     outnumbers speech under a cue, at least two speakers do it more than
 *     once, the text is divided into ACTs or SCENEs, and nothing in it is a
 *     screenplay scene heading.
 *
 * Sources are invented, in the corpus's anonymised vocabulary.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import type { ParseResult } from '../src/index.js';
import { recogniseNonScreenplay } from '../src/not-a-screenplay.js';
import { withDisabled } from '../src/mutation.js';
import { renderTextToPdf } from './tools/render-pdf.js';
import { line } from './rules/helpers.js';

const CUE = ' '.repeat(22);
const DIALOGUE = ' '.repeat(10);
const GAP = ' '.repeat(24);

const AV_AD = [
  'HARBOUR FERRIES - "THE LATE BOAT"',
  ':30 TVC    DRAFT 2',
  '',
  `VIDEO${GAP}       AUDIO`,
  '',
  `1. EXT. QUAY - DAWN${GAP}SFX: Gulls. A horn.`,
  `VESNA (40s), navy wool coat,     VESNA (V.O.): Every morning,`,
  `waits with a paper cup.          the same boat.`,
  '',
  `2. INT. FERRY CABIN - DAY        DRAGUTIN: Tickets, please.`,
  `DRAGUTIN MILOSAVLJEVIC (60s),    VESNA: I have a season pass.`,
  `peaked cap, punches a ticket.`,
  '',
  `3. EXT. OPEN WATER - DAY         MVO: Harbour Ferries.`,
  `The ferry, small on the sea.     Late, but always there.`,
  '',
].join('\n');

/**
 * Typed flush left, as a play usually is (k-stage-play). That matters: read as
 * a screenplay, a flush-left play turns its TITLE into a cast member — the
 * failure the refusal exists for, and the precondition below proves this
 * source shows it. Centred, the title is read as a title page and an
 * unrefused parse finds nothing, so "no scenes and no cast" would hold with
 * or without the refusal.
 */
const STAGE_PLAY = [
  'THE LATE BOAT',
  'A play in two acts',
  '',
  '',
  'CHARACTERS',
  '',
  'VESNA, a clerk at the harbour office',
  'DRAGUTIN MILOSAVLJEVIC, a ticket inspector',
  '',
  '',
  'ACT ONE',
  '',
  'SCENE 1',
  '',
  '(The harbour office. Night. VESNA, in a navy wool coat, files',
  'manifests at a desk.)',
  '',
  'VESNA. The boat is late again.',
  '',
  'DRAGUTIN. The boat is always late.',
  '',
  'VESNA. Then why do we wait for it?',
  '',
  'DRAGUTIN. Because it comes.',
  '',
  'ACT TWO',
  '',
  'SCENE 1',
  '',
  '[The quay at dawn. DRAGUTIN in oilskins.]',
  '',
  'DRAGUTIN: Tickets.',
  '',
  'VESNA: I have a season pass.',
  '',
  'DRAGUTIN: Then you have waited longer than anyone.',
  '',
].join('\n');

const SCREENPLAY = [
  'INT. HARBOUR OFFICE - NIGHT',
  '',
  'VESNA files a manifest. A sign on the monitor reads VIDEO.',
  '',
  `${CUE}VESNA`,
  `${DIALOGUE}The ship is late again.`,
  '',
  'SUPER: THREE HOURS LATER',
  '',
  'EXT. QUAY - DAWN',
  '',
  'A speaker on a pole, stencilled AUDIO.',
  '',
  `${CUE}DRAGUTIN MILOSAVLJEVIC`,
  `${DIALOGUE}It came in at four.`,
  '',
].join('\n');

let dir = '';
const results = new Map<string, ParseResult>();

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'not-a-screenplay-'));
  for (const [name, source] of [['av', AV_AD], ['play', STAGE_PLAY]] as const) {
    const pdf = path.join(dir, `${name}.pdf`);
    await renderTextToPdf(source, pdf);
    results.set(`${name}/text`, await parseScreenplay(source));
    results.set(`${name}/pdf`, await parseScreenplay(new Uint8Array(await readFile(pdf))));
  }
});
afterAll(async () => { if (dir !== '') await rm(dir, { recursive: true, force: true }); });

const get = (key: string): ParseResult => {
  const r = results.get(key);
  if (r === undefined) throw new Error(`no parse for ${key}`);
  return r;
};

describe.each([
  ['av/text', 'two_column_av_script'],
  ['av/pdf', 'two_column_av_script'],
  ['play/text', 'stage_play_script'],
  ['play/pdf', 'stage_play_script'],
])('%s is refused by name', (key, code) => {
  it('returns no scenes and no cast', () => {
    const r = get(key);
    expect(r.scenes).toEqual([]);
    expect(r.characters).toEqual([]);
    expect(r.profile.style).toBe('none');
  });

  it(`says so once, as a visible warning (${code})`, () => {
    const w = get(key).warnings.filter((x) => x.code === code);
    expect(w).toHaveLength(1);
    expect(w[0]?.severity).toBe('warn');
    expect(w[0]?.message).toMatch(/Scene Studio reads screenplays/);
  });

  it('does not also blame the heading convention, or claim a one-scene result', () => {
    // The cause is the format. A warning describing the last thing the
    // profiler tried would send a reader to the wrong place.
    const codes = get(key).warnings.map((x) => x.code);
    expect(codes).not.toContain('no_header_style_detected');
    expect(codes).not.toContain('custom_style_no_recurrence');
    expect(codes).not.toContain('whole_document_one_scene');
  });
});

describe('the refusal is what empties the result (each source shows the failure without it)', () => {
  it.each(['av/text', 'av/pdf', 'play/text', 'play/pdf'])('%s, unrefused, invents a scene or a cast member', async (key) => {
    const [name, format] = key.split('/') as ['av' | 'play', 'text' | 'pdf'];
    const source = name === 'av' ? AV_AD : STAGE_PLAY;
    const input = format === 'text' ? source : new Uint8Array(await readFile(path.join(dir, `${name}.pdf`)));
    // A play also has no screenplay heading and mostly inline speech, so the
    // inline-speech recogniser (which runs after the play's) is switched off
    // with it: the premise is the play read as a screenplay.
    const r = name === 'av'
      ? await withDisabled('refuse:av-script', () => parseScreenplay(input))
      : await withDisabled('refuse:stage-play', () => withDisabled('refuse:inline-speech', () => parseScreenplay(input)));
    expect(r.scenes.length + r.characters.length).toBeGreaterThan(0);
  });
});

/**
 * A screenplay that QUOTES an AV table — an advert on a television, as it was
 * written — is still a screenplay. Its own headings stand alone on their rows
 * above the quoted header row; an AV script's shot headings sit beside the
 * audio column.
 */
const SCREENPLAY_QUOTING_AV = [
  "INT. VESNA'S FLAT - NIGHT",
  '',
  'Vesna sits at the table. The television plays.',
  '',
  `${CUE}VESNA`,
  `${DIALOGUE}Turn it up.`,
  '',
  `${CUE}ALEXEI`,
  `${DIALOGUE}It is only an advert.`,
  '',
  'ON THE TELEVISION, the advert as it was written:',
  '',
  `VIDEO${GAP}       AUDIO`,
  '',
  `A bottle of oil on a table.${' '.repeat(8)}Pure. Golden. Yours.`,
  '',
  `${CUE}VESNA`,
  `${DIALOGUE}Turn it off, then.`,
  '',
  'EXT. TRUCK DEPOT - DAY',
  '',
  'Dragutin waits by the gate.',
  '',
  `${CUE}DRAGUTIN`,
  `${DIALOGUE}You are late.`,
  '',
  `${CUE}ALEXEI`,
  `${DIALOGUE}The roads were closed.`,
  '',
].join('\n');

/**
 * An AV table whose audio column runs longer than its picture column, so
 * enough rows are indented for the file to carry geometry, and no blank line
 * under the header row. The plain-text dual-dialogue reader saw `VIDEO` and
 * `AUDIO` as two cues over two columns and split the row in two, so the
 * header was never seen as one row: the table was read as a screenplay with
 * VIDEO and AUDIO in its cast.
 */
const AV_OVERFLOW = [
  'HARBOUR FERRIES - "THE LATE BOAT"',
  `VIDEO${GAP}       AUDIO`,
  `1. EXT. QUAY - DAWN${' '.repeat(18)}SFX: Gulls. A horn.`,
  `VESNA waits with a paper cup.${' '.repeat(8)}VESNA (V.O.): Every morning,`,
  `${' '.repeat(37)}the same boat, and the same`,
  `${' '.repeat(37)}late crossing.`,
  '',
  `2. INT. FERRY CABIN - DAY${' '.repeat(12)}DRAGUTIN: Tickets, please.`,
  `DRAGUTIN punches a ticket.${' '.repeat(11)}VESNA: I have a season pass,`,
  `${' '.repeat(37)}and I have had one for`,
  `${' '.repeat(37)}eleven years.`,
  '',
].join('\n');

describe('an AV header row refuses the DOCUMENT only when the table is the document', () => {
  it.each(['text', 'pdf'])('a screenplay quoting one AV row keeps its scenes and cast (%s)', async (format) => {
    let input: string | Uint8Array = SCREENPLAY_QUOTING_AV;
    if (format === 'pdf') {
      const pdf = path.join(dir, 'quoting-av.pdf');
      await renderTextToPdf(SCREENPLAY_QUOTING_AV, pdf);
      input = new Uint8Array(await readFile(pdf));
    }
    const r = await parseScreenplay(input);
    expect(r.warnings.map((x) => x.code)).not.toContain('two_column_av_script');
    expect(r.scenes).toHaveLength(2);
    expect(r.characters.map((c) => c.normalized).sort()).toEqual(['ALEXEI', 'DRAGUTIN', 'VESNA']);
  });

  it('an AV table with an overflowing audio column and no blank under the header is still refused (text)', async () => {
    const r = await parseScreenplay(AV_OVERFLOW);
    expect(r.warnings.map((x) => x.code)).toContain('two_column_av_script');
    expect(r.scenes).toEqual([]);
    expect(r.characters).toEqual([]);
  });
});

describe('the recognisers test the format itself', () => {
  it('an AV header row drawn as TWO cells on one baseline is one row (how a word processor draws a table)', () => {
    const lines = [
      line('VIDEO', { index: 0, page: 1, y: 121.5, x: 72 }),
      line('AUDIO', { index: 1, page: 1, y: 121.5, x: 345.6 }),
      line('1. EXT. QUAY - DAWN', { index: 2, page: 1, y: 145.5, x: 72 }),
    ];
    expect(recogniseNonScreenplay(lines, { intext: 0, scene_keyword: 0, numbered: 0 })?.code)
      .toBe('two_column_av_script');
  });

  it('VIDEO and AUDIO on DIFFERENT baselines are not a header row', () => {
    const lines = [
      line('VIDEO', { index: 0, page: 1, y: 121.5, x: 72 }),
      line('AUDIO', { index: 1, page: 1, y: 133.5, x: 345.6 }),
    ];
    expect(recogniseNonScreenplay(lines, { intext: 0, scene_keyword: 0, numbered: 0 })).toBeNull();
  });

  it('a screenplay with VIDEO and AUDIO in its action, a SUPER: and a cue is read as a screenplay', async () => {
    const r = await parseScreenplay(SCREENPLAY);
    expect(r.scenes).toHaveLength(2);
    expect(r.warnings.map((x) => x.code)).not.toContain('two_column_av_script');
    expect(r.warnings.map((x) => x.code)).not.toContain('stage_play_script');
  });

  it('a teleplay divided into ACTs, with inline labels, is a screenplay: it has scene headings', async () => {
    const r = await parseScreenplay([
      'ACT ONE',
      '',
      SCREENPLAY,
      'NOTE: The ferry is the same in every scene.',
      'NOTE: Keep the coat.',
      'VESNA: (pre-lap) Four.',
      'VESNA: Always four.',
      'DRAGUTIN: Always.',
      'DRAGUTIN: Late.',
    ].join('\n'));
    expect(r.scenes.length).toBeGreaterThan(0);
    expect(r.warnings.map((x) => x.code)).not.toContain('stage_play_script');
  });

  it('inline speakers with no ACT or SCENE division are not called a stage play (a transcript is not one)', async () => {
    const r = await parseScreenplay([
      'VESNA: The boat is late again.',
      'DRAGUTIN: The boat is always late.',
      'VESNA: Then why do we wait?',
      'DRAGUTIN: Because it comes.',
      '',
    ].join('\n'));
    expect(r.warnings.map((x) => x.code)).not.toContain('stage_play_script');
  });

  it('a content plan with inline speakers and an inserted ACT line is not called a stage play', async () => {
    // v-reel-and-youtube: four inline speakers at 2.0 inline per cued line —
    // above the old threshold of 1.0, so one `ACT ONE` line refused it as a
    // play. The threshold now sits in the measured gap (2.67 .. 27).
    const here = path.dirname(new URL(import.meta.url).pathname);
    const source = await readFile(path.join(here, 'synthetic', 'v-reel-and-youtube', 'script.txt'), 'utf8');
    const at = source.split('\n').findIndex((l) => /^REEL 1\b/.test(l));
    expect(at).toBeGreaterThan(-1);
    const withDivision = [...source.split('\n').slice(0, at), 'ACT ONE', '', ...source.split('\n').slice(at)].join('\n');
    // Read as the plain text it is: a string with no format is sniffed, and
    // this one sniffs as Fountain, which skips recognition altogether.
    const r = await parseScreenplay(withDivision, { format: 'text' });
    expect(r.sourceFormat).toBe('text');
    expect(r.warnings.map((x) => x.code)).not.toContain('stage_play_script');
  });

  it('a chosen heading format skips recognition, as it skips style detection', async () => {
    // The escape hatch if a recogniser is ever wrong about a real screenplay.
    const r = await parseScreenplay(STAGE_PLAY, { forceHeaderStyle: 'custom' });
    expect(r.warnings.map((x) => x.code)).not.toContain('stage_play_script');
    expect(r.warnings.map((x) => x.code)).toContain('style_forced_by_user');
  });
});

describe('a declared format with no scene in it says so', () => {
  /*
   * sniffFormat calls a text file Fountain when a line starts with one of
   * Fountain's marks, and a handle or a hashtag is one. With no scene heading
   * in it the read makes no scene, which is right; it used to say nothing,
   * which read as a confident empty breakdown (v-reel-and-youtube).
   */
  const PLAN = [
    '@vesna.ferry — PLAN, WEEK 3',
    '#ferry #coat',
    '',
    'Three looks, one ferry, the same coat in each.',
    '',
  ].join('\n');

  it('a file sniffed as Fountain makes no scene, and the warning says why it was read as Fountain', async () => {
    const r = await parseScreenplay(PLAN);
    expect(r.sourceFormat).toBe('fountain');
    expect(r.scenes).toEqual([]);
    const said = r.warnings.filter((x) => x.code === 'declared_format_no_scene_heading');
    expect(said).toHaveLength(1);
    expect(said[0]?.message).toContain("because a line begins with one of Fountain's marks");
    expect(said[0]?.severity).toBe('warn');
  });

  it('a file the caller declared as Fountain says it found no heading, without the sniffing reason', async () => {
    const r = await parseScreenplay(PLAN, { format: 'fountain' });
    expect(r.scenes).toEqual([]);
    const said = r.warnings.filter((x) => x.code === 'declared_format_no_scene_heading');
    expect(said).toHaveLength(1);
    expect(said[0]?.message).not.toContain('because');
  });

  it('a Fountain file with a scene heading raises nothing new', async () => {
    const r = await parseScreenplay(['Title: The Ferry', '', 'INT. FERRY - NIGHT', '', 'VESNA waits.', ''].join('\n'));
    expect(r.sourceFormat).toBe('fountain');
    expect(r.scenes).toHaveLength(1);
    expect(r.warnings.map((x) => x.code)).not.toContain('declared_format_no_scene_heading');
  });
});
