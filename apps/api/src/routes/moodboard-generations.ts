/**
 * PICTURES FROM A MOOD BOARD'S NOTES (0234) — sir: "the remarks we write on mood boards must become a proper prompt
 * automatically, with a workflow behind it that gives images."
 *
 *   GET  /v1/moodboards/:id/generations/prompt?projectId=&framing=   the points and the exact words, free
 *   POST /v1/moodboards/:id/generations?projectId=   {framing, points?}
 *                                                    the image service draws ONE picture, and answers it with the
 *                                                    board's count (`generatedTotal`)
 *
 * THE PROMPT is built here, on the server, by `buildBoardPrompt` from the board's notes as they are in THIS
 * transaction — never accepted whole from the browser — so the words a person previews, the words sent and the words
 * kept on the receipt are one text. No model writes or rewrites it.
 *
 * POINTS A PERSON CHANGED (sir, 20 December; 0239). Each note line is a point, and a person may send their own words
 * for some of them: `points: [{key, text}]`, by the point's key (`note:<picture>`, `change:<picture>`, `pin:<pin>`).
 * They are checked before anything is spent (a list, at most POINT_EDITS_MAX, each once, cleaned, neither empty nor
 * past POINT_MAX, every key one of the points sent, and the whole still inside what the service reads) and built
 * through the same template, so the fixed words around them cannot be removed. Which points were changed is kept on
 * the board's record (`points_changed`) and said under the picture.
 *
 * ONE PICTURE A REQUEST. A click that asks for two makes two requests, one per framing, so each transaction holds
 * one call to the image service and a failure on the second keeps the first. A second click on the same board while
 * one is drawing is refused at once (409), never queued: the lock is a non-blocking transaction-level advisory lock
 * on the board, held until this transaction ends.
 *
 * THE ORDER, as every picture route here keeps it: the plan's monthly pictures (or the credit wallet) are checked
 * BEFORE the image service is asked; the money is recorded the moment the picture arrives (on its own connection,
 * so a later failure cannot roll the record back); then the picture is checked, stored, and kept as an `org_files`
 * picture with an `image_generations` receipt (model, size, exact prompt, tokens, cost), then this board's record,
 * then the wallet pays if it was what allowed the picture. The record's trigger marks the bytes reference-only.
 *
 * EVERY FAILURE SAYS WHY. Nothing to draw 400; changed points that cannot be sent 400 (409 when the board's notes
 * changed under them), naming the point by its key; a viewer or guest 403; no such board in this project 404; busy 409;
 * the plan's pictures used up and no credits 402; the safety system declined 422; the service failed 502, in a fixed
 * sentence from its status; no image service set up, or its key refused, 503; the production archived 409, before
 * anything is spent. The service's own words are the platform's, not a studio's: they go to the server's log. Both switches (`aiImages`, and `aiBoardImages` under it) are app.ts's hook: off answers 503 before this
 * file runs.
 */
import { createHash } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import { ARCHIVED_SENTENCE, type OrgRouteWrapper } from '../app.js';
import { generationGate, payForImage } from '../billing/wallet.js';
import {
  BOARD_PROMPT_MAX, buildBoardPrompt, FRAMING_WORDS, FRAMINGS, isFraming, NotesTooLong, NothingToDraw, POINT_MAX,
  PointsRefused, promptFrame, readPointEdits,
  type BoardPicture, type Framing, type PointEdit,
} from '../images/board-prompt.js';
import { imageProviderFor, imageServiceStatus, type ImageServiceStatus } from '../images/image-provider.js';
import { extensionFor, pictureSize } from '../images/picture-type.js';
import { ImageProviderUnavailable, logNoPicture, noPictureSentence } from '../images/provider.js';
import type { Membership, OrgTx } from '../org-context.js';
import { storageKeyFor, type Storage } from '../storage.js';
import { IMAGE_WORKSPACE_NOT_SET_UP, imageModelLabel } from './image-generations.js';
import { UUID, requireProjectId, resolveBoardInProject } from './moodboards.js';

/** Namespace for this feature's advisory locks (the two-key form): "mbg". */
const LOCK_NAMESPACE = 0x6d6267;
/** The size every picture here is drawn at, and checked to be. */
const DRAWN = 1024;
/** The newest pictures the board list carries per board; `generatedTotal` counts them all. */
export const GENERATED_SHOWN = 12;

