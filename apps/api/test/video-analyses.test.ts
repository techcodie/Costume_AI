/**
 * SIR'S 7 DECEMBER VIDEO ANALYSIS (routes/video-analyses.ts, table 0183).
 *
 * Pinned here:
 *   - an analysis is saved, listed, read, changed field by field and deleted,
 *     and the video itself is never stored: a YouTube id (never a link) or a
 *     file's name (never a path);
 *   - what a model writes is written only by its run: sending `analysis`,
 *     `speakers`, `garments` or `scriptBy` is refused by name;
 *   - each run reads the SAVED transcript, is labelled with the model that
 *     wrote it (here the FAKE), says when the transcript has changed since, and
 *     is recorded as spend of kind video_analysis — a refused answer too;
 *   - the month's AI budget stops every run with the renewal date, and a
 *     provider that cannot run is a 503 that says so;
 *   - a person editing a model's script is recorded as an edit;
 *   - another studio reads, lists, changes and deletes none of it (the
 *     database tier; nothing here touches storage), and a viewer writes none;
 *   - Video transcription's transcripts come back as text to import.
 *
 * The sample lines use the anonymised corpus names, never a real script's.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';
import { setFakeJsonPlan } from '@costume/llm';

import { buildServer } from '../src/app.js';
import type { VideoAnalysisDto, VideoAnalysisListItem } from '../src/routes/video-analyses.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';
import { answer, PER_DAY, SAID, startFakeCompat, TOO_LARGE, useCompat, type FakeCompat } from './fake-compat.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7';
const OTHER = 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b7b7';

const TRANSCRIPT = [
  '[00:03] VESNA: You wore the grey coat again.',
  '[00:08] DRAGUTIN MILOSAVLJEVIC: It is the only coat that was issued to me.',
  '[00:15] VESNA: Then keep the scarf off the table.',
].join('\n');

let app: FastifyInstance;
let owner: postgres.Sql;
let compat: FakeCompat;
const users: Record<'designer' | 'viewer' | 'other', string> = { designer: '', viewer: '', other: '' };

type Who = keyof typeof users;
const call = (who: Who, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) => app.inject({
  method, url,
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[who] })}`, 'x-org-id': who === 'other' ? OTHER : ORG },
  ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
});
const spend = async (): Promise<number> => {
  const [row] = await owner<{ n: number }[]>`select count(*)::int as n from usage_events where org_id = ${ORG} and kind = 'video_analysis'`;
  return row?.n ?? 0;
};
const create = async (body: Record<string, unknown>): Promise<VideoAnalysisDto> => {
  const r = await call('designer', 'POST', '/v1/video-analyses', body);
  expect(r.statusCode, r.body).toBe(201);
  return (r.json() as { analysis: VideoAnalysisDto }).analysis;
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG, 'Video Co'], [OTHER, 'Other Pictures']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  for (const [who, org, role] of [['designer', ORG, 'designer'], ['viewer', ORG, 'viewer'], ['other', OTHER, 'designer']] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@video.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who]}::uuid, ${role})`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
  compat = await startFakeCompat();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
  await compat.close();
});

afterEach(() => { setFakeJsonPlan(null); });

describe('saved work', () => {
  it('saves, lists, reads, changes only what is sent, and deletes', async () => {
    const a = await create({ title: 'Costume test, act two', sourceKind: 'youtube', youtubeId: 'abc_DEF-123', transcript: TRANSCRIPT, format: 'Short film' });
    expect(a).toMatchObject({ title: 'Costume test, act two', sourceKind: 'youtube', youtubeId: 'abc_DEF-123', fileName: null, transcript: TRANSCRIPT, format: 'Short film', analysis: null, speakers: null, script: null, scriptBy: null });

    const list = (await call('designer', 'GET', '/v1/video-analyses')).json() as { analyses: VideoAnalysisListItem[] };
    expect(list.analyses.find((x) => x.id === a.id)).toMatchObject({ title: 'Costume test, act two', hasTranscript: true, hasAnalysis: false, hasScript: false });

    const put = await call('designer', 'PUT', `/v1/video-analyses/${a.id}`, { remarks: 'Keep it to two speakers.' });
    expect(put.statusCode, put.body).toBe(200);
    expect((put.json() as { analysis: VideoAnalysisDto }).analysis).toMatchObject({ remarks: 'Keep it to two speakers.', title: 'Costume test, act two', youtubeId: 'abc_DEF-123', transcript: TRANSCRIPT });

    const file = await call('designer', 'PUT', `/v1/video-analyses/${a.id}`, { sourceKind: 'file', fileName: 'take-2.mp4' });
    expect((file.json() as { analysis: VideoAnalysisDto }).analysis).toMatchObject({ sourceKind: 'file', fileName: 'take-2.mp4', youtubeId: null });

    expect((await call('designer', 'DELETE', `/v1/video-analyses/${a.id}`)).statusCode).toBe(204);
    expect((await call('designer', 'GET', `/v1/video-analyses/${a.id}`)).statusCode).toBe(404);
  });

  it('keeps a YouTube video by its id and a file by its name, never a link or a path', async () => {
    const link = await call('designer', 'POST', '/v1/video-analyses', { sourceKind: 'youtube', youtubeId: 'https://youtu.be/abc_DEF-123' });
    expect(link.json()).toEqual({ error: 'A YouTube video is kept by its eleven-character id: send youtubeId.' });
    const path = await call('designer', 'POST', '/v1/video-analyses', { sourceKind: 'file', fileName: 'clips/take-2.mp4' });
    expect(path.json()).toEqual({ error: 'An uploaded video is kept by its file name only (no folders): send fileName.' });
    const loose = await call('designer', 'POST', '/v1/video-analyses', { youtubeId: 'abc_DEF-123' });
    expect(loose.json()).toEqual({ error: 'Send sourceKind with the YouTube id or the file name.' });
    const format = await call('designer', 'POST', '/v1/video-analyses', { format: 'Sitcom' });
    expect(format.json()).toEqual({ error: 'Choose one of the nine formats.' });
  });

  it('refuses, by name, every field only a model’s run writes', async () => {
    const a = await create({ transcript: TRANSCRIPT });
    for (const [field, says] of [
      ['analysis', /^analysis is written by the model’s run/], ['speakers', /^speakers is written by the model’s run/],
      ['garments', /^garments is written only by a model reading frames/], ['scriptBy', /^scriptBy is written by the model’s run/],
    ] as const) {
      const r = await call('designer', 'PUT', `/v1/video-analyses/${a.id}`, { [field]: { result: {}, by: { model: 'claude-opus-5-5' } } });
      expect(r.statusCode).toBe(400);
      expect((r.json() as { error: string }).error).toMatch(says);
    }
    expect((await call('designer', 'POST', '/v1/video-analyses', { transcript: 'x', extra: 1 })).json()).toEqual({ error: 'unknown field(s): extra' });
  });

  it('another studio reads, lists, changes and deletes none of it, and a viewer writes none', async () => {
    const a = await create({ title: 'Ours', transcript: TRANSCRIPT });
    expect((await call('other', 'GET', `/v1/video-analyses/${a.id}`)).statusCode).toBe(404);
    const theirs = (await call('other', 'GET', '/v1/video-analyses')).json() as { analyses: VideoAnalysisListItem[] };
    expect(theirs.analyses.some((x) => x.id === a.id)).toBe(false);
    expect((await call('other', 'PUT', `/v1/video-analyses/${a.id}`, { title: 'Taken' })).statusCode).toBe(404);
    expect((await call('other', 'DELETE', `/v1/video-analyses/${a.id}`)).statusCode).toBe(404);
    expect((await call('other', 'POST', `/v1/video-analyses/${a.id}/analyse`)).statusCode).toBe(404);
    expect((await call('viewer', 'PUT', `/v1/video-analyses/${a.id}`, { title: 'Viewer' })).statusCode).toBe(403);
    expect((await call('viewer', 'POST', `/v1/video-analyses/${a.id}/analyse`)).statusCode).toBe(403);
    const still = (await call('designer', 'GET', `/v1/video-analyses/${a.id}`)).json() as { analysis: VideoAnalysisDto };
    expect(still.analysis.title).toBe('Ours');
  });
});

describe("the model's runs", () => {
  it('the analysis reads the saved transcript, names the model, says when the transcript changed, and is spend', async () => {
    const empty = await create({});
    const none = await call('designer', 'POST', `/v1/video-analyses/${empty.id}/analyse`);
    expect(none.statusCode).toBe(400);

    const a = await create({ transcript: TRANSCRIPT });
    const before = await spend();
    const r = await call('designer', 'POST', `/v1/video-analyses/${a.id}/analyse`);
    expect(r.statusCode, r.body).toBe(200);
    const done = (r.json() as { analysis: VideoAnalysisDto }).analysis;
    expect(done.analysis?.result.summary).toBe('FAKE ANALYSIS, no model ran: a transcript of 3 lines.');
    expect(done.analysis?.by).toMatchObject({ model: 'fake', modelLabel: 'the FAKE provider (no model ran)', provider: 'fake', stale: false, trimmed: false });
    expect(await spend()).toBe(before + 1);

    const edited = await call('designer', 'PUT', `/v1/video-analyses/${a.id}`, { transcript: `${TRANSCRIPT}\n[00:22] VESNA: And the boots.` });
    expect((edited.json() as { analysis: VideoAnalysisDto }).analysis.analysis?.by.stale).toBe(true);
  });

  it('the speaker estimate sits beside the transcript, which it never rewrites; a refused one writes nothing and is still spend', async () => {
    const a = await create({ transcript: TRANSCRIPT });
    const r = await call('designer', 'POST', `/v1/video-analyses/${a.id}/speakers`);
    expect(r.statusCode, r.body).toBe(200);
    const done = (r.json() as { analysis: VideoAnalysisDto }).analysis;
    expect(done.speakers?.result).toMatchObject({ count: 2, confidence: 'low' });
    expect(done.speakers?.result.speakers.map((s) => s.label)).toEqual(['VESNA', 'DRAGUTIN MILOSAVLJEVIC']);
    expect(done.transcript).toBe(TRANSCRIPT);

    const b = await create({ transcript: TRANSCRIPT });
    setFakeJsonPlan({ draws: [{ speakerCount: 5 }] });
    const before = await spend();
    const refused = await call('designer', 'POST', `/v1/video-analyses/${b.id}/speakers`);
    expect(refused.statusCode).toBe(502);
    expect(refused.json()).toMatchObject({ error: 'answer_refused', problems: ['the answer counts 5 speakers and lists 2'] });
    expect(await spend()).toBe(before + 1);
    expect(((await call('designer', 'GET', `/v1/video-analyses/${b.id}`)).json() as { analysis: VideoAnalysisDto }).analysis.speakers).toBeNull();
  });

  it('writes the script in the saved format with the saved remarks, revises it, and records a person’s edit', async () => {
    const a = await create({ transcript: TRANSCRIPT, format: 'Ad film', remarks: 'Thirty seconds, one coat.' });
    const noInput = await call('designer', 'POST', `/v1/video-analyses/${a.id}/script`, { use: [], revise: false });
    expect(noInput.statusCode).toBe(400);
    const noAnalysis = await call('designer', 'POST', `/v1/video-analyses/${a.id}/script`, { use: ['transcript', 'analysis'], revise: false });
    expect(noAnalysis.json()).toEqual({ error: 'There is no analysis to use yet (step 3).' });
    const noScript = await call('designer', 'POST', `/v1/video-analyses/${a.id}/script`, { use: ['transcript'], revise: true });
    expect(noScript.json()).toEqual({ error: 'There is no script to revise yet: write one first.' });

    const wrote = await call('designer', 'POST', `/v1/video-analyses/${a.id}/script`, { use: ['transcript'], revise: false });
    expect(wrote.statusCode, wrote.body).toBe(200);
    const first = (wrote.json() as { analysis: VideoAnalysisDto }).analysis;
    expect(first.script).toContain('Format: Ad film');
    expect(first.script).toContain('Remarks: Thirty seconds, one coat.');
    expect(first.script).toContain('Written new.');
    expect(first.scriptBy).toMatchObject({ model: 'fake', format: 'Ad film', revised: false, used: ['transcript'], edited: false });

    await call('designer', 'PUT', `/v1/video-analyses/${a.id}`, { remarks: 'Make it a song instead.', format: 'Song' });
    const revised = (await call('designer', 'POST', `/v1/video-analyses/${a.id}/script`, { use: ['transcript'], revise: true })).json() as { analysis: VideoAnalysisDto };
    expect(revised.analysis.script).toContain('Revised from the current script.');
    expect(revised.analysis.script).toContain('Remarks: Make it a song instead.');
    expect(revised.analysis.scriptBy).toMatchObject({ format: 'Song', revised: true, edited: false });

    const mine = await call('designer', 'PUT', `/v1/video-analyses/${a.id}`, { script: `${revised.analysis.script ?? ''}\nA line of my own.` });
    expect((mine.json() as { analysis: VideoAnalysisDto }).analysis.scriptBy?.edited).toBe(true);
    const cleared = await call('designer', 'PUT', `/v1/video-analyses/${a.id}`, { script: '' });
    expect((cleared.json() as { analysis: VideoAnalysisDto }).analysis).toMatchObject({ script: null, scriptBy: null });
  });

  it('a month whose AI budget is used stops every run, with the date it renews, and spends nothing', async () => {
    const a = await create({ transcript: TRANSCRIPT });
    await owner`insert into org_ai_budgets (org_id, month, text_cap_usd, created_by)
      values (${ORG}, date_trunc('month', now() at time zone 'UTC')::date, 0, ${users.designer}::uuid)`;
    try {
      const before = await spend();
      for (const run of ['analyse', 'speakers'] as const) {
        const r = await call('designer', 'POST', `/v1/video-analyses/${a.id}/${run}`);
        expect(r.statusCode).toBe(429);
        expect((r.json() as { message: string }).message).toMatch(/^This month’s AI budget is used — it renews on 1 [A-Z][a-z]+ \d{4}\.$/);
      }
      expect((await call('designer', 'POST', `/v1/video-analyses/${a.id}/script`, { use: ['transcript'], revise: false })).statusCode).toBe(429);
      expect(await spend()).toBe(before);
    } finally {
      await owner`delete from org_ai_budgets where org_id = ${ORG}`;
    }
  });

  it('a provider that cannot run is a 503 that says so, and nothing is written', async () => {
    const a = await create({ transcript: TRANSCRIPT });
    const saved = { provider: process.env['LLM_PROVIDER'], key: process.env['ANTHROPIC_API_KEY'] };
    process.env['LLM_PROVIDER'] = 'anthropic';
    delete process.env['ANTHROPIC_API_KEY'];
    try {
      const r = await call('designer', 'POST', `/v1/video-analyses/${a.id}/analyse`);
      expect(r.statusCode).toBe(503);
      expect(r.json()).toMatchObject({ error: 'video_analysis_unavailable', message: 'Video Analysis’s AI is not switched on for this studio yet. Everything counted from your text still works.' });
    } finally {
      if (saved.provider === undefined) delete process.env['LLM_PROVIDER']; else process.env['LLM_PROVIDER'] = saved.provider;
      if (saved.key !== undefined) process.env['ANTHROPIC_API_KEY'] = saved.key;
    }
    expect(((await call('designer', 'GET', `/v1/video-analyses/${a.id}`)).json() as { analysis: VideoAnalysisDto }).analysis.analysis).toBeNull();
  });
});

describe("the free AI service's own limits (LLM_PROVIDER=compat, both prices 0)", () => {
  /** A thirty-minute talk, timestamped every ten seconds: about 27,000 characters. Anonymised names only. */
  const LONG = Array.from({ length: 180 }, (_, i) => `[${Math.floor(i / 6)}:${String((i % 6) * 10).padStart(2, '0')}] ${i % 2 === 0 ? 'VESNA' : 'DRAGUTIN MILOSAVLJEVIC'}: The coat in take ${i} is the grey wool one with the frayed cuff, and the scarf stays knotted. The collar stays up against the rain.`).join('\n');
  const ANALYSIS = { summary: 'A talk about one coat.', tone: 'calm', form: 'interview', audience: 'crew', themes: [], structure: [], moments: [], costume: [] };

  it("a day's allowance used up is a 429 that says so and when — nothing written, nothing spent — and the next run is not even sent", async () => {
    const a = await create({ transcript: TRANSCRIPT });
    const undo = useCompat(compat);
    try {
      compat.replies.push(PER_DAY());
      const before = await spend();
      const r = await call('designer', 'POST', `/v1/video-analyses/${a.id}/analyse`);
      expect(r.statusCode, r.body).toBe(429);
      expect(r.json()).toEqual({ error: 'ai_service_limit', limit: 'per_day', message: SAID.perDay, retryAfterSeconds: 864 });
      expect(r.body).not.toContain('org_');

      const next = await call('designer', 'POST', `/v1/video-analyses/${a.id}/speakers`);
      expect(next.statusCode).toBe(429);
      expect((next.json() as { limit: string; message: string }).limit).toBe('per_day');
      expect(compat.seen).toHaveLength(1);
      expect(await spend()).toBe(before);
    } finally {
      undo();
    }
    const after = ((await call('designer', 'GET', `/v1/video-analyses/${a.id}`)).json() as { analysis: VideoAnalysisDto }).analysis;
    expect(after.analysis).toBeNull();
    expect(after.speakers).toBeNull();
  });

  it('a request the service says is too large is a 413 with its figures, never "That answer could not be used"', async () => {
    const a = await create({ transcript: TRANSCRIPT });
    const undo = useCompat(compat);
    try {
      compat.replies.push(TOO_LARGE());
      const r = await call('designer', 'POST', `/v1/video-analyses/${a.id}/analyse`);
      expect(r.statusCode).toBe(413);
      expect(r.json()).toEqual({ error: 'ai_service_limit', limit: 'too_large', message: SAID.tooLarge, retryAfterSeconds: null });
    } finally {
      undo();
    }
  });

  it('a thirty-minute transcript is read as far as one request holds, and the answer says how much', async () => {
    expect(LONG.length).toBeGreaterThan(24_000);
    const a = await create({ transcript: LONG });
    const undo = useCompat(compat);
    try {
      compat.replies.push(answer(ANALYSIS));
      const r = await call('designer', 'POST', `/v1/video-analyses/${a.id}/analyse`);
      expect(r.statusCode, r.body).toBe(200);
      const by = (r.json() as { analysis: VideoAnalysisDto }).analysis.analysis?.by;
      expect(by).toMatchObject({ provider: 'compat', trimmed: true });
      expect(by?.readChars ?? 0).toBeGreaterThan(1_000);
      expect(by?.readChars ?? Infinity).toBeLessThan(LONG.length);
      const sent = JSON.stringify(compat.seen[0]);
      expect(sent).toContain('[0:00] VESNA');
      expect(sent).not.toContain('take 179 ');
      expect(compat.seen[0]?.['max_tokens']).toBe(2_500);
      expect(compat.seen[0]?.['reasoning_effort']).toBe('low');
    } finally {
      undo();
    }
  });

  it('revising a script too long for one request is refused before anything is sent, saying how much can be revised', async () => {
    const a = await create({ transcript: TRANSCRIPT });
    await call('designer', 'PUT', `/v1/video-analyses/${a.id}`, { script: 'VESNA: The coat stays.\n'.repeat(2_000) });
    const undo = useCompat(compat);
    try {
      const before = await spend();
      const r = await call('designer', 'POST', `/v1/video-analyses/${a.id}/script`, { use: ['transcript'], revise: true });
      expect(r.statusCode).toBe(413);
      expect((r.json() as { message: string }).message).toMatch(/^The current script is too long to revise in one request to the AI service: about [\d,]+ characters can be revised at once, and it has 46,000\. Nothing was sent\./);
      expect(compat.seen).toHaveLength(0);
      expect(await spend()).toBe(before);
    } finally {
      undo();
    }
  });
});

