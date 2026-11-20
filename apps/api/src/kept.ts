/**
 * KEPT COLLECTIONS ON THE SERVER — the engine behind Update 5's moves off the
 * browser (Prompt 4's knowledge, Prompt 5's operations and people).
 *
 * A collection is what one screen kept as one browser document, held as the
 * parts it is made of (a knowledge base is folders and articles). Each part is
 * a table; each kept item is a row whose `client_id` is the id the browser
 * minted.
 *
 *   read   { <part>: Kept[] }
 *   save   { <part>: { items, removed } }   — an upsert by client id of the
 *          items sent, and a delete of the ids this person removed. Never
 *          "the list is now this": a teammate's row added meanwhile survives.
 *          An item may carry its `position` in the whole list, so a page can
 *          send only the rows it changed.
 *
 * A collection may belong to an OWNER — a merchandise design, a production
 * house, a person in the talent directory (`row`), or the signed-in person
 * (`user`). Every read, save and removal is then confined to that owner, and
 * a client id that belongs to another owner cannot be taken over.
 *
 * Removing a row removes what hangs off it in the same transaction (rows in
 * the same collection that name it as their parent, unless the field says to
 * keep them) and every file those rows owned (A.7).
 */
import { registerImporter, type ImportResult, type KeptItem } from './imports.js';
import type { Membership, OrgTx } from './org-context.js';
import { MAX_ITEMS, Refused, UUID, dropFiles, toColumn, toKept, type Field } from './records.js';
import type { Storage } from './storage.js';

export interface Part {
  table: string;
  fields: Field[];
  /** Read-only kept fields filled from a column. */
  stamps?: Record<string, string>;
  /** Read-only kept fields filled from a file field's org_files row. */
  fileMeta?: { column: string; typeKey?: string; sizeKey?: string }[];
  /** The table has no updated_at (its rows are never edited). */
  noUpdatedAt?: boolean;
  /** The unique index a save upserts against; (org_id, client_id) unless the part says otherwise. */
  conflict?: string[];
}

export type Scope =
  | { kind: 'row'; table: string; noun: string; column: string; itemKey: string }
  | { kind: 'user'; column: string };

export interface Collection {
  /** Saving order: a parent before the rows that name it. */
  parts: Record<string, Part>;
  scope?: Scope;
  /** More rows to remove with removed rows of a part (an own term's notes, keyed by its client id). */
  removeAlso?: (partName: string, rows: Record<string, unknown>[]) => { part: string; where: string; params: unknown[] }[];
}

export interface Owner { column: string; value: string }

const parentFields = (part: Part): Field[] => part.fields.filter((f) => f.spec.kind === 'parent');
const fileColumns = (part: Part): string[] => part.fields.filter((f) => f.spec.kind === 'file').map((f) => f.column);

/** Who owns this request's rows: null for an org-wide collection; undefined when the owner is not readable here (404). */
export async function ownerOf(tx: OrgTx, m: Membership, c: Collection, ownerId: string | undefined): Promise<Owner | null | undefined> {
  if (c.scope === undefined) return ownerId === undefined ? null : undefined;
  if (c.scope.kind === 'user') return ownerId === undefined ? { column: c.scope.column, value: m.userId } : undefined;
  if (ownerId === undefined || !UUID.test(ownerId)) return undefined;
  const [row] = await tx.unsafe<{ id: string }[]>(`select id from ${c.scope.table} where id = $1::uuid`, [ownerId]);
  return row === undefined ? undefined : { column: c.scope.column, value: ownerId };
}

