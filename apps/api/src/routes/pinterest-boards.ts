/**
 * SIR'S PINTEREST MOOD BOARD, WIRED TO PINTEREST (his "v3" in the 10 December file; 0193). His three tabs are
 * Pinterest boards, Plan your mood board and Generated images; the boards are the studio's reference boards (0141,
 * routes/made-to-measure.ts) with a remark and a place in the plan (0178, routes/commerce-studio.ts). This file adds:
 *
 *   POST /v1/reference-boards/:id/pinterest/import   {pinterestBoardId, confirmRights, bookmark?}
 *        ONE PAGE of a Pinterest board's pins copied onto the board. The page answers Pinterest's next `bookmark`;
 *        the screen asks again with it until there is none, so a whole board arrives page by page, each page in its
 *        own short transaction, with progress to show. A pin already on the board is not fetched again: the board
 *        keeps every imported pin's id, and a UNIQUE index (0193) refuses the same pin twice, so a re-import adds
 *        only what is new even if two imports race.
 *   POST /v1/reference-boards/:id/pinterest/pin      {pinId, confirmRights}            one pin
 *   GET  /v1/reference-boards/:id/plan                                                 his sheet's fields, name, prompt
 *   PUT  /v1/reference-boards/:id/plan               {fields, name, prompt}            written WHOLE
 *   GET  /v1/reference-board-generations                                               every board's pictures, newest first
 *   POST /v1/reference-boards/:id/generations        {prompt}                          the image service draws one picture
 *   POST /v1/reference-boards/:id/generations/:generationId/save                       onto the board's pins, once
 *
 * PINTEREST. Every call is the signed-in person's own connection (routes/pinterest.ts `withConnection`, which
 * refreshes on expiry and keeps the new refresh token). Pin pictures are fetched only from the address Pinterest's
 * API named, through the link importer's guarded network (four hosts, size and time limits), copied into the studio's
 * storage as an `org_files` picture, and kept with the pin's canonical link for attribution and the member's
 * confirmation that it is an internal reference. A pin whose picture cannot be copied is COUNTED, with its reason, on
 * the answer; the rest of the page still arrives (CLAUDE.md: a true but partial answer is counted, not thrown).
 * Tokens never leave this process.
 *
 * THE IMAGE SERVICE. The picture is `drawBriefImage`'s, kept as an `image_generations` receipt over an `org_files`
 * picture, so it counts against the plan's monthly pictures like every other generated picture. The model that drew
 * it is read from the result, never written here. With no service set up the answer says so (503), and the list says
 * so before anybody clicks; nothing stands in for a picture.
 */
import { createHash } from 'node:crypto';
import process from 'node:process';

import type { FastifyInstance, FastifyReply } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import { limitRefusal, type Refusal } from '../billing/state.js';
import { FakeImageRefused, fakeImagesInstalled } from '../images/fake-image.js';
import { pngSize } from '../images/png.js';
import { drawBriefImage, ImageProviderUnavailable, ImageRefused } from '../images/provider.js';
import type { MoodboardConfig } from '../moodboards/config.js';
import { importImageAddress, type ImportDeps } from '../moodboards/link-import/import.js';
import { defaultNetDeps } from '../moodboards/link-import/net.js';
import { canonicalPinUrl } from '../moodboards/link-import/recognise.js';
import { apiGet, pinImage, type PinterestConfig } from '../moodboards/pinterest.js';
import type { Membership, OrgTx } from '../org-context.js';
import { storageKeyFor, type Storage } from '../storage.js';
import { IMAGE_WORKSPACE_NOT_SET_UP, imageModelLabel } from './image-generations.js';
import { refuse, withConnection } from './pinterest.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PINTEREST_ID = /^[0-9]{1,25}$/;
const BOOKMARK = /^[A-Za-z0-9+/=_-]{1,512}$/;
/** Pins per import page: small enough that one page's pictures are copied inside one short transaction. */
export const IMPORT_PAGE_SIZE = 25;
const DRAWN = 1024;
/** What image_generations.prompt holds (0127), and what a plan's prompt may hold (0193). */
export const MAX_PROMPT = 8000;
const READ_ONLY = 'Only the studio’s team changes this.';
const RIGHTS = 'Confirm the pictures belong to their creators on Pinterest and are kept as internal references for this production.';

