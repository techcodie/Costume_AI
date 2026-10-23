/**
 * Study boards — the Students workspace's own moodboard (packages/db 0085).
 *
 * A study board is a `moodboards` row with `subject_kind = 'study'`: it belongs
 * to a question a student is researching, not to a character or a costume the
 * script defines. Its pins are ordinary `moodboard_images` rows, so uploading,
 * categorising, noting and annotating a pin go through the EXISTING routes in
 * moodboards.ts, which already scope every board to its project. This file
 * owns only what is different about a study board: creating one, listing them,
 * reading one, editing its four study fields, and deleting one.
 *
 * ── TWO LISTS, NEVER ONE ──
 *
 * The Designer's `GET /v1/projects/:id/moodboards` lists character and costume
 * boards only, and this file's list returns study boards only. Mixing them
 * would make the Designer page treat a study board as a costume board whose
 * key no longer resolves — an "orphan" that was never a costume at all.
 *
 * ── A PRODUCTION BOARD IS UNREACHABLE FROM HERE ──
 *
 * Every query below filters `subject_kind = 'study'` as well as the project,
 * so handing this file a character board's id reads exactly like handing it
 * an id that does not exist. It can never rename, edit or delete a board the
 * Designer workspace owns.
 *
 * ── PROJECT-SCOPED FROM THE FIRST LINE ──
 *
 * Every route that names a board by id takes a REQUIRED `projectId` query
 * parameter and checks it against the board's own project, the shape this
 * API settled on after Phases 18-22 found dozens of routes trusting the org
 * boundary alone. A mismatch reads identically to "not found".
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { loadImages } from './moodboards.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Each limit is the same number 0085's CHECKs enforce — checked here first so
 * a refusal arrives as a sentence, not as a bare constraint violation. */
const MAX_NAME = 120;
const MAX_BRIEF = 1000;
const MAX_SOURCES = 2000;
const MAX_KEYWORDS = 12;
const MAX_KEYWORD = 32;
const MAX_COLOURS = 12;
const HEX = /^#[0-9a-f]{6}$/i;
/** A keyword is one line: no tab, newline or other control character, the same
 * refusal 0085's `[[:cntrl:]]` check makes. */
const CONTROL = /[\u0000-\u001f\u007f]/;

type Read<T> = { ok: true; value: T } | { ok: false; error: string };

function readName(raw: unknown): Read<string> {
  if (typeof raw !== 'string' || raw.trim() === '') return { ok: false, error: 'name is required' };
  const name = raw.trim();
  // REFUSED, never truncated: a name cut short without saying so is a name the
  // student did not type.
  if (name.length > MAX_NAME) return { ok: false, error: `name must be at most ${MAX_NAME} characters` };
  return { ok: true, value: name };
}

/** `null` clears the field. A string must say something: blank is refused
 * rather than stored, because "written and empty" is not a state 0085 keeps. */
function readText(raw: unknown, field: string, max: number): Read<string | null> {
  if (raw === null) return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false, error: `${field} must be text, or null to clear it` };
  const text = raw.trim();
  if (text === '') return { ok: false, error: `${field} must not be blank — send null to clear it` };
  if (text.length > max) return { ok: false, error: `${field} must be at most ${max} characters` };
  return { ok: true, value: text };
}

/**
 * Mood words. Duplicates are REFUSED, not silently merged: the student sees
 * the same list the database keeps, and a request that names a word twice is
 * a request worth answering with a sentence. Case-insensitive, because
 * "Faded" and "faded" are one word to anybody reading the board.
 */
function readKeywords(raw: unknown): Read<string[]> {
  if (!Array.isArray(raw)) return { ok: false, error: 'keywords must be a list of words' };
  if (raw.length > MAX_KEYWORDS) return { ok: false, error: `a board takes at most ${MAX_KEYWORDS} keywords` };
  const words: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') return { ok: false, error: 'every keyword must be text' };
    const word = item.trim();
    if (word === '') return { ok: false, error: 'a keyword must not be blank' };
    if (CONTROL.test(word)) return { ok: false, error: 'a keyword must be a single line of text' };
    if (word.length > MAX_KEYWORD) {
      return { ok: false, error: `a keyword must be at most ${MAX_KEYWORD} characters` };
    }
    const key = word.toLocaleLowerCase();
    if (seen.has(key)) return { ok: false, error: `"${word}" is listed twice — each keyword once` };
    seen.add(key);
    words.push(word);
  }
  return { ok: true, value: words };
}