const READ_ONLY = 'Only the studio’s team changes this.';
const writer = (m: Membership): boolean => m.role !== 'guest' && m.role !== 'viewer';

/** What a person reads when nobody has written on the board yet. */
export const NOTHING_TO_DRAW = 'Write a note, a change or a pin on a picture on this board first: the prompt is built only from what people wrote.';
/** What a person reads under every generated picture. */
export const CHOSEN_BY_THE_SERVICE = 'Anything your notes do not state — colour, cloth, cut — was chosen by the image service.';

/** The board's notes as they are now: every picture's note and change note, and every pin. Read in one pass. */
export async function boardPictures(tx: OrgTx, boardId: string): Promise<BoardPicture[]> {
  const images = await tx<{ id: string; created_at: Date; note: string | null; change_note: string | null }[]>`
    select id, created_at, note, change_note from moodboard_images
    where moodboard_id = ${boardId}::uuid order by created_at asc, id asc`;
  const ids = images.map((i) => i.id);
  const pins = ids.length === 0 ? [] : await tx<{ id: string; moodboard_image_id: string; label: string; comment: string; created_at: Date }[]>`
    select id, moodboard_image_id, label, comment, created_at from moodboard_image_annotations
    where moodboard_image_id = any(${ids}::uuid[]) order by created_at asc, id asc`;
  const byImage = new Map<string, BoardPicture['pins'][number][]>();
  for (const p of pins) {
    const list = byImage.get(p.moodboard_image_id) ?? [];
    list.push({ id: p.id, createdAt: new Date(p.created_at).toISOString(), label: p.label, comment: p.comment });
    byImage.set(p.moodboard_image_id, list);
  }
  return images.map((i) => ({
    id: i.id, createdAt: new Date(i.created_at).toISOString(), note: i.note, changeNote: i.change_note, pins: byImage.get(i.id) ?? [],
  }));
}

/** The image service as a person may see it: whether it is ready and what draws — never which variable is missing. */
export interface BoardImageService { ready: boolean; fake: boolean; model: string | null; label: string | null; message: string | null }

function publicStatus(status: ImageServiceStatus): BoardImageService {
  return {
    ready: status.ready, fake: status.fake, model: status.model, label: status.label,
    message: status.ready ? null : IMAGE_WORKSPACE_NOT_SET_UP,
  };
}

/** The same, read now: what the board list says before anybody clicks. Checked by name; nothing is sent. */
export const boardImageService = (): BoardImageService => publicStatus(imageServiceStatus());

/** A framing from the request: its name, or the picture's place in the click (0–3). */
export function readFraming(raw: unknown): Framing | null {
  if (isFraming(raw)) return raw;
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < FRAMINGS.length) return FRAMINGS[raw] ?? null;
  return null;
}

interface GeneratedRow {
  moodboard_id: string; generation_id: string; file_id: string; model: string; prompt: string; created_at: Date;
  framing: string; notes_used: number; notes_omitted: number; notes_repeated: number; points_changed: number; cost_usd: string | null;
}

/**
 * A refused set of changed points, as the answer carries it: the code, the sentence, and the point's key when it is
 * one point, so the screen can mark that point by identity. 409 when the board's notes moved under the points; 400
 * for everything the request itself got wrong.
 */
function pointsRefusal(error: PointsRefused): { status: 400 | 409; body: { error: string; message: string; point?: string } } {
  return {
    status: error.code === 'point_not_on_board' ? 409 : 400,
    body: { error: error.code, message: error.message, ...(error.key === null ? {} : { point: error.key }) },
  };
}

export interface GeneratedPicture {
  generationId: string;
  fileId: string;
  model: string;
  /** Who drew it, from the model the receipt records — never from the provider configured now. */
  modelLabel: string;
  framing: string;
  framingLabel: string;
  /** The exact words sent. */
  prompt: string;
  createdAt: string;
  notesUsed: number;
  notesOmitted: number;
  notesRepeated: number;
  /** How many of the points a person changed before it was drawn (0239). */
  pointsChanged: number;
  costUsd: number | null;
}

