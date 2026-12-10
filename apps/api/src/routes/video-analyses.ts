/**
 * SIR'S 7 DECEMBER VIDEO ANALYSIS (Content Studio → Video Analysis; table 0183).
 *
 *   GET    /v1/video-analyses                    the studio's saved analyses, newest first
 *   POST   /v1/video-analyses                    {title?, sourceKind?, youtubeId?, fileName?, transcript?, format?, remarks?, script?}
 *   GET    /v1/video-analyses/:id                one, whole
 *   PUT    /v1/video-analyses/:id                the same fields; only those sent change
 *   DELETE /v1/video-analyses/:id
 *   POST   /v1/video-analyses/:id/analyse        a model analyses the SAVED transcript
 *   POST   /v1/video-analyses/:id/speakers       a model estimates who speaks in it
 *   POST   /v1/video-analyses/:id/script         {use: ('transcript'|'analysis'|'speakers')[], revise: boolean}
 *   GET    /v1/video-analyses/transcripts        the studio's Video transcription transcripts, to import one
 *   GET    /v1/video-analyses/transcripts/:id    one of them as text, "[0:42] …" a line
 *
 * What a person does with an analysis on sir's 10 December page — names, scenes, frames, the mood board and the
 * wish list — is routes/video-analysis-curation.ts (0188). A new analysis is made with its Favourites folder, and
 * deleting one deletes its frames' pictures with it.
 *
 * WHAT A MODEL WRITES IS WRITTEN HERE, NEVER SENT. `analysis`, `speakers`,
 * `garments` and `scriptBy` are refused by name on POST and PUT: each is
 * written only by its run, with the model that wrote it, when, and the sha256
 * of the transcript it read — so a reader is told when the transcript has
 * changed since ("stale"), and no client can put words in a model's mouth.
 *
 * WHAT IS COUNTED IS NOT HERE. Words, lines, pace, the speakers named by the
 * transcript's labels and the garment words are counted from the text by the
 * page (apps/web/lib/video-analysis.ts); no model is asked for them.
 *
 * The video is never stored: a file is played in the browser and only its
 * name is kept; a YouTube video is kept as its eleven-character id.
 *
 * Every run copies routes/ask.ts: the month's AI budget is checked first (429
 * with the renewal date), a provider that cannot run is a 503 that says so,
 * every call that reached a model is recorded in the spend ledger (a refused
 * answer was billed too), and the fake provider answers outside production.
 */
