/**
 * WRITE YOUR OWN SCENES (the teacher's Content Studio menu; 0154).
 *
 *   GET    /v1/projects/:id/written-scenes                the production's written scenes, in order, and its sends
 *   POST   /v1/projects/:id/written-scenes                {after?, copyOf?} a new scene (or a copy), placed after one
 *   PUT    /v1/projects/:id/written-scenes/order          {ids} the whole order, by identity
 *   PUT    /v1/written-scenes/:id                         {intExt, location, timeOfDay, elements} one scene, whole
 *   DELETE /v1/written-scenes/:id
 *   GET    /v1/projects/:id/written-scenes/fountain?ids=  what a send would be: the Fountain text and its problems
 *   POST   /v1/projects/:id/written-scenes/send           {ids?} compile and add a NEW script draft, through the parser
 *
 * THE PARSER IS THE PRODUCT. A send writes the scenes as a Fountain file and
 * gives it to `parseAndPersist` — the function an upload calls — so the
 * scenes, characters and pages of the draft are the parser's count, never
 * this route's. A cue typed here creates no character; the parse does. Nothing
 * already parsed is touched: every send is a new draft, and a send with the
 * same bytes as a draft already in the production is that draft (the same
 * content-addressed rule an upload follows), so nothing is parsed or billed twice.
 *
 * Every write is checked whole before anything is written (orgRoute commits
 * unless the handler throws), and an archived production refuses with the
 * usual sentence.
 */