const pictureJson = (r: GeneratedRow): GeneratedPicture => ({
  generationId: r.generation_id,
  fileId: r.file_id,
  model: r.model,
  modelLabel: imageModelLabel(r.model),
  framing: r.framing,
  framingLabel: isFraming(r.framing) ? FRAMING_WORDS[r.framing] : r.framing,
  prompt: r.prompt,
  createdAt: new Date(r.created_at).toISOString(),
  notesUsed: r.notes_used,
  notesOmitted: r.notes_omitted,
  notesRepeated: r.notes_repeated,
  pointsChanged: r.points_changed,
  costUsd: r.cost_usd === null ? null : Number(r.cost_usd),
});

const GENERATED_COLUMNS = `mg.moodboard_id, g.id as generation_id, g.file_id, g.model, g.prompt, mg.created_at, mg.framing,
  jsonb_array_length(mg.notes_used)::int as notes_used, mg.notes_omitted, mg.notes_repeated,
  jsonb_array_length(mg.points_changed)::int as points_changed, g.cost_usd::text as cost_usd`;

/**
 * Each board's newest generated pictures (at most GENERATED_SHOWN, newest first by time then id) and how many it
 * has in all — for every board in ONE pair of queries, never one per board. The count is its own query, so the cap
 * is never printed as a total.
 */
export async function generatedForBoards(tx: OrgTx, boardIds: readonly string[]): Promise<Map<string, { generated: GeneratedPicture[]; generatedTotal: number }>> {
  const out = new Map<string, { generated: GeneratedPicture[]; generatedTotal: number }>();
  if (boardIds.length === 0) return out;
  const rows = await tx.unsafe<GeneratedRow[]>(`
    select ${GENERATED_COLUMNS}
    from (
      select m.*, row_number() over (partition by m.moodboard_id order by m.created_at desc, m.id desc) as rn
      from moodboard_generations m where m.moodboard_id = any($1::uuid[])
    ) mg
    join image_generations g on g.id = mg.generation_id
    where mg.rn <= ${GENERATED_SHOWN}
    order by mg.moodboard_id, mg.created_at desc, mg.id desc`, [boardIds as string[]]);
  const counts = await tx<{ moodboard_id: string; n: number }[]>`
    select moodboard_id, count(*)::int as n from moodboard_generations
    where moodboard_id = any(${boardIds as string[]}::uuid[]) group by moodboard_id`;
  for (const id of boardIds) out.set(id, { generated: [], generatedTotal: 0 });
  for (const r of rows) out.get(r.moodboard_id)?.generated.push(pictureJson(r));
  for (const c of counts) {
    const entry = out.get(c.moodboard_id);
    if (entry !== undefined) entry.generatedTotal = c.n;
  }
  return out;
}

