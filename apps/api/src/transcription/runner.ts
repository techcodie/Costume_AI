/**
 * THE TRANSCRIPTION RUNNER — Update 5, Prompt 10d. Started by buildServer;
 * stopped when the server closes.
 *
 * A job is queued by `POST /v1/transcripts/:id/transcribe` and started here
 * once that request has committed. Jobs run one at a time per process:
 * ffmpeg and the uploads are the heavy part, and one at a time keeps a small
 * server responsive.
 *
 *   1. CLAIM the job (queued → running), under its organisation's policy.
 *   2. CUT the video's sound into chunks with ffmpeg, read from a short-lived
 *      download address — the video never sits in this process's memory.
 *   3. TRANSCRIBE each chunk. After each: the job's real progress (chunks
 *      done of chunks total) and its heartbeat move, a live event says "go
 *      and read", and the chunk's cost goes into the spend ledger AT ONCE —
 *      a job that fails at chunk five has still spent chunks one to four.
 *   4. WRITE every line in ONE transaction, with the transcript's
 *      `transcribed_by` and the job's finish: a failed job leaves no half
 *      transcript behind. Empty segments are counted, not dropped silently
 *      (`segments_skipped`); a segment over 4,000 characters is split, never
 *      cut short.
 *
 * Every failure ends as a job that says why. A server that stops mid-job
 * leaves a heartbeat that stops moving, which the routes report as stopped.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import type postgres from 'postgres';

import type { EventBus } from '../events.js';
import { ORG_SETTING } from '../org-context.js';
import { recordUsage } from '../spend/usage.js';
import type { Storage } from '../storage.js';
import { extractChunks, NoAudio, TranscriptionUnavailable } from './audio.js';
import type { TranscribeConfig } from './config.js';
import { transcribeChunk, type Segment } from './provider.js';

const MAX_LINE = 4_000;
/** The download address ffmpeg reads the video from lives this long. */
const SOURCE_URL_SECONDS = 6 * 60 * 60;

/** "0:42" under an hour, "1:02:09" over — the shape `transcript_lines_at_text_shape` takes. */
export function formatAt(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number): string => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** Lines from segments: in time order, empty ones counted, long ones split. */
export function linesOf(segments: readonly Segment[]): { lines: { at: string; text: string }[]; skipped: number } {
  const lines: { at: string; text: string }[] = [];
  let skipped = 0;
  for (const s of [...segments].sort((a, b) => a.start - b.start)) {
    const text = s.text.replace(/\s+/g, ' ').trim();
    if (text === '') { skipped += 1; continue; }
    for (let i = 0; i < text.length; i += MAX_LINE) lines.push({ at: formatAt(s.start), text: text.slice(i, i + MAX_LINE) });
  }
  return { lines, skipped };
}

export interface TranscriptionRunner {
  start(orgId: string, jobId: string): void;
  /** Resolves when every job started so far has finished (tests, and shutdown). */
  idle(): Promise<void>;
  stop(): Promise<void>;
}

