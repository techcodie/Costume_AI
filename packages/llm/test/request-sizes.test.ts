/**
 * EVERY REQUEST FITS ONE REQUEST'S BUDGET, AT ITS WORST.
 *
 * A free plan on the compatible service (8,000 tokens a minute per model,
 * measured 22 Dec) refuses outright any one request larger than that, so each
 * capability sizes what it sends to {@link COMPAT_REQUEST_TOKEN_BUDGET}: input
 * estimated high, plus the output it reserves. These are the worst inputs each
 * capability can be given — the largest corpus scene, twelve research sources
 * at full length, a thirty-minute transcript, a sixty-thousand-character
 * script, eight frames, a sixty-scene costume span — in English and in Hindi,
 * which costs more a character.
 *
 * With no budget (Anthropic, the fake) every request is what it was.
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { parseScreenplay } from '@costume/screenplay-parser';

import {
  planResearchRequest, renderResearchQuestion, RESEARCH_ANSWER, RESEARCH_ANSWER_SYSTEM, RESEARCH_SOURCE_CHARS, researchAnswerSchema,
  type ResearchSourceInput,
} from '../src/capabilities.js';
import { LOOK_JSON_SCHEMA, LOOK_OUTPUT_TOKENS, LOOK_SCENE_CHAR_CAP, LOOK_SYSTEM_PROMPT, renderLook, renderLookWithin } from '../src/look.js';
import { PROMPT_VERSION, systemPrompt, renderBatch } from '../src/prompt.js';
import { sceneRequestTokens } from '../src/providers/compat.js';
import { openAiStrictJsonSchema } from '../src/schema.js';
import { COMPAT_REQUEST_TOKEN_BUDGET, estimateRequestTokens, REQUEST_FRAME_TOKENS } from '../src/service-limits.js';
import {
  framesPerRequest, MAX_GARMENT_FRAMES, planVideoAnalysis, planVideoScript, planVideoSpeakers, VIDEO_ANALYSIS, VIDEO_ANALYSIS_SYSTEM,
  VIDEO_SCRIPT, VIDEO_SCRIPT_SYSTEM, VIDEO_SPEAKERS_SYSTEM, VIDEO_TRANSCRIPT_CHARS, videoAnalysisSchema, videoScriptSchema,
  videoSpeakersSchema, type VideoAnalysisResult, type VideoScriptInput,
} from '../src/video-analysis.js';
import type { EvalSceneInput } from '../src/eval-types.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.join(HERE, '..', '..', 'screenplay-parser', 'test', 'corpus', 'scripts');
const BUDGET = COMPAT_REQUEST_TOKEN_BUDGET;

/** What one request comes to: its texts estimated high, the chat framing, and the output it reserves. */
const requestTokens = (texts: readonly string[], output: number): number => estimateRequestTokens(...texts) + REQUEST_FRAME_TOKENS + output;

/** A thirty-minute talk: about 150 words a minute, a timestamped line every ten seconds. Anonymised names only. */
function transcript(minutes: number, line: (i: number) => string): string {
  const out: string[] = [];
  for (let s = 0; s < minutes * 60; s += 10) {
    const who = (s / 10) % 2 === 0 ? 'VESNA' : 'DRAGUTIN MILOSAVLJEVIC';
    out.push(`[${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}] ${who}: ${line(s / 10)}`);
  }
  return out.join('\n');
}
const ENGLISH = transcript(30, (i) => `The coat in take ${i} is the grey wool one with the frayed cuff, and the scarf stays knotted at the throat as before.`);
const HINDI = transcript(30, (i) => `दृश्य ${i} में वही नीली कमीज़ और सूती दुपट्टा है, और बारिश के बाद कपड़े गीले दिखने चाहिए।`);

