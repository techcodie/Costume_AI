/**
 * SIMPLE LIBRARIES — one validator and one set of routes for "a list of things
 * with a name, a few fields and maybe an image".
 *
 * The prototype parity build has more than a dozen of these (a tailor's
 * branches, tags, clients and catalogue; later a closet, brands, shop
 * bookmarks, saved articles, research notes, prints, styles...). Each still
 * gets its own table, its own migration and its own constraints. What they
 * share is written here once:
 *
 *   - VALIDATION by hand, the way `routes/vendors.ts` does it: every field from
 *     a declared spec, lengths and vocabularies checked, unknown fields refused
 *     by name, a 400 with a sentence a person can act on.
 *   - ATTRIBUTION: `created_by` is the authenticated user, never a field, and
 *     every row comes back with who added it and when.
 *   - THE IMAGE, when a library has one: the moodboard upload sequence. The
 *     browser uploads to `/v1/projects/:id/uploads`; the server derives the key
 *     from the org, the production and the sha256 and checks the object is
 *     there. A client never names a storage key (CLAUDE.md, storage tier).
 *   - RLS through `orgRoute`, and a 404 for another org's owner or item that
 *     reads exactly like one that does not exist.
 *
 * Column and table names come from the specs below, which are constants in
 * this codebase — never from a request — so building SQL from them is safe.
 * Every VALUE goes through a parameter.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from './app.js';
import type { OrgTx } from './org-context.js';
import { storageKeyFor, type Storage } from './storage.js';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

export type Field =
  | { key: string; column: string; kind: 'text'; max: number; required?: boolean }
  | { key: string; column: string; kind: 'int'; min: number; max: number; required?: boolean }
  | { key: string; column: string; kind: 'enum'; options: readonly string[]; required?: boolean }
  | { key: string; column: string; kind: 'https'; max: number; required?: boolean }
  | { key: string; column: string; kind: 'date'; required?: boolean };

export type FieldValue = string | number | null;

/**
 * Read the fields a spec declares from a request body.
 *
 * `create`: a required field must be present and non-empty; an absent optional
 * field is left to the column's default. `update`: only the fields present are
 * read, and a required field may not be cleared. A blank string is NULL — "not
 * recorded" has one spelling, which the tables enforce too.
 */
export function readFields(
  fields: readonly Field[],
  body: Record<string, unknown>,
  mode: 'create' | 'update',
): { values: Map<string, FieldValue> } | { error: string } {
  const values = new Map<string, FieldValue>();
  for (const f of fields) {
    const present = f.key in body && body[f.key] !== undefined;
    if (!present) {
      if (mode === 'create' && f.required === true) return { error: `${f.key} is required` };
      continue;
    }
    const raw = body[f.key];
    if (raw === null || (typeof raw === 'string' && raw.trim() === '')) {
      if (f.required === true) return { error: `${f.key} cannot be empty` };
      values.set(f.column, null);
      continue;
    }
    switch (f.kind) {
      case 'text': {
        if (typeof raw !== 'string') return { error: `${f.key} must be text` };
        const t = raw.trim();
        if (t.length > f.max) return { error: `${f.key} must be ${f.max} characters or fewer` };
        values.set(f.column, t);
        break;
      }
      case 'int': {
        if (typeof raw !== 'number' || !Number.isInteger(raw)) return { error: `${f.key} must be a whole number` };
        if (raw < f.min || raw > f.max) return { error: `${f.key} must be between ${f.min} and ${f.max}` };
        values.set(f.column, raw);
        break;
      }
      case 'enum': {
        if (typeof raw !== 'string' || !f.options.includes(raw)) {
          return { error: `${f.key} must be one of ${f.options.join(', ')}` };
        }
        values.set(f.column, raw);
        break;
      }
      case 'https': {
        if (typeof raw !== 'string') return { error: `${f.key} must be a link` };
        const t = raw.trim();
        if (!/^https:\/\/\S+$/.test(t)) return { error: `${f.key} must be an https:// link` };
        if (t.length > f.max) return { error: `${f.key} must be ${f.max} characters or fewer` };
        values.set(f.column, t);
        break;
      }
      case 'date': {
        if (typeof raw !== 'string' || !ISO_DATE.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) {
          return { error: `${f.key} must be a date, YYYY-MM-DD` };
        }
        values.set(f.column, raw);
        break;
      }
    }
  }
  return { values };
}

/** Refuse a field the spec does not declare, by name, so a stale client fails loudly. */
export function unknownFields(body: Record<string, unknown>, known: Iterable<string>): string[] {
  const allowed = new Set(known);
  return Object.keys(body).filter((k) => !allowed.has(k));
}

/** `?projectId=` as a uuid, or null. */
export function projectIdOf(query: unknown): string | null {
  const v = (query as { projectId?: unknown } | null)?.projectId;
  return typeof v === 'string' && UUID.test(v) ? v : null;
}

/**
 * The moodboard upload sequence's second half: derive the key, check the
 * object is there and not too big. The production is checked through RLS first.
 */
