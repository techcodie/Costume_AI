/**
 * THE IMPORT BRIDGE — Update 5, Prompt 2d.
 *
 * Update 4 kept 26 collections in each browser. Each later prompt that gives a
 * collection its tables registers an importer here, beside those tables, and a
 * browser still holding kept items offers to move them once.
 *
 *   POST /v1/imports/:collection[?projectId=]   { items: [...] }
 *   → { imported, alreadyThere, refused: [{ clientId, reason }] }
 *
 * IDEMPOTENT. Every target table carries `client_id` with UNIQUE (org_id,
 * client_id); a kept item's own id becomes its client_id, so sending the same
 * items twice inserts nothing the second time and says so.
 *
 * COUNT, DON'T DROP (CLAUDE.md). An item that cannot be stored is refused with
 * its reason — a field that will not parse, a CHECK it fails — and the answer
 * names it. One bad item never stops the others: each insert runs in its own
 * savepoint.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from './app.js';
import type { Membership, OrgTx } from './org-context.js';

export interface ImportResult {
  imported: number;
  alreadyThere: number;
  refused: { clientId: string; reason: string }[];
}

export interface ImportContext { tx: OrgTx; membership: Membership; projectId: string | null }

export interface Importer {
  /** `project` collections need ?projectId=, read through RLS; `org` collections refuse one. */
  scope: 'project' | 'org';
  run(ctx: ImportContext, items: KeptItem[]): Promise<ImportResult>;
}

/** A kept item: whatever shape its collection had, plus its own string id. */
export type KeptItem = Record<string, unknown> & { id: string };

const IMPORTERS = new Map<string, Importer>();
const NAME = /^[a-z][a-z0-9-]{0,63}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_ITEMS = 500;

export function registerImporter(collection: string, importer: Importer): void {
  if (!NAME.test(collection)) throw new Error(`importer name ${collection} is not a lower-case slug`);
  if (IMPORTERS.has(collection)) throw new Error(`an importer for ${collection} is already registered`);
  IMPORTERS.set(collection, importer);
}

/** Tests only: names registered so far. */
export function registeredImporters(): string[] {
  return [...IMPORTERS.keys()].sort();
}

/**
 * Insert kept items as rows of one table. `toRow` maps an item to its column
 * values, or to a refusal with a reason. Table and column names are constants
 * from the importer, never from the request; every value is a parameter.
 */
export async function importRows(
  ctx: ImportContext,
  table: string,
  items: KeptItem[],
  toRow: (item: KeptItem) => Record<string, unknown> | { refuse: string },
): Promise<ImportResult> {
  const result: ImportResult = { imported: 0, alreadyThere: 0, refused: [] };
  for (const item of items) {
    const mapped = toRow(item);
    if ('refuse' in mapped && typeof mapped['refuse'] === 'string') {
      result.refused.push({ clientId: item.id, reason: mapped['refuse'] });
      continue;
    }
    const row: Record<string, unknown> = {
      ...mapped, org_id: ctx.membership.orgId, client_id: item.id, created_by: ctx.membership.userId,
    };
    try {
      const inserted = await ctx.tx.savepoint(async (sp) =>
        sp`insert into ${sp(table)} ${sp(row as Record<string, string>)}
           on conflict (org_id, client_id) do nothing returning id`);
      if (inserted.length === 1) result.imported += 1; else result.alreadyThere += 1;
    } catch (error) {
      const e = error as { code?: string; constraint_name?: string; message?: string };
      const reason = e.code === '23514' && e.constraint_name !== undefined
        ? `refused by ${e.constraint_name}`
        : e.code === '23503' ? 'it names a record that is not in this organisation'
          : (e.message ?? 'it could not be stored');
      result.refused.push({ clientId: item.id, reason });
    }
  }
  return result;
}

export function registerImports(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.post('/v1/imports/:collection', orgRoute(async ({ tx, membership, request, reply }) => {
    const { collection } = request.params as { collection: string };
    const importer = IMPORTERS.get(collection);
    if (importer === undefined) return reply.code(404).send({ error: `nothing can be imported into ${collection}` });
    const projectId = (request.query as { projectId?: string }).projectId ?? null;
    if (importer.scope === 'project') {
      if (projectId === null || !UUID.test(projectId)) return reply.code(400).send({ error: 'projectId query parameter is required for this collection' });
      const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
      if (p === undefined) return reply.code(404).send({ error: 'production not found' });
    }
    const body = request.body as { items?: unknown } | null;
    const items = body?.items;
    if (!Array.isArray(items)) return reply.code(400).send({ error: 'items must be a list' });
    if (items.length > MAX_ITEMS) return reply.code(400).send({ error: `send at most ${MAX_ITEMS} items at a time; this was ${items.length}` });
    const kept: KeptItem[] = [];
    const refused: ImportResult['refused'] = [];
    for (const [i, item] of items.entries()) {
      const id = (item as { id?: unknown } | null)?.id;
      if (item === null || typeof item !== 'object' || Array.isArray(item) || typeof id !== 'string' || id.trim() === '' || id.length > 200) {
        refused.push({ clientId: typeof id === 'string' ? id : `#${i + 1}`, reason: 'the item has no id it was kept under' });
        continue;
      }
      kept.push(item as KeptItem);
    }
    const ran = await importer.run({ tx, membership, projectId: importer.scope === 'project' ? projectId : null }, kept);
    return { imported: ran.imported, alreadyThere: ran.alreadyThere, refused: [...refused, ...ran.refused] };
  }));
}
