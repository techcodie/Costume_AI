/**
 * Reference -> Annotation -> Design Request -> (optional) Generated Concept.
 * See packages/db migration 0081 for the full schema reasoning; it is not
 * repeated here. packages/db and apps/api are Ritik's; this is a proposal,
 * same discipline moodboards.ts and merchandise.ts already recorded for
 * themselves.
 *
 * ── THE TARGET, RESOLVED HONESTLY ──
 *
 * A request's target can go stale the same way a moodboard costume board
 * can: the product it named gets deleted, or (in principle) the costume it
 * named stops resolving. `toDetailShape` below reports `targetOrphaned`
 * rather than silently treating the row as unset — "collect, do not apply",
 * the same rule `orphans.ts` and `moodboards.ts` already follow.
 *
 * ── GENERATION, AND WHY IT IS THE SAME PRIMITIVE AND NOTHING MORE ──
 *
 * `POST /v1/design-requests/:id/generate` calls `generateGarmentImage`
 * directly — the validated, production text-to-image path `scripts.ts`
 * already uses, NOT `editGarmentImage` (that function's own doc comment
 * calls it an unmeasured probe: "whether passing a flat colour swatch...
 * yields a garment in that colour, or merely a modified swatch, is an open
 * question"; a general photographic moodboard reference through that path
 * is untested territory this phase does not open). No second image service,
 * no new provider, no change to `costume_images` or its spend ceiling
 * (which is keyed on `costumeKey`/`scriptId` — a shape a merchandise-
 * targeted request does not have). Every generation still goes through
 * `recordUsage`, the real org-wide ledger; a per-request ceiling is
 * deferred, not forgotten — see the migration's own header.
 *
 * `ImageProviderUnavailable` is caught explicitly here and answered 503 with
 * the provider's own remedy text, so the UI can render the honest
 * unavailable state the brief asks for — not a bare 500.
 */
import { createHash } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { deriveCostumes } from '../budget/costumes.js';
import { userBoundaries } from '../budget/service.js';
import { loadBreakdown } from '../scene-dto.js';
import {
  drawFailure, generateGarmentImage, ImageProviderUnavailable, logNoPicture, noPictureSentence,
} from '../images/provider.js';
import type { Storage } from '../storage.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COSTUME_KEY = /^c:[^:]+:(p|m|a):[0-9a-z]+$/;
const MAX_CHANGES = 4000;

const TARGET_KINDS = ['unset', 'merchandise', 'costume'] as const;
type TargetKind = (typeof TARGET_KINDS)[number];

function readTargetKind(raw: unknown): TargetKind | 'invalid' {
  if (raw === undefined) return 'unset';
  if (typeof raw !== 'string' || !(TARGET_KINDS as readonly string[]).includes(raw)) return 'invalid';
  return raw as TargetKind;
}

function readChanges(raw: unknown): string | 'invalid' {
  if (raw === undefined) return '';
  if (typeof raw !== 'string') return 'invalid';
  if (raw.length > MAX_CHANGES) return 'invalid';
  return raw;
}

interface RequestRow {
  id: string; project_id: string; moodboard_image_id: string | null;
  requested_changes: string; target_kind: string;
  target_merchandise_product_id: string | null;
  target_script_id: string | null; target_costume_key: string | null;
  created_at: Date | string; updated_at: Date | string;
}

interface AnnotationLinkRow {
  id: string; type: string; label: string; comment: string; x: string; y: string;
}

