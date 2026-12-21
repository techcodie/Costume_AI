/**
 * SEARCH EVERYTHING, AND WHAT YOU OPENED LAST (Update 5, Prompt 15c; D54).
 *
 *   GET  /v1/search?q=&kinds=&projectId=   → { groups: [{ kind, items }], failed: [kind], recent? }
 *   GET  /v1/me/recent                     → { items: [{ kind, id, at, label, parent, removed }] }
 *   POST /v1/me/recent  { kind, id }       → { items: [...] }   (the newest 20, one per identity)
 *
 * ── ONE QUERY PER KIND ──
 *
 * Each kind searches the column Appendix H names ("Searched on"), each with a
 * trigram index from 0132: `similarity()` of at least 0.2, or a
 * case-insensitive prefix. At most six per kind, ranked by exact prefix first,
 * then similarity, then the newest, then id — never by a position in some
 * other list. The `%` operator lets the index answer the similarity arm; the
 * threshold is set for this transaction only, just under 0.2, and the 0.2 is
 * then applied exactly (the documentation describes `%` as "greater than" the
 * threshold, and a record at exactly 0.2 belongs in the answer).
 *
 * A kind whose query fails is named in `failed`, in its own savepoint, and the
 * others still answer — a search that blanks because one table failed would
 * read as "nothing matches", which is false.
 *
 * ── INSIDE YOUR ORGANISATION, WITH NO EXTRA PREDICATE ──
 *
 * Row-level security scopes every table; nothing here names an org. Leads are
 * the one shared kind, and only their published copies (D15).
 *
 * ── SCENES, AS THE PALETTE ALWAYS FOUND THEM ──
 *
 * By the number the script prints, or `#N` on a script that prints none —
 * never both, so typing 4 on a numbered script cannot land on whatever scene
 * sits fourth — or by heading. In the current production's newest script, by
 * scene key.
 *
 * ── RECENT ITEMS ──
 *
 * `user_preferences` key `recent.items`: the newest 20, duplicates removed by
 * identity (kind and id), never by label. A query shorter than two characters
 * answers with these alone.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { headingLabelOf } from '../breakdown/heading-correction.js';
import type { HeadingCorrection } from '../breakdown/types.js';
import type { OrgTx } from '../org-context.js';
import { headingCorrectionsOf } from '../scene-dto.js';
import {
  ENTITY_SOURCES, SCENE_KEY, UUID, isEntityKey, readEntity, refColumns, type EntityKey, type EntitySource,
} from '../entities.js';

export const SEARCH_LIMIT = 6;
export const SIMILARITY = 0.2;
export const RECENT_MAX = 20;
const RECENT_KEY = 'recent.items';

export interface SearchItem { kind: EntityKey; id: string; label: string; parent: string | null; detail: string | null }
export interface RecentItem { kind: EntityKey; id: string; at: string }

/** LIKE's own characters, escaped, so a query of `50%` is a prefix and not a wildcard. */
export function likePrefix(q: string): string {
  return `${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** The kinds that are searched: every source with a searched column, and scenes. */
export const SEARCHED_KINDS: readonly EntityKey[] = [
  ...(Object.values(ENTITY_SOURCES) as EntitySource[]).filter((s) => s.search !== null).map((s) => s.kind),
  'scene',
];

interface Row { id: string; label: string; parent: string | null; project_id: string | null; detail: string | null }

async function searchKind(tx: OrgTx, source: EntitySource, q: string): Promise<SearchItem[]> {
  const col = source.search ?? '';
  const detail = source.project === null ? 'null::text' : `(select pr.title from projects pr where pr.id = ${source.project})`;
  /*
   * Prompt 16a: an archived production is out of every list and picker but the
   * control room's "Archived" — here, it and the records inside it. They stay
   * readable by their links; search does not offer them.
   */
  const live = source.kind === 'production' ? 'and t.archived_at is null'
    : source.project === null ? ''
      : `and not exists (select 1 from projects ap where ap.id = ${source.project} and ap.archived_at is not null)`;
  const rows = await tx.unsafe<Row[]>(
    `select ${refColumns(source)}, ${detail} as detail
     from ${source.from}
     where ${col} is not null
       and ((${col} % $1 and similarity(${col}, $1) >= ${SIMILARITY}) or ${col} ilike $2)
       ${source.where === undefined ? '' : `and ${source.where}`}
       ${live}
     order by (${col} ilike $2) desc, similarity(${col}, $1) desc, ${source.updated} desc, t.id desc
     limit ${SEARCH_LIMIT}`,
    [q, likePrefix(q)],
  );
  return rows.map((r) => ({ kind: source.kind, id: r.id, label: r.label, parent: r.parent, detail: r.detail }));
}

async function searchScenes(tx: OrgTx, projectId: string, q: string): Promise<SearchItem[]> {
  const number = q.replace(/^#/, '').toLowerCase();
  /*
   * `script_numbers_scenes`: does the script print a number for ANY scene — over all of its scenes, because the
   * rows found are a subset and can all be unnumbered in a numbered script. The label follows the frame's scheme
   * (web lib/scene-frame.ts frameLabel): printed as printed, "no number" for a scene left unnumbered in a numbered
   * script (where #N would read as a printed number and could equal one), #N on a script that prints none.
   */
  const rows = await tx<{ fingerprint: string; display_number: string | null; scene_index: number; slug: string; script_id: string; script_numbers_scenes: boolean }[]>`
    with script as (select s.id from scripts s where s.project_id = ${projectId}::uuid order by s.created_at desc, s.id desc limit 1)
    select t.fingerprint, t.display_number, t.scene_index, t.slug, t.script_id,
           exists (select 1 from scenes n
                    where n.script_id = t.script_id
                      and n.display_number is not null and n.display_number <> '') as script_numbers_scenes
    from scenes t join script on script.id = t.script_id
    where lower(coalesce(t.display_number, '#' || (t.scene_index + 1)::text)) in (${number}, ${`#${number}`})
       or t.slug ilike ${`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`}
    order by (lower(coalesce(t.display_number, '#' || (t.scene_index + 1)::text)) in (${number}, ${`#${number}`})) desc, t.scene_index asc
    limit ${SEARCH_LIMIT}`;
  // A heading a person corrected (✎ Edit scene), by the key each row derives: the result names it corrected.
  const corrections = new Map<string, HeadingCorrection>();
  for (const scriptId of new Set(rows.map((r) => r.script_id))) {
    for (const [key, c] of await headingCorrectionsOf(tx, scriptId)) corrections.set(key, c);
  }
  return rows.map((r) => {
    const printed = r.display_number !== null && r.display_number !== '' ? r.display_number : null;
    const missing = printed === null && r.script_numbers_scenes;
    const heading = headingLabelOf({ slug: r.slug, headingCorrection: corrections.get(`p:${r.fingerprint}`) ?? null });
    return {
      kind: 'scene' as const,
      id: `p:${r.fingerprint}`,
      label: `${printed ?? (missing ? 'no number' : `#${r.scene_index + 1}`)} · ${heading}`,
      parent: r.script_id,
      detail: printed !== null ? 'Scene' : missing ? 'Scene · the script prints no number for it' : 'Scene · number is its position',
    };
  });
}

async function readRecent(tx: OrgTx, userId: string): Promise<RecentItem[]> {
  const [row] = await tx<{ value: { items?: unknown } }[]>`
    select value from user_preferences where user_id = ${userId}::uuid and key = ${RECENT_KEY}`;
  const raw = Array.isArray(row?.value.items) ? row.value.items as unknown[] : [];
  return raw.flatMap((x) => {
    const r = x as Partial<RecentItem>;
    return typeof r.kind === 'string' && isEntityKey(r.kind) && typeof r.id === 'string' && typeof r.at === 'string'
      ? [{ kind: r.kind, id: r.id, at: r.at }] : [];
  });
}

/** Labels, read live by identity: a recent item whose record is gone says so. */
async function labelRecent(tx: OrgTx, items: RecentItem[]) {
  const out = [];
  for (const item of items) {
    if (item.kind === 'scene') {
      out.push({ ...item, label: item.id, parent: null, removed: false });
      continue;
    }
    const ref = await readEntity(tx, item.kind, item.id);
    out.push({ ...item, label: ref?.label ?? null, parent: ref?.parent ?? null, removed: ref === null });
  }
  return out;
}

export function registerSearch(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/search', orgRoute(async ({ tx, membership, request, reply }) => {
    const query = request.query as { q?: string; kinds?: string; projectId?: string };
    const q = (query.q ?? '').trim().slice(0, 80);
    if (q.length < 2) {
      return reply.send({ groups: [], failed: [], recent: await labelRecent(tx, await readRecent(tx, membership.userId)) });
    }
    const wanted = query.kinds === undefined || query.kinds.trim() === ''
      ? SEARCHED_KINDS
      : query.kinds.split(',').map((k) => k.trim()).filter((k): k is EntityKey => isEntityKey(k) && SEARCHED_KINDS.includes(k));
    const projectId = typeof query.projectId === 'string' && UUID.test(query.projectId) ? query.projectId : null;
    // For this transaction only: the index's `%` threshold, just under the stated 0.2.
    await tx`select set_config('pg_trgm.similarity_threshold', ${String(SIMILARITY - 0.01)}, true)`;
    const groups: { kind: EntityKey; items: SearchItem[] }[] = [];
    const failed: EntityKey[] = [];
    for (const kind of wanted) {
      try {
        const items = await tx.savepoint(async (sp) => {
          if (kind === 'scene') return projectId === null ? [] : searchScenes(sp as unknown as OrgTx, projectId, q);
          return searchKind(sp as unknown as OrgTx, ENTITY_SOURCES[kind], q);
        });
        if (items.length > 0) groups.push({ kind, items });
      } catch (error) {
        failed.push(kind);
        request.log.warn({ kind, error: error instanceof Error ? error.message : String(error) }, 'search kind failed');
      }
    }
    return reply.send({ groups, failed });
  }));

  app.get('/v1/me/recent', orgRoute(async ({ tx, membership, reply }) => {
    return reply.send({ items: await labelRecent(tx, await readRecent(tx, membership.userId)) });
  }));

  app.post('/v1/me/recent', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as { kind?: unknown; id?: unknown };
    const kind = typeof body.kind === 'string' ? body.kind : '';
    const id = typeof body.id === 'string' ? body.id : '';
    if (!isEntityKey(kind)) return reply.code(400).send({ error: `no kind of record is called ${JSON.stringify(kind)}` });
    const shapeOk = kind === 'scene' ? SCENE_KEY.test(id) : UUID.test(id);
    if (!shapeOk) return reply.code(400).send({ error: 'id must be the record’s identity' });
    if (kind !== 'scene' && (await readEntity(tx, kind, id)) === null) return reply.code(404).send({ error: 'not found' });
    const now = new Date().toISOString();
    // The newest first; one entry per identity, matched on kind AND id, never on a label.
    const items = [{ kind, id, at: now }, ...(await readRecent(tx, membership.userId)).filter((r) => !(r.kind === kind && r.id === id))]
      .slice(0, RECENT_MAX);
    await tx`
      insert into user_preferences (org_id, user_id, key, value, created_by)
      values (${membership.orgId}::uuid, ${membership.userId}::uuid, ${RECENT_KEY}, ${tx.json({ items } as never)}, ${membership.userId}::uuid)
      on conflict (org_id, user_id, key) do update set value = excluded.value, updated_at = now()`;
    return reply.send({ items: await labelRecent(tx, items) });
  }));
}
