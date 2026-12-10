/**
 * SIR'S 10 DECEMBER VIDEO ANALYSIS — what a person does with an analysis (table 0188).
 *
 *   GET    /v1/video-analyses/:id/curation           names, scenes, frames, wish-list folders and items
 *   PUT    /v1/video-analyses/:id/names              {label, name}: a name for a transcript label; a blank name clears it
 *   POST   /v1/video-analyses/:id/scenes             {startMs, title}: a scene a person marked
 *   PUT    /v1/video-analyses/:id/scenes/:sceneId    {title?, board?}: rename it; make (true) or drop (false) its costume board
 *   DELETE /v1/video-analyses/:id/scenes/:sceneId
 *   POST   /v1/video-analyses/:id/boards             a costume board for every scene that has none
 *   POST   /v1/video-analyses/:id/frames             {fileId, atMs, speakerLabel?}: a frame captured in the browser
 *   PUT    /v1/video-analyses/:id/frames/:frameId    {speakerLabel?, look?, garments?, era?, remark?, mood?}
 *   DELETE /v1/video-analyses/:id/frames/:frameId    the frame, and its picture when nothing else uses it
 *   POST   /v1/video-analyses/:id/wish-folders       {name}
 *   PUT    /v1/video-analyses/:id/wish               {folder, sceneId | frameId}: saved to, or moved to, a folder
 *   DELETE /v1/video-analyses/:id/wish/:itemId
 *
 * Every write answers with the whole curation, so the page shows what was kept rather than what it sent.
 *
 * NOTHING HERE IS A MODEL'S. His page simulates the scenes, the frames and the garment tags. Here a scene is
 * where a person said one starts, a frame is a picture the browser drew from the video and uploaded as one of
 * the studio's pictures (routes/files.ts), and a garment is what a person tagged. packages/llm sends no images to
 * a model, so nothing suggests a tag, and no confidence is stored or shown.
 *
 * THE PICTURE IS NAMED BY ITS FILE, never by a storage path: `fileId` must be one of this studio's pictures,
 * read through RLS, so another studio's file id reads as absent (CLAUDE.md, the storage tier).
 */
import type { FastifyInstance } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { Membership, OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A day of video, in milliseconds: the CHECKs' bound. */
const MAX_MS = 86_400_000;

/** His five garment categories (`gList`: top, bottom, outer, shoe, acc). */
export const GARMENT_CATEGORIES = ['Top', 'Bottom', 'Outerwear', 'Footwear', 'Accessory'] as const;
export type GarmentCategory = (typeof GARMENT_CATEGORIES)[number];
/** The words a garment may carry besides its category, each 1 to 40 characters. */
export const GARMENT_FIELDS = ['type', 'colour', 'pattern', 'fabric'] as const;
type GarmentField = (typeof GARMENT_FIELDS)[number];

/** The default wish-list folder, his `Favourites`: made with every new analysis, and by name when first used. */
export const FAVOURITES = 'Favourites';

export interface VaGarment { category: GarmentCategory; type: string | null; colour: string | null; pattern: string | null; fabric: string | null }
export interface VaName { label: string; name: string }
export interface VaScene { id: string; startMs: number; title: string; boardAt: string | null }
export interface VaFrame {
  id: string; fileId: string; atMs: number; speakerLabel: string | null; look: number | null; garments: VaGarment[];
  era: string | null; remark: string | null; pushedAt: string | null; by: string; createdAt: string;
}
export interface VaFolder { id: string; name: string }
export interface VaWishItem { id: string; folderId: string; sceneId: string | null; frameId: string | null }
export interface VaCuration { names: VaName[]; scenes: VaScene[]; frames: VaFrame[]; folders: VaFolder[]; wish: VaWishItem[] }

const obj = (b: unknown): Record<string, unknown> => (typeof b === 'object' && b !== null && !Array.isArray(b) ? b as Record<string, unknown> : {});
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
const isoOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : iso(v));
const writer = (m: Membership): boolean => m.role !== 'viewer' && m.role !== 'guest';
const isReply = (x: unknown): x is DeferredReply => {
  if (typeof x !== 'object' || x === null) return false;
  const r = x as Record<string, unknown>;
  return typeof r['code'] === 'function' && typeof r['send'] === 'function';
};