async function readPart(tx: OrgTx, part: Part, owner: Owner | null): Promise<Record<string, unknown>[]> {
  const rows = owner === null
    ? await tx.unsafe<Record<string, unknown>[]>(`select * from ${part.table} order by position, created_at, id`)
    : await tx.unsafe<Record<string, unknown>[]>(`select * from ${part.table} where ${owner.column} = $1 order by position, created_at, id`, [owner.value]);
  const parents = new Map<string, Map<string, string>>();
  for (const f of parentFields(part)) {
    if (f.spec.kind !== 'parent') continue;
    const ids = await tx.unsafe<{ id: string; client_id: string }[]>(`select id, client_id from ${f.spec.table}`);
    parents.set(f.column, new Map(ids.map((r) => [r.id, r.client_id])));
  }
  const meta = new Map<string, { content_type: string; byte_size: number }>();
  const metaIds = (part.fileMeta ?? []).flatMap((fm) => rows.map((r) => r[fm.column]).filter((v): v is string => typeof v === 'string'));
  if (metaIds.length > 0) {
    const files = await tx<{ id: string; content_type: string; byte_size: number }[]>`select id, content_type, byte_size from org_files where id = any(${metaIds}::uuid[])`;
    for (const f of files) meta.set(f.id, f);
  }
  return rows.map((r) => {
    const out: Record<string, unknown> = { id: r['client_id'] };
    for (const f of part.fields) {
      out[f.key] = f.spec.kind === 'parent' ? (parents.get(f.column)?.get(r[f.column] as string) ?? '') : toKept(f, r[f.column]);
    }
    for (const [key, column] of Object.entries(part.stamps ?? {})) out[key] = new Date(r[column] as string).toISOString();
    for (const fm of part.fileMeta ?? []) {
      const file = meta.get(r[fm.column] as string);
      if (fm.typeKey !== undefined) out[fm.typeKey] = file?.content_type ?? '';
      if (fm.sizeKey !== undefined) out[fm.sizeKey] = file === undefined ? 0 : Number(file.byte_size);
    }
    out['createdBy'] = r['created_by'];
    return out;
  });
}

