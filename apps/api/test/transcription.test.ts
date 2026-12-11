/**
 * UPDATE 5 · PROMPT 10d — automatic transcription of an uploaded video.
 *
 * The whole pipeline runs for real except the speech service: ffmpeg reads a
 * three-minute clip made here (a tone over a black picture) from storage,
 * cuts its sound into one-minute chunks, and the FAKE transcriber answers a
 * line every twenty seconds of each. Pinned:
 *   - timestamped lines, in order, each chunk's times offset by where it
 *     starts — 0:00 to 2:40, never restarting at 0:00;
 *   - real progress: a live event after each chunk, 1 of 3, 2 of 3, 3 of 3;
 *   - each chunk's cost in the spend ledger as it is spent, and the sheet's
 *     line naming what transcribed it and when;
 *   - a YouTube video is refused with D16's sentence; a transcript with lines
 *     is never written over; a video with no sound fails saying so; another
 *     studio's transcript is not found; the month's budget stops it.
 *
 * ffmpeg must be installed to run these, as it must be on the server. It is
 * not skipped when missing: the setup fails, saying so.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createEventBus } from '../src/events.js';
import { YOUTUBE_REFUSED } from '../src/routes/transcription.js';
import { readTranscribeConfig } from '../src/transcription/config.js';
import { formatAt, linesOf, type TranscriptionRunner } from '../src/transcription/runner.js';
import { createS3Storage, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd5d5d5d5-d5d5-4d5d-8d5d-d5d5d5d5d5d5';
const OTHER = 'd6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d6d6';
const REDIS_URL = `redis://localhost:${process.env['REDIS_PORT'] ?? '6379'}`;

let app: FastifyInstance;
let owner: postgres.Sql;
let dir = '';
const users: Record<string, string> = {};
const storage = createS3Storage(TEST_STORAGE);
const seen: { status: string; done: number | null; total: number | null; transcriptId: string }[] = [];
let unsubscribe: (() => Promise<void>) | null = null;
const bus = createEventBus(REDIS_URL);

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const transcribe = (id: string, who = 'designer', org = ORG) => app.inject({ method: 'POST', url: `/v1/transcripts/${id}/transcribe`, headers: h(who, org) });
const status = async (id: string) => (await app.inject({ method: 'GET', url: `/v1/transcripts/${id}/transcription`, headers: h('designer') })).json() as {
  transcribedBy: string; changedSince: number;
  job: { status: string; done: number; total: number | null; error: string | null; label: string | null; linesWritten: number | null } | null;
};
const runner = (): TranscriptionRunner => (app as unknown as { transcriptionRunner: TranscriptionRunner }).transcriptionRunner;

function ffmpeg(args: string[]): void {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
  if (r.error !== undefined || r.status !== 0) {
    throw new Error(`these tests need ffmpeg, as the server does (brew install ffmpeg / apt-get install ffmpeg): ${r.error?.message ?? r.stderr.toString()}`);
  }
}

/** A stored video (or recording) with a transcript: an org_files row, its object in storage, a video and a transcript. */
async function videoWithTranscript(file: string, transcriptId: string, kind: 'video' | 'audio' = 'video'): Promise<void> {
  const bytes = readFileSync(file);
  const sha = createHash('sha256').update(bytes).digest('hex');
  const key = storageKeyFor(ORG, 'org', sha);
  const type = kind === 'audio' ? 'audio/mp4' : 'video/mp4';
  await storage.put(key, bytes, type);
  const by = users['designer'] ?? '';
  const [f] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${ORG}, ${kind}, ${key}, ${sha}, ${bytes.length}, ${type}, ${path.basename(file)}, ${by}) returning id`;
  const [v] = await owner<{ id: string }[]>`insert into transcript_videos (org_id, client_id, title, file_id, created_by)
    values (${ORG}, ${`v-${randomUUID()}`}, 'Fitting', ${f?.id ?? ''}, ${by}) returning id`;
  await owner`insert into transcripts (org_id, client_id, video_id, title, created_by) values (${ORG}, ${transcriptId}, ${v?.id ?? ''}, 'Fitting', ${by})`;
}

beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'transcription-test-'));
  ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=180', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=180',
    '-shortest', '-c:v', 'mpeg4', '-q:v', '31', '-c:a', 'aac', '-b:a', '32k', path.join(dir, 'clip.mp4')]);
  ffmpeg(['-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=5', '-c:v', 'mpeg4', '-q:v', '31', path.join(dir, 'silent.mp4')]);
  // Audio transcriptions: a recording with no picture at all, as an .m4a.
  ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=330:duration=120', '-c:a', 'aac', '-b:a', '32k', path.join(dir, 'recording.m4a')]);

  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Transcripts Co')`;
  for (const [who, org] of [['designer', ORG], ['outsider', OTHER]] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@transcripts.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, 'designer')`;
  }
  await videoWithTranscript(path.join(dir, 'clip.mp4'), 't-clip');
  await videoWithTranscript(path.join(dir, 'silent.mp4'), 't-silent');
  await videoWithTranscript(path.join(dir, 'recording.m4a'), 't-recording', 'audio');
  const by = users['designer'] ?? '';
  const [yt] = await owner<{ id: string }[]>`insert into transcript_videos (org_id, client_id, title, video_url, created_by)
    values (${ORG}, 'v-yt', 'Interview', 'https://www.youtube.com/watch?v=abc', ${by}) returning id`;
  await owner`insert into transcripts (org_id, client_id, video_id, title, created_by) values (${ORG}, 't-youtube', ${yt?.id ?? ''}, 'Interview', ${by})`;

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, redisUrl: REDIS_URL,
    transcription: { provider: 'fake', model: 'fake-transcriber', baseUrl: '', pricePerMinuteUsd: 0, unavailable: null, ffmpegPath: 'ffmpeg', chunkSeconds: 60 },
  });
  await app.ready();
  unsubscribe = await bus.subscribe([`org:${ORG}`], (e) => {
    if (e.type === 'transcription') seen.push(e.payload as typeof seen[number]);
  });
}, 120_000);

afterAll(async () => {
  await unsubscribe?.();
  await bus.close();
  await app.close();
  await owner.end();
  rmSync(dir, { recursive: true, force: true });
});

describe('transcribing an uploaded video', () => {
  it('writes timestamped lines in order, each chunk offset by where it starts, with real progress', async () => {
    const r = await transcribe('t-clip');
    expect(r.statusCode, r.body).toBe(202);
    expect(r.json()).toMatchObject({ job: { status: 'queued', done: 0, total: null } });
    await runner().idle();

    const s = await status('t-clip');
    expect(s.job).toMatchObject({ status: 'done', done: 3, total: 3, error: null, linesWritten: 9 });
    expect(s.job?.label).toMatch(/^Transcribed by the FAKE transcriber \(no speech service ran\) on \d{1,2} [A-Z][a-z]{2} \d{4}$/);
    expect(s.transcribedBy).toBe('fake:fake-transcriber');
    expect(s.changedSince).toBe(0);

    const lines = await owner<{ at_text: string; text: string; position: number }[]>`
      select l.at_text, l.text, l.position from transcript_lines l join transcripts t on t.id = l.transcript_id
      where t.client_id = 't-clip' order by l.position`;
    expect(lines.map((l) => l.at_text)).toEqual(['0:00', '0:20', '0:40', '1:00', '1:20', '1:40', '2:00', '2:20', '2:40']);
    expect(lines[3]?.text).toBe('FAKE TRANSCRIPT, no speech service ran: part 2, line 1.');

    // Progress came as it happened: after each chunk, in order, then done.
    const mine = seen.filter((e) => e.transcriptId === 't-clip');
    const progress = mine.filter((e) => e.status === 'running' && e.total === 3).map((e) => e.done);
    expect(progress).toEqual([0, 1, 2, 3]);
    expect(mine.at(-1)?.status).toBe('done');

    // Each chunk's cost went into the ledger as it was spent.
    const [spent] = await owner<{ n: number }[]>`select count(*)::int as n from usage_events where org_id = ${ORG} and kind = 'transcription'`;
    expect(spent?.n).toBe(3);
  });

  it('never writes over lines a transcript already has', async () => {
    const r = await transcribe('t-clip');
    expect(r.statusCode).toBe(409);
    expect(r.json()).toMatchObject({ error: 'has_lines' });
  });

  it('a line a person changes afterwards is counted on the sheet’s line', async () => {
    await owner`update transcript_lines set text = 'Corrected by the team', updated_at = now() + interval '1 minute'
      where client_id like '%:0' and transcript_id = (select id from transcripts where client_id = 't-clip')`;
    expect((await status('t-clip')).changedSince).toBe(1);
  });

  it('refuses a YouTube video with D16’s sentence', async () => {
    const r = await transcribe('t-youtube');
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual({ error: 'youtube', message: YOUTUBE_REFUSED });
  });

  it('a video with no sound fails, saying so', async () => {
    expect((await transcribe('t-silent')).statusCode).toBe(202);
    await runner().idle();
    expect((await status('t-silent')).job).toMatchObject({ status: 'failed', error: 'This video has no sound to transcribe.' });
  });

  it('another studio’s transcript is not found', async () => {
    expect((await transcribe('t-clip', 'outsider', OTHER)).statusCode).toBe(404);
  });

  // Audio transcriptions: an uploaded recording, through the same job.
  it('is the same job on a recording as on a video: timed lines, real progress, the same label', async () => {
    const r = await transcribe('t-recording');
    expect(r.statusCode, r.body).toBe(202);
    await runner().idle();
    const s = await status('t-recording');
    // 120 s of sound in 60 s chunks: two chunks, and the fake transcriber's three lines for each.
    expect(s.job).toMatchObject({ status: 'done', done: 2, total: 2, error: null, linesWritten: 6 });
    expect(s.transcribedBy).toBe('fake:fake-transcriber');
    const lines = await owner<{ at_text: string }[]>`
      select l.at_text from transcript_lines l join transcripts t on t.id = l.transcript_id
      where t.client_id = 't-recording' order by l.position`;
    expect(lines.map((l) => l.at_text)).toEqual(['0:00', '0:20', '0:40', '1:00', '1:20', '1:40']);
  });

  it('the month’s AI budget used stops it, with the renewal date', async () => {
    await owner`insert into org_ai_budgets (org_id, month, text_cap_usd, created_by)
      values (${ORG}, date_trunc('month', now() at time zone 'UTC')::date, 0, ${users['designer'] ?? ''}::uuid)`;
    const r = await transcribe('t-silent');
    expect(r.statusCode).toBe(429);
    expect((r.json() as { message: string }).message).toMatch(/^This month’s AI budget is used — it renews on/);
  });
});

describe('what the configuration and the line-maker decide', () => {
  it('refuses the fake under production, a model with no segment timestamps, and no key — each saying why', () => {
    expect(readTranscribeConfig({ TRANSCRIBE_PROVIDER: 'fake', NODE_ENV: 'production', OPENAI_API_KEY: 'k' }).provider).toBe('openai');
    expect(readTranscribeConfig({ TRANSCRIBE_MODEL: 'gpt-4o-transcribe', OPENAI_API_KEY: 'k' }).unavailable).toContain('segment timestamps');
    expect(readTranscribeConfig({}).unavailable).toBe('No speech-to-text key is set: set TRANSCRIBE_API_KEY (or OPENAI_API_KEY).');
    expect(readTranscribeConfig({ OPENAI_API_KEY: 'k' })).toMatchObject({ provider: 'openai', model: 'whisper-1', unavailable: null, chunkSeconds: 1200 });
    expect(readTranscribeConfig({ OPENAI_API_KEY: 'k', TRANSCRIBE_CHUNK_SECONDS: '60', NODE_ENV: 'production' }).chunkSeconds).toBe(1200);
  });

  it('times a line as the player shows it, counts an empty segment, and splits a long one rather than cutting it', () => {
    expect([formatAt(0), formatAt(59.9), formatAt(61), formatAt(3725)]).toEqual(['0:00', '0:59', '1:01', '1:02:05']);
    const { lines, skipped } = linesOf([
      { start: 30, end: 31, text: 'second' },
      { start: 1, end: 2, text: '  ' },
      { start: 0, end: 1, text: 'first' },
      { start: 40, end: 50, text: 'x'.repeat(4_001) },
    ]);
    expect(skipped).toBe(1);
    expect(lines.map((l) => [l.at, l.text.length])).toEqual([['0:00', 5], ['0:30', 6], ['0:40', 4_000], ['0:40', 1]]);
  });
});