describe('the breakdown (moods and briefs): one request per scene', () => {
  it('every corpus scene fits one request; the largest is reported', async () => {
    let largest = { file: '', chars: 0, tokens: 0 };
    let scenes = 0;
    for (const file of (await readdir(CORPUS)).sort()) {
      const ext = path.extname(file).slice(1);
      const format = ext === 'pdf' ? 'pdf' : ext === 'fdx' ? 'fdx' : ext === 'fountain' ? 'fountain' : ext === 'txt' ? 'text' : null;
      if (format === null) continue;
      let parsed;
      try {
        parsed = await parseScreenplay(new Uint8Array(await readFile(path.join(CORPUS, file))), { format });
      } catch {
        continue; // a fixture that is meant to be refused has no scenes to send
      }
      for (const s of parsed.scenes) {
        const input: EvalSceneInput = {
          slug: s.slug, body: s.body, timeOfDay: s.timeOfDay, pageCount: 1,
          speakingCharacters: s.characters.map((c) => ({ cue: c.cue, physicallyPresent: c.physicallyPresent })),
        };
        const tokens = sceneRequestTokens(input, PROMPT_VERSION);
        scenes += 1;
        expect(tokens, `${file}: ${s.slug}`).toBeLessThanOrEqual(BUDGET);
        if (tokens > largest.tokens) largest = { file, chars: s.body.length, tokens };
      }
    }
    expect(scenes).toBeGreaterThan(100);
    console.log(`  ${scenes} corpus scenes; the largest request is ${largest.tokens} tokens estimated (${largest.file}, ${largest.chars}-character scene), budget ${BUDGET}`);
  });

  it('the estimate shown before a run counts the request the adapter sends', () => {
    const input: EvalSceneInput = { slug: 'INT. WAR ROOM - NIGHT', body: 'VESNA studies the map.', speakingCharacters: [], timeOfDay: 'NIGHT', pageCount: 1 };
    const sent = [systemPrompt(PROMPT_VERSION), JSON.stringify(openAiStrictJsonSchema(false)), renderBatch([{ ref: 's0', input }], false)];
    expect(sceneRequestTokens(input, PROMPT_VERSION)).toBe(requestTokens(sent, 300 * 1.25 + 512));
  });

  it('a scene of 30,000 characters does not fit, so it is not sent (compat.test.ts sees that on the wire)', () => {
    const body = 'VESNA crosses the yard in the rain, coat open, and stops at the gate. '.repeat(430);
    expect(body.length).toBeGreaterThan(30_000);
    expect(sceneRequestTokens({ slug: 'EXT. YARD - NIGHT', body, speakingCharacters: [], timeOfDay: 'NIGHT', pageCount: 1 }, PROMPT_VERSION)).toBeGreaterThan(BUDGET);
  });
});

describe('research answers: twelve sources at full length', () => {
  const sources = (text: (i: number) => string): ResearchSourceInput[] =>
    Array.from({ length: 12 }, (_, i) => ({ label: `S${i + 1}`, kind: 'Glossary', title: `Entry ${i + 1}`, text: text(i) }));
  const english = sources((i) => `Khadi entry ${i}: hand-spun, hand-woven cotton, aged for screen by washing and sun. `.repeat(60));
  const hindi = sources((i) => `खादी ${i}: हाथ से काता और बुना सूती कपड़ा, धूप और धुलाई से पुराना दिखाया जाता है। `.repeat(60));

  it('every source is still sent, each cut evenly, and the whole fits', () => {
    for (const set of [english, hindi]) {
      const plan = planResearchRequest('How is khadi aged for screen?', set, BUDGET);
      const tokens = requestTokens([RESEARCH_ANSWER_SYSTEM, JSON.stringify(researchAnswerSchema(set.map((s) => s.label))), plan.user], plan.maxOutputTokens);
      expect(tokens).toBeLessThanOrEqual(BUDGET);
      for (const s of set) expect(plan.user).toContain(`[${s.label}]`);
      expect(Math.min(...plan.sourceChars)).toBeGreaterThan(100);
    }
  });

  it('a short source keeps all of its text; only the long ones are cut', () => {
    const mixed = [{ label: 'S1', kind: 'Note', title: 'Short', text: 'Hand-spun cotton.' }, ...english.slice(1)];
    const plan = planResearchRequest('What is khadi?', mixed, BUDGET);
    expect(plan.user).toContain('Hand-spun cotton.\n');
    expect(plan.sourceChars[1]).toBeLessThan(RESEARCH_SOURCE_CHARS);
  });

  it('with no budget the request is what it was', () => {
    const plan = planResearchRequest('What is khadi?', english, null);
    expect(plan.user).toBe(renderResearchQuestion('What is khadi?', english));
    expect(plan.maxOutputTokens).toBe(RESEARCH_ANSWER.maxOutputTokens);
  });
});

