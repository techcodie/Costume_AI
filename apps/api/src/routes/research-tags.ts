/**
 * RESEARCH, SAVED AND TAGGED — Update 5, Prompt 13a (table in 0130).
 *
 *   POST /v1/research/saved   {id, question, body, tags: [{kind, ref}]}
 *        → {articleId, folderId, tags: [{kind, ref, label}], already}
 *   GET  /v1/research/tagged?kind=menu|project&ref=<page key or production id>
 *        → {kind, ref, label, articles: [{id, folderId, title, savedAt}]}
 *
 * ── "SAVE & TAG" (preview36 `crSave`) ──
 *
 * The HTML's rule: a piece of research is saved only with at least one tag,
 * and it goes into the knowledge base folder "Costume AI Research". That
 * folder is found again by its ID, which the person's `research.folder`
 * preference holds — never by its name, which anyone may change or reuse.
 * When the remembered folder has gone (or there is none yet), a new one is
 * made with the design's name and remembered.
 *
 * The article, its `research, <tags>` text list and one `research_tags` row
 * per place are written in ONE transaction, so an article is never saved
 * untagged and a tag never names an article that is not there.
 *
 * ── A TAG IS AN IDENTITY ──
 *
 * A page is named by its navigation key and must be one of the app's pages
 * (`PAGES`, generated from lib/nav.ts by `pnpm guides:export`); a production
 * by its id, which must be in this organisation (another organisation's id is
 * 404, never 403). The readable name written into the article's tags is
 * looked up here, from those identities, never taken from the request.
 *
 * ── TWICE IS ONCE ──
 *
 * The browser mints the article's id when it shows a result (the knowledge
 * base's convention, `client_id`). Saving the same result twice — a double
 * click, a retry after a dropped answer — finds the article already there and
 * writes nothing more.
 */
import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { PAGES } from '../help/guides.generated.js';
import type { Membership, OrgTx } from '../org-context.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_KEY = /^[a-z][a-z0-9-]{0,63}$/;
/** The id the page mints for a result (`newId()`: a uuid, or its fallback where the browser has none). */
const CLIENT_ID = /^[A-Za-z0-9_-]{8,200}$/;
/** The person's own setting naming their research folder, by id (Update 5, Prompt 4). */
export const RESEARCH_FOLDER_PREFERENCE = 'research.folder';
/** The design's name for a new research folder. The folder is found again by id, never by this. */
export const RESEARCH_FOLDER_NAME = 'Costume AI Research';
/** The HTML's sentence when nothing is chosen (`crSave`). */
export const PICK_A_TAG = 'Pick where to tag it — choose menus or projects in the Tag tray.';
/** `kb_articles_tags_bounded` allows 30 tags; one is "research". */
const MAX_PLACES = 29;
/** A knowledge-base tag is at most 60 characters (routes/knowledge.ts, `textlist` max 60). */
const TAG_MAX = 60;
const TITLE_MAX = 200;
const BODY_MAX = 100_000;

export type TagKind = 'menu' | 'project';
export interface Place { kind: TagKind; ref: string }
export interface NamedPlace extends Place { label: string }

const PAGE_NAMES = new Map(PAGES.map((p) => [p.key, p.name]));

function readPlaces(raw: unknown): Place[] | string {
  if (!Array.isArray(raw)) return 'tags must be a list of places';
  if (raw.length === 0) return PICK_A_TAG;
  if (raw.length > MAX_PLACES) return `Tag at most ${MAX_PLACES} places.`;
  const out: Place[] = [];
  for (const item of raw) {
    const t = item as { kind?: unknown; ref?: unknown } | null;
    const kind = t?.kind;
    const ref = t?.ref;
    if ((kind !== 'menu' && kind !== 'project') || typeof ref !== 'string') return 'each tag is {kind: "menu" | "project", ref}';
    if (out.some((p) => p.kind === kind && p.ref === ref)) return 'each place is tagged once';
    out.push({ kind, ref });
  }
  return out;
}

/** Each place's readable name, looked up from its identity; null when a place is not this organisation's. */
async function namePlaces(tx: OrgTx, places: readonly Place[]): Promise<NamedPlace[] | { missing: Place }> {
  const ids = places.filter((p) => p.kind === 'project').map((p) => p.ref);
  if (ids.some((id) => !UUID.test(id))) {
    const bad = places.find((p) => p.kind === 'project' && !UUID.test(p.ref));
    if (bad !== undefined) return { missing: bad };
  }
  const titles = ids.length === 0 ? new Map<string, string>() : new Map(
    (await tx<{ id: string; title: string }[]>`select id, title from projects where id = any(${ids}::uuid[])`).map((r) => [r.id, r.title]),
  );
  const out: NamedPlace[] = [];
  for (const p of places) {
    const label = p.kind === 'menu' ? (PAGE_KEY.test(p.ref) ? PAGE_NAMES.get(p.ref) : undefined) : titles.get(p.ref);
    if (label === undefined) return { missing: p };
    out.push({ ...p, label });
  }
  return out;
}

