/**
 * TAILOR REQUESTS — the designer's inbox of everything sent to workshops
 * (preview25's Tailor Requests, `renderTD` as a non-tailor; Update 3, Prompt 3b).
 *
 * Every send from a workshop's profile writes one `tailor_requests` row with its
 * items and its first message (see `tailor/requests.ts`). These routes read
 * that one table — the list, the counts, the orders board and the conversation
 * — so a sent thing has no second home that could disagree with it.
 *
 * ── THE PRODUCTION FILTER IS `project`, NOT `projectId` ──
 *
 * The web proxy adds the session's `projectId` to every call, so `projectId`
 * cannot also mean "filter to this production" without making "all projects"
 * impossible to ask for. `GET /v1/tailor-requests` filters on `?project=`;
 * `GET /v1/projects/:id/tailor-requests` names it in the path.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { UUID, readFields, unknownFields } from '../library.js';
import type { OrgTx } from '../org-context.js';
import { storageKeyFor, type Storage } from '../storage.js';
import { productionBreakdown } from '../tailor/production.js';
import {
  FILE_TYPES, MAX_FILES, MAX_FILE_BYTES, MessageTooLong, REQUEST_KINDS, REQUEST_STATUSES,
  readCards, readDetail, writeMessage, writeRequest, type NewFile, type NewItem,
} from '../tailor/requests.js';

const SHA256 = /^[0-9a-f]{64}$/;
const CHANGE_KEY = /^c:[^:]+:(p|m|a):[0-9a-z]+$/;
const CURRENCY = /^[A-Z]{3}$/;

/**
 * Attachments named by their hash, as the upload sequence leaves them: each
 * must exist under this production's prefix, fit in 20 MB, and be an image or
 * a PDF. A PDF is checked by its first bytes, as study materials are (0097).
 */
export async function readAttachments(
  tx: OrgTx, storage: Storage, orgId: string, projectId: string, raw: unknown,
): Promise<{ files: NewFile[] } | { error: string; status: number }> {
  if (raw === undefined || raw === null) return { files: [] };
  if (!Array.isArray(raw)) return { error: 'files must be a list', status: 400 };
  if (raw.length > MAX_FILES) return { error: `a message carries up to ${MAX_FILES} files`, status: 400 };
  const [project] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
  if (project === undefined) return { error: 'project not found', status: 404 };
  const files: NewFile[] = [];
  for (const [i, f] of raw.entries()) {
    const at = `file ${i + 1}`;
    if (typeof f !== 'object' || f === null) return { error: `${at} must be an object`, status: 400 };
    const { sha256, mediaType, fileName } = f as Record<string, unknown>;
    if (typeof sha256 !== 'string' || !SHA256.test(sha256.toLowerCase())) return { error: `${at}: sha256 must be a 64-character hex digest`, status: 400 };
    if (typeof mediaType !== 'string' || !(FILE_TYPES as readonly string[]).includes(mediaType)) {
      return { error: `${at}: only images (PNG, JPEG, WebP, GIF) and PDFs can be attached`, status: 400 };
    }
    if (typeof fileName !== 'string' || fileName.trim() === '' || fileName.trim().length > 200) {
      return { error: `${at}: fileName must be 1 to 200 characters`, status: 400 };
    }
    const storageKey = storageKeyFor(orgId, projectId, sha256.toLowerCase());
    const head = await storage.head(storageKey);
    if (head === null) return { error: `${at} is not readable — the upload may not have finished; try again`, status: 409 };
    if (head.size > MAX_FILE_BYTES) return { error: `${at} is ${head.size} bytes; up to ${MAX_FILE_BYTES} are accepted`, status: 400 };
    if (mediaType === 'application/pdf') {
      const bytes = await storage.get(storageKey);
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') return { error: `${at} is not a PDF`, status: 400 };
    }
    files.push({ storageKey, sha256: sha256.toLowerCase(), mediaType, byteSize: head.size, fileName: fileName.trim() });
  }
  return { files };
}

/** Filters shared by the two list routes. Column names are constants; values are parameters. */
function filtersOf(query: Record<string, unknown>, projectId: string | null):
  { clauses: string[]; params: unknown[]; statusClause: string | null } | { error: string } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (projectId !== null) { params.push(projectId); clauses.push(`r.project_id = $${params.length}::uuid`); }
  const vendorId = query['vendorId'];
  if (vendorId !== undefined) {
    if (typeof vendorId !== 'string' || !UUID.test(vendorId)) return { error: 'vendorId must be a uuid' };
    params.push(vendorId); clauses.push(`r.vendor_id = $${params.length}::uuid`);
  }
  const kind = query['kind'];
  if (kind !== undefined) {
    if (typeof kind !== 'string' || !(REQUEST_KINDS as readonly string[]).includes(kind)) return { error: `kind must be one of ${REQUEST_KINDS.join(', ')}` };
    params.push(kind); clauses.push(`r.kind = $${params.length}`);
  }
  let statusClause: string | null = null;
  const status = query['status'];
  if (status !== undefined) {
    if (typeof status !== 'string' || !(REQUEST_STATUSES as readonly string[]).includes(status)) {
      return { error: `status must be one of ${REQUEST_STATUSES.join(', ')}` };
    }
    params.push(status); statusClause = `r.status = $${params.length}`;
  }
  return { clauses, params, statusClause };
}

