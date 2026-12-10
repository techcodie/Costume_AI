/**
 * FILES THE TEAM OWNS — Update 5, Prompt 2a (`org_files`, 0118).
 *
 * The browser hashes the file, asks for an upload URL, PUTs the bytes straight
 * to storage, then confirms. The server never sees the bytes on the way in.
 *
 *   POST   /v1/files/presign   {kind, projectId?, sha256, byteSize, contentType, name}
 *   POST   /v1/files/confirm   {kind, projectId?, sha256, byteSize, contentType, name}
 *   GET    /v1/files/:id/url   a 60-second download URL
 *   DELETE /v1/files/:id
 *
 * ── THE KEY IS NEVER AN INPUT ──
 *
 * The pack had confirm take `{storageKey, …}`. A path the client can name is a
 * path the client can name badly (CLAUDE.md, the storage tier; see
 * test/storage-key-is-not-an-input.test.ts). Both routes derive the key from
 * the authenticated org, the production (read through RLS) and the sha256, and
 * a request that sends `storageKey` is refused by name.
 *
 * ── WHAT IS CHECKED ON CONFIRM ──
 *
 * The object must exist (409 "the upload has not finished — try again" when it
 * does not), its stored size must equal the claim and sit under the kind's cap,
 * and its MAGIC BYTES must name the type that was claimed. The stored type is
 * the sniffed one. A claim of `image/png` over a PDF is refused, not relabelled.
 *
 * ── KYC ──
 *
 * A `kyc` file's download URL is for owners and admins only, and every one
 * issued writes an `audit_events` row (`file.kyc.url`).
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { Membership, OrgTx } from '../org-context.js';
import { storageKeyFor, type Storage } from '../storage.js';
import { limitRefusal } from '../billing/state.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;
const MB = 1024 * 1024;

export const FILE_KINDS = ['picture', 'video', 'audio', 'document', 'kyc'] as const;
export type FileKind = (typeof FILE_KINDS)[number];

/** Each kind's size cap and the types its magic bytes may name. */
export const FILE_RULES: Record<FileKind, { maxBytes: number; types: readonly string[] }> = {
  picture: { maxBytes: 25 * MB, types: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] },
  video: { maxBytes: 500 * MB, types: ['video/mp4', 'video/webm', 'video/quicktime'] },
  audio: { maxBytes: 100 * MB, types: ['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg'] },
  // A Word document (.docx) since the research box's Attach (sir's 30 November file): a zip, never text.
  document: { maxBytes: 20 * MB, types: ['application/pdf', 'image/png', 'image/jpeg', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'] },
  kyc: { maxBytes: 20 * MB, types: ['application/pdf', 'image/png', 'image/jpeg'] },
};

const ascii = (b: Uint8Array, from: number, to: number): string => String.fromCharCode(...b.subarray(from, to));

/**
 * The type a file's first bytes name, for the kinds above; null when they name
 * none of them. `kind` only settles the one ambiguity: an ISO-BMFF (`ftyp`)
 * file with an ordinary brand is audio when uploaded as audio, video otherwise.
 */
export function sniffType(b: Uint8Array, kind: FileKind): string | null {
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === 'PNG') return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 6 && (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a')) return 'image/gif';
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'image/webp';
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WAVE') return 'audio/wav';
  if (b.length >= 5 && ascii(b, 0, 5) === '%PDF-') return 'application/pdf';
  if (b.length >= 4 && ascii(b, 0, 4) === 'OggS') return 'audio/ogg';
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video/webm';
  if (b.length >= 12 && ascii(b, 4, 8) === 'ftyp') {
    const brand = ascii(b, 8, 12);
    if (brand === 'qt  ') return 'video/quicktime';
    if (brand === 'M4A ' || brand === 'M4B ' || kind === 'audio') return 'audio/mp4';
    return 'video/mp4';
  }
  if (b.length >= 3 && ascii(b, 0, 3) === 'ID3') return 'audio/mpeg';
  // An Office Open XML package (a zip whose first entry is its content-types part or one of its folders), only as a
  // document. Text of any kind is never named here: '<html>' uploaded as a document is refused, not stored.
  if (kind === 'document' && b.length >= 30 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) {
    const nameLength = (b[26] ?? 0) | ((b[27] ?? 0) << 8);
    const first = ascii(b, 30, Math.min(b.length, 30 + nameLength));
    if (first === '[Content_Types].xml' || /^(?:_rels|docProps|word)\//.test(first)) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  // An MPEG audio frame: 11 sync bits set.
  if (b.length >= 2 && b[0] === 0xff && ((b[1] ?? 0) & 0xe0) === 0xe0) return 'audio/mpeg';
  return null;
}

const KNOWN_FIELDS = new Set(['kind', 'projectId', 'sha256', 'byteSize', 'contentType', 'name']);

interface FileClaim { kind: FileKind; projectId: string | null; sha256: string; byteSize: number; contentType: string; name: string }

/** Read and check a presign or confirm body. Refuses `storageKey` by name and any other unknown field. */
export function readClaim(body: unknown): FileClaim | { error: string } {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return { error: 'the body must be a JSON object' };
  const b = body as Record<string, unknown>;
  if ('storageKey' in b) return { error: 'storageKey is not accepted — the server derives the storage key from your organisation, the production and the sha256' };
  const unknown = Object.keys(b).filter((k) => !KNOWN_FIELDS.has(k));
  if (unknown.length > 0) return { error: `unknown field(s): ${unknown.join(', ')}` };
  const kind = b['kind'];
  if (typeof kind !== 'string' || !(FILE_KINDS as readonly string[]).includes(kind)) {
    return { error: `kind must be one of ${FILE_KINDS.join(', ')}` };
  }
  const rules = FILE_RULES[kind as FileKind];
  const projectId = b['projectId'] ?? null;
  if (projectId !== null && (typeof projectId !== 'string' || !UUID.test(projectId))) return { error: 'projectId must be a uuid' };
  const sha = b['sha256'];
  if (typeof sha !== 'string' || !SHA256.test(sha)) return { error: 'sha256 must be a 64-character lower-case hex digest' };
  const size = b['byteSize'];
  if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0) return { error: 'byteSize must be a positive whole number of bytes' };
  if (size > rules.maxBytes) return { error: `a ${kind} file may be up to ${rules.maxBytes / MB} MB; this one is ${(size / MB).toFixed(1)} MB` };
  const type = b['contentType'];
  if (typeof type !== 'string' || !rules.types.includes(type)) return { error: `a ${kind} file must be one of ${rules.types.join(', ')}` };
  const name = b['name'];
  if (typeof name !== 'string' || name.trim() === '' || name.length > 255) return { error: 'name must be the file name, 1 to 255 characters' };
  return { kind: kind as FileKind, projectId: projectId as string | null, sha256: sha, byteSize: size, contentType: type, name: name.trim() };
}

async function projectReadable(tx: OrgTx, projectId: string | null): Promise<boolean> {
  if (projectId === null) return true;
  const [row] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
  return row !== undefined;
}

async function readPrefix(storage: Storage, key: string, bytes: number): Promise<Uint8Array> {
  if (storage.getPrefix !== undefined) return storage.getPrefix(key, bytes);
  return (await storage.get(key)).slice(0, bytes);
}

export interface OrgFileRow {
  id: string; projectId: string | null; kind: FileKind; sha256: string; byteSize: number;
  contentType: string; originalName: string; createdBy: string; createdAt: string;
}

const COLUMNS = 'id, project_id, kind, sha256, byte_size, content_type, original_name, created_by, created_at';

function toFile(r: Record<string, unknown>): OrgFileRow {
  return {
    id: r['id'] as string, projectId: (r['project_id'] as string | null) ?? null, kind: r['kind'] as FileKind,
    sha256: r['sha256'] as string, byteSize: Number(r['byte_size']), contentType: r['content_type'] as string,
    originalName: r['original_name'] as string, createdBy: r['created_by'] as string,
    createdAt: new Date(r['created_at'] as string).toISOString(),
  };
}

export const GUEST_FILES = 'A guest adds pictures to their own space; the costume team adds everything else.';

/**
 * Whether a guest may open a file (Update 5, Prompt 8): one they uploaded, the
 * picture a look on their production is reviewed on, or a picture in a
 * Discussion group they are in. Nothing else — a guest's role is confined to
 * what they were invited to.
 */
async function guestMaySee(tx: OrgTx, userId: string, fileId: string): Promise<boolean> {
  const [hit] = await tx`
    select 1 from org_files f where f.id = ${fileId}::uuid and f.created_by = ${userId}::uuid
    union all
    select 1 from look_reviews r join costumes c on c.id = r.costume_id
      join project_members pm on pm.project_id = c.project_id and pm.user_id = ${userId}::uuid
      where r.picture_file_id = ${fileId}::uuid
    union all
    select 1 from discussion_messages dm join discussion_members mem on mem.group_id = dm.group_id and mem.user_id = ${userId}::uuid
      where dm.file_id = ${fileId}::uuid
    limit 1`;
  return hit !== undefined;
}

interface FileUrlRow { id: string; kind: FileKind; storage_key: string }

/** The most addresses one `POST /v1/files/urls` hands out — a page's worth, and a bound on one transaction. */
export const MAX_URLS_PER_REQUEST = 100;

/**
 * One download address, by the rules every file route shares: absent reads as
 * "file not found", a guest sees only what `guestMaySee` allows, and an identity
 * document opens only for owners and admins and writes an audit row each time.
 */
async function issueDownload(
  tx: OrgTx, membership: Membership, storage: Storage, row: FileUrlRow | undefined,
): Promise<{ url: string; expiresInSeconds: number } | { status: 403 | 404; error: string }> {
  if (row === undefined) return { status: 404, error: 'file not found' };
  if (membership.role === 'guest' && !(await guestMaySee(tx, membership.userId, row.id))) return { status: 404, error: 'file not found' };
  if (row.kind === 'kyc') {
    if (membership.role !== 'owner' && membership.role !== 'admin') {
      return { status: 403, error: 'Identity documents open only for the studio’s owners and admins.' };
    }
    await tx`insert into audit_events (org_id, actor_user_id, action, target_kind, target_id)
             values (${membership.orgId}, ${membership.userId}, 'file.kyc.url', 'org_file', ${row.id})`;
  }
  const url = storage.presignDownload(row.storage_key, 60);
  return { url: url.url, expiresInSeconds: url.expiresInSeconds };
}

export function registerFiles(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  app.post('/v1/files/presign', orgRoute(async ({ tx, membership, request, reply }) => {
    const claim = readClaim(request.body);
    if ('error' in claim) return reply.code(400).send({ error: claim.error });
    if (membership.role === 'guest' && (claim.kind !== 'picture' || claim.projectId !== null)) return reply.code(403).send({ error: GUEST_FILES });
    if (!(await projectReadable(tx, claim.projectId))) return reply.code(404).send({ error: 'production not found' });
    const up = storage.presignUpload(membership.orgId, claim.projectId ?? 'org', claim.sha256);
    return { uploadUrl: up.url, storageKey: up.storageKey, expiresInSeconds: up.expiresInSeconds };
  }));

  app.post('/v1/files/confirm', orgRoute(async ({ tx, membership, request, reply }) => {
    const claim = readClaim(request.body);
    if ('error' in claim) return reply.code(400).send({ error: claim.error });
    if (membership.role === 'guest' && (claim.kind !== 'picture' || claim.projectId !== null)) return reply.code(403).send({ error: GUEST_FILES });
    if (!(await projectReadable(tx, claim.projectId))) return reply.code(404).send({ error: 'production not found' });
    const key = storageKeyFor(membership.orgId, claim.projectId ?? 'org', claim.sha256);
    const head = await storage.head(key);
    if (head === null) return reply.code(409).send({ error: 'the upload has not finished — try again' });
    if (head.size !== claim.byteSize) {
      return reply.code(400).send({ error: `the stored file is ${head.size} bytes, not the ${claim.byteSize} that were claimed` });
    }
    const sniffed = sniffType(await readPrefix(storage, key, 64), claim.kind);
    if (sniffed === null || !FILE_RULES[claim.kind].types.includes(sniffed)) {
      return reply.code(400).send({ error: `the file's contents are not a ${claim.kind} this studio accepts (${FILE_RULES[claim.kind].types.join(', ')})` });
    }
    if (sniffed !== claim.contentType) {
      return reply.code(400).send({ error: `the file was sent as ${claim.contentType}, but its contents are ${sniffed}` });
    }
    // Update 5, Prompt 11: the plan's storage (D14). The same picture kept again takes no new space.
    const [kept] = await tx<{ n: number }[]>`select count(*)::int as n from org_files where storage_key = ${key}`;
    const overLimit = await limitRefusal(tx, 'storage', (kept?.n ?? 0) > 0 ? 0 : head.size);
    if (overLimit !== null) return reply.code(402).send(overLimit);
    const [row] = await tx<Record<string, unknown>[]>`
      insert into org_files (org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${membership.orgId}, ${claim.projectId}, ${claim.kind}, ${key}, ${claim.sha256}, ${head.size}, ${sniffed}, ${claim.name}, ${membership.userId})
      returning ${tx.unsafe(COLUMNS)}`;
    return reply.code(201).send({ file: toFile(row ?? {}) });
  }));

  app.get('/v1/files/:id/url', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'file not found' });
    const [row] = await tx<FileUrlRow[]>`select id::text as id, kind, storage_key from org_files where id = ${id}::uuid`;
    const issued = await issueDownload(tx, membership, storage, row);
    if ('error' in issued) return reply.code(issued.status).send({ error: issued.error });
    return issued;
  }));

  // Many addresses in one request (10 Dec): a page of thumbnails asked for each
  // of its pictures separately, one round trip and one transaction apiece, and
  // showed "Loading…" until the slowest came back. Same rules as the route above,
  // per file — a file this person may not open is named in `errors`, never dropped.
  app.post('/v1/files/urls', orgRoute(async ({ tx, membership, request, reply }) => {
    const raw = (request.body as { ids?: unknown } | null)?.ids;
    if (!Array.isArray(raw) || raw.length === 0 || !raw.every((v): v is string => typeof v === 'string')) {
      return reply.code(400).send({ error: 'ids must be a list of file ids' });
    }
    const ids = [...new Set(raw)];
    if (ids.length > MAX_URLS_PER_REQUEST) {
      return reply.code(400).send({ error: `ask for up to ${MAX_URLS_PER_REQUEST} files at a time; this asked for ${ids.length}` });
    }
    const valid = ids.filter((id) => UUID.test(id));
    const rows = valid.length === 0 ? [] : await tx<FileUrlRow[]>`
      select id::text as id, kind, storage_key from org_files where id = any(${valid}::uuid[])`;
    const byId = new Map(rows.map((r) => [r.id.toLowerCase(), r]));
    // `reusable: false` on an identity document: each one opened is audited, so the
    // browser must ask again rather than show it from an address it already has.
    const urls: Record<string, { url: string; expiresInSeconds: number; reusable: boolean }> = {};
    const errors: Record<string, string> = {};
    for (const id of ids) {
      const row = UUID.test(id) ? byId.get(id.toLowerCase()) : undefined;
      const issued = await issueDownload(tx, membership, storage, row);
      if ('error' in issued) errors[id] = issued.error; else urls[id] = { ...issued, reusable: row?.kind !== 'kyc' };
    }
    return { urls, errors };
  }));

  app.delete('/v1/files/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'file not found' });
    const [row] = await tx<{ storage_key: string }[]>`select storage_key from org_files where id = ${id}::uuid`;
    if (row === undefined) return reply.code(404).send({ error: 'file not found' });
    const [others] = await tx<{ n: number }[]>`
      select count(*)::int as n from org_files where storage_key = ${row.storage_key} and id <> ${id}::uuid`;
    try {
      await tx.savepoint(async (sp) => { await sp`delete from org_files where id = ${id}::uuid`; });
    } catch (error) {
      if ((error as { code?: string }).code === '23503') {
        return reply.code(409).send({ error: 'this file is still used by a record — remove it there first' });
      }
      throw error;
    }
    // The object goes only when no row names it. Deleted after the row inside
    // this transaction; a storage failure throws and rolls the row back, so a
    // record never points at bytes that are gone.
    if ((others?.n ?? 0) === 0) await storage.delete(row.storage_key);
    return reply.code(204).send(undefined);
  }));
}
