/**
 * THE ORGANISATION'S KNOWLEDGE — Update 5, Prompt 4 (tables in 0121).
 *
 *   GET /v1/knowledge/:collection         → { <part>: Kept[] , … }
 *   PUT /v1/knowledge/:collection         { <part>: { items, removed }, … }  → the same as GET
 *   GET /v1/me/preferences/:key           → { value }   (null when never set)
 *   PUT /v1/me/preferences/:key           { value }     → { value }
 *
 * A collection is what one screen kept as one browser document
 * (`apps/web/lib/knowledge.ts`), split into the parts it is made of:
 *
 *   knowledge-base  folders · articles      glossary  own · notes · pictures
 *   videos          folders · videos        references · inspiration  items
 *
 * Each part is saved as in Prompt 3: an upsert by `client_id` of the items
 * sent, and a delete of the ids this person removed — never "the list is now
 * this", so a teammate's row added meanwhile survives. An item may carry its
 * `position` in the whole list, so a page can send only the rows it changed.
 *
 * Removing a row removes what hangs off it in the same transaction: a video
 * folder's videos, an own term's notes and pictures, and every file those
 * rows owned (A.7). A preference is the signed-in person's own.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { registerImporter, type ImportResult, type KeptItem } from '../imports.js';
import type { Membership, OrgTx } from '../org-context.js';
import { MAX_ITEMS, Refused, dropFiles, toColumn, toKept, type Field } from '../records.js';
import type { Storage } from '../storage.js';

const STARTER_CATEGORIES = ['Fabrics', 'Silhouettes', 'Embroidery', 'Techniques', 'Production', 'Period wear', 'Prints', 'Bridal', 'Couture', 'Essentials'] as const;
const INSPIRATION_CATEGORIES = ['Period research', 'Draping & construction', 'Embroidery & craft', 'Styling', 'Fabric & sourcing', 'Interviews & talks', 'Other'] as const;
const PLATFORMS = ['YouTube', 'Instagram', 'LinkedIn', 'Facebook', 'Other', 'Upload'] as const;
const PREF_KEY = /^[a-z][a-z0-9_-]*(\.[a-z][a-z0-9_-]*)*$/;

interface Part {
  table: string;
  fields: Field[];
  /** Read-only kept fields filled from a column. */
  stamps?: Record<string, string>;
}

const t = (key: string, column: string, max: number, required = false): Field => ({ key, column, spec: { kind: 'text', max, required } });

/** Parts in saving order: a parent before the rows that name it. */
const COLLECTIONS: Record<string, Record<string, Part>> = {
  'knowledge-base': {
    folders: { table: 'kb_folders', fields: [t('name', 'name', 120, true), t('category', 'category', 80)], stamps: { updatedAt: 'updated_at' } },
    articles: {
      table: 'kb_articles',
      fields: [
        { key: 'folderId', column: 'folder_id', spec: { kind: 'parent', table: 'kb_folders', noun: 'folder' } },
        t('title', 'title', 200, true), t('body', 'body', 100000),
        { key: 'tags', column: 'tags', spec: { kind: 'textlist', max: 60, items: 30, joined: true } },
      ],
      stamps: { updatedAt: 'updated_at' },
    },
  },
  glossary: {
    own: {
      table: 'glossary_terms',
      fields: [
        t('term', 'term', 120, true), { key: 'category', column: 'category', spec: { kind: 'enum', options: STARTER_CATEGORIES } },
        t('definition', 'definition', 2000), t('onSet', 'on_set', 2000),
      ],
    },
    notes: { table: 'glossary_notes', fields: [{ key: 'termKey', column: 'term_key', spec: { kind: 'termkey' } }, t('note', 'note', 4000, true)] },
    pictures: {
      table: 'glossary_pictures',
      fields: [{ key: 'termKey', column: 'term_key', spec: { kind: 'termkey' } }, { key: 'fileId', column: 'file_id', spec: { kind: 'file', fileKind: 'picture', required: true } }],
    },
  },
  videos: {
    folders: { table: 'video_folders', fields: [t('name', 'name', 120, true)] },
    videos: {
      table: 'saved_videos',
      fields: [
        { key: 'folderId', column: 'folder_id', spec: { kind: 'parent', table: 'video_folders', noun: 'folder' } },
        t('title', 'title', 200, true), { key: 'url', column: 'video_url', spec: { kind: 'link', max: 1000 } },
        { key: 'fileId', column: 'file_id', spec: { kind: 'file', fileKind: 'video' } }, t('fileName', 'file_name', 255), t('note', 'note', 2000),
      ],
    },
  },
  references: {
    items: { table: 'reference_pictures', fields: [t('title', 'title', 200, true), t('note', 'note', 2000), { key: 'fileId', column: 'file_id', spec: { kind: 'file', fileKind: 'picture', required: true } }] },
  },
  inspiration: {
    items: {
      table: 'inspiration_items',
      fields: [
        { key: 'url', column: 'url', spec: { kind: 'link', max: 1000 } }, t('caption', 'caption', 1000),
        { key: 'category', column: 'category', spec: { kind: 'enum', options: INSPIRATION_CATEGORIES, required: true, fallback: 'Other' } },
        { key: 'platform', column: 'platform', spec: { kind: 'enum', options: PLATFORMS, required: true, fallback: 'Other' } },
        { key: 'fileId', column: 'file_id', spec: { kind: 'file', fileKind: 'video' } },
      ],
      stamps: { addedAt: 'created_at' },
    },
  },
};

