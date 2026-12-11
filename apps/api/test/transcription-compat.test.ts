/**
 * TRANSCRIPTION ON ANOTHER SPEECH SERVICE — TRANSCRIBE_BASE_URL (provider
 * `compat`), pinned against a local stand-in on port 0. Nothing here reaches
 * the network, and no real key exists on any machine these run on.
 *
 * Pinned:
 *   - the configuration: OpenAI's base keeps whisper-1 and the OPENAI_API_KEY
 *     fallback; another base needs its own model and its OWN key (the OpenAI
 *     key is never sent elsewhere), takes a declared price or none, and names
 *     what is missing;
 *   - the request: `<base>/audio/transcriptions`, Bearer TRANSCRIBE_API_KEY,
 *     the model, verbose_json and segment timestamps;
 *   - the cost: UNKNOWN (null) with no price declared, and computed from the
 *     declared price a minute;
 *   - an answer with words and no segments fails, never writes untimed lines;
 *   - the key never appears in an error;
 *   - a whole job, ffmpeg to lines, recorded as `compat:<model>` (0194 lets
 *     `compat` into transcription_jobs).
 *
 * ffmpeg must be installed, as for transcription.test.ts; the setup fails,
 * saying so, when it is not.
 */
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { readTranscribeConfig, type TranscribeConfig } from '../src/transcription/config.js';
import { transcribeChunk } from '../src/transcription/provider.js';
import type { TranscriptionRunner } from '../src/transcription/runner.js';
import { createS3Storage, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const KEY = 'stt-test-key-NOT-REAL-6c1e9b42d7';
const OPENAI_KEY = 'openai-test-key-NOT-REAL-0a3f';
const GROQ = 'https://api.groq.com/openai/v1';

interface Seen { url: string; authorization: string | undefined; body: string }
type Answer = { status: number; body: string };

let server: Server;
let base = '';
const seen: Seen[] = [];
const answers: Answer[] = [];
let dir = '';

const readBody = (req: IncomingMessage): Promise<string> => new Promise((resolve) => {
  const chunks: Buffer[] = [];
  req.on('data', (c: Buffer) => chunks.push(c));
  req.on('end', () => resolve(Buffer.concat(chunks).toString('latin1')));
});

const segmentsAnswer = (seconds: number): Answer => ({
  status: 200,
  body: JSON.stringify({
    text: 'Hello there. And again.',
    duration: seconds,
    segments: [{ start: 0.4, end: 2, text: ' Hello there.' }, { start: 21, end: 23.5, text: ' And again.' }],
  }),
});

const compatConfig = (over: Partial<TranscribeConfig> = {}): TranscribeConfig => ({
  provider: 'compat', model: 'whisper-large-v3-turbo', baseUrl: base, pricePerMinuteUsd: null,
  unavailable: null, ffmpegPath: 'ffmpeg', chunkSeconds: 60, ...over,
});

const saved = { TRANSCRIBE_API_KEY: process.env['TRANSCRIBE_API_KEY'], OPENAI_API_KEY: process.env['OPENAI_API_KEY'] };

beforeAll(async () => {
  server = createServer((req, res) => {
    void readBody(req).then((body) => {
      seen.push({ url: req.url ?? '', authorization: req.headers.authorization, body });
      const a = answers.shift() ?? { status: 500, body: '{"error":{"message":"no answer queued"}}' };
      res.writeHead(a.status, { 'content-type': 'application/json' });
      res.end(a.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/openai/v1`;
  dir = mkdtempSync(path.join(os.tmpdir(), 'transcription-compat-test-'));
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(dir, { recursive: true, force: true });
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

beforeEach(() => {
  seen.length = 0;
  answers.length = 0;
  process.env['TRANSCRIBE_API_KEY'] = KEY;
  process.env['OPENAI_API_KEY'] = OPENAI_KEY;
});

describe('the configuration', () => {
  it('OpenAI’s base is unchanged: whisper-1 by default, and the OpenAI key as the fallback', () => {
    expect(readTranscribeConfig({ OPENAI_API_KEY: 'k' })).toMatchObject({ provider: 'openai', model: 'whisper-1', baseUrl: 'https://api.openai.com/v1', unavailable: null });
    // Every name passed through empty, as the production compose does when nothing is set: still OpenAI, still the fallback.
    expect(readTranscribeConfig({
      OPENAI_API_KEY: 'k', TRANSCRIBE_API_KEY: '', TRANSCRIBE_BASE_URL: '', TRANSCRIBE_MODEL: '', TRANSCRIBE_PRICE_PER_MINUTE_USD: '',
    })).toMatchObject({ provider: 'openai', model: 'whisper-1', unavailable: null });
    expect(readTranscribeConfig({ OPENAI_API_KEY: 'k', TRANSCRIBE_BASE_URL: 'https://api.openai.com/v1/' })).toMatchObject({ provider: 'openai', baseUrl: 'https://api.openai.com/v1' });
  });

  it('another base is `compat`, with its own model and its own key, and a declared price or none', () => {
    const groq = { TRANSCRIBE_BASE_URL: GROQ, TRANSCRIBE_MODEL: 'whisper-large-v3-turbo', TRANSCRIBE_API_KEY: 'k' };
    expect(readTranscribeConfig(groq)).toMatchObject({ provider: 'compat', model: 'whisper-large-v3-turbo', baseUrl: GROQ, pricePerMinuteUsd: null, unavailable: null });
    expect(readTranscribeConfig({ ...groq, TRANSCRIBE_PRICE_PER_MINUTE_USD: '0.0007' }).pricePerMinuteUsd).toBe(0.0007);
    expect(readTranscribeConfig({ ...groq, TRANSCRIBE_PRICE_PER_MINUTE_USD: '0' }).pricePerMinuteUsd).toBe(0);
    expect(readTranscribeConfig({ ...groq, TRANSCRIBE_PRICE_PER_MINUTE_USD: 'free' }).unavailable).toMatch(/TRANSCRIBE_PRICE_PER_MINUTE_USD/);
  });

  it('another base never borrows the OpenAI key, and names what is missing — by name only', () => {
    const c = readTranscribeConfig({ TRANSCRIBE_BASE_URL: GROQ, OPENAI_API_KEY: OPENAI_KEY });
    expect(c.unavailable).toBe('TRANSCRIBE_BASE_URL points at api.groq.com, so TRANSCRIBE_MODEL and TRANSCRIBE_API_KEY must be set too (the OpenAI key is never sent to another service).');
    expect(c.unavailable).not.toContain(OPENAI_KEY);
    expect(readTranscribeConfig({ TRANSCRIBE_BASE_URL: GROQ, TRANSCRIBE_MODEL: 'm', OPENAI_API_KEY: OPENAI_KEY }).unavailable).toMatch(/TRANSCRIBE_API_KEY must be set/);
  });

  it('refuses a base that is not http(s), and a model id the transcript cannot record', () => {
    expect(readTranscribeConfig({ TRANSCRIBE_BASE_URL: 'api.groq.com', TRANSCRIBE_MODEL: 'm', TRANSCRIBE_API_KEY: 'k' }).unavailable).toMatch(/TRANSCRIBE_BASE_URL is not an http\(s\) address/);
    expect(readTranscribeConfig({ TRANSCRIBE_BASE_URL: GROQ, TRANSCRIBE_MODEL: 'vendor/model', TRANSCRIBE_API_KEY: 'k' }).unavailable).toMatch(/letters, digits, dots, underscores and hyphens/);
  });
});

describe('one chunk, sent to the other service', () => {
  const chunkFile = (): string => {
    const file = path.join(dir, `part-${randomUUID()}.mp3`);
    writeFileSync(file, Buffer.from('ID3-not-really-sound'));
    return file;
  };

  it('posts to <base>/audio/transcriptions with its own key, asking for segments; cost unknown with no price', async () => {
    answers.push(segmentsAnswer(30));
    const r = await transcribeChunk(compatConfig(), { path: chunkFile(), seconds: 30 }, 0);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe('/openai/v1/audio/transcriptions');
    expect(seen[0]?.authorization).toBe(`Bearer ${KEY}`);
    for (const field of ['name="model"\r\n\r\nwhisper-large-v3-turbo', 'name="response_format"\r\n\r\nverbose_json', 'name="timestamp_granularities[]"\r\n\r\nsegment']) {
      expect(seen[0]?.body).toContain(field);
    }
    expect(r.segments).toEqual([{ start: 0.4, end: 2, text: ' Hello there.' }, { start: 21, end: 23.5, text: ' And again.' }]);
    expect(r.costUsd).toBeNull();
  });

  it('prices the minutes it heard at the declared price', async () => {
    answers.push(segmentsAnswer(30));
    const r = await transcribeChunk(compatConfig({ pricePerMinuteUsd: 0.0006 }), { path: chunkFile(), seconds: 30 }, 0);
    expect(r.costUsd).toBeCloseTo(0.0003, 10);
  });

  it('fails an answer with words and no segment timestamps, rather than writing untimed lines', async () => {
    answers.push({ status: 200, body: JSON.stringify({ text: 'Words with no times.' }) });
    await expect(transcribeChunk(compatConfig(), { path: chunkFile(), seconds: 30 }, 0)).rejects.toThrow(/without segment timestamps/);
  });

  it('never carries the key in an error, even when the service echoes it', async () => {
    answers.push({ status: 401, body: JSON.stringify({ error: { message: `Invalid API Key ${KEY}` } }) });
    const error = await transcribeChunk(compatConfig(), { path: chunkFile(), seconds: 30 }, 0).catch((e: unknown) => e);
    expect((error as Error).message).toMatch(/^the speech service answered 401/);
    expect((error as Error).message).not.toContain(KEY);
  });
});

describe('a whole job on the other service', () => {
  const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
  const ORG = 'd8d8d8d8-d8d8-4d8d-8d8d-d8d8d8d8d8d8';
  const storage = createS3Storage(TEST_STORAGE);
  let app: FastifyInstance;
  let owner: postgres.Sql;
  let designer = '';

  beforeAll(async () => {
    const clip = path.join(dir, 'clip.mp4');
    const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=30',
      '-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=30', '-shortest', '-c:v', 'mpeg4', '-q:v', '31', '-c:a', 'aac', '-b:a', '32k', clip]);
    if (r.error !== undefined || r.status !== 0) {
      throw new Error(`these tests need ffmpeg, as the server does (brew install ffmpeg / apt-get install ffmpeg): ${r.error?.message ?? r.stderr.toString()}`);
    }
    await resetSchema(OWNER_URL);
    await migrate(OWNER_URL);
    owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
    await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Speech Co')`;
    const [u] = await owner<{ id: string }[]>`insert into users (email) values ('designer@speech.test') returning id`;
    designer = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${designer}::uuid, 'designer')`;
    const bytes = readFileSync(clip);
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = storageKeyFor(ORG, 'org', sha);
    await storage.put(key, bytes, 'video/mp4');
    const [f] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'video', ${key}, ${sha}, ${bytes.length}, 'video/mp4', 'clip.mp4', ${designer}) returning id`;
    const [v] = await owner<{ id: string }[]>`insert into transcript_videos (org_id, client_id, title, file_id, created_by)
      values (${ORG}, 'v-clip', 'Fitting', ${f?.id ?? ''}, ${designer}) returning id`;
    await owner`insert into transcripts (org_id, client_id, video_id, title, created_by) values (${ORG}, 't-clip', ${v?.id ?? ''}, 'Fitting', ${designer})`;
    app = await buildServer({
      databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE,
      transcription: compatConfig(),
    });
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await owner.end();
  });

  it('writes the service’s timed lines and records what transcribed them, with the cost unknown', async () => {
    answers.push(segmentsAnswer(30));
    const headers = { authorization: `Bearer ${app.jwt.sign({ sub: designer })}`, 'x-org-id': ORG };
    const r = await app.inject({ method: 'POST', url: '/v1/transcripts/t-clip/transcribe', headers });
    expect(r.statusCode, r.body).toBe(202);
    await (app as unknown as { transcriptionRunner: TranscriptionRunner }).transcriptionRunner.idle();

    const s = (await app.inject({ method: 'GET', url: '/v1/transcripts/t-clip/transcription', headers })).json() as {
      transcribedBy: string; job: { status: string; provider: string; model: string; label: string | null; linesWritten: number | null; error: string | null } | null;
    };
    expect(s.job).toMatchObject({ status: 'done', provider: 'compat', model: 'whisper-large-v3-turbo', linesWritten: 2, error: null });
    expect(s.job?.label).toMatch(/^Transcribed by whisper-large-v3-turbo \(an OpenAI-compatible speech service\) on /);
    expect(s.transcribedBy).toBe('compat:whisper-large-v3-turbo');
    expect(seen.map((x) => x.authorization)).toEqual([`Bearer ${KEY}`]);

    const lines = await owner<{ at_text: string; text: string }[]>`
      select l.at_text, l.text from transcript_lines l join transcripts t on t.id = l.transcript_id where t.client_id = 't-clip' order by l.position`;
    expect(lines.map((l) => l.at_text)).toEqual(['0:00', '0:21']);
    const [job] = await owner<{ cost_usd: string | null }[]>`select cost_usd from transcription_jobs where org_id = ${ORG}`;
    expect(job?.cost_usd).toBeNull();
  });
});