export async function attachImage(
  tx: OrgTx,
  storage: Storage,
  orgId: string,
  projectId: string | null,
  body: Record<string, unknown>,
): Promise<{ image: { storageKey: string; sha256: string; mediaType: string; byteSize: number } } | { error: string; status: number }> {
  if (projectId === null) {
    return { error: 'projectId query parameter is required to attach an image', status: 400 };
  }
  const sha = body['sha256'];
  if (typeof sha !== 'string' || !SHA256.test(sha.toLowerCase())) {
    return { error: 'sha256 must be a 64-character hex digest', status: 400 };
  }
  const mediaType = body['mediaType'];
  if (typeof mediaType !== 'string' || !(IMAGE_TYPES as readonly string[]).includes(mediaType)) {
    return { error: `mediaType must be one of ${IMAGE_TYPES.join(', ')}`, status: 400 };
  }
  const [project] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
  if (project === undefined) return { error: 'project not found', status: 404 };
  const storageKey = storageKeyFor(orgId, projectId, sha.toLowerCase());
  const head = await storage.head(storageKey);
  if (head === null) {
    return {
      error: 'the uploaded image is not readable — the upload may not have finished; try again',
      status: 409,
    };
  }
  if (head.size > MAX_IMAGE_BYTES) {
    return { error: `the image is ${head.size} bytes; up to ${MAX_IMAGE_BYTES} are accepted`, status: 400 };
  }
  return { image: { storageKey, sha256: sha.toLowerCase(), mediaType, byteSize: head.size } };
}

export interface LibrarySpec {
  table: string;
  /** Singular, for messages: "client", "branch". */
  noun: string;
  /** Collection routes: GET and POST. `:id` is the owner's id. */
  listPath: string;
  /** Item routes: PATCH and DELETE. Registered only when given. */
  itemPath?: string;
  owner: { table: string; column: string; noun: string };
  fields: readonly Field[];
  /** A constant column value for every row this spec writes and lists (library_items' `library`). */
  fixed?: { column: string; value: string };
  /** An ORDER BY over the table's own columns, alias `t`. A constant. */
  order: string;
  image?: boolean;
  hasUpdatedAt?: boolean;
  /** A unique violation means this, in words. */
  duplicate?: string;
}

interface Row extends Record<string, unknown> {
  id: string;
  created_at: Date | string;
  created_by_name: string | null;
  created_by_email: string;
  storage_key?: string | null;
}

function camel(column: string): string {
  return column.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
}

function iso(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return v instanceof Date ? v.toISOString() : String(v);
}

/** One row as JSON: the declared fields, who added it and when, and the image. */
export function toItem(spec: LibrarySpec, row: Row, storage: Storage | null): Record<string, unknown> {
  const out: Record<string, unknown> = { id: row.id };
  for (const f of spec.fields) {
    const v = row[f.column];
    out[f.key] = f.kind === 'date' ? iso(v)?.slice(0, 10) ?? null : (v ?? null);
  }
  out['createdAt'] = iso(row.created_at);
  out['createdBy'] = row.created_by_name ?? row.created_by_email;
  if (spec.image === true) {
    const key = row.storage_key ?? null;
    out['imageUrl'] = key === null || storage === null ? null : storage.presignDownload(key).url;
    out['mediaType'] = row['media_type'] ?? null;
  }
  return out;
}

function selectSql(spec: LibrarySpec): string {
  const cols = ['t.id', 't.created_at', ...spec.fields.map((f) => `t."${f.column}"`)];
  if (spec.image === true) cols.push('t.storage_key', 't.media_type');
  return `select ${cols.join(', ')}, u.display_name as created_by_name, u.email as created_by_email
          from "${spec.table}" t left join users u on u.id = t.created_by`;
}

export async function listItems(tx: OrgTx, spec: LibrarySpec, ownerId: string): Promise<Row[]> {
  const params: unknown[] = [ownerId];
  let where = `t."${spec.owner.column}" = $1::uuid`;
  if (spec.fixed !== undefined) {
    params.push(spec.fixed.value);
    where += ` and t."${spec.fixed.column}" = $2`;
  }
  return tx.unsafe<Row[]>(`${selectSql(spec)} where ${where} order by ${spec.order}`, params as never[]);
}

async function readItem(tx: OrgTx, spec: LibrarySpec, id: string): Promise<Row | undefined> {
  const rows = await tx.unsafe<Row[]>(`${selectSql(spec)} where t.id = $1::uuid`, [id]);
  return rows[0];
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === '23505';
}

/**
 * GET/POST on the collection, PATCH/DELETE on the item.
 *
 * The owner is read through RLS before anything is listed or written, so an
 * owner in another org is a 404 the same as one that does not exist.
 */
