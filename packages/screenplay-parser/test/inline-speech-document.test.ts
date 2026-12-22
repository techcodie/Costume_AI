/**
 * A DOCUMENT WITH NEITHER OF A SCREENPLAY'S MARKS IS REFUSED BY NAME.
 *
 * A screenplay has scene headings, and puts each speech under a cue of its
 * own. A creator's content plan (synthetic v-reel-and-youtube) has neither:
 * `SHOT n` and `[mm:ss]` labels, and every speech typed after the name on the
 * same line. Read as a screenplay its PDF became five SHOT scenes with five
 * timestamps for a cast, and not one of its four speakers — a confident
 * breakdown of a document that is not a screenplay.
 *
 * The rule (not-a-screenplay.ts, INLINE SPEECH): no screenplay heading of any
 * style, at least two speakers each speaking inline more than once, and more
 * inline speech than cued speech. Each half is tested alone below, so neither
 * carries the other.
 *
 * Sources are invented, in the corpus's anonymised vocabulary.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import type { ParseResult } from '../src/index.js';
import { withDisabled } from '../src/mutation.js';
import { renderTextToPdf } from './tools/render-pdf.js';

const CODE = 'inline_speech_no_headings';
const CUE = ' '.repeat(22);
const DIALOGUE = ' '.repeat(10);

const PLAN = [
  'VESNA STYLES — CONTENT PLAN, WEEK 12',
  '',
  'SHOT 1 (0-3s) — HOOK',
  'On screen: VESNA',
  'Vesna on the quay, a long grey wool coat over one arm.',
  'VESNA (to camera): One coat. Three ways.',
  '',
  'SHOT 2 (3-12s) — BELTED',
  'On screen: VESNA, ALEXEI',
  'The coat belted at the waist. Alexei, in a ticket inspector\'s cap, holds a mirror.',
  'ALEXEI: Tickets, please.',
  'VESNA: Not now, Alexei.',
  '',
  '[00:00] INTRO',
  'On screen: VESNA, ALEXEI',
  'A bench by the ferry. Vesna in the grey coat over a striped shirt.',
  'VESNA (to camera): This week Alexei chooses what I wear.',
  'ALEXEI: Only the coat.',
  '',
].join('\n');

let dir = '';
const results = new Map<string, ParseResult>();

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'inline-speech-'));
  const pdf = path.join(dir, 'plan.pdf');
  await renderTextToPdf(PLAN, pdf);
  results.set('text', await parseScreenplay(PLAN));
  results.set('pdf', await parseScreenplay(new Uint8Array(await readFile(pdf))));
});
afterAll(async () => { if (dir !== '') await rm(dir, { recursive: true, force: true }); });

const get = (key: string): ParseResult => {
  const r = results.get(key);
  if (r === undefined) throw new Error(`no parse for ${key}`);
  return r;
};

describe.each(['text', 'pdf'])('a content plan (%s) is refused by name', (key) => {
  it('returns no scenes and no cast', () => {
    const r = get(key);
    expect(r.sourceFormat).toBe(key);
    expect(r.scenes).toEqual([]);
    expect(r.characters).toEqual([]);
    expect(r.profile.style).toBe('none');
  });

  it('says so once, as a visible warning, and blames nothing else', () => {
    const r = get(key);
    const w = r.warnings.filter((x) => x.code === CODE);
    expect(w).toHaveLength(1);
    expect(w[0]?.severity).toBe('warn');
    expect(w[0]?.message).toMatch(/Scene Studio reads screenplays/);
    const codes = r.warnings.map((x) => x.code);
    expect(codes).not.toContain('stage_play_script');
    expect(codes).not.toContain('no_header_style_detected');
    expect(codes).not.toContain('whole_document_one_scene');
  });

  it('unrefused, it is read as a screenplay with a label or a timestamp in its cast', async () => {
    const input = key === 'text' ? PLAN : new Uint8Array(await readFile(path.join(dir, 'plan.pdf')));
    const r = await withDisabled('refuse:inline-speech', () => parseScreenplay(input));
    expect(r.scenes.length + r.characters.length).toBeGreaterThan(0);
  });
});

describe('each half of the rule is required', () => {
  const codes = async (source: string): Promise<string[]> =>
    (await parseScreenplay(source, { format: 'text' })).warnings.map((x) => x.code);

  it('inline speech under screenplay headings is a screenplay (colon dialogue), not refused', async () => {
    const source = PLAN
      .replace('SHOT 1 (0-3s) — HOOK', 'EXT. QUAY - DAY')
      .replace('SHOT 2 (3-12s) — BELTED', 'INT. FERRY CABIN - DAY')
      .replace('[00:00] INTRO', 'EXT. FERRY DECK - NIGHT');
    expect(await codes(source)).not.toContain(CODE);
  });

  it('bare location headings with cued speech are not refused', async () => {
    const source = [
      'HARBOUR OFFICE - NIGHT', '', 'Vesna files a manifest.', '',
      `${CUE}VESNA`, `${DIALOGUE}The boat is late again.`, '',
      `${CUE}ALEXEI`, `${DIALOGUE}It is always late.`, '',
      'QUAY - DAWN', '', 'Alexei in oilskins.', '',
      `${CUE}ALEXEI`, `${DIALOGUE}Tickets.`, '',
      `${CUE}VESNA`, `${DIALOGUE}I have a season pass.`, '',
      'HARBOUR OFFICE - NIGHT', '', 'The office again.', '',
      `${CUE}VESNA`, `${DIALOGUE}Still late.`, '',
    ].join('\n');
    expect(await codes(source)).not.toContain(CODE);
  });

  it('ONE inline speaker is not an exchange: a recurring `NOTE:` is not refused', async () => {
    const source = [
      'NOTE: The coat is grey in every look.', '',
      'Vesna on the quay.', '',
      'NOTE: Keep the brooch.', '',
      'NOTE: The belt is brown leather.', '',
    ].join('\n');
    expect(await codes(source)).not.toContain(CODE);
  });

  it('as much cued speech as inline speech is not "more inline": not refused', async () => {
    const source = [
      'VESNA: The boat is late again.',
      'ALEXEI: It is always late.',
      'VESNA: Then why do we wait?',
      'ALEXEI: Because it comes.',
      '',
      `${CUE}VESNA`, `${DIALOGUE}Four hours.`, '',
      `${CUE}ALEXEI`, `${DIALOGUE}Five.`, '',
      `${CUE}VESNA`, `${DIALOGUE}Six, then.`, '',
      `${CUE}ALEXEI`, `${DIALOGUE}Then home.`, '',
    ].join('\n');
    const r = await parseScreenplay(source, { format: 'text' });
    const cued = r.lines.filter((l) => l.type === 'character').length;
    // The premise, asserted: four inline lines and four cues, so the tie is what is tested.
    expect(cued).toBe(4);
    expect(r.warnings.map((x) => x.code)).not.toContain(CODE);
  });

  it('a chosen heading format skips recognition, as it skips style detection', async () => {
    const r = await parseScreenplay(PLAN, { forceHeaderStyle: 'custom' });
    expect(r.warnings.map((x) => x.code)).not.toContain(CODE);
    expect(r.warnings.map((x) => x.code)).toContain('style_forced_by_user');
  });
});