/** Columns that hold a parent's row id, by the parent's table. */
const parentFields = (part: Part): Field[] => part.fields.filter((f) => f.spec.kind === 'parent');

async function readPart(tx: OrgTx, part: Part): Promise<Record<string, unknown>[]> {
  const rows = await tx.unsafe<Record<string, unknown>[]>(`select * from ${part.table} order by position, created_at, id`);
  const parents = new Map<string, Map<string, string>>();
  for (const f of parentFields(part)) {
    if (f.spec.kind !== 'parent') continue;
    const ids = await tx.unsafe<{ id: string; client_id: string }[]>(`select id, client_id from ${f.spec.table}`);
    parents.set(f.column, new Map(ids.map((r) => [r.id, r.client_id])));
  }
  return rows.map((r) => {
    const out: Record<string, unknown> = { id: r['client_id'] };
    for (const f of part.fields) {
      out[f.key] = f.spec.kind === 'parent' ? (parents.get(f.column)?.get(r[f.column] as string) ?? '') : toKept(f, r[f.column]);
    }
    for (const [key, column] of Object.entries(part.stamps ?? {})) out[key] = new Date(r[column] as string).toISOString();
    out['createdBy'] = r['created_by'];
    return out;
  });
}

async function readCollection(tx: OrgTx, name: string): Promise<Record<string, Record<string, unknown>[]>> {
  const out: Record<string, Record<string, unknown>[]> = {};
  for (const [partName, part] of Object.entries(COLLECTIONS[name] ?? {})) out[partName] = await readPart(tx, part);
  return out;
}

async function prepare(tx: OrgTx, part: Part, item: KeptItem): Promise<Record<string, unknown>> {
  const values: Record<string, unknown> = {};
  for (const f of part.fields) {
    try {
      values[f.column] = await toColumn(tx, null, f, item[f.key]);
    } catch (error) {
      if (error instanceof Refused) throw new Refused(`${item.id}: ${error.message}`);
      throw error;
    }
  }
  return values;
}

/** Upsert by (org, client_id). `onConflict: 'nothing'` for an import, where a row already there is left as it is. */
async function upsert(tx: OrgTx, m: Membership, part: Part, clientId: string, values: Record<string, unknown>, position: number, onConflict: 'update' | 'nothing'): Promise<boolean> {
  const row: Record<string, unknown> = { ...values, org_id: m.orgId, client_id: clientId, position, created_by: m.userId };
  const cols = Object.keys(row);
  const touched = part.table !== 'glossary_pictures'; // the one table here with no updated_at: a picture is never edited
  const set = [...cols.filter((c) => !['org_id', 'client_id', 'created_by'].includes(c)).map((c) => `"${c}" = excluded."${c}"`), ...(touched ? ['updated_at = now()'] : [])].join(', ');
  const placeholders = cols.map((c, i) => (c === 'tags' ? `$${i + 1}::text[]` : `$${i + 1}`)).join(', ');
  const got = await tx.unsafe<{ id: string }[]>(
    `insert into ${part.table} (${cols.map((c) => `"${c}"`).join(', ')}) values (${placeholders})
     on conflict (org_id, client_id) do ${onConflict === 'update' ? `update set ${set}` : 'nothing'} returning id`,
    cols.map((c) => row[c]) as never[]);
  return got.length === 1;
}