import { createHash } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import {
  ProviderUnavailableError, VIDEO_SCRIPT_FORMATS, modelLabel, runVideoAnalysis, runVideoScript, runVideoSpeakers,
  type CapabilityOutcome, type StructuredCallResult, type VideoAnalysisResult, type VideoScriptFormat, type VideoSpeakersResult,
} from '@costume/llm';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import { aiBudgetUsed, budgetFor } from '../ai-budget.js';
import type { Membership, OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { FAVOURITES, dropFramePictures } from './video-analysis-curation.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const MAX_TRANSCRIPT = 200_000;
const MAX_SCRIPT = 100_000;
const SOURCE_KINDS = ['none', 'file', 'youtube'] as const;
type SourceKind = (typeof SOURCE_KINDS)[number];
const INPUTS = ['transcript', 'analysis', 'speakers'] as const;
type ScriptInput = (typeof INPUTS)[number];

/** Who wrote a model's answer: the model, when, and about which transcript. */
export interface RunBy {
  model: string;
  modelLabel: string;
  provider: 'anthropic' | 'fake';
  at: string;
  /** The sha256 of the transcript the model read. */
  transcriptSha256: string;
  /** True when the transcript was longer than the model reads, and it read the start. */
  trimmed: boolean;
  /** True when the transcript has changed since: the answer is about an earlier version. */
  stale: boolean;
}

export interface ScriptBy {
  model: string;
  modelLabel: string;
  provider: 'anthropic' | 'fake';
  at: string;
  format: string;
  revised: boolean;
  used: ScriptInput[];
  /** A person has changed the script since the model wrote it. */
  edited: boolean;
}

export interface VideoAnalysisDto {
  id: string;
  title: string | null;
  sourceKind: SourceKind;
  youtubeId: string | null;
  fileName: string | null;
  transcript: string;
  format: string;
  remarks: string | null;
  script: string | null;
  scriptBy: ScriptBy | null;
  analysis: { result: VideoAnalysisResult; by: RunBy } | null;
  speakers: { result: VideoSpeakersResult; by: RunBy } | null;
  by: string;
  createdAt: string;
  updatedAt: string;
}

export interface VideoAnalysisListItem {
  id: string;
  title: string | null;
  sourceKind: SourceKind;
  youtubeId: string | null;
  fileName: string | null;
  hasTranscript: boolean;
  hasAnalysis: boolean;
  hasSpeakers: boolean;
  hasScript: boolean;
  by: string;
  updatedAt: string;
}

const obj = (b: unknown): Record<string, unknown> => (typeof b === 'object' && b !== null && !Array.isArray(b) ? b as Record<string, unknown> : {});
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');
const writer = (m: Membership): boolean => m.role !== 'viewer' && m.role !== 'guest';
const isReply = (x: unknown): x is DeferredReply => {
  if (typeof x !== 'object' || x === null) return false;
  const r = x as Record<string, unknown>;
  return typeof r['code'] === 'function' && typeof r['send'] === 'function';
};

/** Words, trimmed, or null when absent or blank; undefined when they are not words or run too long. */
const words = (v: unknown, max: number): string | null | undefined => {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || v.includes('\u0000')) return undefined;
  const t = v.trim();
  if (t === '') return null;
  return t.length <= max ? t : undefined;
};

/** The sentence for each CHECK a write can trip, so a refusal reads as what was wrong. */
const REFUSED: Readonly<Record<string, string>> = {
  video_analyses_title_usable: 'A title is 200 characters at most.',
  video_analyses_source_kind_known: 'A video is an uploaded file, a YouTube link, or none yet.',
  video_analyses_youtube_id_shape: 'That is not a YouTube video’s id.',
  video_analyses_file_name_usable: 'A file is kept by its name only, 255 characters at most.',
  video_analyses_source_whole: 'A file keeps its name and a YouTube video its id, and only that.',
  video_analyses_transcript_size: `A transcript is ${MAX_TRANSCRIPT.toLocaleString('en-GB')} characters at most.`,
  video_analyses_script_usable: `A script is ${MAX_SCRIPT.toLocaleString('en-GB')} characters at most.`,
  video_analyses_format_known: 'Choose one of the nine formats.',
  video_analyses_remarks_usable: 'Remarks are 4,000 characters at most.',
};

async function viaDb<T>(tx: OrgTx, reply: DeferredReply, run: (sp: OrgTx) => Promise<T>): Promise<T | DeferredReply> {
  try {
    return await tx.savepoint((sp) => run(sp as unknown as OrgTx)) as T;
  } catch (error) {
    const e = error as { code?: string; constraint_name?: string };
    if (e.code === '23514') return reply.code(400).send({ error: REFUSED[e.constraint_name ?? ''] ?? 'That analysis cannot be kept as it is.' });
    throw error;
  }
}

/* ── reading ─────────────────────────────────────────────────────────────── */

interface Row {
  id: string; title: string | null; source_kind: SourceKind; youtube_id: string | null; file_name: string | null;
  transcript: string; format: string; remarks: string | null; script: string | null; script_by: Record<string, unknown> | null;
  analysis: Record<string, unknown> | null; speakers: Record<string, unknown> | null; by: string; created_at: Date; updated_at: Date;
}

const ROW_COLUMNS = (tx: OrgTx) => tx`
  v.id, v.title, v.source_kind, v.youtube_id, v.file_name, v.transcript, v.format, v.remarks, v.script, v.script_by,
  v.analysis, v.speakers, v.created_at, v.updated_at,
  coalesce(nullif(btrim(u.display_name), ''), split_part(u.email, '@', 1)) as by`;

