/**
 * AUTOMATIC TRANSCRIPTION — Update 5, Prompt 10d.
 *
 *   POST /v1/transcripts/:id/transcribe     queue a job; 202 with it
 *   GET  /v1/transcripts/:id/transcription  the latest job: progress, why it failed, who wrote the lines
 *
 * `:id` is the transcript's id as the page knows it (its client id).
 *
 * ONLY AN UPLOADED VIDEO (D16): a YouTube video is refused with D16's sentence
 * — its terms do not allow downloading a video to transcribe it. A transcript
 * that already has lines is refused too: nothing typed by a person is ever
 * written over.
 *
 * Before queueing, the route checks the server can transcribe at all (a key,
 * ffmpeg) and that the month's AI budget is not used, so a job is not queued
 * only to fail. The job starts after this request COMMITS (`onResponse`), so
 * the runner always finds the row. Progress is real: chunks done of chunks
 * total, published as live events and readable here.
 *
 * NOT YET THROUGH ELEVENLABS. A job row records its provider, and
 * `transcription_jobs_provider_valid` (0194) takes 'openai', 'compat' and
 * 'fake' only. With TRANSCRIBE_PROVIDER=elevenlabs (voice notes and the chat
 * corner's listening use it) a video is refused here in plain words rather
 * than queued into a row the database would refuse; a migration adding
 * 'elevenlabs' to that CHECK is what turns it on.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { aiBudgetUsed, budgetFor } from '../ai-budget.js';
import { FFMPEG_MISSING, ffmpegAvailable } from '../transcription/audio.js';
import type { TranscribeConfig } from '../transcription/config.js';
import type { TranscriptionRunner } from '../transcription/runner.js';

/** D16's sentence. */
export const YOUTUBE_REFUSED = 'YouTube’s terms do not allow downloading a video to transcribe it — paste its transcript instead.';
/** A running job whose heartbeat has not moved for this long is reported as stopped. */
export const STALE_MINUTES = 15;
const STOPPED = 'The server stopped while transcribing this; start it again.';

interface JobRow {
  id: string; status: string; chunks_done: number; chunks_total: number | null; error: string | null;
  provider: string; model: string; started_at: Date | null; finished_at: Date | null; lines_written: number | null;
  segments_skipped: number | null; stale: boolean;
}

/** Why a video is not transcribed through ElevenLabs yet: the admin's detail, beside the studio's sentence. */
export const ELEVENLABS_VIDEO_NOT_YET = 'Video transcription through ElevenLabs is not available yet: it needs a database update that has not been made. Voice notes and listening in the chat use ElevenLabs already. To transcribe videos now, leave TRANSCRIBE_PROVIDER empty to use OpenAI (or an OpenAI-compatible service through TRANSCRIBE_BASE_URL).';

/** "Transcribed by OpenAI whisper-1 on 22 Nov 2026" — what the sheet's footer says. */
export function transcribedLabel(provider: string, model: string, finishedAt: Date): string {
  const on = finishedAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const by = provider === 'fake' ? 'the FAKE transcriber (no speech service ran)'
    : provider === 'openai' ? `OpenAI ${model}`
      : provider === 'elevenlabs' ? `ElevenLabs ${model}`
      // The model's own id, and which kind of service ran it: the base URL is not kept with the job.
      : provider === 'compat' ? `${model} (an OpenAI-compatible speech service)`
        : `${provider} ${model}`;
  return `Transcribed by ${by} on ${on}`;
}

function jobOut(j: JobRow): Record<string, unknown> {
  const stopped = j.stale && (j.status === 'queued' || j.status === 'running');
  return {
    id: j.id,
    status: stopped ? 'failed' : j.status,
    done: j.chunks_done,
    total: j.chunks_total,
    error: stopped ? STOPPED : j.error,
    provider: j.provider,
    model: j.model,
    linesWritten: j.lines_written,
    segmentsSkipped: j.segments_skipped,
    startedAt: j.started_at === null ? null : new Date(j.started_at).toISOString(),
    finishedAt: j.finished_at === null ? null : new Date(j.finished_at).toISOString(),
    label: j.status === 'done' && j.finished_at !== null ? transcribedLabel(j.provider, j.model, new Date(j.finished_at)) : null,
  };
}