import { createHash, randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import { ARCHIVED_SENTENCE, type OrgRouteWrapper } from '../app.js';
import { recordActivity } from '../activity.js';
import { limitRefusal } from '../billing/state.js';
import { UUID } from '../library.js';
import type { Membership, OrgTx } from '../org-context.js';
import { isParseError } from '../parse-errors.js';
import { parseAndPersist } from '../persist.js';
import { storageKeyFor, type Storage } from '../storage.js';
import { ParseFailure } from './scripts.js';
import {
  ELEMENT_KINDS, EXTENSIONS, INT_EXT, compileFountain, draftFilename, headingOf, linesOfSheet, sheetOfLines,
  type ElementKind, type IntExt, type WrittenElement, type WrittenScene,
} from '../written-scenes/fountain.js';
import { ParseError, parseScreenplay } from '@costume/screenplay-parser';

const MAX_SCENES = 2000;
const MAX_ELEMENTS = 500;
const SPACING = 1000;

/** Writing scenes is the studio team's: a viewer reads them, and a guest never reaches these routes (auth/guests.ts). */
const writer = (m: Membership): boolean => m.role !== 'viewer' && m.role !== 'guest';
const READ_ONLY = 'Only the studio’s team writes scenes.';
/*
 * NUL cannot be stored in Postgres text (22021, which would be a 500), and no other C0 control is anything a
 * person typed into a scene; tab and the newlines are allowed where a line may hold them.
 */
const RE_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
/** An element's id is its primary key: one another studio's line already holds is refused like one of ours. */
const ELEMENT_ID_TAKEN = 'A line’s id belongs to another scene.';
const isPkeyClash = (error: unknown): boolean => {
  const pg = error as { code?: string; constraint_name?: string };
  return pg.code === '23505' && pg.constraint_name === 'written_scene_elements_pkey';
};

interface SceneRow { id: string; order_key: number; int_ext: string | null; location: string | null; time_of_day: string | null; updated_at: Date; title: string | null; body: string | null; notes: string | null }
interface ElementRow { id: string; scene_id: string; kind: string; text: string; extension: string | null }

async function productionOf(tx: OrgTx, id: string): Promise<{ id: string; title: string; archived: boolean } | null> {
  if (!UUID.test(id)) return null;
  const [p] = await tx<{ id: string; title: string; archived: boolean }[]>`
    select id, title, archived_at is not null as archived from projects where id = ${id}::uuid`;
  return p ?? null;
}

async function sceneOf(tx: OrgTx, id: string): Promise<{ id: string; projectId: string; archived: boolean } | null> {
  if (!UUID.test(id)) return null;
  const [s] = await tx<{ id: string; project_id: string; archived: boolean }[]>`
    select s.id, s.project_id, p.archived_at is not null as archived
    from written_scenes s join projects p on p.id = s.project_id where s.id = ${id}::uuid`;
  return s === undefined ? null : { id: s.id, projectId: s.project_id, archived: s.archived };
}

/** The production's written scenes, in their order, each with its elements in theirs. */
type Sheet = WrittenScene & { title: string | null; notes: string | null };

async function readScenes(tx: OrgTx, projectId: string): Promise<Sheet[]> {
  const scenes = await tx<SceneRow[]>`
    select id, order_key, int_ext, location, time_of_day, updated_at, title, body, notes from written_scenes
    where project_id = ${projectId}::uuid order by order_key, created_at, id`;
  const els = await tx<ElementRow[]>`
    select e.id, e.scene_id, e.kind, e.text, e.extension from written_scene_elements e
    where e.project_id = ${projectId}::uuid order by e.scene_id, e.position`;
  const bySceneId = new Map<string, WrittenElement[]>();
  for (const e of els) {
    const list = bySceneId.get(e.scene_id) ?? [];
    list.push({ id: e.id, kind: e.kind as ElementKind, text: e.text, extension: e.extension });
    bySceneId.set(e.scene_id, list);
  }
  return scenes.map((s) => {
    const lined = { intExt: s.int_ext as IntExt | null, location: s.location, timeOfDay: s.time_of_day, elements: bySceneId.get(s.id) ?? [] };
    // A sheet's lines are its own text again (PUT …/sheet). Where they differ, a version from before the notebook
    // changed them after the sheet was saved, so the lines are the newer words and the sheet is read from them.
    const kept = s.body === null || (s.int_ext === null && lined.elements.every((e) => e.kind === 'action')
      && JSON.stringify(lined.elements.map((e) => e.text)) === JSON.stringify(linesOfSheet(s.body)));
    return { id: s.id, ...lined, title: s.title, body: kept ? s.body : sheetOfLines(lined), notes: s.notes };
  });
}

/** The text a line-by-line scene would show as a sheet: what the compiler writes for it, without the title page. */
function sheetText(s: WrittenScene): string {
  if (typeof s.body === 'string') return s.body;
  if (headingOf(s) === null) return s.elements.map((e) => e.text).join('\n\n');
  return compileFountain([s], { title: '-', date: '-' }).text.split('\n').slice(4).join('\n').trimEnd();
}

function sceneOut(s: WrittenScene & { title?: string | null; notes?: string | null }, updatedAt?: Date): Record<string, unknown> {
  return {
    id: s.id, intExt: s.intExt, location: s.location, timeOfDay: s.timeOfDay, heading: headingOf(s),
    elements: s.elements, title: s.title ?? null, body: sheetText(s), notes: s.notes ?? null, ...(updatedAt === undefined ? {} : { updatedAt: updatedAt.toISOString() }),
  };
}

async function readSends(tx: OrgTx, projectId: string): Promise<Record<string, unknown>[]> {
  const rows = await tx<{ id: string; script_id: string | null; filename: string; scene_count: number; created_at: Date; by: string | null;
    script_filename: string | null; parsed_scenes: number | null }[]>`
    select s.id, s.script_id, s.filename, cardinality(s.scene_ids) as scene_count, s.created_at,
           coalesce(u.display_name, u.email) as by,
           sc.filename as script_filename, sc.scene_count as parsed_scenes
    from written_scene_sends s
    left join scripts sc on sc.id = s.script_id
    left join users u on u.id = s.created_by
    where s.project_id = ${projectId}::uuid order by s.created_at desc, s.id`;
  return rows.map((r) => ({
    id: r.id, scriptId: r.script_id, filename: r.filename, scenesSent: r.scene_count,
    at: r.created_at.toISOString(), by: r.by,
    // What the parser made of it — the draft's own scene count, never this route's. Null once the draft is deleted.
    draft: r.script_id === null ? null : { filename: r.script_filename, scenes: r.parsed_scenes },
  }));
}

/** A heading field: a trimmed single line, '' as absent. */
function headingField(v: unknown, max: number): { ok: true; value: string | null } | { ok: false } {
  if (v === null || v === undefined) return { ok: true, value: null };
  if (typeof v !== 'string') return { ok: false };
  const t = v.trim();
  if (t === '') return { ok: true, value: null };
  if (t.length > max || /[\r\n]/.test(t) || RE_CONTROL.test(t)) return { ok: false };
  return { ok: true, value: t };
}

type Parsed = { intExt: IntExt | null; location: string | null; timeOfDay: string | null; elements: WrittenElement[] };

/** One scene as the editor sends it, checked whole. A string is the refusal. */
export function parseScene(body: unknown): Parsed | string {
  if (body === null || typeof body !== 'object') return 'Send the scene as {intExt, location, timeOfDay, elements}.';
  const b = body as Record<string, unknown>;
  const unknown = Object.keys(b).filter((k) => !['intExt', 'location', 'timeOfDay', 'elements'].includes(k));
  if (unknown.length > 0) return `unknown field${unknown.length === 1 ? '' : 's'}: ${unknown.sort().join(', ')}`;
  const ie = b['intExt'] === null || b['intExt'] === undefined || b['intExt'] === '' ? null : b['intExt'];
  if (ie !== null && !(INT_EXT as readonly unknown[]).includes(ie)) return 'The heading starts INT, EXT or INT/EXT.';
  const loc = headingField(b['location'], 120);
  if (!loc.ok) return 'The place is one line of up to 120 characters.';
  const tod = headingField(b['timeOfDay'], 40);
  if (!tod.ok) return 'The time of day is one line of up to 40 characters.';
  const intExt = ie as IntExt | null;
  if ((intExt === null) !== (loc.value === null)) return intExt === null ? 'Choose INT or EXT for this place.' : 'Write the place after INT or EXT.';
  if (tod.value !== null && intExt === null) return 'A time of day goes in a heading: choose INT or EXT and write the place.';
  const raw = b['elements'];
  if (!Array.isArray(raw)) return 'elements must be a list.';
  if (raw.length > MAX_ELEMENTS) return `A scene holds up to ${MAX_ELEMENTS} lines.`;
  const seen = new Set<string>();
  const elements: WrittenElement[] = [];
  for (const [i, x] of raw.entries()) {
    if (x === null || typeof x !== 'object') return `Line ${i + 1} is not a line.`;
    const e = x as Record<string, unknown>;
    const id = e['id'];
    if (typeof id !== 'string' || !UUID.test(id)) return `Line ${i + 1} has no id.`;
    const key = id.toLowerCase();
    if (seen.has(key)) return `Line ${i + 1} repeats another line’s id.`;
    seen.add(key);
    const kind = e['kind'];
    if (typeof kind !== 'string' || !(ELEMENT_KINDS as readonly string[]).includes(kind)) return `Line ${i + 1}: a line is action, a character, a parenthetical, dialogue or a transition.`;
    const text = typeof e['text'] === 'string' ? e['text'].replace(/\r\n?/g, '\n').trim() : '';
    if (text === '') return `Line ${i + 1} is empty — write it, or remove it.`;
    if (RE_CONTROL.test(text)) return `Line ${i + 1} has a character in it that is not text (pasted from another program, perhaps). Remove it and save again.`;
    if (text.length > 4000) return `Line ${i + 1} is longer than 4000 characters.`;
    if ((kind === 'character' || kind === 'transition') && (text.includes('\n') || text.length > 80)) {
      return `Line ${i + 1}: ${kind === 'character' ? 'a character’s name' : 'a transition'} is one line of up to 80 characters.`;
    }
    const ext = e['extension'] === null || e['extension'] === undefined || e['extension'] === '' ? null : e['extension'];
    if (ext !== null && (kind !== 'character' || !(EXTENSIONS as readonly unknown[]).includes(ext))) {
      return `Line ${i + 1}: V.O., O.S., O.C. or CONT'D, and only after a character’s name.`;
    }
    elements.push({ id: key, kind: kind as ElementKind, text, extension: ext as string | null });
  }
  return { intExt, location: loc.value, timeOfDay: tod.value, elements };
}

/** The scenes to compile: the chosen ids, in the production's order, or all of them. A string is the refusal. */
function chosen<S extends WrittenScene>(all: S[], ids: unknown): S[] | string {
  if (ids === undefined || ids === null) return all;
  const list = typeof ids === 'string' ? ids.split(',').filter((x) => x !== '') : ids;
  if (!Array.isArray(list) || list.length === 0) return 'Choose at least one scene.';
  const want = new Set<string>();
  for (const x of list) {
    if (typeof x !== 'string' || !UUID.test(x)) return 'A scene is named by its id.';
    want.add(x.toLowerCase());
  }
  const found = all.filter((s) => want.has(s.id));
  if (found.length !== want.size) return 'One of those scenes is not in this production.';
  return found;
}

export function registerWrittenScenes(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  app.get('/v1/projects/:id/written-scenes', orgRoute(async ({ tx, request, reply }) => {
    const p = await productionOf(tx, (request.params as { id: string }).id);
    if (p === null) return reply.code(404).send({ error: 'production not found' });
    const scenes = await readScenes(tx, p.id);
    const stamps = await tx<{ id: string; updated_at: Date }[]>`select id, updated_at from written_scenes where project_id = ${p.id}::uuid`;
    const at = new Map(stamps.map((s) => [s.id, s.updated_at]));
    return {
      production: { id: p.id, title: p.title, archived: p.archived },
      scenes: scenes.map((s) => sceneOut(s, at.get(s.id))),
      sends: await readSends(tx, p.id),
    };
  }));

  app.post('/v1/projects/:id/written-scenes', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const p = await productionOf(tx, (request.params as { id: string }).id);
    if (p === null) return reply.code(404).send({ error: 'production not found' });
    if (p.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(b).filter((k) => !['after', 'copyOf'].includes(k));
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field${unknown.length === 1 ? '' : 's'}: ${unknown.sort().join(', ')}` });
    const order = await tx<{ id: string; order_key: number }[]>`
      select id, order_key from written_scenes where project_id = ${p.id}::uuid order by order_key, created_at, id`;
    if (order.length >= MAX_SCENES) return reply.code(400).send({ error: `A production holds up to ${MAX_SCENES} written scenes.` });
    const ref = (k: string): string | null | 'bad' => {
      const v = b[k];
      if (v === undefined || v === null) return null;
      if (typeof v !== 'string' || !UUID.test(v)) return 'bad';
      return order.some((o) => o.id === v.toLowerCase()) ? v.toLowerCase() : 'bad';
    };
    const copyOf = ref('copyOf');
    const after = ref('after') ?? copyOf;
    if (copyOf === 'bad' || after === 'bad') return reply.code(400).send({ error: 'That scene is not in this production.' });

    // Its place: after the named scene (a copy goes right after its original), else at the end. By key, never by index.
    let keys = order.map((o) => o.order_key);
    const at = after === null ? order.length - 1 : order.findIndex((o) => o.id === after);
    const lo = at < 0 ? -SPACING : keys[at] ?? 0;
    const hi = at + 1 < keys.length ? keys[at + 1] ?? lo + 2 * SPACING : lo + 2 * SPACING;
    let key = Math.floor((lo + hi) / 2);
    if (key <= lo || key >= hi) {
      // No room between the two: space every scene out again, keeping their order, then place it.
      keys = order.map((_, i) => (i + 1) * SPACING);
      for (const [i, o] of order.entries()) await tx`update written_scenes set order_key = ${keys[i] ?? 0} where id = ${o.id}::uuid`;
      const lo2 = at < 0 ? 0 : keys[at] ?? 0;
      key = lo2 + Math.floor(SPACING / 2);
    }
    let heading: Pick<WrittenScene, 'intExt' | 'location' | 'timeOfDay'> = { intExt: null, location: null, timeOfDay: null };
    let elements: readonly WrittenElement[] = [];
    let sheet: { title: string | null; body: string | null; notes: string | null } = { title: null, body: null, notes: null };
    if (copyOf !== null) {
      const all = await readScenes(tx, p.id);
      const src = all.find((s) => s.id === copyOf);
      if (src !== undefined) { heading = { intExt: src.intExt, location: src.location, timeOfDay: src.timeOfDay }; elements = src.elements; sheet = { title: src.title, body: src.body ?? null, notes: src.notes }; }
    }
    const [row] = await tx<{ id: string; updated_at: Date }[]>`
      insert into written_scenes (org_id, project_id, order_key, int_ext, location, time_of_day, title, body, notes, created_by)
      values (${membership.orgId}::uuid, ${p.id}::uuid, ${key}, ${heading.intExt}, ${heading.location}, ${heading.timeOfDay}, ${sheet.title}, ${sheet.body}, ${sheet.notes}, ${membership.userId}::uuid)
      returning id, updated_at`;
    if (row === undefined) throw new Error('written_scenes insert returned no row');
    // The copy's lines get new ids, minted here, in one statement (a scene holds up to MAX_ELEMENTS lines).
    const copied: WrittenElement[] = elements.map((e) => ({ ...e, id: randomUUID() }));
    if (copied.length > 0) {
      const rows = copied.map((e, i) => ({
        id: e.id, org_id: membership.orgId, project_id: p.id, scene_id: row.id, position: i, kind: e.kind, text: e.text, extension: e.extension,
      }));
      await tx`insert into written_scene_elements ${tx(rows, 'id', 'org_id', 'project_id', 'scene_id', 'position', 'kind', 'text', 'extension')}`;
    }
    return reply.code(201).send(sceneOut({ id: row.id, ...heading, elements: copied, ...sheet }, row.updated_at));
  }));

  app.put('/v1/projects/:id/written-scenes/order', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const p = await productionOf(tx, (request.params as { id: string }).id);
    if (p === null) return reply.code(404).send({ error: 'production not found' });
    if (p.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const ids = ((request.body ?? {}) as { ids?: unknown }).ids;
    if (!Array.isArray(ids) || ids.some((x) => typeof x !== 'string' || !UUID.test(x))) return reply.code(400).send({ error: 'Send the scenes as {ids}, every one, in their new order.' });
    const want = ids.map((x) => (x as string).toLowerCase());
    const have = (await tx<{ id: string }[]>`select id from written_scenes where project_id = ${p.id}::uuid`).map((r) => r.id);
    // The whole order, by identity: the same scenes, each once — never a position carried from another list.
    if (new Set(want).size !== want.length || want.length !== have.length || !have.every((h) => want.includes(h))) {
      return reply.code(409).send({ error: 'The scenes changed while you were moving them. Reload, then move them again.' });
    }
    // One statement for the whole order (up to MAX_SCENES rows), each scene by its id.
    const keys = want.map((_, i) => (i + 1) * SPACING);
    await tx`update written_scenes w set order_key = v.k, updated_at = now()
      from unnest(${want}::uuid[], ${keys}::int[]) as v(id, k) where w.id = v.id`;
    return { ids: want };
  }));

  app.put('/v1/written-scenes/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const s = await sceneOf(tx, (request.params as { id: string }).id);
    if (s === null) return reply.code(404).send({ error: 'scene not found' });
    if (s.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const parsed = parseScene(request.body);
    if (typeof parsed === 'string') return reply.code(400).send({ error: parsed });
    // An id another scene already holds is refused before anything is written.
    if (parsed.elements.length > 0) {
      const taken = await tx<{ id: string }[]>`
        select id from written_scene_elements where id = any(${parsed.elements.map((e) => e.id)}::uuid[]) and scene_id <> ${s.id}::uuid`;
      if (taken.length > 0) return reply.code(400).send({ error: ELEMENT_ID_TAKEN });
    }
    /* The scene is written whole or not at all. An id that clashes with a line this studio cannot see (another
       studio's: RLS hides it from the check above) fails the insert; the savepoint takes the update and the delete
       back with it, so the 400 commits nothing — returning a refusal after the delete would lose the scene's lines. */
    let updatedAt: Date | undefined;
    try {
      updatedAt = await tx.savepoint(async (sp) => {
        const [row] = await sp<{ updated_at: Date }[]>`
          update written_scenes set int_ext = ${parsed.intExt}, location = ${parsed.location}, time_of_day = ${parsed.timeOfDay}, updated_at = now()
          where id = ${s.id}::uuid returning updated_at`;
        await sp`delete from written_scene_elements where scene_id = ${s.id}::uuid`;
        if (parsed.elements.length > 0) {
          const rows = parsed.elements.map((e, i) => ({
            id: e.id, org_id: membership.orgId, project_id: s.projectId, scene_id: s.id, position: i, kind: e.kind, text: e.text, extension: e.extension,
          }));
          await sp`insert into written_scene_elements ${sp(rows, 'id', 'org_id', 'project_id', 'scene_id', 'position', 'kind', 'text', 'extension')}`;
        }
        return row?.updated_at;
      });
    } catch (error) {
      if (isPkeyClash(error)) return reply.code(400).send({ error: ELEMENT_ID_TAKEN });
      throw error;
    }
    return sceneOut({ id: s.id, ...parsed }, updatedAt);
  }));

  app.put('/v1/written-scenes/:id/sheet', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const s = await sceneOf(tx, (request.params as { id: string }).id);
    if (s === null) return reply.code(404).send({ error: 'scene not found' });
    if (s.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const title = headingField(b['title'], 60);
    if (!title.ok) return reply.code(400).send({ error: 'A title is one line of up to 60 characters.' });
    if (typeof b['body'] !== 'string' || b['body'].length > 40000 || RE_CONTROL.test(b['body'])) return reply.code(400).send({ error: 'A sheet is up to 40,000 characters of text.' });
    const notes = typeof b['notes'] === 'string' ? b['notes'] : '';
    if (notes.length > 8000 || RE_CONTROL.test(notes)) return reply.code(400).send({ error: 'Notes are up to 8,000 characters of text.' });
    const body = b['body'].replace(/\r\n?/g, '\n');
    // The sheet is the scene. Its text is kept as action lines too, so rolling the app back to a version from before
    // the notebook shows the words; readScenes says which of the two is newer.
    await tx`update written_scenes set title = ${title.value}, body = ${body}, notes = ${notes === '' ? null : notes},
               int_ext = null, location = null, time_of_day = null, updated_at = now() where id = ${s.id}::uuid`;
    await tx`delete from written_scene_elements where scene_id = ${s.id}::uuid`;
    const rows = linesOfSheet(body).map((text, i) => ({
      id: randomUUID(), org_id: membership.orgId, project_id: s.projectId, scene_id: s.id, position: i, kind: 'action', text,
    }));
    if (rows.length > 0) await tx`insert into written_scene_elements ${tx(rows, 'id', 'org_id', 'project_id', 'scene_id', 'position', 'kind', 'text')}`;
    return { id: s.id };
  }));

  /* What the PARSER reads in the text being written: its headings and who speaks. Nothing is stored. */
  app.post('/v1/projects/:id/written-scenes/analyse', orgRoute(async ({ tx, request, reply }) => {
    const p = await productionOf(tx, (request.params as { id: string }).id);
    if (p === null) return reply.code(404).send({ error: 'production not found' });
    const b = (request.body ?? {}) as Record<string, unknown>;
    if (typeof b['text'] !== 'string' || b['text'].length > 40000) return reply.code(400).send({ error: 'Send the text of one sheet.' });
    const text = b['text'].trim();
    if (text === '') return { places: [], characters: [] };
    try {
      const result = await parseScreenplay(`Title: Sheet\n\n${text}\n`, { format: 'fountain' });
      return {
        places: [...new Set(result.scenes.map((x) => x.slug))],
        characters: result.characters.map((c) => ({ name: c.normalized, scenes: c.speakingSceneCount })),
      };
    } catch (error) {
      if (error instanceof ParseError && error.code === 'EMPTY_DOCUMENT') return { places: [], characters: [] };
      throw error;
    }
  }));

  app.delete('/v1/written-scenes/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const s = await sceneOf(tx, (request.params as { id: string }).id);
    if (s === null) return reply.code(404).send({ error: 'scene not found' });
    if (s.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    await tx`delete from written_scenes where id = ${s.id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  app.get('/v1/projects/:id/written-scenes/fountain', orgRoute(async ({ tx, request, reply }) => {
    const p = await productionOf(tx, (request.params as { id: string }).id);
    if (p === null) return reply.code(404).send({ error: 'production not found' });
    const all = await readScenes(tx, p.id);
    const pick = chosen(all, (request.query as { ids?: unknown }).ids);
    if (typeof pick === 'string') return reply.code(400).send({ error: pick });
    const now = new Date();
    const c = compileFountain(pick, { title: p.title, date: now.toISOString().slice(0, 10) });
    return { text: c.text, filename: draftFilename(p.title, now), scenes: c.sceneIds.length, problems: c.problems };
  }));

  app.post('/v1/projects/:id/written-scenes/send', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const p = await productionOf(tx, (request.params as { id: string }).id);
    if (p === null) return reply.code(404).send({ error: 'production not found' });
    if (p.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(b).filter((k) => k !== 'ids');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field${unknown.length === 1 ? '' : 's'}: ${unknown.sort().join(', ')}` });
    const all = await readScenes(tx, p.id);
    const pick = chosen(all, b['ids']);
    if (typeof pick === 'string') return reply.code(400).send({ error: pick });
    const now = new Date();
    const c = compileFountain(pick, { title: p.title, date: now.toISOString().slice(0, 10) });
    // Refused whole while anything would be misread: a partial draft is the failure this product exists to avoid.
    if (c.problems.length > 0) return reply.code(400).send({ error: 'Fix these before sending — the parser would not read them as written.', problems: c.problems });

    const bytes = new TextEncoder().encode(c.text);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const filename = draftFilename(p.title, now);

    // The same bytes as a draft already here ARE that draft — the rule an upload follows. Nothing is parsed or billed twice.
    const [existing] = await tx<{ id: string; filename: string | null }[]>`
      select id, filename from scripts where project_id = ${p.id}::uuid and sha256 = ${sha256}`;
    if (existing !== undefined) {
      return { unchanged: true, scriptId: existing.id, filename: existing.filename, sends: await readSends(tx, p.id) };
    }
    const overLimit = await limitRefusal(tx, 'scripts', 1) ?? await limitRefusal(tx, 'storage', bytes.length);
    if (overLimit !== null) return reply.code(402).send(overLimit);

    const storageKey = storageKeyFor(membership.orgId, p.id, sha256);
    await storage.put(storageKey, bytes, 'text/plain');
    let persisted: { scriptId: string; sceneCount: number; characterCount: number };
    try {
      ({ persisted } = await parseAndPersist(tx, {
        orgId: membership.orgId, projectId: p.id, storageKey, sha256, filename, mime: 'text/plain', bytes, createdBy: membership.userId,
      }));
    } catch (error) {
      // Thrown, so the transaction rolls back and nothing of a failed parse is kept (the upload's rule).
      if (isParseError(error)) throw new ParseFailure(error);
      throw error;
    }
    await tx`insert into written_scene_sends (org_id, project_id, script_id, filename, sha256, scene_ids, created_by)
      values (${membership.orgId}::uuid, ${p.id}::uuid, ${persisted.scriptId}::uuid, ${filename}, ${sha256}, ${c.sceneIds}::uuid[], ${membership.userId}::uuid)`;
    await recordActivity(tx, {
      orgId: membership.orgId, projectId: p.id, actorUserId: membership.userId, verb: 'uploaded',
      entityKind: 'script', entityIdentity: persisted.scriptId,
      summary: `Sent ${c.sceneIds.length} written scene${c.sceneIds.length === 1 ? '' : 's'} to Scene Studio: ${persisted.sceneCount} scenes, ${persisted.characterCount} characters`,
    }, request);
    return reply.code(201).send({
      unchanged: false, scriptId: persisted.scriptId, filename,
      parsed: { scenes: persisted.sceneCount, characters: persisted.characterCount },
      sends: await readSends(tx, p.id),
    });
  }));
}
