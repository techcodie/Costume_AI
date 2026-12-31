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
  /** An email address, shape-checked as loosely as the tables do (0072's vendors_email_shape). */
  | { key: string; column: string; kind: 'email'; max: number; required?: boolean }
  | { key: string; column: string; kind: 'date'; required?: boolean }
  /** A colour as #rrggbb, stored lower-case. */
  | { key: string; column: string; kind: 'hex'; required?: boolean }
  /** A NOT NULL boolean column; true or false only — never null. */
  | { key: string; column: string; kind: 'bool'; required?: boolean }
  /** A NOT NULL text[] column: each item trimmed, non-blank, deduplicated. Null or absent on create is the empty list. */
  | { key: string; column: string; kind: 'list'; item: 'text' | 'https'; itemMax: number; maxItems: number; required?: boolean }
  /** A uuid foreign key. Its row is read through RLS before the write, so another org's id is a 404. */
  | { key: string; column: string; kind: 'ref'; table: string; noun: string; required?: boolean };

export type FieldValue = string | number | boolean | string[] | null;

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
    if (f.kind === 'bool') {
      if (typeof raw !== 'boolean') return { error: `${f.key} must be true or false` };
      values.set(f.column, raw);
      continue;
    }
    if (f.kind === 'list') {
      if (raw === null) { values.set(f.column, []); continue; }
      if (!Array.isArray(raw)) return { error: `${f.key} must be a list` };
      const items: string[] = [];
      for (const v of raw) {
        if (typeof v !== 'string' || v.trim() === '') return { error: `every item in ${f.key} must be non-empty text` };
        const t = v.trim();
        if (t.length > f.itemMax) return { error: `each item in ${f.key} must be ${f.itemMax} characters or fewer` };
        if (f.item === 'https' && !/^https:\/\/\S+$/.test(t)) return { error: `every item in ${f.key} must be an https:// link` };
        if (!items.some((x) => x.toLowerCase() === t.toLowerCase())) items.push(t);
      }
      if (items.length > f.maxItems) return { error: `${f.key} can hold up to ${f.maxItems} items` };
      values.set(f.column, items);
      continue;
    }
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
      case 'email': {
        if (typeof raw !== 'string') return { error: `${f.key} must be an email address` };
        const t = raw.trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t) || t.length > f.max) return { error: `${f.key} must be an email address` };
        values.set(f.column, t);
        break;
      }
      case 'ref': {
        if (typeof raw !== 'string' || !UUID.test(raw)) return { error: `${f.key} must be a uuid` };
        values.set(f.column, raw);
        break;
      }
      case 'hex': {
        if (typeof raw !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(raw.trim())) return { error: `${f.key} must be a colour, #rrggbb` };
        values.set(f.column, raw.trim().toLowerCase());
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
  /** Collection routes: GET and POST. With an owner, `:id` is the owner's id. */
  listPath: string;
  /** Item routes: PATCH and DELETE. Registered only when given. */
  itemPath?: string;
  /** The row the list belongs to (a vendor, a request). Absent: the list is the org's own. */
  owner?: { table: string; column: string; noun: string };
  fields: readonly Field[];
  /** A constant column value for every row this spec writes and lists (library_items' `library`). */
  fixed?: { column: string; value: string };
  /** An ORDER BY over the table's own columns, alias `t`. A constant. */
  order: string;
  image?: boolean;
  hasUpdatedAt?: boolean;
  /** A unique violation means this, in words. */
  duplicate?: string;
  /**
   * Rows are visible only to the member who wrote them (research notes). RLS
   * scopes the org; this scopes the author, on every read and write, so another
   * member's note is a 404 exactly like a note that does not exist. Given a
   * column and a value, only the rows holding that value are private (My
   * Contacts' own; the table's policy says the same, 0260).
   */
  privateToAuthor?: boolean | { column: string; value: string };
  /** Register only the item routes (PATCH, DELETE) — for one item path shared by several lists. */
  itemsOnly?: boolean;
  /**
   * A rule across fields that the per-field reader cannot express, checked on
   * create before anything is written. Returns the sentence a 400 carries, or null.
   */
  check?: (values: ReadonlyMap<string, FieldValue>, hasImage: boolean) => string | null;
  /**
   * A CHECK the database enforces across fields (or across a stored row and an
   * update), and the sentence a 400 carries when it refuses. Keyed by the
   * constraint's name, so a refusal by a DIFFERENT constraint is still a 500
   * that somebody looks at, never a misleading sentence.
   */
  refusals?: Readonly<Record<string, string>>;
}