async function listRequests(tx: OrgTx, query: Record<string, unknown>, projectId: string | null) {
  const f = filtersOf(query, projectId);
  if ('error' in f) return f;
  const where = [...f.clauses, ...(f.statusClause === null ? [] : [f.statusClause])].join(' and ');
  const requests = await readCards(tx, where, f.params);
  /* The KPI tiles: every status over the same filters, whichever status is being listed. */
  const countParams = f.statusClause === null ? f.params : f.params.slice(0, -1);
  const rows = await tx.unsafe<{ status: string; n: number }[]>(
    `select r.status, count(*)::int as n from tailor_requests r ${f.clauses.length === 0 ? '' : `where ${f.clauses.join(' and ')}`}
     group by r.status`, countParams as never[]);
  const statusCounts = Object.fromEntries(REQUEST_STATUSES.map((s) => [s, rows.find((r) => r.status === s)?.n ?? 0]));
  return { requests, count: requests.length, statusCounts };
}

export function registerTailorRequests(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  app.get('/v1/tailor-requests', orgRoute(async ({ tx, request, reply }) => {
    const q = request.query as Record<string, unknown>;
    const project = q['project'];
    if (project !== undefined && (typeof project !== 'string' || !UUID.test(project))) {
      return reply.code(400).send({ error: 'project must be a uuid' });
    }
    const out = await listRequests(tx, q, (project as string | undefined) ?? null);
    if ('error' in out) return reply.code(400).send({ error: out.error });
    return out;
  }));

  app.get('/v1/projects/:id/tailor-requests', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'project not found' });
    const out = await listRequests(tx, request.query as Record<string, unknown>, projectId);
    if ('error' in out) return reply.code(400).send({ error: out.error });
    return out;
  }));

  /**
   * "+ New request": a plain request about costumes from this production's
   * breakdown (kind `looks`), or about nothing in particular (kind `manual`).
   * Each costume is its change key, checked against the breakdown as it is now.
   */
  app.post('/v1/projects/:id/tailor-requests', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['vendorId', 'subject', 'note', 'dueOn', 'changeKeys', 'quantity', 'budgetMinor', 'currency']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'subject', column: 'subject', kind: 'text', max: 200, required: true },
      { key: 'note', column: 'note', kind: 'text', max: 4000 },
      { key: 'dueOn', column: 'due_on', kind: 'date' },
      { key: 'quantity', column: 'quantity', kind: 'int', min: 1, max: 10_000 },
    ], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const vendorId = body['vendorId'];
    if (typeof vendorId !== 'string' || !UUID.test(vendorId)) return reply.code(400).send({ error: 'vendorId must be a uuid' });
    const budgetMinor = body['budgetMinor'] ?? null;
    const currency = body['currency'] ?? null;
    if ((budgetMinor === null) !== (currency === null)) return reply.code(400).send({ error: 'a budget needs its currency, and a currency needs a budget' });
    if (budgetMinor !== null && (typeof budgetMinor !== 'number' || !Number.isInteger(budgetMinor) || budgetMinor < 0)) {
      return reply.code(400).send({ error: 'budgetMinor must be a whole number of minor units, 0 or more' });
    }
    if (currency !== null && (typeof currency !== 'string' || !CURRENCY.test(currency))) return reply.code(400).send({ error: 'currency must be a three-letter code' });
    const rawKeys = body['changeKeys'] ?? [];
    if (!Array.isArray(rawKeys) || rawKeys.length > 50) return reply.code(400).send({ error: 'changeKeys must be a list of up to 50' });
    const changeKeys = [...new Set(rawKeys)];
    for (const k of changeKeys) {
      if (typeof k !== 'string' || !CHANGE_KEY.test(k)) return reply.code(400).send({ error: 'each change key must be a derived costume key, c:CHARACTER:<scene key>' });
    }
    const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'project not found' });
    const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${vendorId}::uuid`;
    if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    const items: NewItem[] = [];
    if (changeKeys.length > 0) {
      const breakdown = await productionBreakdown(tx, projectId);
      for (const k of changeKeys as string[]) {
        const costume = breakdown.costumes.find((c) => c.changeKey === k);
        if (costume === undefined) return reply.code(404).send({ error: `no costume ${k} in this production's breakdown` });
        items.push({ kind: 'costume', changeKey: k, characterId: costume.characterId, sceneKey: costume.sceneKeys[0] ?? null });
      }
    }
    const subject = read.values.get('subject') as string;
    const note = (read.values.get('note') ?? null) as string | null;
    try {
      const id = await writeRequest(tx, {
        orgId: membership.orgId, projectId, vendorId, kind: changeKeys.length > 0 ? 'looks' : 'manual',
        subject, note, dueOn: (read.values.get('due_on') ?? null) as string | null,
        quantity: (read.values.get('quantity') ?? null) as number | null,
        budget: budgetMinor === null ? null : { minor: budgetMinor as number, currency: currency as string },
        author: { kind: 'member', userId: membership.userId }, items, message: note ?? subject, request,
      });
      return reply.code(201).send(await readDetail(tx, storage, id, membership));
    } catch (error) {
      if (error instanceof MessageTooLong) return reply.code(400).send({ error: error.message });
      throw error;
    }
  }));

  app.get('/v1/tailor-requests/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'request id must be a uuid' });
    const detail = await readDetail(tx, storage, id, membership);
    if (detail === null) return reply.code(404).send({ error: 'request not found' });
    return detail;
  }));

  app.patch('/v1/tailor-requests/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'request id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['status', 'dueOn']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'status', column: 'status', kind: 'enum', options: REQUEST_STATUSES, required: true },
      { key: 'dueOn', column: 'due_on', kind: 'date' },
    ], body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (read.values.size === 0) return reply.code(400).send({ error: 'nothing to change' });
    const [r] = await tx<{ id: string }[]>`select id from tailor_requests where id = ${id}::uuid`;
    if (r === undefined) return reply.code(404).send({ error: 'request not found' });
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [c, value] of read.values) { values.push(value); sets.push(`"${c}" = $${values.length}`); }
    values.push(id);
    await tx.unsafe(`update tailor_requests set ${sets.join(', ')}, updated_at = now() where id = $${values.length}::uuid`, values as never[]);
    return readDetail(tx, storage, id, membership);
  }));

  app.post('/v1/tailor-requests/:id/messages', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'request id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['body', 'files']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([{ key: 'body', column: 'body', kind: 'text', max: 4000, required: true }], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const [r] = await tx<{ project_id: string }[]>`select project_id from tailor_requests where id = ${id}::uuid`;
    if (r === undefined) return reply.code(404).send({ error: 'request not found' });
    const attached = await readAttachments(tx, storage, membership.orgId, r.project_id, body['files']);
    if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
    await writeMessage(tx, {
      orgId: membership.orgId, requestId: id, author: { kind: 'member', userId: membership.userId },
      body: read.values.get('body') as string, files: attached.files,
    });
    return reply.code(201).send(await readDetail(tx, storage, id, membership));
  }));

  /** An attachment, always as a download: never inline, never sniffed. */
  app.get('/v1/tailor-request-files/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'file id must be a uuid' });
    const [f] = await tx<{ storage_key: string; media_type: string; file_name: string }[]>`
      select storage_key, media_type, file_name from tailor_request_files where id = ${id}::uuid`;
    if (f === undefined) return reply.code(404).send({ error: 'file not found' });
    const bytes = await storage.get(f.storage_key);
    reply.header('content-type', f.media_type);
    reply.header('content-disposition', `attachment; filename="${f.file_name.replace(/[^A-Za-z0-9 ._-]/g, '_')}"`);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.code(200).send(Buffer.from(bytes));
  }));

  /** New / in progress / quoted / done for one workshop, from `count(*)`; `?project=` narrows to one production. */
  app.get('/v1/vendors/:id/request-counts', orgRoute(async ({ tx, request, reply }) => {
    const vendorId = (request.params as { id: string }).id;
    if (!UUID.test(vendorId)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const project = (request.query as { project?: string }).project;
    if (project !== undefined && !UUID.test(project)) return reply.code(400).send({ error: 'project must be a uuid' });
    const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${vendorId}::uuid`;
    if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    const rows = await tx<{ status: string; n: number }[]>`
      select status, count(*)::int as n from tailor_requests
      where vendor_id = ${vendorId}::uuid and (${project ?? null}::uuid is null or project_id = ${project ?? null}::uuid)
      group by status`;
    const n = (s: string): number => rows.find((r) => r.status === s)?.n ?? 0;
    const latest = await tx<{ id: string }[]>`
      select id from tailor_requests
      where vendor_id = ${vendorId}::uuid and status <> 'done'
        and (${project ?? null}::uuid is null or project_id = ${project ?? null}::uuid)
      order by updated_at desc, id desc limit 1`;
    return {
      new: n('new'), inProgress: n('in_progress'), quoted: n('quoted'), done: n('done'),
      open: n('new') + n('in_progress') + n('quoted'),
      total: n('new') + n('in_progress') + n('quoted') + n('done'),
      /** The most recently active request that is not done — where "Message" on the hero opens. */
      latestOpenId: latest.length === 0 ? null : (latest[0]?.id ?? null),
    };
  }));
}