interface ConceptRow {
  id: string; storage_key: string; width: number; height: number;
  provider: string; model: string; prompt: string;
  input_tokens: number | null; output_tokens: number | null; cost_usd: string | null;
  created_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

/**
 * A request's target, resolved. `targetOrphaned` is true for a 'merchandise'
 * request whose product id has gone NULL via `ON DELETE SET NULL` (see the
 * migration's own comment on why the CHECK permits that shape), AND, as of
 * this phase, for a 'costume' request whose `targetCostumeKey` no longer
 * resolves against the script's CURRENT breakdown — the exact same
 * re-derivation `moodboards.ts`'s own costume-subject boards already run at
 * read time (never stored, so it can never go stale itself). Before this,
 * a costume target was never re-checked at all, unlike its merchandise
 * sibling — a real gap this phase's audit found. Reported, never silently
 * treated as unset.
 */
async function resolveTarget(
  tx: OrgTx, row: RequestRow,
): Promise<{
  targetKind: string;
  targetMerchandiseProductId: string | null; targetMerchandiseProductName: string | null;
  targetMerchandiseCollectionId: string | null;
  targetScriptId: string | null; targetCostumeKey: string | null; targetOrphaned: boolean;
}> {
  if (row.target_kind === 'merchandise') {
    if (row.target_merchandise_product_id === null) {
      return {
        targetKind: 'merchandise',
        targetMerchandiseProductId: null, targetMerchandiseProductName: null, targetMerchandiseCollectionId: null,
        targetScriptId: null, targetCostumeKey: null, targetOrphaned: true,
      };
    }
    const product = await tx<{ name: string; collection_id: string }[]>`
      select name, collection_id from merchandise_products where id = ${row.target_merchandise_product_id}::uuid`;
    return {
      targetKind: 'merchandise',
      targetMerchandiseProductId: row.target_merchandise_product_id,
      targetMerchandiseProductName: product[0]?.name ?? null,
      targetMerchandiseCollectionId: product[0]?.collection_id ?? null,
      targetScriptId: null, targetCostumeKey: null, targetOrphaned: false,
    };
  }

  if (row.target_kind === 'costume' && row.target_script_id !== null && row.target_costume_key !== null) {
    const breakdown = await loadBreakdown(tx, row.target_script_id);
    const boundaries = await userBoundaries(tx, row.target_script_id, breakdown.scenes);
    const costumes = deriveCostumes(breakdown.scenes, boundaries);
    const resolved = costumes.some((c) => c.changeKey === row.target_costume_key);
    return {
      targetKind: 'costume',
      targetMerchandiseProductId: null, targetMerchandiseProductName: null, targetMerchandiseCollectionId: null,
      targetScriptId: row.target_script_id, targetCostumeKey: row.target_costume_key,
      targetOrphaned: !resolved,
    };
  }

  return {
    targetKind: row.target_kind,
    targetMerchandiseProductId: null, targetMerchandiseProductName: null, targetMerchandiseCollectionId: null,
    targetScriptId: row.target_script_id, targetCostumeKey: row.target_costume_key,
    targetOrphaned: false,
  };
}

async function loadAnnotationsForRequest(tx: OrgTx, requestId: string): Promise<AnnotationLinkRow[]> {
  return tx<AnnotationLinkRow[]>`
    select a.id, a.type, a.label, a.comment, a.x, a.y
    from design_request_annotations dra
    join moodboard_image_annotations a on a.id = dra.annotation_id
    where dra.design_request_id = ${requestId}::uuid
    order by a.created_at asc, a.id asc`;
}

async function loadConcepts(tx: OrgTx, storage: Storage, requestId: string): Promise<unknown[]> {
  const rows = await tx<ConceptRow[]>`
    select id, storage_key, width, height, provider, model, prompt,
           input_tokens, output_tokens, cost_usd, created_at
    from design_request_concepts where design_request_id = ${requestId}::uuid
    order by created_at desc, id desc`;
  return Promise.all(rows.map(async (row) => {
    const head = await storage.head(row.storage_key);
    const available = head !== null;
    return {
      id: row.id,
      width: row.width,
      height: row.height,
      provider: row.provider,
      model: row.model,
      prompt: row.prompt,
      inputTokens: row.input_tokens,
      outputTokens: row.output_tokens,
      costUsd: row.cost_usd === null ? null : Number(row.cost_usd),
      createdAt: toIso(row.created_at),
      available,
      url: available ? storage.presignDownload(row.storage_key).url : null,
    };
  }));
}

async function toDetailShape(
  tx: OrgTx, storage: Storage, row: RequestRow,
): Promise<Record<string, unknown>> {
  const [target, annotations, concepts] = await Promise.all([
    resolveTarget(tx, row),
    loadAnnotationsForRequest(tx, row.id),
    loadConcepts(tx, storage, row.id),
  ]);

  let reference: Record<string, unknown> | null = null;
  if (row.moodboard_image_id !== null) {
    const image = await tx<{
      id: string; storage_key: string; media_type: string; moodboard_id: string; moodboard_name: string;
    }[]>`
      select mi.id, mi.storage_key, mi.media_type, mi.moodboard_id, m.name as moodboard_name
      from moodboard_images mi join moodboards m on m.id = mi.moodboard_id
      where mi.id = ${row.moodboard_image_id}::uuid`;
    const img = image[0];
    if (img !== undefined) {
      const head = await storage.head(img.storage_key);
      const available = head !== null;
      reference = {
        id: img.id, moodboardId: img.moodboard_id, moodboardName: img.moodboard_name,
        mediaType: img.media_type, available, url: available ? storage.presignDownload(img.storage_key).url : null,
      };
    }
  }

  return {
    id: row.id,
    projectId: row.project_id,
    // No separate "was deleted" flag: `moodboard_image_id` does not
    // distinguish "never had a reference" from "had one and it was
    // deleted" (both are simply NULL), so a field claiming to mean the
    // second thing would actually mean the first just as often. `reference`
    // being null already says everything this row currently knows.
    reference,
    requestedChanges: row.requested_changes,
    annotations: annotations.map((a) => ({
      id: a.id, type: a.type, label: a.label, comment: a.comment, x: Number(a.x), y: Number(a.y),
    })),
    ...target,
    concepts,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function registerDesignRequests(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  /* ── create ── */
  app.post('/v1/projects/:id/design-requests', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;

    let moodboardImageId: string | null = null;
    if (body['moodboardImageId'] !== undefined && body['moodboardImageId'] !== null) {
      const raw = body['moodboardImageId'];
      if (typeof raw !== 'string' || !UUID.test(raw)) {
        return reply.code(400).send({ error: 'moodboardImageId must be a uuid' });
      }
      const found = await tx<{ id: string }[]>`
        select mi.id from moodboard_images mi join moodboards m on m.id = mi.moodboard_id
        where mi.id = ${raw}::uuid and m.project_id = ${projectId}::uuid`;
      if (found[0] === undefined) {
        return reply.code(400).send({ error: 'moodboardImageId does not name a reference image in this project' });
      }
      moodboardImageId = raw;
    }

    const requestedChanges = readChanges(body['requestedChanges']);
    if (requestedChanges === 'invalid') {
      return reply.code(400).send({ error: `requestedChanges must be ${MAX_CHANGES} characters or fewer` });
    }

    const targetKind = readTargetKind(body['targetKind']);
    if (targetKind === 'invalid') return reply.code(400).send({ error: `targetKind must be one of ${TARGET_KINDS.join(', ')}` });

    let targetMerchandiseProductId: string | null = null;
    let targetScriptId: string | null = null;
    let targetCostumeKey: string | null = null;

    if (targetKind === 'merchandise') {
      const raw = body['targetMerchandiseProductId'];
      if (typeof raw !== 'string' || !UUID.test(raw)) {
        return reply.code(400).send({ error: 'targetMerchandiseProductId must be a uuid for a merchandise target' });
      }
      const product = await tx<{ id: string }[]>`
        select mp.id from merchandise_products mp join merchandise_collections mc on mc.id = mp.collection_id
        where mp.id = ${raw}::uuid and mc.project_id = ${projectId}::uuid`;
      if (product[0] === undefined) {
        return reply.code(400).send({ error: 'targetMerchandiseProductId does not name a product in this project' });
      }
      targetMerchandiseProductId = raw;
    } else if (targetKind === 'costume') {
      const rawScript = body['targetScriptId'];
      if (typeof rawScript !== 'string' || !UUID.test(rawScript)) {
        return reply.code(400).send({ error: 'targetScriptId must be a uuid for a costume target' });
      }
      const script = await tx<{ id: string }[]>`
        select id from scripts where id = ${rawScript}::uuid and project_id = ${projectId}::uuid`;
      if (script[0] === undefined) {
        return reply.code(400).send({ error: 'targetScriptId does not name a script in this project' });
      }
      const rawKey = body['targetCostumeKey'];
      if (typeof rawKey !== 'string' || !COSTUME_KEY.test(rawKey)) {
        return reply.code(400).send({
          error: 'targetCostumeKey must be a derived key of the form c:<character>:<p|m|a>:<hash>',
        });
      }
      targetScriptId = rawScript;
      targetCostumeKey = rawKey;
    } else if (body['targetMerchandiseProductId'] !== undefined || body['targetScriptId'] !== undefined
      || body['targetCostumeKey'] !== undefined) {
      return reply.code(400).send({ error: "an 'unset' target does not take a target field" });
    }

    let annotationIds: string[] = [];
    if (body['annotationIds'] !== undefined) {
      if (!Array.isArray(body['annotationIds']) || !body['annotationIds'].every((v) => typeof v === 'string')) {
        return reply.code(400).send({ error: 'annotationIds must be an array of uuids' });
      }
      annotationIds = [...new Set(body['annotationIds'] as string[])];
      if (annotationIds.some((id) => !UUID.test(id))) {
        return reply.code(400).send({ error: 'annotationIds must be an array of uuids' });
      }
      // THE CROSS-TABLE INVARIANT a CHECK cannot state: every linked
      // annotation must belong to THIS request's own reference image — see
      // the migration's header. `moodboardImageId` is required whenever
      // annotations are linked, since an annotation with no reference image
      // to match against cannot be verified at all.
      if (moodboardImageId === null) {
        return reply.code(400).send({ error: 'annotationIds requires moodboardImageId' });
      }
      if (annotationIds.length > 0) {
        const owned = await tx<{ id: string }[]>`
          select id from moodboard_image_annotations
          where id = any(${annotationIds}::uuid[]) and moodboard_image_id = ${moodboardImageId}::uuid`;
        if (owned.length !== annotationIds.length) {
          return reply.code(400).send({
            error: 'every annotation id must belong to the reference image named by moodboardImageId',
          });
        }
      }
    }

    const [row] = await tx<RequestRow[]>`
      insert into design_requests
        (org_id, project_id, moodboard_image_id, requested_changes, target_kind,
         target_merchandise_product_id, target_script_id, target_costume_key, created_by)
      values (${membership.orgId}::uuid, ${projectId}::uuid, ${moodboardImageId}, ${requestedChanges},
              ${targetKind}, ${targetMerchandiseProductId}, ${targetScriptId}, ${targetCostumeKey},
              ${membership.userId}::uuid)
      returning id, project_id, moodboard_image_id, requested_changes, target_kind,
                target_merchandise_product_id, target_script_id, target_costume_key, created_at, updated_at`;
    if (row === undefined) throw new Error('design request insert returned no row');

    if (annotationIds.length > 0) {
      for (const annotationId of annotationIds) {
        await tx`
          insert into design_request_annotations (org_id, design_request_id, annotation_id)
          values (${membership.orgId}::uuid, ${row.id}::uuid, ${annotationId}::uuid)
          on conflict do nothing`;
      }
    }

    return reply.code(201).send(await toDetailShape(tx, storage, row));
  }));

  /* ── list, for a project, optionally scoped to one reference ── */
  app.get('/v1/projects/:id/design-requests', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const query = request.query as { moodboardImageId?: string };
    let rows: RequestRow[];
    if (query.moodboardImageId !== undefined) {
      if (!UUID.test(query.moodboardImageId)) {
        return reply.code(400).send({ error: 'moodboardImageId must be a uuid' });
      }
      rows = await tx<RequestRow[]>`
        select id, project_id, moodboard_image_id, requested_changes, target_kind,
               target_merchandise_product_id, target_script_id, target_costume_key, created_at, updated_at
        from design_requests where project_id = ${projectId}::uuid and moodboard_image_id = ${query.moodboardImageId}::uuid
        order by updated_at desc, id desc`;
    } else {
      rows = await tx<RequestRow[]>`
        select id, project_id, moodboard_image_id, requested_changes, target_kind,
               target_merchandise_product_id, target_script_id, target_costume_key, created_at, updated_at
        from design_requests where project_id = ${projectId}::uuid
        order by updated_at desc, id desc`;
    }

    const designRequests = await Promise.all(rows.map((row) => toDetailShape(tx, storage, row)));
    return { projectId, designRequests };
  }));

  /* ── detail ── */
  /**
   * PROJECT-SCOPED (Phase 18), NOT ONLY ORG-SCOPED — Phase 10's own audit
   * found this exact gap on this exact route and ranked it #2 ("a larger
   * data exposure than the concept route") but left it unfixed, flagged
   * for Ritik's review. Closed now with the identical shape Phase 10
   * already used on `GET /v1/design-requests/concepts/:id`: a REQUIRED
   * `projectId` query parameter (this route's URL carries no project id,
   * and there is no `Membership.projectId` either), filtered into the
   * row fetch itself, with a mismatch reading identically to "does not
   * exist" — never a different status that would confirm the id is real
   * in some other project.
   */
  app.get('/v1/design-requests/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'design request id must be a uuid' });
    const query = request.query as { projectId?: string };
    if (typeof query.projectId !== 'string' || !UUID.test(query.projectId)) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const rows = await tx<RequestRow[]>`
      select id, project_id, moodboard_image_id, requested_changes, target_kind,
             target_merchandise_product_id, target_script_id, target_costume_key, created_at, updated_at
      from design_requests where id = ${id}::uuid and project_id = ${query.projectId}::uuid`;
    const row = rows[0];
    if (row === undefined) return reply.code(404).send({ error: 'design request not found' });
    return toDetailShape(tx, storage, row);
  }));

  /**
   * ONE CONCEPT, ON ITS OWN — for the Merchandise product page to resolve a
   * concept carried forward via `?printConcept=` (same mechanism
   * `?printImage=` already uses for a moodboard reference) into something
   * displayable, without the product page needing to know which design
   * request produced it.
   *
   * PROJECT-SCOPED (Phase 10), NOT ONLY ORG-SCOPED — the gap Phase 9's own
   * audit of this exact route found and this phase closes, the same shape
   * Phase 8 already fixed on the two WRITE paths in `merchandise.ts`
   * (`resolvePrintSourceInput`). The difference here: this route's own URL
   * carries no project id to validate against (there is no `Membership.
   * projectId` either — this API never treats "current project" as part of
   * a session, only as an explicit resource id), so the caller must name
   * the project it believes this concept belongs to, as a REQUIRED query
   * parameter — optional would not be a boundary at all, the same lesson
   * `sleevePlacementError` already drew: a check a caller can simply omit
   * is not enforcement. The web caller already knows its own project
   * (`session.projectId`, already used to fetch the product this concept
   * would print on) and now sends it.
   *
   * A MISMATCH READS IDENTICALLY TO "DOES NOT EXIST" — both are the same
   * 404 with the same message, never a 403 or a different message that
   * would confirm the id is real in some OTHER project. Same discipline
   * every other cross-tenant boundary in this codebase already follows.
   */
  app.get('/v1/design-requests/concepts/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'concept id must be a uuid' });
    const query = request.query as { projectId?: string };
    if (typeof query.projectId !== 'string' || !UUID.test(query.projectId)) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const rows = await tx<(ConceptRow & { design_request_id: string })[]>`
      select c.id, c.design_request_id, c.storage_key, c.width, c.height, c.provider, c.model, c.prompt,
             c.input_tokens, c.output_tokens, c.cost_usd, c.created_at
      from design_request_concepts c
      join design_requests dr on dr.id = c.design_request_id
      where c.id = ${id}::uuid and dr.project_id = ${query.projectId}::uuid`;
    const row = rows[0];
    if (row === undefined) return reply.code(404).send({ error: 'concept not found' });
    const head = await storage.head(row.storage_key);
    const available = head !== null;
    return {
      id: row.id,
      designRequestId: row.design_request_id,
      width: row.width,
      height: row.height,
      available,
      url: available ? storage.presignDownload(row.storage_key).url : null,
    };
  }));

  /* ── edit: requestedChanges and/or target, before anything is generated ── */
  /**
   * PROJECT-SCOPED (Phase 18) — Phase 10's own audit found this exact gap
   * ("an unauthorised write... reachable at all from outside the row's
   * own project") and ranked it #3, flagged for Ritik's review, not fixed
   * that phase. Same required-`projectId`-query-parameter shape as the
   * two routes above.
   */
  app.patch('/v1/design-requests/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'design request id must be a uuid' });
    const query = request.query as { projectId?: string };
    if (typeof query.projectId !== 'string' || !UUID.test(query.projectId)) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const existing = await tx<{ id: string; project_id: string }[]>`
      select id, project_id from design_requests where id = ${id}::uuid and project_id = ${query.projectId}::uuid`;
    const found = existing[0];
    if (found === undefined) return reply.code(404).send({ error: 'design request not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const KNOWN = new Set(['requestedChanges', 'targetKind', 'targetMerchandiseProductId', 'targetScriptId', 'targetCostumeKey']);
    const unknown = Object.keys(body).filter((k) => !KNOWN.has(k));
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });

    const changesProvided = body['requestedChanges'] !== undefined;
    const requestedChanges = changesProvided ? readChanges(body['requestedChanges']) : undefined;
    if (requestedChanges === 'invalid') {
      return reply.code(400).send({ error: `requestedChanges must be ${MAX_CHANGES} characters or fewer` });
    }

    const targetProvided = body['targetKind'] !== undefined;
    let targetKind: TargetKind | undefined;
    let targetMerchandiseProductId: string | null = null;
    let targetScriptId: string | null = null;
    let targetCostumeKey: string | null = null;
    if (targetProvided) {
      const kind = readTargetKind(body['targetKind']);
      if (kind === 'invalid') return reply.code(400).send({ error: `targetKind must be one of ${TARGET_KINDS.join(', ')}` });
      targetKind = kind;
      if (kind === 'merchandise') {
        const raw = body['targetMerchandiseProductId'];
        if (typeof raw !== 'string' || !UUID.test(raw)) {
          return reply.code(400).send({ error: 'targetMerchandiseProductId must be a uuid for a merchandise target' });
        }
        const product = await tx<{ id: string }[]>`
          select mp.id from merchandise_products mp join merchandise_collections mc on mc.id = mp.collection_id
          where mp.id = ${raw}::uuid and mc.project_id = ${found.project_id}::uuid`;
        if (product[0] === undefined) {
          return reply.code(400).send({ error: 'targetMerchandiseProductId does not name a product in this project' });
        }
        targetMerchandiseProductId = raw;
      } else if (kind === 'costume') {
        const rawScript = body['targetScriptId'];
        if (typeof rawScript !== 'string' || !UUID.test(rawScript)) {
          return reply.code(400).send({ error: 'targetScriptId must be a uuid for a costume target' });
        }
        const script = await tx<{ id: string }[]>`
          select id from scripts where id = ${rawScript}::uuid and project_id = ${found.project_id}::uuid`;
        if (script[0] === undefined) {
          return reply.code(400).send({ error: 'targetScriptId does not name a script in this project' });
        }
        const rawKey = body['targetCostumeKey'];
        if (typeof rawKey !== 'string' || !COSTUME_KEY.test(rawKey)) {
          return reply.code(400).send({
            error: 'targetCostumeKey must be a derived key of the form c:<character>:<p|m|a>:<hash>',
          });
        }
        targetScriptId = rawScript;
        targetCostumeKey = rawKey;
      }
    }

    const [row] = await tx<RequestRow[]>`
      update design_requests set
        requested_changes = coalesce(${changesProvided ? (requestedChanges as string) : null}, requested_changes),
        target_kind = coalesce(${targetKind ?? null}, target_kind),
        target_merchandise_product_id = case when ${targetProvided} then ${targetMerchandiseProductId}
                                             else target_merchandise_product_id end,
        target_script_id = case when ${targetProvided} then ${targetScriptId} else target_script_id end,
        target_costume_key = case when ${targetProvided} then ${targetCostumeKey} else target_costume_key end,
        updated_at = now()
      where id = ${id}::uuid
      returning id, project_id, moodboard_image_id, requested_changes, target_kind,
                target_merchandise_product_id, target_script_id, target_costume_key, created_at, updated_at`;
    if (row === undefined) throw new Error('design request update returned no row');
    return toDetailShape(tx, storage, row);
  }));

  /**
   * ── generate a concept ──
   * PROJECT-SCOPED (Phase 18) — Phase 10's own audit ranked this gap #1,
   * "highest: real spend across a project boundary, not only a read",
   * flagged for Ritik's review, not fixed that phase. Same required-
   * `projectId`-query-parameter shape as the two routes above.
   */
  app.post('/v1/design-requests/:id/generate', orgRoute(async ({ tx, membership, request, reply, recordUsage }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'design request id must be a uuid' });
    const query = request.query as { projectId?: string };
    if (typeof query.projectId !== 'string' || !UUID.test(query.projectId)) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const rows = await tx<RequestRow[]>`
      select id, project_id, moodboard_image_id, requested_changes, target_kind,
             target_merchandise_product_id, target_script_id, target_costume_key, created_at, updated_at
      from design_requests where id = ${id}::uuid and project_id = ${query.projectId}::uuid`;
    const row = rows[0];
    if (row === undefined) return reply.code(404).send({ error: 'design request not found' });

    const annotations = await loadAnnotationsForRequest(tx, row.id);
    const target = await resolveTarget(tx, row);

    // NOT GATED ON THE REFERENCE STILL BEING PRESENT. Generation here is
    // `generateGarmentImage(prompt)` — TEXT ONLY, see the file header on why
    // `editGarmentImage` (which would need the reference's actual pixels) is
    // deliberately not used. A deleted reference already took its
    // annotations with it (`ON DELETE CASCADE`, 0081) and `requestedChanges`
    // is independently owned, so there is nothing a live reference image
    // would add to THIS prompt that its absence removes.
    //
    // GATED ON HAVING ANYTHING TO SAY, instead: an empty prompt is not a
    // meaningful concept request, and it is money spent on nothing.
    if (row.requested_changes.trim() === '' && annotations.length === 0) {
      return reply.code(400).send({
        error: 'nothing_to_generate_from',
        detail: 'Add requested changes or at least one annotation before generating a concept.',
      });
    }

    const lines = [
      'A costume design concept, drawn from a visual reference and a designer\'s annotations.',
    ];
    if (target.targetMerchandiseProductName !== null) {
      lines.push(`Target product: ${target.targetMerchandiseProductName}.`);
    } else if (target.targetKind === 'costume') {
      lines.push('Target: a costume.');
    }
    if (row.requested_changes.trim() !== '') {
      lines.push(`Requested changes: ${row.requested_changes.trim()}`);
    }
    if (annotations.length > 0) {
      lines.push('Annotated references:');
      annotations.forEach((a, i) => {
        lines.push(`${i + 1}. ${a.label} (${a.type}): ${a.comment}`);
      });
    }
    const prompt = lines.join('\n').slice(0, 4000);

    const failure = drawFailure();
    let image;
    try {
      image = await generateGarmentImage(prompt, failure);
    } catch (error) {
      if (error instanceof ImageProviderUnavailable) {
        return reply.code(503).send({ error: 'image_provider_unavailable', detail: error.message });
      }
      throw error;
    }
    if (image === null) {
      // The service's own words are the platform's: logged for the platform team, never sent to a studio.
      logNoPicture(request.log, failure);
      return reply.code(502).send({
        error: 'image_provider_failed',
        message: noPictureSentence(failure),
        detail: 'The provider returned no image. Nothing has been stored or charged here.',
      });
    }

    await recordUsage({
      kind: 'image', inputTokens: image.inputTokens, outputTokens: image.outputTokens, costUsd: image.costUsd,
    });

    // Content-addressed on the request plus a nonce, same discipline
    // `imageStorageKey` already uses: a regeneration always produces a new
    // key/object, never an overwrite of the previous attempt.
    const nonce = createHash('sha256').update(`${row.id}:${Date.now()}:${Math.random()}`).digest('hex');
    const storageKey = `orgs/${membership.orgId}/projects/${row.project_id}/design-requests/${row.id}/${nonce}.${image.contentType === 'image/png' ? 'png' : 'jpg'}`;
    await storage.put(storageKey, image.bytes, image.contentType);

    const [concept] = await tx<ConceptRow[]>`
      insert into design_request_concepts
        (org_id, design_request_id, storage_key, width, height, provider, model, prompt,
         input_tokens, output_tokens, cost_usd, created_by, sha256)
      values (${membership.orgId}::uuid, ${row.id}::uuid, ${storageKey}, 1024, 1024, ${image.provider}, ${image.model},
              ${prompt}, ${image.inputTokens}, ${image.outputTokens}, ${image.costUsd}, ${membership.userId}::uuid,
              ${createHash('sha256').update(image.bytes).digest('hex')})
      returning id, storage_key, width, height, provider, model, prompt,
                input_tokens, output_tokens, cost_usd, created_at`;
    if (concept === undefined) throw new Error('design request concept insert returned no row');

    return reply.code(201).send({
      id: concept.id,
      width: concept.width,
      height: concept.height,
      provider: concept.provider,
      model: concept.model,
      prompt: concept.prompt,
      inputTokens: concept.input_tokens,
      outputTokens: concept.output_tokens,
      costUsd: concept.cost_usd === null ? null : Number(concept.cost_usd),
      createdAt: toIso(concept.created_at),
      available: true,
      url: storage.presignDownload(concept.storage_key).url,
    });
  }));
}