export function createTranscriptionRunner(options: {
  sql: postgres.Sql;
  storage: Storage;
  events: EventBus | null;
  config: TranscribeConfig;
  log?: (line: string) => void;
}): TranscriptionRunner {
  const { sql, storage, events, config } = options;
  const log = options.log ?? ((line: string) => process.stderr.write(`${line}\n`));
  let chain: Promise<void> = Promise.resolve();
  let stopped = false;

  const inOrg = <T>(orgId: string, body: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> =>
    sql.begin(async (tx) => {
      await tx`select set_config(${ORG_SETTING}, ${orgId}, true)`;
      return body(tx);
    }) as Promise<T>;

  const tell = async (orgId: string, payload: Record<string, unknown>): Promise<void> => {
    if (events === null) return;
    try { await events.publish({ org: orgId }, 'transcription', payload); } catch { /* best effort: the page also re-reads */ }
  };

  async function fail(orgId: string, jobId: string, transcript: string, reason: string): Promise<void> {
    await inOrg(orgId, (tx) => tx`
      update transcription_jobs set status = 'failed', error = ${reason.slice(0, 2_000)}, finished_at = now(), updated_at = now()
      where id = ${jobId}::uuid and status in ('queued', 'running')`);
    await tell(orgId, { transcriptId: transcript, jobId, status: 'failed' });
  }

  async function run(orgId: string, jobId: string): Promise<void> {
    const [job] = await inOrg(orgId, (tx) => tx<{ transcript_id: string; created_by: string; client_id: string }[]>`
      update transcription_jobs j set status = 'running', started_at = now(), heartbeat_at = now(), updated_at = now()
      from transcripts t
      where j.id = ${jobId}::uuid and j.status = 'queued' and t.id = j.transcript_id
      returning j.transcript_id, j.created_by, t.client_id`);
    if (job === undefined) return;
    const transcript = job.client_id;
    await tell(orgId, { transcriptId: transcript, jobId, status: 'running', done: 0, total: null });

    const [video] = await inOrg(orgId, (tx) => tx<{ storage_key: string }[]>`
      select f.storage_key from transcripts t
      join transcript_videos v on v.id = t.video_id
      join org_files f on f.id = v.file_id
      where t.id = ${job.transcript_id}::uuid`);
    if (video === undefined) { await fail(orgId, jobId, transcript, 'The video or recording was removed before it could be transcribed.'); return; }

    const dir = await mkdtemp(path.join(os.tmpdir(), 'costume-transcribe-'));
    try {
      const source = storage.presignDownload(video.storage_key, SOURCE_URL_SECONDS).url;
      const chunks = await extractChunks({ ffmpegPath: config.ffmpegPath, source, dir, chunkSeconds: config.chunkSeconds });
      const audioSeconds = chunks.reduce((n, c) => Math.max(n, c.end), 0);
      await inOrg(orgId, (tx) => tx`
        update transcription_jobs set chunks_total = ${chunks.length}, audio_seconds = ${audioSeconds.toFixed(2)}, heartbeat_at = now(), updated_at = now()
        where id = ${jobId}::uuid`);
      await tell(orgId, { transcriptId: transcript, jobId, status: 'running', done: 0, total: chunks.length });

      const segments: Segment[] = [];
      let cost: number | null = 0;
      for (const [i, chunk] of chunks.entries()) {
        if (stopped) throw new Error('The server stopped while transcribing this; start it again.');
        const result = await transcribeChunk(config, { path: chunk.path, seconds: chunk.end - chunk.start }, i);
        // Spent the moment it answered: recorded before anything else can fail.
        await recordUsage(sql, { orgId, kind: 'transcription', inputTokens: null, outputTokens: null, costUsd: result.costUsd });
        cost = cost === null || result.costUsd === null ? null : cost + result.costUsd;
        for (const s of result.segments) segments.push({ start: s.start + chunk.start, end: s.end + chunk.start, text: s.text });
        await inOrg(orgId, (tx) => tx`
          update transcription_jobs set chunks_done = ${i + 1}, cost_usd = ${cost}, heartbeat_at = now(), updated_at = now()
          where id = ${jobId}::uuid`);
        await tell(orgId, { transcriptId: transcript, jobId, status: 'running', done: i + 1, total: chunks.length });
      }

      const { lines, skipped } = linesOf(segments);
      const written = await inOrg(orgId, async (tx) => {
        const [still] = await tx<{ lines: number }[]>`
          select count(l.id)::int as lines from transcripts t left join transcript_lines l on l.transcript_id = t.id
          where t.id = ${job.transcript_id}::uuid group by t.id`;
        if (still === undefined) return 'The transcript was removed while it was being transcribed.';
        if (still.lines > 0) return 'Lines were added to the transcript while it was being transcribed, so these were not written over them. Remove the lines and start again.';
        for (const [i, line] of lines.entries()) {
          await tx`insert into transcript_lines (org_id, client_id, position, transcript_id, at_text, text, created_by)
                   values (${orgId}::uuid, ${`${jobId}:${i}`}, ${i}, ${job.transcript_id}::uuid, ${line.at}, ${line.text}, ${job.created_by}::uuid)`;
        }
        await tx`update transcripts set transcribed_by = ${`${config.provider}:${config.model}`}, updated_at = now() where id = ${job.transcript_id}::uuid`;
        await tx`update transcription_jobs set status = 'done', finished_at = now(), updated_at = now(), heartbeat_at = now(),
                   lines_written = ${lines.length}, segments_skipped = ${skipped}, cost_usd = ${cost}
                 where id = ${jobId}::uuid`;
        return null;
      });
      if (written !== null) { await fail(orgId, jobId, transcript, written); return; }
      await tell(orgId, { transcriptId: transcript, jobId, status: 'done', done: chunks.length, total: chunks.length });
    } catch (error) {
      const reason = error instanceof NoAudio || error instanceof TranscriptionUnavailable
        ? error.message
        : `The transcription stopped: ${error instanceof Error ? error.message : String(error)}`;
      log(`transcription ${jobId} failed: ${reason}`);
      await fail(orgId, jobId, transcript, reason);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  return {
    start(orgId, jobId) {
      chain = chain.then(() => (stopped ? undefined : run(orgId, jobId))).catch((error: unknown) => {
        log(`transcription ${jobId}: ${error instanceof Error ? error.message : String(error)}`);
      });
    },
    idle: () => chain,
    async stop() {
      stopped = true;
      await chain;
    },
  };
}