function runByOf(stored: Record<string, unknown> | undefined, transcript: string): RunBy {
  const b = stored ?? {};
  const model = typeof b['model'] === 'string' ? b['model'] : 'unknown';
  const shaWas = typeof b['transcriptSha256'] === 'string' ? b['transcriptSha256'] : '';
  return {
    model, modelLabel: modelLabel(model), provider: b['provider'] === 'fake' ? 'fake' : 'anthropic',
    at: typeof b['at'] === 'string' ? b['at'] : '', transcriptSha256: shaWas, trimmed: b['trimmed'] === true,
    stale: shaWas !== sha256(transcript),
  };
}

function toDto(r: Row): VideoAnalysisDto {
  const answer = <T>(j: Record<string, unknown> | null): { result: T; by: RunBy } | null =>
    (j === null ? null : { result: j['result'] as T, by: runByOf(j['by'] as Record<string, unknown> | undefined, r.transcript) });
  const sb = r.script_by;
  const model = sb === null ? '' : String(sb['model'] ?? '');
  return {
    id: r.id, title: r.title, sourceKind: r.source_kind, youtubeId: r.youtube_id, fileName: r.file_name,
    transcript: r.transcript, format: r.format, remarks: r.remarks, script: r.script,
    scriptBy: sb === null ? null : {
      model, modelLabel: modelLabel(model), provider: sb['provider'] === 'fake' ? 'fake' : 'anthropic', at: String(sb['at'] ?? ''),
      format: String(sb['format'] ?? ''), revised: sb['revised'] === true,
      used: Array.isArray(sb['used']) ? (sb['used'] as unknown[]).filter((u): u is ScriptInput => (INPUTS as readonly unknown[]).includes(u)) : [],
      edited: sb['edited'] === true,
    },
    analysis: answer<VideoAnalysisResult>(r.analysis),
    speakers: answer<VideoSpeakersResult>(r.speakers),
    by: r.by, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
  };
}

async function readOne(tx: OrgTx, id: string): Promise<Row | undefined> {
  const [row] = await tx<Row[]>`select ${ROW_COLUMNS(tx)} from video_analyses v join users u on u.id = v.updated_by where v.id = ${id}::uuid`;
  return row;
}

/* ── writing ─────────────────────────────────────────────────────────────── */

/** Fields only a run writes. Sending one is refused by name, so a stale or forged caller fails loudly. */
const RUN_WRITTEN: Readonly<Record<string, string>> = {
  analysis: 'analysis is written by the model’s run (POST /v1/video-analyses/:id/analyse), never sent.',
  speakers: 'speakers is written by the model’s run (POST /v1/video-analyses/:id/speakers), never sent.',
  garments: 'garments is written only by a model reading frames, which the app does not do yet.',
  scriptBy: 'scriptBy is written by the model’s run (POST /v1/video-analyses/:id/script), never sent.',
};
const FIELDS = ['title', 'sourceKind', 'youtubeId', 'fileName', 'transcript', 'format', 'remarks', 'script'] as const;

interface Patch {
  title?: string | null;
  source?: { kind: SourceKind; youtubeId: string | null; fileName: string | null };
  transcript?: string;
  format?: VideoScriptFormat;
  remarks?: string | null;
  script?: string | null;
}