describe('video analysis and speakers: a thirty-minute transcript', () => {
  it('is about 27,000 characters in English — over what fits, so the first part is read and the page is told how much', () => {
    expect(ENGLISH.length).toBeGreaterThan(VIDEO_TRANSCRIPT_CHARS);
    for (const [text, system, schema, plan] of [
      [ENGLISH, VIDEO_ANALYSIS_SYSTEM, videoAnalysisSchema(), planVideoAnalysis(ENGLISH, BUDGET)],
      [ENGLISH, VIDEO_SPEAKERS_SYSTEM, videoSpeakersSchema(), planVideoSpeakers(ENGLISH, BUDGET)],
      [HINDI, VIDEO_ANALYSIS_SYSTEM, videoAnalysisSchema(), planVideoAnalysis(HINDI, BUDGET)],
      [HINDI, VIDEO_SPEAKERS_SYSTEM, videoSpeakersSchema(), planVideoSpeakers(HINDI, BUDGET)],
    ] as const) {
      expect(requestTokens([system, JSON.stringify(schema), plan.user], plan.maxOutputTokens)).toBeLessThanOrEqual(BUDGET);
      expect(plan.read.trimmed).toBe(true);
      expect(plan.read.totalChars).toBe(text.length);
      expect(plan.read.readChars).toBeGreaterThan(1_000);
      expect(plan.read.readChars).toBeLessThan(text.length);
      // The cut falls at the end of a line: the last line read is whole.
      expect(text.slice(0, plan.read.readChars + 1).endsWith('\n')).toBe(true);
    }
  });

  it('with no budget, the 24,000 characters it always read, and the output it always reserved', () => {
    const plan = planVideoAnalysis(ENGLISH, null);
    expect(plan.maxOutputTokens).toBe(VIDEO_ANALYSIS.maxOutputTokens);
    expect(plan.read.readChars).toBeGreaterThan(VIDEO_TRANSCRIPT_CHARS * 0.8);
    expect(plan.read.readChars).toBeLessThanOrEqual(VIDEO_TRANSCRIPT_CHARS);
  });
});

describe('video script', () => {
  const analysis: VideoAnalysisResult = {
    summary: 'A long conversation about wardrobe for a period drama. '.repeat(25),
    tone: 'warm', form: 'interview', audience: 'crew',
    themes: Array.from({ length: 10 }, (_, i) => ({ title: `Theme ${i}`, note: 'Wool, rain, and repair. '.repeat(10) })),
    structure: Array.from({ length: 12 }, (_, i) => ({ label: `Part ${i}`, at: `${i}:00`, note: 'They move to the next costume. '.repeat(5) })),
    moments: Array.from({ length: 20 }, (_, i) => ({ at: `${i}:30`, what: 'VESNA holds up the coat. '.repeat(4) })),
    costume: Array.from({ length: 12 }, () => 'Grey wool coat, frayed cuff, knotted scarf.'),
  };
  const speakers = Array.from({ length: 6 }, (_, i) => ({ label: `Speaker ${i}`, role: 'designer', evidence: 'Names the fabric each time. '.repeat(4) }));
  const base: VideoScriptInput = { format: 'Short film', remarks: 'Keep it tight.', transcript: ENGLISH, analysis, speakers, revise: null };

  it('a new script from every input fits: the transcript takes what is left, and a length is asked for', () => {
    const plan = planVideoScript(base, BUDGET);
    expect(plan.kind).toBe('send');
    if (plan.kind !== 'send') return;
    expect(requestTokens([VIDEO_SCRIPT_SYSTEM, JSON.stringify(videoScriptSchema()), plan.user], plan.maxOutputTokens)).toBeLessThanOrEqual(BUDGET);
    expect(plan.maxOutputTokens).toBeGreaterThanOrEqual(3_000);
    expect(plan.user).toMatch(/LENGTH: at most about [\d,]+ words/);
    expect(plan.read.trimmed).toBe(true);
  });

  it('revising a script of 60,000 characters is refused before anything is sent, saying how much can be revised', () => {
    const plan = planVideoScript({ ...base, transcript: null, analysis: null, speakers: null, revise: 'VESNA: The coat stays.\n'.repeat(2_610) }, BUDGET);
    expect(plan.kind).toBe('too_long');
    if (plan.kind !== 'too_long') return;
    expect(plan.message).toMatch(/^The current script is too long to revise in one request to the AI service: about [\d,]+ characters can be revised at once, and it has 60,030\. Nothing was sent\./);
    expect(plan.requestedTokens).toBeGreaterThan(plan.budgetTokens);
  });

  it('revising a short script fits, with room to write it all again', () => {
    const revise = 'VESNA: The coat stays.\n'.repeat(40);
    const plan = planVideoScript({ ...base, revise }, BUDGET);
    expect(plan.kind).toBe('send');
    if (plan.kind !== 'send') return;
    expect(plan.maxOutputTokens).toBeGreaterThan(estimateRequestTokens(revise));
    expect(requestTokens([VIDEO_SCRIPT_SYSTEM, JSON.stringify(videoScriptSchema()), plan.user], plan.maxOutputTokens)).toBeLessThanOrEqual(BUDGET);
  });

  it('with no budget the request is what it was', () => {
    const plan = planVideoScript(base, null);
    expect(plan.kind === 'send' ? plan.maxOutputTokens : 0).toBe(VIDEO_SCRIPT.maxOutputTokens);
    expect(plan.kind === 'send' ? plan.user : '').not.toContain('LENGTH:');
  });
});