export async function readCollection(tx: OrgTx, c: Collection, owner: Owner | null): Promise<Record<string, Record<string, unknown>[]>> {
  const out: Record<string, Record<string, unknown>[]> = {};
  for (const [name, part] of Object.entries(c.parts)) out[name] = await readPart(tx, part, owner);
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

const CASTS: Partial<Record<string, string>> = { textlist: '::text[]', sizes: '::text::jsonb' };

/** Upsert by the part's unique index. `nothing` for an import, where a row already there is left as it is. Null when the id is another owner's. */
async function upsert(
  tx: OrgTx, m: Membership, part: Part, owner: Owner | null, clientId: string,
  values: Record<string, unknown>, position: number, onConflict: 'update' | 'nothing',
): Promise<'written' | 'there' | 'taken'> {
  const row: Record<string, unknown> = { ...values, org_id: m.orgId, client_id: clientId, position, created_by: m.userId };
  if (owner !== null) row[owner.column] = owner.value;
  const cols = Object.keys(row);
  const kinds = new Map(part.fields.map((f) => [f.column, f.spec.kind]));
  const conflict = part.conflict ?? ['org_id', 'client_id'];
  const fixed = new Set([...conflict, 'org_id', 'client_id', 'created_by', ...(owner === null ? [] : [owner.column])]);
  const set = [...cols.filter((c) => !fixed.has(c)).map((c) => `"${c}" = excluded."${c}"`), ...(part.noUpdatedAt === true ? [] : ['updated_at = now()'])];
  // A row of another owner under the same client id is not this request's to change.
  const guard = owner !== null && !conflict.includes(owner.column) ? ` where ${part.table}.${owner.column} = excluded.${owner.column}` : '';
  const action = onConflict === 'nothing' || set.length === 0 ? 'nothing' : `update set ${set.join(', ')}${guard}`;
  const params = cols.map((c) => {
    const v = row[c];
    return kinds.get(c) === 'sizes' ? JSON.stringify(v) : v;
  });
  const got = await tx.unsafe<{ id: string }[]>(
    `insert into ${part.table} (${cols.map((c) => `"${c}"`).join(', ')})
     values (${cols.map((c, i) => `$${i + 1}${CASTS[kinds.get(c) ?? ''] ?? ''}`).join(', ')})
     on conflict (${conflict.map((c) => `"${c}"`).join(', ')}) do ${action} returning id`, params as never[]);
  if (got.length === 1) return 'written';
  if (onConflict === 'nothing' || set.length === 0) {
    if (owner === null) return 'there';
    const [mine] = await tx.unsafe<{ id: string }[]>(`select id from ${part.table} where client_id = $1 and ${owner.column} = $2`, [clientId, owner.value]);
    return mine === undefined ? 'taken' : 'there';
  }
  return 'taken';
}

async function removeWhere(tx: OrgTx, storage: Storage, c: Collection, partName: string, where: string, params: unknown[]): Promise<void> {
  const part = c.parts[partName];
  if (part === undefined) return;
  const rows = await tx.unsafe<Record<string, unknown>[]>(`select * from ${part.table} where ${where}`, params as never[]);
  if (rows.length === 0) return;
  const ids = rows.map((r) => r['id'] as string);
  for (const [childName, child] of Object.entries(c.parts)) {
    for (const f of parentFields(child)) {
      if (f.spec.kind === 'parent' && f.spec.table === part.table && f.spec.keep !== true) {
        await removeWhere(tx, storage, c, childName, `${f.column} = any($1::uuid[])`, [ids]);
      }
    }
  }
  for (const more of c.removeAlso?.(partName, rows) ?? []) await removeWhere(tx, storage, c, more.part, more.where, more.params);
  const files = rows.flatMap((r) => fileColumns(part).map((col) => r[col]).filter((v): v is string => typeof v === 'string'));
  await tx.unsafe(`delete from ${part.table} where id = any($1::uuid[])`, [ids]);
  await dropFiles(tx, storage, files);
}

export async function saveCollection(tx: OrgTx, m: Membership, storage: Storage, name: string, c: Collection, owner: Owner | null, body: unknown): Promise<void> {
  const b = (body ?? {}) as Record<string, unknown>;
  const unknown = Object.keys(b).filter((k) => c.parts[k] === undefined);
  if (unknown.length > 0) throw new Refused(`${name} has no part called ${unknown.join(', ')}`);
  const plans: { name: string; part: Part; items: KeptItem[]; removed: string[] }[] = [];
  for (const [partName, part] of Object.entries(c.parts)) {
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
    plans.push({ name: partName, part, items: given.items as KeptItem[], removed });
  }
  // Removals first, children before parents, so a removed folder's videos go before the folder.
  for (const plan of [...plans].reverse()) {
    if (plan.removed.length === 0) continue;
    if (owner === null) await removeWhere(tx, storage, c, plan.name, 'client_id = any($1::text[])', [plan.removed]);
    else await removeWhere(tx, storage, c, plan.name, `client_id = any($1::text[]) and ${owner.column} = $2`, [plan.removed, owner.value]);
  }
  for (const plan of plans) {
    for (const [i, item] of plan.items.entries()) {
      const at = item['position'];
      const position = typeof at === 'number' && Number.isInteger(at) && at >= 0 ? at : i;
      const done = await upsert(tx, m, plan.part, owner, item.id, await prepare(tx, plan.part, item), position, 'update');
      if (done === 'taken') throw new Refused(`${item.id} belongs to another ${c.scope?.kind === 'row' ? c.scope.noun : 'record'}`);
    }
  }
}

/** One importer per part (2d). A row-owned part reads its owner from the kept item; a person's own, from who is importing. */
export function registerPartImporters(c: Collection, names: Record<string, string>): void {
  for (const [importName, partName] of Object.entries(names)) {
    const part = c.parts[partName];
    if (part === undefined) throw new Error(`no part ${partName}`);
    registerImporter(importName, {
      scope: 'org',
      async run(ctx, items) {
        const result: ImportResult = { imported: 0, alreadyThere: 0, refused: [] };
        for (const [i, item] of items.entries()) {
          try {
            const scope = c.scope;
            const ownerId = scope?.kind === 'row' ? item[scope.itemKey] : undefined;
            const owner = await ownerOf(ctx.tx, ctx.membership, c, typeof ownerId === 'string' ? ownerId : undefined);
            if (owner === undefined) throw new Refused(scope?.kind === 'row' ? `${scope.itemKey} names a ${scope.noun} that is not in this studio` : 'it cannot be imported here');
            const values = await prepare(ctx.tx, part, item);
            const done = await ctx.tx.savepoint(async (sp) => upsert(sp as unknown as OrgTx, ctx.membership, part, owner, item.id, values, i, 'nothing'));
            if (done === 'written') result.imported += 1;
            else if (done === 'there') result.alreadyThere += 1;
            else result.refused.push({ clientId: item.id, reason: 'that id belongs to another record' });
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