/** The body as the fields to set, or the sentence saying what is wrong with it. */
function readPatch(body: unknown): Patch | { error: string } {
  const b = obj(body);
  for (const k of Object.keys(b)) {
    const run = RUN_WRITTEN[k];
    if (run !== undefined) return { error: run };
  }
  const unknown = Object.keys(b).filter((k) => !(FIELDS as readonly string[]).includes(k));
  if (unknown.length > 0) return { error: `unknown field(s): ${unknown.join(', ')}` };
  const out: Patch = {};
  if ('title' in b) {
    const t = words(b['title'], 200);
    if (t === undefined) return { error: REFUSED['video_analyses_title_usable'] ?? '' };
    out.title = t;
  }
  if ('sourceKind' in b) {
    const kind = b['sourceKind'];
    if (!(SOURCE_KINDS as readonly unknown[]).includes(kind)) return { error: REFUSED['video_analyses_source_kind_known'] ?? '' };
    if (kind === 'youtube') {
      const id = b['youtubeId'];
      if (typeof id !== 'string' || !YOUTUBE_ID.test(id)) return { error: 'A YouTube video is kept by its eleven-character id: send youtubeId.' };
      if (b['fileName'] !== undefined && b['fileName'] !== null) return { error: REFUSED['video_analyses_source_whole'] ?? '' };
      out.source = { kind: 'youtube', youtubeId: id, fileName: null };
    } else if (kind === 'file') {
      const name = words(b['fileName'], 255);
      if (name === undefined || name === null || /[/\\]/.test(name)) return { error: 'An uploaded video is kept by its file name only (no folders): send fileName.' };
      if (b['youtubeId'] !== undefined && b['youtubeId'] !== null) return { error: REFUSED['video_analyses_source_whole'] ?? '' };
      out.source = { kind: 'file', youtubeId: null, fileName: name };
    } else {
      if ((b['youtubeId'] ?? null) !== null || (b['fileName'] ?? null) !== null) return { error: REFUSED['video_analyses_source_whole'] ?? '' };
      out.source = { kind: 'none', youtubeId: null, fileName: null };
    }
  } else if ('youtubeId' in b || 'fileName' in b) {
    return { error: 'Send sourceKind with the YouTube id or the file name.' };
  }
  if ('transcript' in b) {
    const t = b['transcript'];
    if (typeof t !== 'string' || t.includes('\u0000')) return { error: 'A transcript is text.' };
    if (t.length > MAX_TRANSCRIPT) return { error: REFUSED['video_analyses_transcript_size'] ?? '' };
    out.transcript = t;
  }
  if ('format' in b) {
    const f = b['format'];
    if (!(VIDEO_SCRIPT_FORMATS as readonly unknown[]).includes(f)) return { error: REFUSED['video_analyses_format_known'] ?? '' };
    out.format = f as VideoScriptFormat;
  }
  if ('remarks' in b) {
    const r = words(b['remarks'], 4000);
    if (r === undefined) return { error: REFUSED['video_analyses_remarks_usable'] ?? '' };
    out.remarks = r;
  }
  if ('script' in b) {
    const s = b['script'];
    if (s !== null && (typeof s !== 'string' || s.includes('\u0000'))) return { error: 'A script is text.' };
    if (typeof s === 'string' && s.length > MAX_SCRIPT) return { error: REFUSED['video_analyses_script_usable'] ?? '' };
    out.script = typeof s === 'string' && s.trim() !== '' ? s : null;
  }
  return out;
}

/* ── the model's runs ────────────────────────────────────────────────────── */

type Run<T> = CapabilityOutcome<T> & { trimmed: boolean };

/**
 * Check the budget, run, record what was spent, and hand back the answer — or
 * the reply that says why there is none. The recording comes before anything
 * is written: a write that fails after the model answered has still spent it.
 */
async function runModel<T>(
  args: { tx: OrgTx; reply: DeferredReply; recordUsage: (r: { kind: 'video_analysis'; inputTokens: number; outputTokens: number; costUsd: number | null }) => Promise<void> },
  run: () => Promise<Run<T>>,
): Promise<{ value: T; call: StructuredCallResult; trimmed: boolean } | DeferredReply> {
  const { tx, reply, recordUsage } = args;
  const budget = await budgetFor(tx);
  if (budget.used) return reply.code(429).send({ error: 'ai_budget_used', message: aiBudgetUsed(budget), renewsOn: budget.renewsOn });
  let outcome: Run<T>;
  try {
    outcome = await run();
  } catch (error) {
    if (error instanceof ProviderUnavailableError) {
      return reply.code(503).send({
        error: 'video_analysis_unavailable',
        message: 'Video Analysis’s AI is not switched on for this studio yet. Everything counted from your text still works.',
        detail: error.message,
      });
    }
    throw error;
  }
  const { call } = outcome;
  if (call.inputTokens + call.outputTokens > 0) {
    await recordUsage({ kind: 'video_analysis', inputTokens: call.inputTokens, outputTokens: call.outputTokens, costUsd: call.costUsd });
  }
  if (outcome.kind === 'refused') {
    return reply.code(502).send({ error: 'answer_refused', message: 'That answer could not be used. Try again.', problems: outcome.problems });
  }
  return { value: outcome.value, call, trimmed: outcome.trimmed };
}

