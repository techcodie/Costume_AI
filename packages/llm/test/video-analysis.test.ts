/**
 * SIR'S VIDEO ANALYSIS (src/video-analysis.ts): what each of its three model
 * calls sends, and what it refuses.
 *
 * The request is read off a stubbed `fetch` with a test key, as
 * capabilities.test.ts does; the fake is driven with LLM_PROVIDER unset. The
 * sample transcript uses the anonymised corpus names, never a real script's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setFakeJsonPlan } from '../src/providers/fake-json.js';
import {
  MAX_GARMENT_FRAMES, VIDEO_ANALYSIS, VIDEO_GARMENTS, VIDEO_SCRIPT, VIDEO_SCRIPT_FORMATS, VIDEO_SPEAKERS, VIDEO_TRANSCRIPT_CHARS,
  checkVideoAnalysis, checkVideoGarments, checkVideoScript, checkVideoSpeakers, renderVideoScriptUser, runVideoAnalysis,
  runVideoGarments, runVideoScript, runVideoSpeakers, transcriptForModel, videoAnalysisSchema, videoGarmentsSchema, videoSpeakersSchema,
  type VideoAnalysisResult,
} from '../src/video-analysis.js';

const TRANSCRIPT = [
  '[00:03] VESNA: You wore the grey coat again.',
  '[00:08] DRAGUTIN MILOSAVLJEVIC: It is the only coat that was issued to me.',
  '[00:15] VESNA: Then keep the scarf off the table.',
].join('\n');

const ANALYSIS: VideoAnalysisResult = {
  summary: 'Two people argue about a coat.', tone: 'tense', form: 'drama', audience: 'adults',
  themes: [{ title: 'Uniform', note: 'Clothes as orders.' }],
  structure: [{ label: 'Opening', at: '00:03', note: 'The coat.' }],
  moments: [{ at: '00:08', what: 'The coat was issued.' }],
  costume: ['A grey issued coat; a scarf.'],
};

describe('checkVideoAnalysis', () => {
  it('accepts a whole analysis, trimmed', () => {
    const r = checkVideoAnalysis({ ...ANALYSIS, summary: '  Two people argue about a coat.  ' });
    expect(r).toEqual({ ok: true, value: ANALYSIS });
  });

  it('refuses an empty summary, a list longer than asked for, and a theme with no title, each by its reason', () => {
    const r = checkVideoAnalysis({
      ...ANALYSIS, summary: ' ',
      moments: Array.from({ length: 21 }, () => ({ at: '00:03', what: 'x' })),
      themes: [{ title: '', note: 'x' }],
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems).toEqual(expect.arrayContaining([
      "the answer's summary is empty", 'the answer has 21 moments; at most 20 are kept', "theme 1's title is empty",
    ]));
  });

  it('refuses what is not an object', () => {
    expect(checkVideoAnalysis([ANALYSIS])).toEqual({ ok: false, problems: ['the answer was not a JSON object'] });
  });
});

describe('checkVideoSpeakers', () => {
  const two = [{ label: 'VESNA', role: 'questioner', evidence: 'named' }, { label: 'The officer', role: 'answers', evidence: 'issued coat' }];

  it('accepts a count that is the number listed, with its confidence', () => {
    expect(checkVideoSpeakers({ count: 2, confidence: 'medium', speakers: two })).toEqual({ ok: true, value: { count: 2, confidence: 'medium', speakers: two } });
  });

  it('REFUSES a count that is not the number of people listed: two figures for one fact', () => {
    const r = checkVideoSpeakers({ count: 3, confidence: 'high', speakers: two });
    expect(r).toEqual({ ok: false, problems: ['the answer counts 3 speakers and lists 2'] });
  });

  it('refuses one person listed twice, a confidence outside the three, and a count that is not whole', () => {
    expect(checkVideoSpeakers({ count: 2, confidence: 'low', speakers: [two[0], { ...two[0], label: 'vesna' }] }))
      .toEqual({ ok: false, problems: ['the answer lists "vesna" twice'] });
    expect(checkVideoSpeakers({ count: 2, confidence: 'sure', speakers: two })).toEqual({ ok: false, problems: ['the confidence is not low, medium or high'] });
    expect(checkVideoSpeakers({ count: 1.5, confidence: 'low', speakers: two }).ok).toBe(false);
  });
});

describe('checkVideoScript', () => {
  it('keeps the script trimmed, and refuses none', () => {
    expect(checkVideoScript({ script: '\nINT. ROOM - NIGHT\n' })).toEqual({ ok: true, value: { script: 'INT. ROOM - NIGHT' } });
    expect(checkVideoScript({ script: '  ' })).toEqual({ ok: false, problems: ['the answer has no script'] });
  });
});

describe('what the model reads', () => {
  it('cuts a transcript at his 24,000 characters and says that it did', () => {
    const long = 'x'.repeat(VIDEO_TRANSCRIPT_CHARS + 10);
    const cut = transcriptForModel(long);
    expect(cut.text === 'x'.repeat(VIDEO_TRANSCRIPT_CHARS)).toBe(true);
    expect({ trimmed: cut.trimmed, readChars: cut.readChars, totalChars: cut.totalChars })
      .toEqual({ trimmed: true, readChars: VIDEO_TRANSCRIPT_CHARS, totalChars: VIDEO_TRANSCRIPT_CHARS + 10 });
    expect(transcriptForModel(TRANSCRIPT)).toEqual({ text: TRANSCRIPT, trimmed: false, readChars: TRANSCRIPT.length, totalChars: TRANSCRIPT.length });
  });

  it('sends the transcript as fenced material, and only the inputs chosen', () => {
    const user = renderVideoScriptUser({ format: 'Short film', remarks: 'Darker,\nshorter.', transcript: TRANSCRIPT, analysis: null, speakers: null, revise: null });
    expect(user).toContain('FORMAT: Short film');
    expect(user).toContain('REMARKS: Darker, shorter.');
    expect(user).toContain(`<<<TRANSCRIPT\n${TRANSCRIPT}\nTRANSCRIPT>>>`);
    expect(user).not.toContain('ANALYSIS');
    expect(user).not.toContain('CURRENT SCRIPT');
    const revise = renderVideoScriptUser({ format: 'Song', remarks: null, transcript: null, analysis: ANALYSIS, speakers: null, revise: 'VERSE ONE' });
    expect(revise).toContain('REMARKS: none');
    expect(revise).toContain('<<<CURRENT SCRIPT\nVERSE ONE\nCURRENT SCRIPT>>>');
    expect(revise).not.toContain('<<<TRANSCRIPT');
  });

  it('offers his nine formats, in his order', () => {
    expect(VIDEO_SCRIPT_FORMATS).toEqual(['Web series episode', 'Song', 'Short film', 'Ad film', 'Podcast episode', 'Reel / short', 'Stage play', 'Documentary narration', 'Custom']);
  });
});

describe('on the wire (fetch stubbed, a test key)', () => {
  const env = { ...process.env };
  let bodies: Record<string, unknown>[] = [];
  const answer = (json: unknown): void => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return new Response(JSON.stringify({
        model: 'claude-sonnet-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(json) }],
        usage: { input_tokens: 2_000, output_tokens: 300 },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }));
  };
  beforeEach(() => {
    bodies = [];
    process.env['LLM_PROVIDER'] = 'anthropic';
    process.env['ANTHROPIC_API_KEY'] = 'test-key-not-real-0000';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...env };
  });

  it('the analysis goes to Sonnet 5.5 at medium effort with its schema, and is priced', async () => {
    answer(ANALYSIS);
    const outcome = await runVideoAnalysis(TRANSCRIPT);
    expect(bodies[0]?.['model']).toBe(VIDEO_ANALYSIS.model);
    expect(bodies[0]?.['output_config']).toEqual({ format: { type: 'json_schema', schema: videoAnalysisSchema() }, effort: 'medium' });
    expect(outcome.kind).toBe('answered');
    expect(outcome.trimmed).toBe(false);
    expect(outcome.call.costUsd).not.toBeNull();
  });

  it('a speaker estimate whose count disagrees with its list is refused, and its cost still reported', async () => {
    answer({ count: 4, confidence: 'high', speakers: [{ label: 'VESNA', role: 'x', evidence: 'y' }] });
    const outcome = await runVideoSpeakers(TRANSCRIPT);
    expect(bodies[0]?.['output_config']).toEqual({ format: { type: 'json_schema', schema: videoSpeakersSchema() }, effort: VIDEO_SPEAKERS.effort });
    expect(outcome.kind).toBe('refused');
    expect(outcome.call.costUsd).not.toBeNull();
  });

  it('the script asks for its long output', async () => {
    answer({ script: 'INT. ROOM - NIGHT' });
    const outcome = await runVideoScript({ format: 'Stage play', remarks: null, transcript: TRANSCRIPT, analysis: null, speakers: null, revise: null });
    expect(bodies[0]?.['max_tokens']).toBe(VIDEO_SCRIPT.maxOutputTokens);
    expect(outcome.kind === 'answered' && outcome.value.script).toBe('INT. ROOM - NIGHT');
  });
});

describe('the fake (LLM_PROVIDER unset, outside production)', () => {
  const env = { ...process.env };
  beforeEach(() => { delete process.env['LLM_PROVIDER']; delete process.env['NODE_ENV']; });
  afterEach(() => { process.env = { ...env }; setFakeJsonPlan(null); });

  it('answers each call from what the message carries, says it is the fake, and costs a known zero', async () => {
    const analysis = await runVideoAnalysis(TRANSCRIPT);
    expect(analysis.kind).toBe('answered');
    if (analysis.kind !== 'answered') return;
    expect(analysis.call.model).toBe('fake');
    expect(analysis.call.costUsd).toBe(0);
    expect(analysis.value.summary).toBe('FAKE ANALYSIS, no model ran: a transcript of 3 lines.');
    expect(analysis.value.moments[0]?.at).toBe('00:03');

    const speakers = await runVideoSpeakers(TRANSCRIPT);
    expect(speakers.kind === 'answered' && speakers.value.speakers.map((s) => s.label)).toEqual(['VESNA', 'DRAGUTIN MILOSAVLJEVIC']);

    const script = await runVideoScript({ format: 'Ad film', remarks: 'Thirty seconds, one coat.', transcript: TRANSCRIPT, analysis: null, speakers: null, revise: 'OLD' });
    expect(script.kind).toBe('answered');
    if (script.kind !== 'answered') return;
    expect(script.value.script).toContain('Format: Ad film');
    expect(script.value.script).toContain('Remarks: Thirty seconds, one coat.');
    expect(script.value.script).toContain('Revised from the current script.');
    expect(script.value.script).toContain('Transcript lines read: 3.');
  });

  it('a planned mismatch drives the refusal through the fake too', async () => {
    setFakeJsonPlan({ draws: [{ speakerCount: 9 }] });
    const r = await runVideoSpeakers(TRANSCRIPT);
    expect(r.kind).toBe('refused');
    if (r.kind === 'refused') expect(r.problems).toEqual(['the answer counts 9 speakers and lists 2']);
  });
});

describe('video.garments: what a model sees in the frames', () => {
  const env = { ...process.env };
  const FRAMES = [
    { label: 'F1', atMs: 3_000, mediaType: 'image/jpeg' as const, base64: '/9j/AAAA' },
    { label: 'F2', atMs: 15_500, mediaType: 'image/png' as const, base64: 'iVBORw0K' },
  ];
  afterEach(() => { vi.unstubAllGlobals(); process.env = { ...env }; });

  it('refuses an answer that names a frame not sent, gives one twice, or leaves one out', () => {
    const r = checkVideoGarments({ frames: [
      { label: 'F1', garments: [{ category: 'Top', type: 'shirt', colour: 'grey', pattern: '', fabric: '' }] },
      { label: 'f1', garments: [] },
      { label: 'F9', garments: [] },
    ] }, ['F1', 'F2']);
    expect(r).toEqual({ ok: false, problems: ['the answer gives F1 twice', 'frame 3 is labelled "F9", which was not sent', 'the answer leaves out F2'] });
  });

  it('keeps an empty word as null, so "could not see it" is not an empty string on the page', () => {
    const r = checkVideoGarments({ frames: [
      { label: 'F1', garments: [{ category: 'Footwear', type: 'boots', colour: '', pattern: ' ', fabric: 'leather' }] },
    ] }, ['F1']);
    expect(r).toEqual({ ok: true, value: { frames: [{ label: 'F1', garments: [{ category: 'Footwear', type: 'boots', colour: null, pattern: null, fabric: 'leather' }] }] } });
  });

  it('on Anthropic each picture goes as a base64 image block after its label, with the schema of THESE labels', async () => {
    process.env['LLM_PROVIDER'] = 'anthropic';
    process.env['ANTHROPIC_API_KEY'] = 'test-key-not-real-0000';
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return new Response(JSON.stringify({
        model: 'claude-sonnet-5-5', stop_reason: 'end_turn',
        content: [{ type: 'text', text: JSON.stringify({ frames: [{ label: 'F1', garments: [] }, { label: 'F2', garments: [] }] }) }],
        usage: { input_tokens: 2_000, output_tokens: 40 },
      }), { status: 200 });
    }));
    const outcome = await runVideoGarments(FRAMES);
    expect(outcome.kind).toBe('answered');
    const body = bodies[0] as { model: string; output_config: unknown; messages: { content: unknown[] }[] };
    expect(body.model).toBe(VIDEO_GARMENTS.model);
    expect(body.output_config).toEqual({ format: { type: 'json_schema', schema: videoGarmentsSchema(['F1', 'F2']) }, effort: 'low' });
    expect(body.messages[0]?.content.slice(0, 2)).toEqual([
      { type: 'text', text: 'Picture F1:' },
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: '/9j/AAAA' } },
    ]);
  });

  it('the fake answers every frame by its label and says no model looked', async () => {
    delete process.env['LLM_PROVIDER'];
    delete process.env['NODE_ENV'];
    const outcome = await runVideoGarments(FRAMES);
    expect(outcome.kind).toBe('answered');
    if (outcome.kind !== 'answered') return;
    expect(outcome.call).toMatchObject({ model: 'fake', provider: 'fake', costUsd: 0 });
    expect(outcome.value.frames.map((f) => f.label)).toEqual(['F1', 'F2']);
    expect(outcome.value.frames[0]?.garments[0]?.fabric).toBe('FAKE: no model looked');
  });

  it('takes 1 to MAX_GARMENT_FRAMES frames and throws on anything else, before any call', async () => {
    await expect(runVideoGarments([])).rejects.toThrow(/1 to 8 frames/);
    const many = Array.from({ length: MAX_GARMENT_FRAMES + 1 }, (_, i) => ({ ...FRAMES[0], label: `F${i + 1}` }) as (typeof FRAMES)[number]);
    await expect(runVideoGarments(many)).rejects.toThrow(/given 9/);
  });
});