/** His plan sheet's seven fields (FIELDS in his file), in his order, each with its column and its limit. */
export const PLAN_FIELDS = [
  ['madeFor', 'made_for', 200], ['model', 'model', 200], ['fabric', 'fabric', 200], ['lining', 'lining', 200],
  ['colour', 'colour', 200], ['features', 'features', 1000], ['origin', 'origin', 200],
] as const;
type PlanKey = (typeof PLAN_FIELDS)[number][0];

const writer = (m: Membership): boolean => m.role !== 'guest' && m.role !== 'viewer';
const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {});

const EXTENSION: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

export interface PinterestBoardOptions {
  pinterest: PinterestConfig | null;
  moodboards: MoodboardConfig;
}

/** Whether an image service is set up, checked by NAME only; a key's value is never read into a response or a log. */
export function imageServiceState(): { ready: boolean; fake: boolean; message: string | null } {
  if (fakeImagesInstalled()) return { ready: true, fake: true, message: null };
  const named = (process.env['IMAGE_API_KEY'] ?? process.env['OPENAI_API_KEY'] ?? '').trim() !== '';
  return named ? { ready: true, fake: false, message: null } : { ready: false, fake: false, message: IMAGE_WORKSPACE_NOT_SET_UP };
}

type Copied =
  | { kind: 'added'; itemId: string }
  | { kind: 'duplicate'; itemId: string }
  | { kind: 'failed'; reason: string }
  | { kind: 'limit'; refusal: Refusal };

/**
 * One pin, as Pinterest's API described it, copied onto the board: the picture from the address the API named
 * (1200x, else the largest), stored as the studio's own picture, and the pin kept with its canonical link.
 */
async function copyPin(
  tx: OrgTx, storage: Storage, membership: Membership, boardId: string, pin: Record<string, unknown>, deps: ImportDeps,
): Promise<Copied> {
  const pinId = pin['id'];
  if (typeof pinId !== 'string' || !PINTEREST_ID.test(pinId)) return { kind: 'failed', reason: 'pin_unavailable' };
  const imageUrl = pinImage(pin, '1200x');
  if (imageUrl === null) return { kind: 'failed', reason: 'no_image_found' };
  const fetched = await importImageAddress(imageUrl, deps);
  if (fetched.outcome !== 'ok') return { kind: 'failed', reason: fetched.outcome };

  const sha = createHash('sha256').update(fetched.bytes).digest('hex');
  const key = storageKeyFor(membership.orgId, 'org', sha);
  // The plan's storage (as /v1/files/confirm counts it): the same picture kept again takes no new space.
  const [kept] = await tx<{ n: number }[]>`select count(*)::int as n from org_files where storage_key = ${key}`;
  const overLimit = await limitRefusal(tx, 'storage', (kept?.n ?? 0) > 0 ? 0 : fetched.bytes.length);
  if (overLimit !== null) return { kind: 'limit', refusal: overLimit };
  // A COPY into a plain Uint8Array: a Node Buffer's `slice` is a view of a pooled ArrayBuffer (moodboard-imports.ts).
  await storage.put(key, new Uint8Array(fetched.bytes), fetched.mediaType);
  const [file] = await tx<{ id: string }[]>`
    insert into org_files (org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${membership.orgId}, null, 'picture', ${key}, ${sha}, ${fetched.bytes.length}, ${fetched.mediaType},
            ${`pinterest-${pinId}.${EXTENSION[fetched.mediaType] ?? 'img'}`}, ${membership.userId}::uuid)
    returning id`;
  if (file === undefined) throw new Error('org_files insert returned no row');
  const rawTitle = typeof pin['title'] === 'string' ? pin['title'].trim() : '';
  const caption = rawTitle === '' ? null : rawTitle.slice(0, 200).trim();
  const [item] = await tx<{ id: string }[]>`
    insert into reference_board_items (org_id, board_id, kind, file_id, pin_url, pin_consented_at, caption, category,
      points, brightness, contrast, saturation, grayscale, created_by, pinterest_pin_id)
    values (${membership.orgId}, ${boardId}::uuid, 'pin', ${file.id}::uuid, ${canonicalPinUrl(pinId)}, now(), ${caption}, 'costume',
      ${tx.json([])}, 100, 100, 100, false, ${membership.userId}::uuid, ${pinId})
    on conflict (board_id, pinterest_pin_id) where pinterest_pin_id is not null do nothing
    returning id`;
  if (item === undefined) {
    // Another import put this pin on the board first; the index refused the second. Its file row is not needed.
    await tx`delete from org_files where id = ${file.id}::uuid`;
    const [there] = await tx<{ id: string }[]>`select id from reference_board_items where board_id = ${boardId}::uuid and pinterest_pin_id = ${pinId}`;
    return { kind: 'duplicate', itemId: there?.id ?? '' };
  }
  return { kind: 'added', itemId: item.id };
}