export function registerTranscription(app: FastifyInstance, orgRoute: OrgRouteWrapper, runner: TranscriptionRunner, config: TranscribeConfig): void {
  /** Which job a request queued, so it is started only once the request has committed. */
  const queued = new WeakMap<FastifyRequest, { orgId: string; jobId: string }>();

  app.post('/v1/transcripts/:id/transcribe', {
    onResponse: async (request, reply) => {
      const job = queued.get(request);
      if (job !== undefined && reply.statusCode === 202) runner.start(job.orgId, job.jobId);
    },
  }, orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (id.trim() === '' || id.length > 200) return reply.code(404).send({ error: 'transcript not found' });
    const [t] = await tx<{ id: string; video_id: string | null; file_id: string | null; video_url: string | null; lines: number }[]>`
      select t.id, t.video_id, v.file_id, v.video_url,
             (select count(*)::int from transcript_lines l where l.transcript_id = t.id) as lines
      from transcripts t left join transcript_videos v on v.id = t.video_id
      where t.client_id = ${id}`;
    if (t === undefined) return reply.code(404).send({ error: 'transcript not found' });
    if (t.video_id === null) return reply.code(409).send({ error: 'no_video', message: 'This transcript’s video or recording was removed, so there is nothing to transcribe.' });
    if (t.file_id === null) return reply.code(409).send({ error: 'youtube', message: YOUTUBE_REFUSED });
    if (t.lines > 0) return reply.code(409).send({ error: 'has_lines', message: 'This transcript already has lines. Remove them, or start a new transcript for it, to transcribe it automatically.' });

    if (config.unavailable !== null) {
      return reply.code(503).send({ error: 'transcription_unavailable', message: 'Automatic transcription is not switched on for this studio yet.', detail: config.unavailable });
    }
    if (config.provider === 'elevenlabs') {
      return reply.code(503).send({ error: 'transcription_unavailable', message: 'Automatic transcription is not switched on for this studio yet.', detail: ELEVENLABS_VIDEO_NOT_YET });
    }
    if (!(await ffmpegAvailable(config.ffmpegPath))) {
      return reply.code(503).send({ error: 'transcription_unavailable', message: 'Automatic transcription is not switched on for this studio yet.', detail: FFMPEG_MISSING });
    }
    const budget = await budgetFor(tx);
    if (budget.used) return reply.code(429).send({ error: 'ai_budget_used', message: aiBudgetUsed(budget), renewsOn: budget.renewsOn });

    // A job whose server stopped is said to have stopped, so a new one can start.
    await tx`update transcription_jobs set status = 'failed', error = ${STOPPED}, finished_at = now(), updated_at = now()
             where transcript_id = ${t.id}::uuid and status in ('queued', 'running')
               and heartbeat_at < now() - make_interval(mins => ${STALE_MINUTES})`;
    const [active] = await tx<{ id: string }[]>`
      select id from transcription_jobs where transcript_id = ${t.id}::uuid and status in ('queued', 'running')`;
    if (active !== undefined) return reply.code(409).send({ error: 'already_running', message: 'This is already being transcribed.', jobId: active.id });

    const [job] = await tx<JobRow[]>`
      insert into transcription_jobs (org_id, transcript_id, provider, model, created_by)
      values (${membership.orgId}::uuid, ${t.id}::uuid, ${config.provider}, ${config.model}, ${membership.userId}::uuid)
      returning id, status, chunks_done, chunks_total, error, provider, model, started_at, finished_at, lines_written, segments_skipped, false as stale`;
    if (job === undefined) throw new Error('transcription_jobs insert returned no row');
    queued.set(request, { orgId: membership.orgId, jobId: job.id });
    return reply.code(202).send({ job: jobOut(job) });
  }));

  app.get('/v1/transcripts/:id/transcription', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    const [t] = await tx<{ id: string; transcribed_by: string }[]>`select id, transcribed_by from transcripts where client_id = ${id}`;
    if (t === undefined) return reply.code(404).send({ error: 'transcript not found' });
    const [job] = await tx<JobRow[]>`
      select id, status, chunks_done, chunks_total, error, provider, model, started_at, finished_at, lines_written, segments_skipped,
             (heartbeat_at < now() - make_interval(mins => ${STALE_MINUTES})) as stale
      from transcription_jobs where transcript_id = ${t.id}::uuid
      order by created_at desc, id desc limit 1`;
    let changedSince = 0;
    if (job !== undefined && job.status === 'done' && job.finished_at !== null) {
      // Lines a person added or changed after the job wrote its own.
      const [c] = await tx<{ n: number }[]>`
        select count(*)::int as n from transcript_lines
        where transcript_id = ${t.id}::uuid
          and (client_id not like ${`${job.id}:%`} or updated_at > ${job.finished_at}::timestamptz + interval '2 seconds')`;
      changedSince = c?.n ?? 0;
    }
    return { transcribedBy: t.transcribed_by, job: job === undefined ? null : jobOut(job), changedSince };
  }));
}