export function registerMoodboardGenerations(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {

  /* ── the prompt, before anything is spent ── */
  app.get('/v1/moodboards/:id/generations/prompt', orgRoute(async ({ tx, request, reply }) => {
    const { id: boardId } = request.params as { id: string };
    if (!UUID.test(boardId)) return reply.code(400).send({ error: 'moodboard id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    if (await resolveBoardInProject(tx, boardId, projectId) === null) return reply.code(404).send({ error: 'moodboard not found' });
    const framing = readFraming((request.query as { framing?: string }).framing ?? 'whole');
    if (framing === null) return reply.code(400).send({ error: `framing must be one of ${FRAMINGS.join(', ')}` });

    const status = imageServiceStatus();
    let maxChars = BOARD_PROMPT_MAX;
    if (status.ready) maxChars = imageProviderFor().maxPromptChars;
    const service = publicStatus(status);
    try {
      const built = buildBoardPrompt(await boardPictures(tx, boardId), framing, { maxChars });
      return {
        prompt: built.prompt, framing: built.framing, framingLabel: FRAMING_WORDS[built.framing],
        // Each line is a point a person may change, by its key; `frame` is the fixed words around them, as sent.
        lines: built.lines, frame: promptFrame(built.framing), pointMax: POINT_MAX,
        omitted: built.omitted, repeated: built.repeated, imageService: service,
      };
    } catch (error) {
      if (error instanceof NothingToDraw) return { prompt: null, reason: 'nothing_to_draw', message: NOTHING_TO_DRAW, imageService: service };
      if (error instanceof NotesTooLong) {
        return { prompt: null, reason: 'notes_too_long', message: `The first note on this board is longer than the ${error.limit.toLocaleString('en-IN')} characters the image service reads. Shorten it.`, imageService: service };
      }
      throw error;
    }
  }));

  /* ── one picture ── */
  app.post('/v1/moodboards/:id/generations', orgRoute(async ({ tx, membership, request, reply, recordUsage }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'read_only', message: READ_ONLY });
    const { id: boardId } = request.params as { id: string };
    if (!UUID.test(boardId)) return reply.code(400).send({ error: 'moodboard id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    const board = await resolveBoardInProject(tx, boardId, projectId);
    if (board === null) return reply.code(404).send({ error: 'moodboard not found' });
    // An archived production takes no new picture. Asked here, before anything is spent: 0133's trigger on the
    // record would refuse it too, but only after the image service had been paid.
    const [production] = await tx<{ archived: boolean }[]>`
      select archived_at is not null as archived from projects where id = ${board.project_id}::uuid`;
    if (production?.archived === true) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const body = (typeof request.body === 'object' && request.body !== null && !Array.isArray(request.body) ? request.body : {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => k !== 'framing' && k !== 'points');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const framing = readFraming(body['framing'] ?? 'whole');
    if (framing === null) return reply.code(400).send({ error: `framing must be one of ${FRAMINGS.join(', ')}` });
    // A person's words for some points: their shape is checked here, before anything is read or spent; that each is
    // one of the board's points, below, once the notes are read.
    let edits: PointEdit[];
    try {
      edits = readPointEdits(body['points']);
    } catch (error) {
      if (!(error instanceof PointsRefused)) throw error;
      const refused = pointsRefusal(error);
      return reply.code(refused.status).send(refused.body);
    }

    // ONE CLICK AT A TIME PER BOARD. Never waits.
    const [lock] = await tx<{ locked: boolean }[]>`
      select pg_try_advisory_xact_lock(${LOCK_NAMESPACE}::int, hashtext(${boardId})) as locked`;
    if (lock?.locked !== true) {
      return reply.code(409).send({ error: 'generation_in_progress', message: 'A picture for this board is already being drawn. Try again when it finishes.' });
    }

    let provider;
    try {
      provider = imageProviderFor();
    } catch (error) {
      if (error instanceof ImageProviderUnavailable) return reply.code(503).send({ error: 'image_provider_unavailable', message: IMAGE_WORKSPACE_NOT_SET_UP });
      throw error;
    }

    let built;
    try {
      built = buildBoardPrompt(await boardPictures(tx, boardId), framing, { maxChars: provider.maxPromptChars, edits });
    } catch (error) {
      if (error instanceof PointsRefused) {
        const refused = pointsRefusal(error);
        return reply.code(refused.status).send(refused.body);
      }
      if (error instanceof NothingToDraw) return reply.code(400).send({ error: 'nothing_to_draw', message: NOTHING_TO_DRAW });
      if (error instanceof NotesTooLong) {
        return reply.code(400).send({ error: 'notes_too_long', message: `The first note on this board is longer than the ${error.limit.toLocaleString('en-IN')} characters the image service reads. Shorten it.` });
      }
      throw error;
    }

    // The plan's pictures this month, else the credit wallet — before the image service is asked.
    const gate = await generationGate(tx);
    if (gate.kind === 'refused') return reply.code(402).send(gate.refusal);

    const outcome = await provider.draw(built.prompt);
    if (outcome.kind === 'refused') {
      return reply.code(422).send({ error: 'image_refused', message: `${outcome.reason} Nothing was kept. Change the notes or the points and try again.` });
    }
    // The service's own words are the PLATFORM's — its account, its limits, the platform's variables — so they are
    // logged for the platform team, and the studio is told a fixed sentence (provider.ts noPictureSentence).
    if (outcome.kind === 'unavailable') {
      logNoPicture(request.log, { reason: outcome.reason, status: null });
      return reply.code(503).send({ error: 'image_provider_unavailable', message: IMAGE_WORKSPACE_NOT_SET_UP });
    }
    if (outcome.kind === 'failed') {
      logNoPicture(request.log, outcome);
      return reply.code(502).send({ error: 'image_provider_failed', message: noPictureSentence({ reason: outcome.reason, status: outcome.status, refused: false }) });
    }
    const image = outcome.image;
    // The money left when the picture arrived: recorded now, on its own connection, before anything can fail.
    await recordUsage({ kind: 'image', inputTokens: image.inputTokens, outputTokens: image.outputTokens, costUsd: image.costUsd });

    const got = pictureSize(image.bytes);
    if (got === null || got.width !== DRAWN || got.height !== DRAWN) {
      return reply.code(502).send({
        error: 'image_wrong_size',
        message: `The image service returned ${got === null ? 'something that is not a PNG or a JPEG' : `a ${got.width} × ${got.height} picture`}, not the ${DRAWN} × ${DRAWN} asked for, so it was not kept.`,
      });
    }
    const sha = createHash('sha256').update(image.bytes).digest('hex');
    const key = storageKeyFor(membership.orgId, 'org', sha);
    await storage.put(key, image.bytes, image.contentType);
    const day = new Date().toISOString().slice(0, 10);
    const [file] = await tx<{ id: string }[]>`
      insert into org_files (org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${membership.orgId}, null, 'picture', ${key}, ${sha}, ${image.bytes.length}, ${image.contentType},
              ${`mood-board-notes-${day}-${framing}.${extensionFor(image.contentType)}`}, ${membership.userId}::uuid)
      returning id`;
    if (file === undefined) throw new Error('org_files insert returned no row');
    const [receipt] = await tx<{ id: string }[]>`
      insert into image_generations (org_id, brief_id, file_id, model, size, prompt, input_tokens, output_tokens, cost_usd, created_by)
      values (${membership.orgId}, null, ${file.id}::uuid, ${image.model}, ${String(DRAWN)}, ${built.prompt},
              ${image.inputTokens}, ${image.outputTokens}, ${image.costUsd}, ${membership.userId}::uuid)
      returning id`;
    if (receipt === undefined) throw new Error('image_generations insert returned no row');
    const notesUsed = built.lines.map((l) => ({ pictureId: l.pictureId, source: l.source, sourceId: l.sourceId }));
    // Named on every insert, though 0239 gives it a default: the default is for writers that cannot change a point.
    const pointsChanged = built.changed.map((l) => ({ pictureId: l.pictureId, source: l.source, sourceId: l.sourceId }));
    const [record] = await tx<{ id: string }[]>`
      insert into moodboard_generations (org_id, project_id, moodboard_id, generation_id, framing, notes_used, notes_omitted, notes_repeated, points_changed, created_by)
      values (${membership.orgId}, ${board.project_id}::uuid, ${boardId}::uuid, ${receipt.id}::uuid, ${framing}, ${tx.json(notesUsed)},
              ${built.omitted}, ${built.repeated}, ${tx.json(pointsChanged)}, ${membership.userId}::uuid)
      returning id`;
    if (record === undefined) throw new Error('moodboard_generations insert returned no row');
    const walletLeft = await payForImage(tx, gate, 'A picture from a mood board’s notes');

    const [row] = await tx.unsafe<GeneratedRow[]>(`
      select ${GENERATED_COLUMNS}
      from moodboard_generations mg join image_generations g on g.id = mg.generation_id
      where mg.id = $1::uuid`, [record.id]);
    if (row === undefined) throw new Error('the picture just kept could not be read back');
    // The board's count as this transaction leaves it. The board's lock refuses every other picture for it until this
    // commits, so the count is exact then: the board shows it until its own list catches up, and never adds this
    // picture to a list that already counts it.
    const [counted] = await tx<{ n: number }[]>`
      select count(*)::int as n from moodboard_generations where moodboard_id = ${boardId}::uuid`;
    if (counted === undefined) throw new Error('the board\'s pictures could not be counted');
    return reply.code(201).send({
      generation: pictureJson(row),
      generatedTotal: counted.n,
      caption: CHOSEN_BY_THE_SERVICE,
      ...(walletLeft === null ? {} : { walletCreditsLeft: walletLeft }),
    });
  }));
}