interface Row extends Record<string, unknown> {
  id: string;
  created_at: Date | string;
  created_by_name: string | null;
  created_by_email: string;
  storage_key?: string | null;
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
    // A bigint column (money in minor units) arrives as a string; a whole number goes out as a number.
    if (f.kind === 'int' && typeof v === 'string') { out[f.key] = Number(v); continue; }
    out[f.key] = f.kind === 'date' ? iso(v)?.slice(0, 10) ?? null : (v ?? (f.kind === 'list' ? [] : null));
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
  const cols = ['t.id', 't.created_at', 't.created_by', ...spec.fields.map((f) => `t."${f.column}"`)];
  if (spec.image === true) cols.push('t.storage_key', 't.media_type');
  return `select ${cols.join(', ')}, u.display_name as created_by_name, u.email as created_by_email
          from "${spec.table}" t left join users u on u.id = t.created_by`;
}

/** The placeholder for a value: a list goes in as text[]. */
function placeholder(spec: LibrarySpec, column: string, n: number): string {
  return spec.fields.some((f) => f.column === column && f.kind === 'list') ? `$${n}::text[]` : `$${n}`;
}

export async function listItems(
  tx: OrgTx, spec: LibrarySpec, ownerId: string | null, userId: string,
): Promise<Row[]> {
  const params: unknown[] = [];
  const where: string[] = [];
  if (spec.owner !== undefined && ownerId !== null) { params.push(ownerId); where.push(`t."${spec.owner.column}" = $${params.length}::uuid`); }
  if (spec.fixed !== undefined) { params.push(spec.fixed.value); where.push(`t."${spec.fixed.column}" = $${params.length}`); }
  if (spec.privateToAuthor === true) { params.push(userId); where.push(`t.created_by = $${params.length}::uuid`); }
  else if (typeof spec.privateToAuthor === 'object') {
    params.push(spec.privateToAuthor.value, userId);
    where.push(`(t."${spec.privateToAuthor.column}" <> $${params.length - 1} or t.created_by = $${params.length}::uuid)`);
  }
  return tx.unsafe<Row[]>(
    `${selectSql(spec)} ${where.length === 0 ? '' : `where ${where.join(' and ')}`} order by ${spec.order}`,
    params as never[]);
}

async function readItem(tx: OrgTx, spec: LibrarySpec, id: string, userId: string): Promise<Row | undefined> {
  const rows = await tx.unsafe<Row[]>(`${selectSql(spec)} where t.id = $1::uuid`, [id]);
  const row = rows[0];
  if (row === undefined) return undefined;
  if (spec.fixed !== undefined && row[spec.fixed.column] !== undefined && row[spec.fixed.column] !== spec.fixed.value) return undefined;
  const own = spec.privateToAuthor;
  if ((own === true || (typeof own === 'object' && row[own.column] === own.value)) && row['created_by'] !== userId) return undefined;
  return row;
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === '23505';
}

/** The spec's sentence for a CHECK it names, or null. */
function refusalOf(spec: LibrarySpec, error: unknown): string | null {
  const e = error as { code?: string; constraint_name?: string } | null;
  if (e?.code !== '23514' || e.constraint_name === undefined) return null;
  return spec.refusals?.[e.constraint_name] ?? null;
}