export function registerLibrary(
  app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, spec: LibrarySpec,
): void {
  const imageKeys = spec.image === true ? ['sha256', 'mediaType', 'image'] : [];
  const known = [...spec.fields.map((f) => f.key), ...imageKeys];

  const ownerExists = async (tx: OrgTx, ownerId: string): Promise<boolean> => {
    const rows = await tx.unsafe<{ id: string }[]>(
      `select id from "${spec.owner.table}" where id = $1::uuid`, [ownerId]);
    return rows.length > 0;
  };

  app.get(spec.listPath, orgRoute(async ({ tx, request, reply }) => {
    const ownerId = (request.params as { id: string }).id;
    if (!UUID.test(ownerId)) return reply.code(400).send({ error: `${spec.owner.noun} id must be a uuid` });
    if (!(await ownerExists(tx, ownerId))) return reply.code(404).send({ error: `${spec.owner.noun} not found` });
    const rows = await listItems(tx, spec, ownerId);
    return { items: rows.map((r) => toItem(spec, r, storage)), count: rows.length };
  }));

  app.post(spec.listPath, orgRoute(async ({ tx, membership, request, reply }) => {
    const ownerId = (request.params as { id: string }).id;
    if (!UUID.test(ownerId)) return reply.code(400).send({ error: `${spec.owner.noun} id must be a uuid` });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = unknownFields(body, known);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const read = readFields(spec.fields, body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (!(await ownerExists(tx, ownerId))) return reply.code(404).send({ error: `${spec.owner.noun} not found` });

    const columns = ['org_id', 'created_by', spec.owner.column];
    const values: unknown[] = [membership.orgId, membership.userId, ownerId];
    if (spec.fixed !== undefined) { columns.push(spec.fixed.column); values.push(spec.fixed.value); }
    for (const [column, value] of read.values) { columns.push(column); values.push(value); }
    if (spec.image === true && body['sha256'] !== undefined) {
      const attached = await attachImage(tx, storage, membership.orgId, projectIdOf(request.query), body);
      if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
      columns.push('storage_key', 'sha256', 'media_type', 'byte_size');
      values.push(attached.image.storageKey, attached.image.sha256, attached.image.mediaType, attached.image.byteSize);
    }
    const placeholders = values.map((_, i) => `$${i + 1}`).join(', ');
    let id: string;
    try {
      // A savepoint, so a unique violation leaves the transaction usable and
      // the caller gets a 409 rather than a failed COMMIT.
      const rows = await tx.savepoint((sp) => sp.unsafe<{ id: string }[]>(
        `insert into "${spec.table}" (${columns.map((c) => `"${c}"`).join(', ')}) values (${placeholders}) returning id`,
        values as never[]));
      const first = rows[0];
      if (first === undefined) throw new Error(`impossible: the ${spec.noun} insert returned no row`);
      id = first.id;
    } catch (error) {
      if (isUniqueViolation(error) && spec.duplicate !== undefined) {
        return reply.code(409).send({ error: spec.duplicate });
      }
      throw error;
    }
    const row = await readItem(tx, spec, id);
    if (row === undefined) throw new Error(`impossible: the ${spec.noun} was inserted and is not readable`);
    return reply.code(201).send({ item: toItem(spec, row, storage) });
  }));

  if (spec.itemPath === undefined) return;

  app.patch(spec.itemPath, orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: `${spec.noun} id must be a uuid` });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = unknownFields(body, known);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const read = readFields(spec.fields, body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if ((await readItem(tx, spec, id)) === undefined) return reply.code(404).send({ error: `${spec.noun} not found` });

    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [column, value] of read.values) { values.push(value); sets.push(`"${column}" = $${values.length}`); }
    if (spec.image === true && body['image'] === null) {
      sets.push('storage_key = null', 'sha256 = null', 'media_type = null', 'byte_size = null');
    } else if (spec.image === true && body['sha256'] !== undefined) {
      const attached = await attachImage(tx, storage, membership.orgId, projectIdOf(request.query), body);
      if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
      for (const [column, value] of [
        ['storage_key', attached.image.storageKey], ['sha256', attached.image.sha256],
        ['media_type', attached.image.mediaType], ['byte_size', attached.image.byteSize],
      ] as const) { values.push(value); sets.push(`"${column}" = $${values.length}`); }
    }
    if (sets.length === 0) return reply.code(400).send({ error: 'nothing to change' });
    if (spec.hasUpdatedAt === true) sets.push('updated_at = now()');
    values.push(id);
    try {
      await tx.savepoint((sp) => sp.unsafe(
        `update "${spec.table}" set ${sets.join(', ')} where id = $${values.length}::uuid`, values as never[]));
    } catch (error) {
      if (isUniqueViolation(error) && spec.duplicate !== undefined) {
        return reply.code(409).send({ error: spec.duplicate });
      }
      throw error;
    }
    const row = await readItem(tx, spec, id);
    if (row === undefined) throw new Error(`impossible: the ${spec.noun} was updated and is not readable`);
    return { item: toItem(spec, row, storage) };
  }));

  app.delete(spec.itemPath, orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: `${spec.noun} id must be a uuid` });
    const rows = await tx.unsafe<{ id: string }[]>(`delete from "${spec.table}" where id = $1::uuid returning id`, [id]);
    if (rows.length === 0) return reply.code(404).send({ error: `${spec.noun} not found` });
    return reply.code(204).send(undefined);
  }));
}