interface PlanRow {
  made_for: string | null; model: string | null; fabric: string | null; lining: string | null; colour: string | null;
  features: string | null; origin: string | null; name: string | null; prompt: string | null; updated_at: Date | null;
}

function planJson(row: PlanRow | undefined) {
  return {
    fields: {
      madeFor: row?.made_for ?? null, model: row?.model ?? null, fabric: row?.fabric ?? null, lining: row?.lining ?? null,
      colour: row?.colour ?? null, features: row?.features ?? null, origin: row?.origin ?? null,
    } satisfies Record<PlanKey, string | null>,
    name: row?.name ?? null,
    prompt: row?.prompt ?? null,
    savedAt: row?.updated_at == null ? null : new Date(row.updated_at).toISOString(),
  };
}

/** Words or nothing: trimmed, empty is null, longer than `max` refused. */
function words(v: unknown, what: string, max: number): { ok: true; value: string | null } | { ok: false; error: string } {
  if (v === undefined || v === null) return { ok: true, value: null };
  if (typeof v !== 'string') return { ok: false, error: `${what} must be words` };
  const t = v.trim();
  if (t === '') return { ok: true, value: null };
  return t.length > max ? { ok: false, error: `${what} holds up to ${max.toLocaleString('en-IN')} characters` } : { ok: true, value: t };
}

interface GenerationRow {
  id: string; board_id: string; board_name: string; generation_id: string; file_id: string; model: string; prompt: string;
  created_at: Date; saved_item_id: string | null;
}

const generationJson = (r: GenerationRow) => ({
  id: r.id, boardId: r.board_id, boardName: r.board_name, generationId: r.generation_id, fileId: r.file_id,
  model: r.model, modelLabel: imageModelLabel(r.model), prompt: r.prompt,
  createdAt: new Date(r.created_at).toISOString(), savedItemId: r.saved_item_id,
});

/** The most generated pictures one read lists, newest first; `total` counts them all. */
export const GENERATIONS_SHOWN = 200;

const GENERATION_SELECT = `
  select rg.id, rg.board_id, b.name as board_name, g.id as generation_id, g.file_id, g.model, g.prompt, g.created_at,
         (select i.id from reference_board_items i where i.board_id = rg.board_id and i.generation_id = g.id) as saved_item_id
  from reference_board_generations rg
  join image_generations g on g.id = rg.generation_id
  join reference_boards b on b.id = rg.board_id`;