/** Words, trimmed: null when absent or blank, undefined when they are not words or run past `max`. */
const words = (v: unknown, max: number): string | null | undefined => {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || v.includes('\u0000')) return undefined;
  const t = v.trim();
  if (t === '') return null;
  return t.length <= max ? t : undefined;
};

const wholeMs = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_MS ? v : null);

/** The sentence for each constraint a write can trip, so a refusal reads as what was wrong. */
const REFUSED: Readonly<Record<string, string>> = {
  video_analysis_names_label_usable: 'A speaker label is 40 characters at most.',
  video_analysis_names_name_usable: 'A name is 80 characters at most.',
  video_analysis_scenes_start_range: 'A scene starts inside the video.',
  video_analysis_scenes_title_usable: 'A scene title is 120 characters at most.',
  video_analysis_scenes_one_start: 'A scene already starts there.',
  video_analysis_frames_at_range: 'A frame is taken from inside the video.',
  video_analysis_frames_speaker_usable: 'A speaker label is 40 characters at most.',
  video_analysis_frames_look_range: 'A look is numbered 1 to 12.',
  video_analysis_frames_garments_valid: 'Each garment is one of the five categories, and each word 40 characters at most (12 garments at most).',
  video_analysis_frames_era_usable: 'An era is 40 characters at most.',
  video_analysis_frames_remark_usable: 'A remark is 1,000 characters at most.',
  video_analysis_wish_folders_name_usable: 'A folder name is 60 characters at most.',
  video_analysis_wish_folders_one_name: 'That folder already exists.',
};

async function viaDb<T>(tx: OrgTx, reply: DeferredReply, run: (sp: OrgTx) => Promise<T>): Promise<T | DeferredReply> {
  try {
    return await tx.savepoint((sp) => run(sp as unknown as OrgTx)) as T;
  } catch (error) {
    const e = error as { code?: string; constraint_name?: string };
    const said = REFUSED[e.constraint_name ?? ''];
    if (e.code === '23514') return reply.code(400).send({ error: said ?? 'That cannot be kept as it is.' });
    if (e.code === '23505') return reply.code(409).send({ error: said ?? 'That is already kept.' });
    throw error;
  }
}

/** Garments as sent, checked as the CHECK checks them: the list, or the sentence saying what is wrong. */
export function readGarments(v: unknown): VaGarment[] | { error: string } {
  if (!Array.isArray(v)) return { error: 'garments is a list.' };
  if (v.length > 12) return { error: REFUSED['video_analysis_frames_garments_valid'] ?? '' };
  const out: VaGarment[] = [];
  for (const g of v) {
    const o = obj(g);
    if (typeof g !== 'object' || g === null || Array.isArray(g)) return { error: 'Each garment is an object.' };
    const unknown = Object.keys(o).filter((k) => k !== 'category' && !(GARMENT_FIELDS as readonly string[]).includes(k));
    if (unknown.length > 0) return { error: `unknown garment field(s): ${unknown.join(', ')}` };
    const category = o['category'];
    if (!(GARMENT_CATEGORIES as readonly unknown[]).includes(category)) return { error: `A garment's category is one of ${GARMENT_CATEGORIES.join(', ')}.` };
    const row: VaGarment = { category: category as GarmentCategory, type: null, colour: null, pattern: null, fabric: null };
    for (const f of GARMENT_FIELDS) {
      const w = words(o[f], 40);
      if (w === undefined) return { error: REFUSED['video_analysis_frames_garments_valid'] ?? '' };
      row[f] = w;
    }
    out.push(row);
  }
  return out;
}

/** What is stored: only the fields that say something, so a blank word is absent rather than an empty string. */
const storedGarments = (gs: readonly VaGarment[]): Record<string, string>[] => gs.map((g) => {
  const o: Record<string, string> = { category: g.category };
  for (const f of GARMENT_FIELDS) { const w = g[f]; if (w !== null) o[f] = w; }
  return o;
});