/** The person's research folder (by the id their preference holds), made and remembered when it is gone. */
async function researchFolder(tx: OrgTx, m: Membership): Promise<{ id: string; clientId: string }> {
  const [pref] = await tx<{ value: { folderId?: unknown } | null }[]>`
    select value from user_preferences where user_id = ${m.userId}::uuid and key = ${RESEARCH_FOLDER_PREFERENCE}`;
  const remembered = typeof pref?.value?.folderId === 'string' ? pref.value.folderId : null;
  if (remembered !== null && remembered !== '') {
    const [f] = await tx<{ id: string; client_id: string }[]>`select id, client_id from kb_folders where client_id = ${remembered}`;
    if (f !== undefined) return { id: f.id, clientId: f.client_id };
  }
  const clientId = randomUUID();
  const [made] = await tx<{ id: string }[]>`
    insert into kb_folders (org_id, client_id, position, name, category, created_by)
    values (${m.orgId}, ${clientId}, (select coalesce(max(position), -1) + 1 from kb_folders), ${RESEARCH_FOLDER_NAME}, 'Research', ${m.userId})
    returning id`;
  if (made === undefined) throw new Error('impossible: inserting the research folder returned no row');
  const value = JSON.stringify({ folderId: clientId });
  await tx`insert into user_preferences (org_id, user_id, key, value, created_by)
           values (${m.orgId}, ${m.userId}::uuid, ${RESEARCH_FOLDER_PREFERENCE}, ${value}::text::jsonb, ${m.userId})
           on conflict (org_id, user_id, key) do update set value = excluded.value, updated_at = now()`;
  return { id: made.id, clientId };
}

/** "research", then each place's name, each once whatever its case, each at most 60 characters. */
export function articleTags(places: readonly NamedPlace[]): string[] {
  const out: string[] = ['research'];
  for (const p of places) {
    const label = p.label.trim().slice(0, TAG_MAX).trim();
    if (label !== '' && !out.some((x) => x.toLowerCase() === label.toLowerCase())) out.push(label);
  }
  return out;
}

export function registerResearchTags(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.post('/v1/research/saved', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => !['id', 'question', 'body', 'tags'].includes(k));
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const id = body['id'];
    if (typeof id !== 'string' || !CLIENT_ID.test(id)) return reply.code(400).send({ error: 'id must be the id the page minted for this result' });
    const question = typeof body['question'] === 'string' ? body['question'].trim() : '';
    if (question === '') return reply.code(400).send({ error: 'Ask a question before saving its research.' });
    const text = typeof body['body'] === 'string' ? body['body'].trim() : '';
    if (text === '' || text.length > BODY_MAX) return reply.code(400).send({ error: `The research to save is 1 to ${BODY_MAX.toLocaleString('en-IN')} characters.` });
    const places = readPlaces(body['tags']);
    if (typeof places === 'string') return reply.code(400).send({ error: places });
    const named = await namePlaces(tx, places);
    if ('missing' in named) {
      return reply.code(404).send({ error: named.missing.kind === 'menu' ? `There is no page called ${named.missing.ref}.` : 'That production is not in this studio.' });
    }

    const [existing] = await tx<{ id: string; folder_client_id: string }[]>`
      select a.id, f.client_id as folder_client_id from kb_articles a join kb_folders f on f.id = a.folder_id where a.client_id = ${id}`;
    if (existing !== undefined) {
      const tags = await tx<{ tag_kind: TagKind; tag_ref: string }[]>`
        select tag_kind, tag_ref from research_tags where article_id = ${existing.id}::uuid order by created_at, id`;
      const again = await namePlaces(tx, tags.map((t) => ({ kind: t.tag_kind, ref: t.tag_ref })));
      return { articleId: id, folderId: existing.folder_client_id, tags: 'missing' in again ? [] : again, already: true };
    }

    const folder = await researchFolder(tx, membership);
    const [article] = await tx<{ id: string }[]>`
      insert into kb_articles (org_id, folder_id, client_id, position, title, body, tags, created_by)
      values (${membership.orgId}, ${folder.id}::uuid, ${id}, (select coalesce(max(position), -1) + 1 from kb_articles),
              ${question.slice(0, TITLE_MAX).trim()}, ${text}, ${articleTags(named)}::text[], ${membership.userId})
      returning id`;
    if (article === undefined) throw new Error('impossible: inserting the research article returned no row');
    for (const p of named) {
      await tx`insert into research_tags (org_id, article_id, tag_kind, tag_ref, project_id, created_by)
               values (${membership.orgId}, ${article.id}::uuid, ${p.kind}, ${p.ref}, ${p.kind === 'project' ? p.ref : null}::uuid, ${membership.userId})`;
    }
    await tx`update kb_folders set updated_at = now() where id = ${folder.id}::uuid`;
    return reply.code(201).send({ articleId: id, folderId: folder.clientId, tags: named, already: false });
  }));

  app.get('/v1/research/tagged', orgRoute(async ({ tx, request, reply }) => {
    const q = request.query as { kind?: unknown; ref?: unknown };
    const kind = q.kind;
    const ref = typeof q.ref === 'string' ? q.ref : '';
    if (kind !== 'menu' && kind !== 'project') return reply.code(400).send({ error: 'kind is menu or project' });
    const named = await namePlaces(tx, [{ kind, ref }]);
    if ('missing' in named) return reply.code(404).send({ error: kind === 'menu' ? `There is no page called ${ref}.` : 'That production is not in this studio.' });
    const rows = await tx<{ client_id: string; folder_client_id: string; title: string; created_at: Date }[]>`
      select a.client_id, f.client_id as folder_client_id, a.title, a.created_at
      from research_tags t join kb_articles a on a.id = t.article_id join kb_folders f on f.id = a.folder_id
      where t.tag_kind = ${kind} and t.tag_ref = ${ref}
      order by a.created_at desc, a.id`;
    return {
      kind, ref, label: named[0]?.label ?? ref,
      articles: rows.map((r) => ({ id: r.client_id, folderId: r.folder_client_id, title: r.title, savedAt: new Date(r.created_at).toISOString() })),
    };
  }));
}