/** Every `ref` field's row must be visible through RLS; another org's id is a 404. */
async function refsExist(tx: OrgTx, spec: LibrarySpec, values: Map<string, FieldValue>): Promise<string | null> {
  for (const f of spec.fields) {
    if (f.kind !== 'ref') continue;
    const v = values.get(f.column);
    if (typeof v !== 'string') continue;
    const rows = await tx.unsafe<{ id: string }[]>(`select id from "${f.table}" where id = $1::uuid`, [v]);
    if (rows.length === 0) return `${f.noun} not found`;
  }
  return null;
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

  const ownerOf = async (tx: OrgTx, request: { params: unknown }): Promise<{ id: string | null } | { status: number; error: string }> => {
    if (spec.owner === undefined) return { id: null };
    const ownerId = (request.params as { id?: string }).id ?? '';
    if (!UUID.test(ownerId)) return { status: 400, error: `${spec.owner.noun} id must be a uuid` };
    const rows = await tx.unsafe<{ id: string }[]>(`select id from "${spec.owner.table}" where id = $1::uuid`, [ownerId]);
    if (rows.length === 0) return { status: 404, error: `${spec.owner.noun} not found` };
    return { id: ownerId };
  };

  if (spec.itemsOnly !== true) app.get(spec.listPath, orgRoute(async ({ tx, membership, request, reply }) => {
    const owner = await ownerOf(tx, request);
    if ('error' in owner) return reply.code(owner.status).send({ error: owner.error });
    const rows = await listItems(tx, spec, owner.id, membership.userId);
    return { items: rows.map((r) => toItem(spec, r, storage)), count: rows.length };
  }));

  if (spec.itemsOnly !== true) app.post(spec.listPath, orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = unknownFields(body, known);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const read = readFields(spec.fields, body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const refused = spec.check?.(read.values, body['sha256'] !== undefined) ?? null;
    if (refused !== null) return reply.code(400).send({ error: refused });
    const owner = await ownerOf(tx, request);
    if ('error' in owner) return reply.code(owner.status).send({ error: owner.error });
    const missing = await refsExist(tx, spec, read.values);
    if (missing !== null) return reply.code(404).send({ error: missing });

    const columns = ['org_id', 'created_by'];
    const values: unknown[] = [membership.orgId, membership.userId];
    if (spec.owner !== undefined) { columns.push(spec.owner.column); values.push(owner.id); }
    if (spec.fixed !== undefined) { columns.push(spec.fixed.column); values.push(spec.fixed.value); }
    for (const [column, value] of read.values) { columns.push(column); values.push(value); }
    if (spec.image === true && body['sha256'] !== undefined) {
      const attached = await attachImage(tx, storage, membership.orgId, projectIdOf(request.query), body);
      if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
      columns.push('storage_key', 'sha256', 'media_type', 'byte_size');
      values.push(attached.image.storageKey, attached.image.sha256, attached.image.mediaType, attached.image.byteSize);
    }
    const placeholders = columns.map((c, i) => placeholder(spec, c, i + 1)).join(', ');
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
      const refused = refusalOf(spec, error);
      if (refused !== null) return reply.code(400).send({ error: refused });
      throw error;
    }
    const row = await readItem(tx, spec, id, membership.userId);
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
    const before = await readItem(tx, spec, id, membership.userId);
    if (before === undefined) return reply.code(404).send({ error: `${spec.noun} not found` });
    const own = spec.privateToAuthor;
    if (typeof own === 'object' && read.values.get(own.column) === own.value && before['created_by'] !== membership.userId) {
      return reply.code(403).send({ error: `Only the person who added this ${spec.noun} can make it private.` });
    }
    const missing = await refsExist(tx, spec, read.values);
    if (missing !== null) return reply.code(404).send({ error: missing });

    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [column, value] of read.values) { values.push(value); sets.push(`"${column}" = ${placeholder(spec, column, values.length)}`); }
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
      const refused = refusalOf(spec, error);
      if (refused !== null) return reply.code(400).send({ error: refused });
      throw error;
    }
    const row = await readItem(tx, spec, id, membership.userId);
    if (row === undefined) throw new Error(`impossible: the ${spec.noun} was updated and is not readable`);
    return { item: toItem(spec, row, storage) };
  }));

  app.delete(spec.itemPath, orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: `${spec.noun} id must be a uuid` });
    if ((await readItem(tx, spec, id, membership.userId)) === undefined) return reply.code(404).send({ error: `${spec.noun} not found` });
    const rows = await tx.unsafe<{ id: string }[]>(`delete from "${spec.table}" where id = $1::uuid returning id`, [id]);
    if (rows.length === 0) return reply.code(404).send({ error: `${spec.noun} not found` });
    return reply.code(204).send(undefined);
  }));
}