describe('video garments: frames in groups that fit', () => {
  it('a budget of 7,000 takes a group of a few frames at a time, so eight go in more than one request', () => {
    const per = framesPerRequest(BUDGET);
    expect(per).toBeGreaterThanOrEqual(1);
    expect(per).toBeLessThan(MAX_GARMENT_FRAMES);
    // Measured: one 1280x720 frame and this prompt came to 968 input tokens; the estimate allows 1,000 a frame.
    expect(Math.ceil(MAX_GARMENT_FRAMES / per)).toBeGreaterThanOrEqual(2);
  });

  it('with no budget all eight go together, as before', () => {
    expect(framesPerRequest(null)).toBe(MAX_GARMENT_FRAMES);
  });

  it('a group is never more pictures than the model takes in one request, whatever the budget allows', () => {
    // Measured 22 Dec: five frames inside the token budget were refused by a model that reads at most three.
    expect(framesPerRequest(BUDGET)).toBeGreaterThan(3);
    expect(framesPerRequest(BUDGET, 3)).toBe(3);
    expect(framesPerRequest(null, 3)).toBe(3);
    expect(framesPerRequest(BUDGET, 1)).toBe(1);
    expect(framesPerRequest(BUDGET, 0)).toBe(1);
    expect(framesPerRequest(null, 50)).toBe(MAX_GARMENT_FRAMES);
    expect(framesPerRequest(BUDGET, 50)).toBe(framesPerRequest(BUDGET));
  });
});

describe('a look: one costume across its span', () => {
  const span = (n: number, body: string) => ({
    character: 'VESNA',
    scenes: Array.from({ length: n }, (_, i) => ({ slug: `INT. WAR ROOM - NIGHT (${i + 1})`, body })),
  });

  it('a sixty-scene span of full scenes is read across every scene, each cut shorter, and the cut is counted', () => {
    const input = span(60, 'VESNA in the grey wool coat, collar up, at the map table. '.repeat(60));
    const r = renderLookWithin(input, BUDGET);
    expect(requestTokens([LOOK_SYSTEM_PROMPT, JSON.stringify(LOOK_JSON_SCHEMA), r.text], LOOK_OUTPUT_TOKENS)).toBeLessThanOrEqual(BUDGET);
    expect(r.sceneCharCap).toBeLessThan(LOOK_SCENE_CHAR_CAP);
    expect(r.truncatedChars).toBeGreaterThan(0);
    for (let i = 1; i <= 60; i += 1) expect(r.text).toContain(`(${i})`);
  });

  it('a short span is not cut at all', () => {
    const input = span(2, 'VESNA buttons the coat.');
    const r = renderLookWithin(input, BUDGET);
    expect(r.text).toBe(renderLook(input).text);
    expect(r.truncatedChars).toBe(0);
  });

  it('with no budget the request is what it was', () => {
    const input = span(30, 'x'.repeat(4_000));
    expect(renderLookWithin(input, null)).toEqual({ ...renderLook(input), sceneCharCap: LOOK_SCENE_CHAR_CAP });
  });
});