const garmentsOf = (stored: unknown): VaGarment[] => (Array.isArray(stored) ? stored : []).map((g) => {
  const o = obj(g);
  const w = (f: GarmentField): string | null => (typeof o[f] === 'string' ? o[f] as string : null);
  return { category: o['category'] as GarmentCategory, type: w('type'), colour: w('colour'), pattern: w('pattern'), fabric: w('fabric') };
});

export async function readCuration(tx: OrgTx, analysisId: string): Promise<VaCuration> {
  const [names, scenes, frames, folders, wish] = await Promise.all([
    tx<{ label: string; name: string }[]>`select label, name from video_analysis_names where analysis_id = ${analysisId}::uuid order by label`,
    tx<{ id: string; start_ms: number; title: string; board_at: Date | null }[]>`
      select id, start_ms, title, board_at from video_analysis_scenes where analysis_id = ${analysisId}::uuid order by start_ms, id`,
    tx<{
      id: string; file_id: string; at_ms: number; speaker_label: string | null; look: number | null; garments: unknown;
      era: string | null; remark: string | null; pushed_at: Date | null; by: string; created_at: Date;
    }[]>`
      select f.id, f.file_id, f.at_ms, f.speaker_label, f.look, f.garments, f.era, f.remark, f.pushed_at, f.created_at,
             coalesce(nullif(btrim(u.display_name), ''), split_part(u.email, '@', 1)) as by
      from video_analysis_frames f join users u on u.id = f.created_by
      where f.analysis_id = ${analysisId}::uuid order by f.at_ms, f.created_at, f.id`,
    tx<{ id: string; name: string }[]>`
      select id, name from video_analysis_wish_folders where analysis_id = ${analysisId}::uuid
      order by (lower(name) = lower(${FAVOURITES})) desc, created_at, id`,
    tx<{ id: string; folder_id: string; scene_id: string | null; frame_id: string | null }[]>`
      select id, folder_id, scene_id, frame_id from video_analysis_wish_items where analysis_id = ${analysisId}::uuid order by created_at, id`,
  ]);
  return {
    names: names.map((n) => ({ label: n.label, name: n.name })),
    scenes: scenes.map((s) => ({ id: s.id, startMs: s.start_ms, title: s.title, boardAt: isoOrNull(s.board_at) })),
    frames: frames.map((f) => ({
      id: f.id, fileId: f.file_id, atMs: f.at_ms, speakerLabel: f.speaker_label, look: f.look, garments: garmentsOf(f.garments),
      era: f.era, remark: f.remark, pushedAt: isoOrNull(f.pushed_at), by: f.by, createdAt: iso(f.created_at),
    })),
    folders: folders.map((f) => ({ id: f.id, name: f.name })),
    wish: wish.map((w) => ({ id: w.id, folderId: w.folder_id, sceneId: w.scene_id, frameId: w.frame_id })),
  };
}

/**
 * Remove the pictures of frames that are gone, each when no other row uses it: its `org_files` row (a row that
 * another record still names is kept — the FK answers 23503), then the stored object when no other row names its
 * key. Inside the caller's transaction, after the frames' rows, as routes/files.ts deletes one: a storage failure
 * throws and rolls everything back, so a record never points at bytes that are gone.
 */
export async function dropFramePictures(tx: OrgTx, storage: Storage, fileIds: readonly string[]): Promise<void> {
  for (const fileId of new Set(fileIds)) {
    const [still] = await tx<{ n: number }[]>`select count(*)::int as n from video_analysis_frames where file_id = ${fileId}::uuid`;
    if ((still?.n ?? 0) > 0) continue;
    const [row] = await tx<{ storage_key: string }[]>`select storage_key from org_files where id = ${fileId}::uuid`;
    if (row === undefined) continue;
    let removed = true;
    try {
      await tx.savepoint(async (sp) => { await sp`delete from org_files where id = ${fileId}::uuid`; });
    } catch (error) {
      if ((error as { code?: string }).code !== '23503') throw error;
      removed = false;
    }
    if (!removed) continue;
    const [others] = await tx<{ n: number }[]>`select count(*)::int as n from org_files where storage_key = ${row.storage_key}`;
    if ((others?.n ?? 0) === 0) await storage.delete(row.storage_key);
  }
}