export function registerPinterestBoards(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, options: PinterestBoardOptions): void {
  const { pinterest: config, moodboards } = options;
  const off = (reply: DeferredReply | FastifyReply) => reply.code(404).send({ error: 'pinterest connect is not set up on this server' });

  /** The board, locked for the rest of the request, so two imports into one board take turns. */
  const lockBoard = async (tx: OrgTx, id: string): Promise<{ id: string; name: string; pinterest_board_id: string | null } | null> => {
    if (!UUID.test(id)) return null;
    const [b] = await tx<{ id: string; name: string; pinterest_board_id: string | null }[]>`
      select id, name, pinterest_board_id from reference_boards where id = ${id}::uuid for update`;
    return b ?? null;
  };

  /** The board remembers the Pinterest board it was imported from (all three columns, 0193), and when. */
  const recordImport = async (tx: OrgTx, boardId: string, meta: { id: string; name: string } | null, pinterestBoardId: string): Promise<void> => {
    if (meta !== null) {
      await tx`update reference_boards set pinterest_board_id = ${meta.id}, pinterest_board_name = ${meta.name},
               pinterest_imported_at = now(), updated_at = now() where id = ${boardId}::uuid`;
    } else {
      await tx`update reference_boards set pinterest_imported_at = now(), updated_at = now()
               where id = ${boardId}::uuid and pinterest_board_id = ${pinterestBoardId}`;
    }
  };

  /* ── a Pinterest board, page by page ── */

  app.post('/v1/reference-boards/:id/pinterest/import', orgRoute(async ({ tx, membership, request, reply }) => {
    // The same switch as every server-side fetch of a Pinterest picture: off means the route does not exist.
    if (!moodboards.linkFetch) return reply.code(404).send({ error: 'not found' });
    if (config === null) return off(reply);
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const board = await lockBoard(tx, (request.params as { id: string }).id);
    if (board === null) return reply.code(404).send({ error: 'board not found' });
    const body = obj(request.body);
    const unknown = Object.keys(body).filter((k) => !['pinterestBoardId', 'confirmRights', 'bookmark'].includes(k));
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const pinterestBoardId = body['pinterestBoardId'];
    if (typeof pinterestBoardId !== 'string' || !PINTEREST_ID.test(pinterestBoardId)) {
      return reply.code(400).send({ error: 'pinterestBoardId must be a Pinterest board id' });
    }
    const rawBookmark = body['bookmark'];
    if (rawBookmark !== undefined && rawBookmark !== null && (typeof rawBookmark !== 'string' || !BOOKMARK.test(rawBookmark))) {
      return reply.code(400).send({ error: 'bookmark is not valid' });
    }
    const bookmark = typeof rawBookmark === 'string' ? rawBookmark : null;
    if (body['confirmRights'] !== true) return reply.code(400).send({ error: 'rights_not_confirmed', detail: RIGHTS });

    // The first page reads the board itself: what it is called and how many pins Pinterest says it holds.
    let pinterestBoard: { id: string; name: string; pinCount: number | null } | null = null;
    if (bookmark === null) {
      const meta = await withConnection(tx, config, membership, (token) => apiGet(config, `/v5/boards/${pinterestBoardId}`, token));
      if (meta.kind !== 'ok') return refuse(reply, meta);
      const name = typeof meta.body['name'] === 'string' && meta.body['name'].trim() !== '' ? meta.body['name'].trim().slice(0, 200) : 'Untitled board';
      const count = meta.body['pin_count'];
      pinterestBoard = { id: pinterestBoardId, name, pinCount: typeof count === 'number' && Number.isInteger(count) && count >= 0 ? count : null };
    }

    const path = `/v5/boards/${pinterestBoardId}/pins?page_size=${IMPORT_PAGE_SIZE}${bookmark === null ? '' : `&bookmark=${encodeURIComponent(bookmark)}`}`;
    const page = await withConnection(tx, config, membership, (token) => apiGet(config, path, token));
    if (page.kind !== 'ok') return refuse(reply, page);
    const items = (Array.isArray(page.body['items']) ? page.body['items'] as unknown[] : []).map(obj);
    const next = typeof page.body['bookmark'] === 'string' && BOOKMARK.test(page.body['bookmark']) ? page.body['bookmark'] : null;

    // Pinterest's own order, each pin once even if a page repeated one.
    const seen = new Set<string>();
    const pins = items.filter((p) => {
      const id = p['id'];
      if (typeof id !== 'string' || !PINTEREST_ID.test(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    const onBoard = new Set((await tx<{ pinterest_pin_id: string }[]>`
      select pinterest_pin_id from reference_board_items
      where board_id = ${board.id}::uuid and pinterest_pin_id = any(${[...seen]}::text[])`).map((r) => r.pinterest_pin_id));

    const deps: ImportDeps = {
      net: defaultNetDeps(moodboards.fetchTestOrigin),
      // Host, outcome, size and time. Never an address.
      log: (hop) => request.log.info(hop, 'pinterest board import hop'),
    };
    let added = 0;
    let alreadyOnBoard = 0;
    const failed: { pinId: string; reason: string }[] = [];
    for (const pin of pins) {
      const pinId = pin['id'] as string;
      if (onBoard.has(pinId)) { alreadyOnBoard += 1; continue; }
      const copied = await copyPin(tx, storage, membership, board.id, pin, deps);
      if (copied.kind === 'added') added += 1;
      else if (copied.kind === 'duplicate') alreadyOnBoard += 1;
      else if (copied.kind === 'failed') failed.push({ pinId, reason: copied.reason });
      else {
        // The plan's storage is full: what arrived so far is kept, and the import stops here, saying so.
        await recordImport(tx, board.id, pinterestBoard, pinterestBoardId);
        return reply.code(402).send({ ...copied.refusal, added, alreadyOnBoard, failed, bookmark: null, pinterestBoard });
      }
    }
    await recordImport(tx, board.id, pinterestBoard, pinterestBoardId);
    request.log.info({ added, alreadyOnBoard, failed: failed.length, more: next !== null }, 'pinterest board import page');
    return { pinterestBoard, added, alreadyOnBoard, failed, bookmark: next };
  }));


  /* ── one pin ── */

  app.post('/v1/reference-boards/:id/pinterest/pin', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!moodboards.linkFetch) return reply.code(404).send({ error: 'not found' });
    if (config === null) return off(reply);
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const board = await lockBoard(tx, (request.params as { id: string }).id);
    if (board === null) return reply.code(404).send({ error: 'board not found' });
    const body = obj(request.body);
    const unknown = Object.keys(body).filter((k) => !['pinId', 'confirmRights'].includes(k));
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const pinId = body['pinId'];
    if (typeof pinId !== 'string' || !PINTEREST_ID.test(pinId)) return reply.code(400).send({ error: 'pinId must be a Pinterest pin id' });
    if (body['confirmRights'] !== true) return reply.code(400).send({ error: 'rights_not_confirmed', detail: RIGHTS });

    const [there] = await tx<{ id: string }[]>`select id from reference_board_items where board_id = ${board.id}::uuid and pinterest_pin_id = ${pinId}`;
    if (there !== undefined) return { itemId: there.id, duplicate: true };
    // The pin is looked up through the API; an address from the browser is never fetched.
    const answer = await withConnection(tx, config, membership, (token) => apiGet(config, `/v5/pins/${pinId}`, token));
    if (answer.kind !== 'ok') return refuse(reply, answer);
    const copied = await copyPin(tx, storage, membership, board.id, { ...answer.body, id: pinId }, {
      net: defaultNetDeps(moodboards.fetchTestOrigin),
      log: (hop) => request.log.info(hop, 'pinterest pin image hop'),
    });
    if (copied.kind === 'limit') return reply.code(402).send(copied.refusal);
    if (copied.kind === 'failed') return reply.code(copied.reason === 'image_too_large' ? 413 : copied.reason === 'pinterest_refused' ? 502 : 422).send({ error: copied.reason });
    return reply.code(copied.kind === 'added' ? 201 : 200).send({ itemId: copied.itemId, duplicate: copied.kind === 'duplicate' });
  }));

  /* ── his plan sheet ── */

  app.get('/v1/reference-boards/:id/plan', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    const [b] = UUID.test(id) ? await tx<{ id: string }[]>`select id from reference_boards where id = ${id}::uuid` : [];
    if (b === undefined) return reply.code(404).send({ error: 'board not found' });
    const [row] = await tx<PlanRow[]>`
      select made_for, model, fabric, lining, colour, features, origin, name, prompt, updated_at
      from reference_board_plans where board_id = ${id}::uuid`;
    return { plan: planJson(row) };
  }));

  app.put('/v1/reference-boards/:id/plan', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const [b] = UUID.test(id) ? await tx<{ id: string }[]>`select id from reference_boards where id = ${id}::uuid` : [];
    if (b === undefined) return reply.code(404).send({ error: 'board not found' });
    const body = obj(request.body);
    const unknown = Object.keys(body).filter((k) => !['fields', 'name', 'prompt'].includes(k));
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const fields = obj(body['fields']);
    const unknownFields = Object.keys(fields).filter((k) => !PLAN_FIELDS.some(([key]) => key === k));
    if (unknownFields.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknownFields.join(', ')}` });
    // WRITTEN WHOLE: the screen sends every field it shows, so a save never keeps what it did not show.
    const values: Record<string, string | null> = {};
    for (const [key, column, max] of PLAN_FIELDS) {
      const r = words(fields[key], `“${key}”`, max);
      if (!r.ok) return reply.code(400).send({ error: r.error });
      values[column] = r.value;
    }
    const name = words(body['name'], 'The mood board name', 120);
    if (!name.ok) return reply.code(400).send({ error: name.error });
    const prompt = words(body['prompt'], 'The prompt', MAX_PROMPT);
    if (!prompt.ok) return reply.code(400).send({ error: prompt.error });
    const [row] = await tx<PlanRow[]>`
      insert into reference_board_plans (org_id, board_id, made_for, model, fabric, lining, colour, features, origin, name, prompt, updated_by)
      values (${membership.orgId}, ${id}::uuid, ${values['made_for'] ?? null}, ${values['model'] ?? null}, ${values['fabric'] ?? null},
              ${values['lining'] ?? null}, ${values['colour'] ?? null}, ${values['features'] ?? null}, ${values['origin'] ?? null},
              ${name.value}, ${prompt.value}, ${membership.userId}::uuid)
      on conflict (board_id) do update set
        made_for = excluded.made_for, model = excluded.model, fabric = excluded.fabric, lining = excluded.lining,
        colour = excluded.colour, features = excluded.features, origin = excluded.origin, name = excluded.name,
        prompt = excluded.prompt, updated_by = excluded.updated_by, updated_at = now()
      returning made_for, model, fabric, lining, colour, features, origin, name, prompt, updated_at`;
    return { plan: planJson(row) };
  }));

  /* ── his generated images ── */

  app.get('/v1/reference-board-generations', orgRoute(async ({ tx }) => {
    const rows = await tx.unsafe<GenerationRow[]>(`${GENERATION_SELECT} order by g.created_at desc, rg.id desc limit ${GENERATIONS_SHOWN}`);
    // The count is its own query: the list stops at GENERATIONS_SHOWN, and the tab must not print that cap as a total.
    const [counted] = await tx<{ n: number }[]>`select count(*)::int as n from reference_board_generations`;
    return { imageService: imageServiceState(), total: counted?.n ?? rows.length, generations: rows.map(generationJson) };
  }));

  app.post('/v1/reference-boards/:id/generations', orgRoute(async ({ tx, membership, request, reply, recordUsage }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const [board] = UUID.test(id) ? await tx<{ id: string }[]>`select id from reference_boards where id = ${id}::uuid` : [];
    if (board === undefined) return reply.code(404).send({ error: 'board not found' });
    const body = obj(request.body);
    const unknown = Object.keys(body).filter((k) => k !== 'prompt');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const prompt = typeof body['prompt'] === 'string' ? body['prompt'].trim() : '';
    if (prompt === '') return reply.code(400).send({ error: 'nothing_to_draw', message: 'Write the prompt, or fill in the plan sheet, before generating.' });
    if (prompt.length > MAX_PROMPT) {
      return reply.code(400).send({ error: 'prompt_too_long', message: `The prompt is ${prompt.length.toLocaleString('en-IN')} characters; at most ${MAX_PROMPT.toLocaleString('en-IN')} can be sent. Shorten it.` });
    }
    // The plan's generations this month, before the image service is asked.
    const overLimit = await limitRefusal(tx, 'generations', 1);
    if (overLimit !== null) return reply.code(402).send(overLimit);

    let image;
    try {
      image = await drawBriefImage({ prompt, size: '1024x1024', reference: null });
    } catch (error) {
      if (error instanceof ImageProviderUnavailable) return reply.code(503).send({ error: 'image_provider_unavailable', message: IMAGE_WORKSPACE_NOT_SET_UP });
      if (error instanceof ImageRefused || error instanceof FakeImageRefused) {
        return reply.code(422).send({ error: 'image_refused', message: 'The image service declined to draw this prompt, so nothing was kept. Change the words and try again.' });
      }
      throw error;
    }
    if (image === null) return reply.code(502).send({ error: 'image_provider_failed', message: 'The image service returned no picture, so nothing was kept.' });
    // The money left when the picture arrived: recorded now (on the pool, outside this transaction).
    await recordUsage({ kind: 'image', inputTokens: image.inputTokens, outputTokens: image.outputTokens, costUsd: image.costUsd });
    const got = pngSize(image.bytes);
    if (got === null || got.width !== DRAWN || got.height !== DRAWN) {
      return reply.code(502).send({
        error: 'image_wrong_size',
        message: `The image service returned ${got === null ? 'something that is not a PNG' : `a ${got.width} × ${got.height} picture`}, not the ${DRAWN} × ${DRAWN} asked for, so it was not kept.`,
      });
    }
    const sha = createHash('sha256').update(image.bytes).digest('hex');
    const key = storageKeyFor(membership.orgId, 'org', sha);
    await storage.put(key, image.bytes, 'image/png');
    const [file] = await tx<{ id: string }[]>`
      insert into org_files (org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${membership.orgId}, null, 'picture', ${key}, ${sha}, ${image.bytes.length}, 'image/png',
              ${`mood-board-${new Date().toISOString().slice(0, 10)}.png`}, ${membership.userId}::uuid)
      returning id`;
    if (file === undefined) throw new Error('org_files insert returned no row');
    const [receipt] = await tx<{ id: string }[]>`
      insert into image_generations (org_id, brief_id, file_id, model, size, prompt, input_tokens, output_tokens, cost_usd, created_by)
      values (${membership.orgId}, null, ${file.id}::uuid, ${image.model}, ${String(DRAWN)}, ${prompt},
              ${image.inputTokens}, ${image.outputTokens}, ${image.costUsd}, ${membership.userId}::uuid)
      returning id`;
    if (receipt === undefined) throw new Error('image_generations insert returned no row');
    const [link] = await tx<{ id: string }[]>`
      insert into reference_board_generations (org_id, board_id, generation_id, created_by)
      values (${membership.orgId}, ${id}::uuid, ${receipt.id}::uuid, ${membership.userId}::uuid)
      returning id`;
    if (link === undefined) throw new Error('reference_board_generations insert returned no row');
    const [row] = await tx.unsafe<GenerationRow[]>(`${GENERATION_SELECT} where rg.id = $1::uuid`, [link.id]);
    if (row === undefined) throw new Error('the generation just kept could not be read back');
    return reply.code(201).send({ generation: generationJson(row) });
  }));

  app.post('/v1/reference-boards/:id/generations/:generationId/save', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { id, generationId } = request.params as { id: string; generationId: string };
    if (!UUID.test(id) || !UUID.test(generationId)) return reply.code(404).send({ error: 'generated picture not found' });
    const [g] = await tx<{ file_id: string; name: string | null }[]>`
      select g.file_id, p.name from reference_board_generations rg
      join image_generations g on g.id = rg.generation_id
      left join reference_board_plans p on p.board_id = rg.board_id
      where rg.board_id = ${id}::uuid and rg.generation_id = ${generationId}::uuid`;
    if (g === undefined) return reply.code(404).send({ error: 'generated picture not found' });
    const [item] = await tx<{ id: string }[]>`
      insert into reference_board_items (org_id, board_id, kind, file_id, caption, category, points, brightness, contrast,
        saturation, grayscale, created_by, generation_id)
      values (${membership.orgId}, ${id}::uuid, 'image', ${g.file_id}::uuid, ${g.name ?? 'Generated picture'}, 'costume', ${tx.json([])},
        100, 100, 100, false, ${membership.userId}::uuid, ${generationId}::uuid)
      on conflict (board_id, generation_id) where generation_id is not null do nothing
      returning id`;
    if (item !== undefined) return reply.code(201).send({ itemId: item.id, duplicate: false });
    const [there] = await tx<{ id: string }[]>`select id from reference_board_items where board_id = ${id}::uuid and generation_id = ${generationId}::uuid`;
    return { itemId: there?.id ?? null, duplicate: true };
  }));
}