const byOf = (call: StructuredCallResult, transcript: string, trimmed: boolean): Record<string, unknown> => ({
  model: call.model, provider: call.provider, at: new Date().toISOString(), transcriptSha256: sha256(transcript), trimmed,
});

export function registerVideoAnalyses(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  app.get('/v1/video-analyses', orgRoute(async ({ tx }) => {
    const rows = await tx<{
      id: string; title: string | null; source_kind: SourceKind; youtube_id: string | null; file_name: string | null;
      has_transcript: boolean; has_analysis: boolean; has_speakers: boolean; has_script: boolean; by: string; updated_at: Date;
    }[]>`
      select v.id, v.title, v.source_kind, v.youtube_id, v.file_name, btrim(v.transcript) <> '' as has_transcript,
             v.analysis is not null as has_analysis, v.speakers is not null as has_speakers, v.script is not null as has_script,
             coalesce(nullif(btrim(u.display_name), ''), split_part(u.email, '@', 1)) as by, v.updated_at
      from video_analyses v join users u on u.id = v.updated_by
      order by v.updated_at desc, v.id desc`;
    const analyses: VideoAnalysisListItem[] = rows.map((r) => ({
      id: r.id, title: r.title, sourceKind: r.source_kind, youtubeId: r.youtube_id, fileName: r.file_name,
      hasTranscript: r.has_transcript, hasAnalysis: r.has_analysis, hasSpeakers: r.has_speakers, hasScript: r.has_script,
      by: r.by, updatedAt: iso(r.updated_at),
    }));
    return { analyses };
  }));

  /* Static before the id: Video transcription's transcripts, to import one (tables 0122). */
  app.get('/v1/video-analyses/transcripts', orgRoute(async ({ tx }) => {
    const rows = await tx<{ id: string; title: string; folder: string; lines: number; updated_at: Date }[]>`
      select t.client_id as id, t.title, t.folder, count(l.id)::int as lines, t.updated_at
      from transcripts t left join transcript_lines l on l.transcript_id = t.id
      group by t.id order by t.updated_at desc, t.id desc`;
    return { transcripts: rows.map((r) => ({ id: r.id, title: r.title, folder: r.folder, lines: r.lines, updatedAt: iso(r.updated_at) })) };
  }));

  app.get('/v1/video-analyses/transcripts/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    const [t] = await tx<{ id: string; client_id: string; title: string }[]>`select id, client_id, title from transcripts where client_id = ${id}`;
    if (t === undefined) return reply.code(404).send({ error: 'There is no such transcript.' });
    const lines = await tx<{ at_text: string | null; text: string }[]>`
      select at_text, text from transcript_lines where transcript_id = ${t.id}::uuid order by position asc, created_at asc, id asc`;
    // His transcript form: "[0:42] text" where the line has a time, the words alone where it has none.
    const text = lines.map((l) => (l.at_text === null || l.at_text === '' ? l.text : `[${l.at_text}] ${l.text}`)).join('\n');
    return { id: t.client_id, title: t.title, lines: lines.length, text };
  }));

  app.get('/v1/video-analyses/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such analysis.' });
    const row = await readOne(tx, id);
    return row === undefined ? reply.code(404).send({ error: 'There is no such analysis.' }) : { analysis: toDto(row) };
  }));

  app.post('/v1/video-analyses', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team saves video analyses.' });
    const p = readPatch(request.body);
    if ('error' in p) return reply.code(400).send({ error: p.error });
    const source = p.source ?? { kind: 'none', youtubeId: null, fileName: null };
    const saved = await viaDb(tx, reply, async (sp) => {
      const [row] = await sp<{ id: string }[]>`
        insert into video_analyses (org_id, title, source_kind, youtube_id, file_name, transcript, format, remarks, script, created_by, updated_by)
        values (${membership.orgId}::uuid, ${p.title ?? null}, ${source.kind}, ${source.youtubeId}, ${source.fileName}, ${p.transcript ?? ''},
          ${p.format ?? 'Web series episode'}, ${p.remarks ?? null}, ${p.script ?? null}, ${membership.userId}::uuid, ${membership.userId}::uuid)
        returning id`;
      // His wish list opens on a Favourites folder (0188): made with the analysis, so it is there from the first look.
      await sp`insert into video_analysis_wish_folders (org_id, analysis_id, name, created_by)
        values (${membership.orgId}::uuid, ${row?.id ?? ''}::uuid, ${FAVOURITES}, ${membership.userId}::uuid)`;
      return row?.id ?? '';
    });
    if (isReply(saved)) return saved;
    const row = await readOne(tx, saved);
    return reply.code(201).send({ analysis: row === undefined ? null : toDto(row) });
  }));

  app.put('/v1/video-analyses/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team saves video analyses.' });
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such analysis.' });
    const [was] = await tx<{ script: string | null; script_by: Record<string, unknown> | null }[]>`
      select script, script_by from video_analyses where id = ${id}::uuid for update`;
    if (was === undefined) return reply.code(404).send({ error: 'There is no such analysis.' });
    const p = readPatch(request.body);
    if ('error' in p) return reply.code(400).send({ error: p.error });
    /* A person changing a model's script makes it theirs in part: "edited since". Clearing it clears who wrote it. */
    const scriptChanged = p.script !== undefined && p.script !== was.script;
    const scriptBy = !scriptChanged ? was.script_by : p.script === null || was.script_by === null ? null : { ...was.script_by, edited: true };
    const saved = await viaDb(tx, reply, async (sp) => sp`
      update video_analyses set
        title = ${p.title === undefined ? sp`title` : p.title},
        source_kind = ${p.source === undefined ? sp`source_kind` : p.source.kind},
        youtube_id = ${p.source === undefined ? sp`youtube_id` : p.source.youtubeId},
        file_name = ${p.source === undefined ? sp`file_name` : p.source.fileName},
        transcript = ${p.transcript === undefined ? sp`transcript` : p.transcript},
        format = ${p.format === undefined ? sp`format` : p.format},
        remarks = ${p.remarks === undefined ? sp`remarks` : p.remarks},
        script = ${p.script === undefined ? sp`script` : p.script},
        script_by = ${scriptBy === null ? null : sp.json(scriptBy as never)},
        updated_by = ${membership.userId}::uuid, updated_at = now()
      where id = ${id}::uuid`);
    if (isReply(saved)) return saved;
    const row = await readOne(tx, id);
    return { analysis: row === undefined ? null : toDto(row) };
  }));

  app.delete('/v1/video-analyses/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team saves video analyses.' });
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such analysis.' });
    // Its frames go with it (0188, ON DELETE CASCADE); their pictures go too, each when nothing else uses it.
    const pictures = await tx<{ file_id: string }[]>`select file_id from video_analysis_frames where analysis_id = ${id}::uuid`;
    const gone = await tx`delete from video_analyses where id = ${id}::uuid returning id`;
    if (gone.length === 0) return reply.code(404).send({ error: 'There is no such analysis.' });
    await dropFramePictures(tx, storage, pictures.map((p) => p.file_id));
    return reply.code(204).send(undefined);
  }));

  /** The saved row a run reads, or the reply that says why it cannot run. */
  const forRun = async (tx: OrgTx, membership: Membership, id: string, reply: DeferredReply): Promise<Row | DeferredReply> => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team runs Video Analysis.' });
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such analysis.' });
    const row = await readOne(tx, id);
    return row === undefined ? reply.code(404).send({ error: 'There is no such analysis.' }) : row;
  };

  app.post('/v1/video-analyses/:id/analyse', orgRoute(async ({ tx, membership, request, reply, recordUsage }) => {
    const row = await forRun(tx, membership, (request.params as { id: string }).id, reply);
    if (isReply(row)) return row;
    if (row.transcript.trim() === '') return reply.code(400).send({ error: 'Add a transcript first (step 2), and save it.' });
    const done = await runModel({ tx, reply, recordUsage }, () => runVideoAnalysis(row.transcript));
    if (isReply(done)) return done;
    const answer = { result: done.value, by: byOf(done.call, row.transcript, done.trimmed) };
    await tx`update video_analyses set analysis = ${tx.json(answer as never)}, updated_by = ${membership.userId}::uuid, updated_at = now() where id = ${row.id}::uuid`;
    const after = await readOne(tx, row.id);
    return { analysis: after === undefined ? null : toDto(after) };
  }));

  app.post('/v1/video-analyses/:id/speakers', orgRoute(async ({ tx, membership, request, reply, recordUsage }) => {
    const row = await forRun(tx, membership, (request.params as { id: string }).id, reply);
    if (isReply(row)) return row;
    if (row.transcript.trim() === '') return reply.code(400).send({ error: 'Add a transcript first (step 2), and save it.' });
    const done = await runModel({ tx, reply, recordUsage }, () => runVideoSpeakers(row.transcript));
    if (isReply(done)) return done;
    const answer = { result: done.value, by: byOf(done.call, row.transcript, done.trimmed) };
    await tx`update video_analyses set speakers = ${tx.json(answer as never)}, updated_by = ${membership.userId}::uuid, updated_at = now() where id = ${row.id}::uuid`;
    const after = await readOne(tx, row.id);
    return { analysis: after === undefined ? null : toDto(after) };
  }));

  app.post('/v1/video-analyses/:id/script', orgRoute(async ({ tx, membership, request, reply, recordUsage }) => {
    const row = await forRun(tx, membership, (request.params as { id: string }).id, reply);
    if (isReply(row)) return row;
    const b = obj(request.body);
    const unknown = Object.keys(b).filter((k) => k !== 'use' && k !== 'revise');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const use = b['use'];
    if (!Array.isArray(use) || use.length === 0 || use.some((u) => !(INPUTS as readonly unknown[]).includes(u))) {
      return reply.code(400).send({ error: 'Choose what to use as input: the transcript, the analysis or the speakers.' });
    }
    const chosen = new Set(use as ScriptInput[]);
    const revise = b['revise'] === true;
    if (chosen.has('transcript') && row.transcript.trim() === '') return reply.code(400).send({ error: 'Add a transcript first (step 2), and save it.' });
    if (chosen.has('analysis') && row.analysis === null) return reply.code(400).send({ error: 'There is no analysis to use yet (step 3).' });
    if (chosen.has('speakers') && row.speakers === null) return reply.code(400).send({ error: 'There is no speaker estimate to use yet (step 4).' });
    if (revise && row.script === null) return reply.code(400).send({ error: 'There is no script to revise yet: write one first.' });
    const dto = toDto(row);
    const done = await runModel({ tx, reply, recordUsage }, () => runVideoScript({
      format: row.format as VideoScriptFormat, remarks: row.remarks,
      transcript: chosen.has('transcript') ? row.transcript : null,
      analysis: chosen.has('analysis') ? dto.analysis?.result ?? null : null,
      speakers: chosen.has('speakers') ? dto.speakers?.result.speakers ?? null : null,
      revise: revise ? row.script : null,
    }));
    if (isReply(done)) return done;
    const by = {
      model: done.call.model, provider: done.call.provider, at: new Date().toISOString(), format: row.format, revised: revise,
      used: INPUTS.filter((i) => chosen.has(i)), edited: false,
    };
    await tx`update video_analyses set script = ${done.value.script}, script_by = ${tx.json(by as never)},
      updated_by = ${membership.userId}::uuid, updated_at = now() where id = ${row.id}::uuid`;
    const after = await readOne(tx, row.id);
    return { analysis: after === undefined ? null : toDto(after) };
  }));
}