/** The board's colours, stored lowercase so one colour has one spelling. */
function readPalette(raw: unknown): Read<string[]> {
  if (!Array.isArray(raw)) return { ok: false, error: 'palette must be a list of #rrggbb colours' };
  if (raw.length > MAX_COLOURS) return { ok: false, error: `a palette takes at most ${MAX_COLOURS} colours` };
  const colours: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !HEX.test(item.trim())) {
      return { ok: false, error: 'every colour must be written #rrggbb' };
    }
    const hex = item.trim().toLowerCase();
    if (colours.includes(hex)) return { ok: false, error: `${hex} is listed twice — each colour once` };
    colours.push(hex);
  }
  return { ok: true, value: colours };
}

function requireProjectId(request: FastifyRequest): string | null {
  const query = request.query as { projectId?: string };
  if (typeof query.projectId !== 'string' || !UUID.test(query.projectId)) return null;
  return query.projectId;
}

function unknownFields(body: Record<string, unknown>, known: readonly string[]): string[] {
  return Object.keys(body).filter((k) => !known.includes(k));
}

interface StudyBoardRow {
  id: string; name: string; brief: string | null; keywords: string[]; palette: string[];
  sources: string | null; created_at: Date | string; updated_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function toShape(row: StudyBoardRow): {
  id: string; name: string; brief: string | null; keywords: string[]; palette: string[];
  sources: string | null; createdAt: string; updatedAt: string;
} {
  return {
    id: row.id,
    name: row.name,
    brief: row.brief,
    keywords: row.keywords,
    palette: row.palette,
    sources: row.sources,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

/** A study board in the named project — and ONLY a study board. */
async function findStudyBoard(tx: OrgTx, id: string, projectId: string): Promise<StudyBoardRow | null> {
  const rows = await tx<StudyBoardRow[]>`
    select id, name, brief, keywords, palette, sources, created_at, updated_at
    from moodboards
    where id = ${id}::uuid and project_id = ${projectId}::uuid and subject_kind = 'study'`;
  return rows[0] ?? null;
}

async function projectExists(tx: OrgTx, projectId: string): Promise<boolean> {
  const rows = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
  return rows[0] !== undefined;
}

export function registerStudyBoards(
  app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage,
): void {
  /*
   * ── list ──
   * In CREATION order, oldest first. A board's place in the strip is its
   * identity to the student scanning it; ordering by last edit would move a
   * board every time its brief was saved.
   */
  app.get('/v1/projects/:id/study-boards', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    if (!(await projectExists(tx, projectId))) return reply.code(404).send({ error: 'project not found' });

    const rows = await tx<StudyBoardRow[]>`
      select id, name, brief, keywords, palette, sources, created_at, updated_at
      from moodboards
      where project_id = ${projectId}::uuid and subject_kind = 'study'
      order by created_at asc, id asc`;
    const studyBoards = await Promise.all(rows.map(async (row) => ({
      ...toShape(row),
      ...(await loadImages(tx, storage, row.id)),
    })));
    return { projectId, studyBoards };
  }));

  /* ── create ── */
  app.post('/v1/projects/:id/study-boards', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    if (!(await projectExists(tx, projectId))) return reply.code(404).send({ error: 'project not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = unknownFields(body, ['name', 'brief', 'keywords']);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });

    const name = readName(body['name']);
    if (!name.ok) return reply.code(400).send({ error: name.error });
    const brief = body['brief'] === undefined ? { ok: true as const, value: null } : readText(body['brief'], 'brief', MAX_BRIEF);
    if (!brief.ok) return reply.code(400).send({ error: brief.error });
    const keywords = body['keywords'] === undefined ? { ok: true as const, value: [] } : readKeywords(body['keywords']);
    if (!keywords.ok) return reply.code(400).send({ error: keywords.error });

    const [row] = await tx<StudyBoardRow[]>`
      insert into moodboards (org_id, project_id, subject_kind, name, brief, keywords, created_by)
      values (${membership.orgId}::uuid, ${projectId}::uuid, 'study', ${name.value},
              ${brief.value}, ${tx.array(keywords.value)}::text[], ${membership.userId}::uuid)
      returning id, name, brief, keywords, palette, sources, created_at, updated_at`;
    if (row === undefined) throw new Error('study board insert returned no row');
    return reply.code(201).send({ ...toShape(row), images: [], imagesTotal: 0, imagesAvailable: 0 });
  }));

  /* ── read one — the printable board reads this ── */
  app.get('/v1/study-boards/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'study board id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const row = await findStudyBoard(tx, id, projectId);
    if (row === null) return reply.code(404).send({ error: 'study board not found' });
    return { ...toShape(row), ...(await loadImages(tx, storage, row.id)) };
  }));

  /*
   * ── edit the study fields ──
   * Any subset of name, brief, keywords, palette and sources. An ABSENT field
   * is left alone; `null` clears brief or sources. Keywords and palette are
   * sent whole — the list the student sees is the list that is stored, never
   * an add/remove delta that two tabs could interleave into a third list.
   */
  app.patch('/v1/study-boards/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'study board id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = unknownFields(body, ['name', 'brief', 'keywords', 'palette', 'sources']);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    if (Object.keys(body).length === 0) {
      return reply.code(400).send({ error: 'send at least one of name, brief, keywords, palette, sources' });
    }

    const has = {
      name: body['name'] !== undefined,
      brief: body['brief'] !== undefined,
      keywords: body['keywords'] !== undefined,
      palette: body['palette'] !== undefined,
      sources: body['sources'] !== undefined,
    };
    const name = has.name ? readName(body['name']) : { ok: true as const, value: '' };
    if (!name.ok) return reply.code(400).send({ error: name.error });
    const brief = has.brief ? readText(body['brief'], 'brief', MAX_BRIEF) : { ok: true as const, value: null };
    if (!brief.ok) return reply.code(400).send({ error: brief.error });
    const sources = has.sources ? readText(body['sources'], 'sources', MAX_SOURCES) : { ok: true as const, value: null };
    if (!sources.ok) return reply.code(400).send({ error: sources.error });
    const keywords = has.keywords ? readKeywords(body['keywords']) : { ok: true as const, value: [] };
    if (!keywords.ok) return reply.code(400).send({ error: keywords.error });
    const palette = has.palette ? readPalette(body['palette']) : { ok: true as const, value: [] };
    if (!palette.ok) return reply.code(400).send({ error: palette.error });

    const [row] = await tx<StudyBoardRow[]>`
      update moodboards set
        name = case when ${has.name} then ${name.value}::text else name end,
        brief = case when ${has.brief} then ${brief.value}::text else brief end,
        sources = case when ${has.sources} then ${sources.value}::text else sources end,
        keywords = case when ${has.keywords} then ${tx.array(keywords.value)}::text[] else keywords end,
        palette = case when ${has.palette} then ${tx.array(palette.value)}::text[] else palette end,
        updated_at = now()
      where id = ${id}::uuid and project_id = ${projectId}::uuid and subject_kind = 'study'
      returning id, name, brief, keywords, palette, sources, created_at, updated_at`;
    if (row === undefined) return reply.code(404).send({ error: 'study board not found' });
    return reply.code(200).send(toShape(row));
  }));

  /*
   * ── delete ──
   * The pins and their annotations go with the board (0073/0081 cascade).
   * What was removed is COUNTED before the delete and returned, so the
   * confirmation the student read and the result they get can be compared.
   */
  app.delete('/v1/study-boards/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'study board id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const board = await findStudyBoard(tx, id, projectId);
    if (board === null) return reply.code(404).send({ error: 'study board not found' });

    const [counts] = await tx<{ images: number; annotations: number }[]>`
      select
        (select count(*)::int from moodboard_images where moodboard_id = ${id}::uuid) as images,
        (select count(*)::int from moodboard_image_annotations a
           join moodboard_images i on i.id = a.moodboard_image_id
          where i.moodboard_id = ${id}::uuid) as annotations`;
    // A select of two scalar subqueries always returns one row. If it did not,
    // reporting "0 removed" would be a confident falsehood, so it throws.
    if (counts === undefined) throw new Error('study board count query returned no row');
    const deleted = await tx<{ id: string }[]>`
      delete from moodboards
      where id = ${id}::uuid and project_id = ${projectId}::uuid and subject_kind = 'study'
      returning id`;
    if (deleted[0] === undefined) return reply.code(404).send({ error: 'study board not found' });
    return reply.code(200).send({
      id,
      removedImages: counts.images,
      removedAnnotations: counts.annotations,
    });
  }));
}