export function registerVideoAnalysisCuration(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  /** The analysis a request names, when this studio has it; or the reply that says why not. */
  const analysisOf = async (tx: OrgTx, id: string, reply: DeferredReply): Promise<string | DeferredReply> => {
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such analysis.' });
    const [row] = await tx<{ id: string }[]>`select id from video_analyses where id = ${id}::uuid`;
    return row === undefined ? reply.code(404).send({ error: 'There is no such analysis.' }) : row.id;
  };
  /** The same, for a write: only the studio's team writes. */
  const forWrite = async (tx: OrgTx, membership: Membership, id: string, reply: DeferredReply): Promise<string | DeferredReply> => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team changes a video analysis.' });
    const a = await analysisOf(tx, id, reply);
    if (isReply(a)) return a;
    // A change to what the analysis keeps is a change to the analysis: the studio's list orders by it.
    await tx`update video_analyses set updated_by = ${membership.userId}::uuid, updated_at = now() where id = ${a}::uuid`;
    return a;
  };
  const answer = async (tx: OrgTx, a: string): Promise<{ curation: VaCuration }> => ({ curation: await readCuration(tx, a) });
  const params = (request: { params: unknown }): Record<string, string> => request.params as Record<string, string>;

  app.get('/v1/video-analyses/:id/curation', orgRoute(async ({ tx, request, reply }) => {
    const a = await analysisOf(tx, params(request)['id'] ?? '', reply);
    if (isReply(a)) return a;
    return answer(tx, a);
  }));

  /* ── names ── */

  app.put('/v1/video-analyses/:id/names', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = obj(request.body);
    const unknown = Object.keys(b).filter((k) => k !== 'label' && k !== 'name');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const label = words(b['label'], 40);
    if (label === undefined || label === null) return reply.code(400).send({ error: 'Name the speaker label, as the transcript writes it (40 characters at most).' });
    const name = words(b['name'], 80);
    if (name === undefined) return reply.code(400).send({ error: REFUSED['video_analysis_names_name_usable'] ?? '' });
    const a = await forWrite(tx, membership, params(request)['id'] ?? '', reply);
    if (isReply(a)) return a;
    const done = await viaDb(tx, reply, async (sp) => {
      if (name === null) {
        await sp`delete from video_analysis_names where analysis_id = ${a}::uuid and label = ${label}`;
      } else {
        await sp`insert into video_analysis_names (analysis_id, org_id, label, name, updated_by)
          values (${a}::uuid, ${membership.orgId}::uuid, ${label}, ${name}, ${membership.userId}::uuid)
          on conflict (analysis_id, label) do update set name = excluded.name, updated_by = excluded.updated_by, updated_at = now()`;
      }
      return true;
    });
    if (isReply(done)) return done;
    return answer(tx, a);
  }));

  /* ── scenes ── */

  app.post('/v1/video-analyses/:id/scenes', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = obj(request.body);
    const unknown = Object.keys(b).filter((k) => k !== 'startMs' && k !== 'title');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const start = wholeMs(b['startMs']);
    if (start === null) return reply.code(400).send({ error: 'startMs is where the scene starts, in whole milliseconds inside the video.' });
    const title = words(b['title'], 120);
    if (title === undefined || title === null) return reply.code(400).send({ error: 'Give the scene a title (120 characters at most).' });
    const a = await forWrite(tx, membership, params(request)['id'] ?? '', reply);
    if (isReply(a)) return a;
    const done = await viaDb(tx, reply, (sp) => sp`
      insert into video_analysis_scenes (org_id, analysis_id, start_ms, title, created_by)
      values (${membership.orgId}::uuid, ${a}::uuid, ${start}, ${title}, ${membership.userId}::uuid)`);
    if (isReply(done)) return done;
    return reply.code(201).send(await answer(tx, a));
  }));

  app.put('/v1/video-analyses/:id/scenes/:sceneId', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = obj(request.body);
    const unknown = Object.keys(b).filter((k) => k !== 'title' && k !== 'board');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const title = 'title' in b ? words(b['title'], 120) : null;
    if ('title' in b && (title === undefined || title === null)) return reply.code(400).send({ error: 'Give the scene a title (120 characters at most).' });
    if ('board' in b && typeof b['board'] !== 'boolean') return reply.code(400).send({ error: 'board is true (make the costume board) or false.' });
    const sceneId = params(request)['sceneId'] ?? '';
    if (!UUID.test(sceneId)) return reply.code(404).send({ error: 'There is no such scene.' });
    const a = await forWrite(tx, membership, params(request)['id'] ?? '', reply);
    if (isReply(a)) return a;
    const board = b['board'];
    const done = await viaDb(tx, reply, (sp) => sp`
      update video_analysis_scenes set
        title = ${typeof title === 'string' ? title : sp`title`},
        board_at = ${board === true ? sp`coalesce(board_at, now())` : board === false ? null : sp`board_at`}
      where id = ${sceneId}::uuid and analysis_id = ${a}::uuid returning id`);
    if (isReply(done)) return done;
    if (done.length === 0) return reply.code(404).send({ error: 'There is no such scene.' });
    return answer(tx, a);
  }));

  app.delete('/v1/video-analyses/:id/scenes/:sceneId', orgRoute(async ({ tx, membership, request, reply }) => {
    const sceneId = params(request)['sceneId'] ?? '';
    if (!UUID.test(sceneId)) return reply.code(404).send({ error: 'There is no such scene.' });
    const a = await forWrite(tx, membership, params(request)['id'] ?? '', reply);
    if (isReply(a)) return a;
    const gone = await tx`delete from video_analysis_scenes where id = ${sceneId}::uuid and analysis_id = ${a}::uuid returning id`;
    if (gone.length === 0) return reply.code(404).send({ error: 'There is no such scene.' });
    return answer(tx, a);
  }));

  app.post('/v1/video-analyses/:id/boards', orgRoute(async ({ tx, membership, request, reply }) => {
    if (Object.keys(obj(request.body)).length > 0) return reply.code(400).send({ error: 'This takes no fields.' });
    const a = await forWrite(tx, membership, params(request)['id'] ?? '', reply);
    if (isReply(a)) return a;
    const [any] = await tx<{ n: number }[]>`select count(*)::int as n from video_analysis_scenes where analysis_id = ${a}::uuid`;
    if ((any?.n ?? 0) === 0) return reply.code(400).send({ error: 'Mark a scene in the Script tab first: a board is made for a scene.' });
    await tx`update video_analysis_scenes set board_at = now() where analysis_id = ${a}::uuid and board_at is null`;
    return answer(tx, a);
  }));

  /* ── frames ── */

  app.post('/v1/video-analyses/:id/frames', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = obj(request.body);
    if ('storageKey' in b) return reply.code(400).send({ error: 'storageKey is not accepted — name the uploaded picture by its fileId.' });
    const unknown = Object.keys(b).filter((k) => k !== 'fileId' && k !== 'atMs' && k !== 'speakerLabel');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const fileId = b['fileId'];
    if (typeof fileId !== 'string' || !UUID.test(fileId)) return reply.code(400).send({ error: 'fileId is the uploaded picture’s id.' });
    const at = wholeMs(b['atMs']);
    if (at === null) return reply.code(400).send({ error: 'atMs is where the frame was taken, in whole milliseconds inside the video.' });
    const speaker = words(b['speakerLabel'], 40);
    if (speaker === undefined) return reply.code(400).send({ error: REFUSED['video_analysis_frames_speaker_usable'] ?? '' });
    const a = await forWrite(tx, membership, params(request)['id'] ?? '', reply);
    if (isReply(a)) return a;
    // One of this studio's own pictures (RLS scopes org_files): another studio's id reads as absent.
    const [file] = await tx<{ kind: string }[]>`select kind from org_files where id = ${fileId}::uuid`;
    if (file === undefined) return reply.code(404).send({ error: 'That picture is not one of this studio’s uploads.' });
    if (file.kind !== 'picture') return reply.code(400).send({ error: 'A frame is a picture.' });
    const done = await viaDb(tx, reply, (sp) => sp`
      insert into video_analysis_frames (org_id, analysis_id, file_id, at_ms, speaker_label, created_by)
      values (${membership.orgId}::uuid, ${a}::uuid, ${fileId}::uuid, ${at}, ${speaker}, ${membership.userId}::uuid) returning id`);
    if (isReply(done)) return done;
    return reply.code(201).send({ frameId: (done[0] as { id: string } | undefined)?.id ?? null, ...(await answer(tx, a)) });
  }));

  app.put('/v1/video-analyses/:id/frames/:frameId', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = obj(request.body);
    const FIELDS = ['speakerLabel', 'look', 'garments', 'era', 'remark', 'mood'];
    const unknown = Object.keys(b).filter((k) => !FIELDS.includes(k));
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    if (Object.keys(b).length === 0) return reply.code(400).send({ error: 'Send what changes.' });
    const speaker = words(b['speakerLabel'], 40);
    if ('speakerLabel' in b && speaker === undefined) return reply.code(400).send({ error: REFUSED['video_analysis_frames_speaker_usable'] ?? '' });
    const look = b['look'];
    if ('look' in b && look !== null && !(typeof look === 'number' && Number.isInteger(look) && look >= 1 && look <= 12)) {
      return reply.code(400).send({ error: REFUSED['video_analysis_frames_look_range'] ?? '' });
    }
    const garments = 'garments' in b ? readGarments(b['garments']) : null;
    if (garments !== null && 'error' in garments) return reply.code(400).send({ error: garments.error });
    const era = words(b['era'], 40);
    if ('era' in b && era === undefined) return reply.code(400).send({ error: REFUSED['video_analysis_frames_era_usable'] ?? '' });
    const remark = words(b['remark'], 1000);
    if ('remark' in b && remark === undefined) return reply.code(400).send({ error: REFUSED['video_analysis_frames_remark_usable'] ?? '' });
    if ('mood' in b && typeof b['mood'] !== 'boolean') return reply.code(400).send({ error: 'mood is true (push it to the mood board) or false.' });
    const frameId = params(request)['frameId'] ?? '';
    if (!UUID.test(frameId)) return reply.code(404).send({ error: 'There is no such frame.' });
    const a = await forWrite(tx, membership, params(request)['id'] ?? '', reply);
    if (isReply(a)) return a;
    const done = await viaDb(tx, reply, (sp) => sp`
      update video_analysis_frames set
        speaker_label = ${'speakerLabel' in b ? speaker ?? null : sp`speaker_label`},
        look = ${'look' in b ? (look as number | null) : sp`look`},
        garments = ${garments === null ? sp`garments` : sp.json(storedGarments(garments) as never)},
        era = ${'era' in b ? era ?? null : sp`era`},
        remark = ${'remark' in b ? remark ?? null : sp`remark`},
        pushed_at = ${b['mood'] === true ? sp`coalesce(pushed_at, now())` : b['mood'] === false ? null : sp`pushed_at`},
        updated_at = now()
      where id = ${frameId}::uuid and analysis_id = ${a}::uuid returning id`);
    if (isReply(done)) return done;
    if (done.length === 0) return reply.code(404).send({ error: 'There is no such frame.' });
    return answer(tx, a);
  }));

  app.delete('/v1/video-analyses/:id/frames/:frameId', orgRoute(async ({ tx, membership, request, reply }) => {
    const frameId = params(request)['frameId'] ?? '';
    if (!UUID.test(frameId)) return reply.code(404).send({ error: 'There is no such frame.' });
    const a = await forWrite(tx, membership, params(request)['id'] ?? '', reply);
    if (isReply(a)) return a;
    const gone = await tx<{ file_id: string }[]>`
      delete from video_analysis_frames where id = ${frameId}::uuid and analysis_id = ${a}::uuid returning file_id`;
    if (gone.length === 0) return reply.code(404).send({ error: 'There is no such frame.' });
    await dropFramePictures(tx, storage, gone.map((g) => g.file_id));
    return answer(tx, a);
  }));

  /* ── the wish list ── */

  app.post('/v1/video-analyses/:id/wish-folders', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = obj(request.body);
    const unknown = Object.keys(b).filter((k) => k !== 'name');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const name = words(b['name'], 60);
    if (name === undefined || name === null) return reply.code(400).send({ error: 'Give the folder a name (60 characters at most).' });
    const a = await forWrite(tx, membership, params(request)['id'] ?? '', reply);
    if (isReply(a)) return a;
    const done = await viaDb(tx, reply, (sp) => sp`
      insert into video_analysis_wish_folders (org_id, analysis_id, name, created_by)
      values (${membership.orgId}::uuid, ${a}::uuid, ${name}, ${membership.userId}::uuid)`);
    if (isReply(done)) return done;
    return reply.code(201).send(await answer(tx, a));
  }));

  app.put('/v1/video-analyses/:id/wish', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = obj(request.body);
    const unknown = Object.keys(b).filter((k) => k !== 'folder' && k !== 'sceneId' && k !== 'frameId');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const folder = words(b['folder'], 60);
    if (folder === undefined || folder === null) return reply.code(400).send({ error: 'Name the folder (60 characters at most).' });
    const sceneId = b['sceneId'] ?? null;
    const frameId = b['frameId'] ?? null;
    if ((sceneId === null) === (frameId === null)) return reply.code(400).send({ error: 'Save a scene or a frame: send sceneId or frameId.' });
    const thing = (sceneId ?? frameId) as unknown;
    if (typeof thing !== 'string' || !UUID.test(thing)) return reply.code(404).send({ error: 'There is no such scene or frame.' });
    const a = await forWrite(tx, membership, params(request)['id'] ?? '', reply);
    if (isReply(a)) return a;
    const [found] = sceneId !== null
      ? await tx<{ id: string }[]>`select id from video_analysis_scenes where id = ${thing}::uuid and analysis_id = ${a}::uuid`
      : await tx<{ id: string }[]>`select id from video_analysis_frames where id = ${thing}::uuid and analysis_id = ${a}::uuid`;
    if (found === undefined) return reply.code(404).send({ error: 'There is no such scene or frame.' });
    const done = await viaDb(tx, reply, async (sp) => {
      // The folder by its name, made when it is new (his Favourites the first time a pre-0188 analysis uses it).
      await sp`insert into video_analysis_wish_folders (org_id, analysis_id, name, created_by)
        values (${membership.orgId}::uuid, ${a}::uuid, ${folder}, ${membership.userId}::uuid)
        on conflict (analysis_id, lower(btrim(name))) do nothing`;
      const [f] = await sp<{ id: string }[]>`
        select id from video_analysis_wish_folders where analysis_id = ${a}::uuid and lower(btrim(name)) = lower(${folder})`;
      if (f === undefined) throw new Error('the folder was not kept');
      // One place per thing: saving it again moves it.
      if (sceneId !== null) {
        await sp`insert into video_analysis_wish_items (org_id, analysis_id, folder_id, scene_id, created_by)
          values (${membership.orgId}::uuid, ${a}::uuid, ${f.id}::uuid, ${thing}::uuid, ${membership.userId}::uuid)
          on conflict (analysis_id, scene_id) where scene_id is not null do update set folder_id = excluded.folder_id`;
      } else {
        await sp`insert into video_analysis_wish_items (org_id, analysis_id, folder_id, frame_id, created_by)
          values (${membership.orgId}::uuid, ${a}::uuid, ${f.id}::uuid, ${thing}::uuid, ${membership.userId}::uuid)
          on conflict (analysis_id, frame_id) where frame_id is not null do update set folder_id = excluded.folder_id`;
      }
      return true;
    });
    if (isReply(done)) return done;
    return answer(tx, a);
  }));

  app.delete('/v1/video-analyses/:id/wish/:itemId', orgRoute(async ({ tx, membership, request, reply }) => {
    const itemId = params(request)['itemId'] ?? '';
    if (!UUID.test(itemId)) return reply.code(404).send({ error: 'There is no such item.' });
    const a = await forWrite(tx, membership, params(request)['id'] ?? '', reply);
    if (isReply(a)) return a;
    const gone = await tx`delete from video_analysis_wish_items where id = ${itemId}::uuid and analysis_id = ${a}::uuid returning id`;
    if (gone.length === 0) return reply.code(404).send({ error: 'There is no such item.' });
    return answer(tx, a);
  }));
}