const fileColumns = (part: Part): string[] => part.fields.filter((f) => f.spec.kind === 'file').map((f) => f.column);

/** Delete rows by a where clause, with every row and file hanging off them. */
async function removeWhere(tx: OrgTx, storage: Storage, collection: string, part: Part, where: string, params: unknown[]): Promise<void> {
  const rows = await tx.unsafe<Record<string, unknown>[]>(`select * from ${part.table} where ${where}`, params as never[]);
  if (rows.length === 0) return;
  const ids = rows.map((r) => r['id'] as string);
  // Children in the same collection that name these rows as their parent (a folder's videos, a folder's articles).
  for (const child of Object.values(COLLECTIONS[collection] ?? {})) {
    for (const f of parentFields(child)) {
      if (f.spec.kind === 'parent' && f.spec.table === part.table) await removeWhere(tx, storage, collection, child, `${f.column} = any($1::uuid[])`, [ids]);
    }
  }
  // An own term's notes and pictures are keyed `o:<its client id>` (no foreign key: a starter term has no row).
  if (part.table === 'glossary_terms') {
    const keys = rows.map((r) => `o:${r['client_id'] as string}`);
    const g = COLLECTIONS['glossary'] ?? {};
    for (const name of ['notes', 'pictures']) {
      const p = g[name];
      if (p !== undefined) await removeWhere(tx, storage, collection, p, 'term_key = any($1::text[])', [keys]);
    }
  }
  const files = rows.flatMap((r) => fileColumns(part).map((c) => r[c]).filter((v): v is string => typeof v === 'string'));
  await tx.unsafe(`delete from ${part.table} where id = any($1::uuid[])`, [ids]);
  await dropFiles(tx, storage, files);
}

async function saveCollection(tx: OrgTx, m: Membership, storage: Storage, name: string, body: unknown): Promise<void> {
  const parts = COLLECTIONS[name] ?? {};
  const b = (body ?? {}) as Record<string, unknown>;
  const unknown = Object.keys(b).filter((k) => parts[k] === undefined);
  if (unknown.length > 0) throw new Refused(`${name} has no part called ${unknown.join(', ')}`);
  const plans: { part: Part; items: KeptItem[]; removed: string[] }[] = [];
  for (const [partName, part] of Object.entries(parts)) {
    const given = b[partName] as { items?: unknown; removed?: unknown } | undefined;
    if (given === undefined) continue;
    if (!Array.isArray(given.items)) throw new Refused(`${partName}.items must be a list`);
    if (given.items.length > MAX_ITEMS) throw new Refused(`send at most ${MAX_ITEMS} ${partName} at a time`);
    const ids = new Set<string>();
    for (const item of given.items as KeptItem[]) {
      if (item === null || typeof item !== 'object' || typeof item.id !== 'string' || item.id.trim() === '' || item.id.length > 200) {
        throw new Refused(`every one of ${partName} needs the id it was made with`);
      }
      if (ids.has(item.id)) throw new Refused(`${partName} item ${item.id} appears twice`);
      ids.add(item.id);
    }
    const removed = Array.isArray(given.removed) ? given.removed.filter((x): x is string => typeof x === 'string' && !ids.has(x)) : [];
    plans.push({ part, items: given.items as KeptItem[], removed });
  }
  // Removals first, children before parents, so a removed folder's videos go before the folder.
  for (const plan of [...plans].reverse()) {
    if (plan.removed.length > 0) await removeWhere(tx, storage, name, plan.part, 'client_id = any($1::text[])', [plan.removed]);
  }
  for (const plan of plans) {
    for (const [i, item] of plan.items.entries()) {
      const position = typeof item['position'] === 'number' && Number.isInteger(item['position']) && item['position'] >= 0 ? item['position'] : i;
      await upsert(tx, m, plan.part, item.id, await prepare(tx, plan.part, item), position, 'update');
    }
  }
}

/* ── importers (2d): one per part, parents first on the page that moves them ── */

const IMPORTS: Record<string, [string, string]> = {
  'kb-folders': ['knowledge-base', 'folders'], 'kb-articles': ['knowledge-base', 'articles'],
  'glossary-terms': ['glossary', 'own'], 'glossary-notes': ['glossary', 'notes'], 'glossary-pictures': ['glossary', 'pictures'],
  'video-folders': ['videos', 'folders'], 'saved-videos': ['videos', 'videos'],
  references: ['references', 'items'], inspiration: ['inspiration', 'items'],
};