describe('importing a transcript from Video transcription', () => {
  it('lists the studio’s transcripts and gives one back as text, a time to a line', async () => {
    const [t] = await owner<{ id: string }[]>`insert into transcripts (org_id, client_id, title, created_by)
      values (${ORG}, 'tr-fitting', 'Fitting, take two', ${users.designer}::uuid) returning id`;
    await owner`insert into transcript_lines (org_id, client_id, position, transcript_id, at_text, text, created_by) values
      (${ORG}, 'tl-1', 0, ${t?.id ?? ''}::uuid, '0:03', 'VESNA: The grey coat.', ${users.designer}::uuid),
      (${ORG}, 'tl-2', 1, ${t?.id ?? ''}::uuid, null, 'A pause.', ${users.designer}::uuid)`;

    const list = (await call('designer', 'GET', '/v1/video-analyses/transcripts')).json() as { transcripts: { id: string; title: string; lines: number }[] };
    expect(list.transcripts.find((x) => x.id === 'tr-fitting')).toMatchObject({ title: 'Fitting, take two', lines: 2 });
    const one = await call('designer', 'GET', '/v1/video-analyses/transcripts/tr-fitting');
    expect(one.json()).toEqual({ id: 'tr-fitting', title: 'Fitting, take two', lines: 2, text: '[0:03] VESNA: The grey coat.\nA pause.' });

    expect((await call('other', 'GET', '/v1/video-analyses/transcripts/tr-fitting')).statusCode).toBe(404);
    const theirs = (await call('other', 'GET', '/v1/video-analyses/transcripts')).json() as { transcripts: unknown[] };
    expect(theirs.transcripts).toEqual([]);
  });
});