let importersRegistered = false;
function registerKnowledgeImporters(): void {
  if (importersRegistered) return;
  importersRegistered = true;
  for (const [importName, [collection, partName]] of Object.entries(IMPORTS)) {
    const part = COLLECTIONS[collection]?.[partName];
    if (part === undefined) throw new Error(`no part ${collection}.${partName}`);
    registerImporter(importName, {
      scope: 'org',
      async run(ctx, items) {
        const result: ImportResult = { imported: 0, alreadyThere: 0, refused: [] };
        const [{ n: start } = { n: 0 }] = await ctx.tx.unsafe<{ n: number }[]>(`select count(*)::int as n from ${part.table}`);
        for (const [i, item] of items.entries()) {
          try {
            const values = await prepare(ctx.tx, part, item);
            const fresh = await ctx.tx.savepoint(async (sp) => upsert(sp as unknown as OrgTx, ctx.membership, part, item.id, values, start + i, 'nothing'));
            if (fresh) result.imported += 1; else result.alreadyThere += 1;
          } catch (error) {
            const e = error as { constraint_name?: string; message?: string };
            result.refused.push({
              clientId: item.id,
              reason: error instanceof Refused ? error.message : e.constraint_name !== undefined ? `refused by ${e.constraint_name}` : (e.message ?? 'it could not be stored'),
            });
          }
        }
        return result;
      },
    });
  }
}

/* ── routes ────────────────────────────────────────────────────────────── */

export function registerKnowledge(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  registerKnowledgeImporters();

  app.get('/v1/knowledge/:collection', orgRoute(async ({ tx, request, reply }) => {
    const { collection } = request.params as { collection: string };
    if (COLLECTIONS[collection] === undefined) return reply.code(404).send({ error: `no knowledge called ${collection}` });
    return readCollection(tx, collection);
  }));

  app.put('/v1/knowledge/:collection', orgRoute(async ({ tx, membership, request, reply }) => {
    const { collection } = request.params as { collection: string };
    if (COLLECTIONS[collection] === undefined) return reply.code(404).send({ error: `no knowledge called ${collection}` });
    try {
      // In a savepoint: a refused write rolls back only itself, so the answer is a 400, not a failed commit.
      await tx.savepoint(async (sp) => saveCollection(sp as unknown as OrgTx, membership, storage, collection, request.body));
    } catch (error) {
      if (error instanceof Refused) return reply.code(400).send({ error: error.message });
      const e = error as { code?: string; constraint_name?: string };
      if (e.code === '23505' && e.constraint_name === 'glossary_notes_term_once') return reply.code(409).send({ error: 'that term already has a note; edit it instead' });
      if (e.code === '23514' && e.constraint_name !== undefined) return reply.code(400).send({ error: `refused by ${e.constraint_name}` });
      throw error;
    }
    return readCollection(tx, collection);
  }));

  app.get('/v1/me/preferences/:key', orgRoute(async ({ tx, membership, request, reply }) => {
    const { key } = request.params as { key: string };
    if (!PREF_KEY.test(key) || key.length > 80) return reply.code(400).send({ error: 'a preference key is lower-case words joined by dots' });
    const [row] = await tx<{ value: unknown }[]>`select value from user_preferences where user_id = ${membership.userId}::uuid and key = ${key}`;
    return { value: row?.value ?? null };
  }));

  app.put('/v1/me/preferences/:key', orgRoute(async ({ tx, membership, request, reply }) => {
    const { key } = request.params as { key: string };
    if (!PREF_KEY.test(key) || key.length > 80) return reply.code(400).send({ error: 'a preference key is lower-case words joined by dots' });
    const value = (request.body as { value?: unknown } | null)?.value;
    if (value === undefined) return reply.code(400).send({ error: 'value is required' });
    const text = JSON.stringify(value);
    if (text.length > 10000) return reply.code(400).send({ error: 'a preference holds at most 10,000 characters' });
    await tx`insert into user_preferences (org_id, user_id, key, value, created_by)
             values (${membership.orgId}, ${membership.userId}::uuid, ${key}, ${text}::text::jsonb, ${membership.userId})
             on conflict (org_id, user_id, key) do update set value = excluded.value, updated_at = now()`;
    return { value };
  }));
}
