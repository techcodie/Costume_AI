/**
 * DELETE /v1/scripts/:id — PROPOSAL (apps/api is Ritik's). Migration 0078.
 *
 * Nothing in this codebase deleted a script before this. The schema was built
 * for it — eleven tables cascade from `scripts`, and `scenes` carries
 * `scene_characters` with it — but two things a cascade cannot reach had no
 * owner: the OBJECTS in storage, and the RECORD that any of it happened. This
 * route is the smallest thing that handles both, and it deletes one script.
 * Not a project, not an org: those are wider walks with the same two problems
 * and are proposed separately (docs/integration-2026-10-07.md §7).
 *
 * ── THE ORDER, AND WHY ──
 *
 *   1. Refuse before touching anything. Not a uuid → 400. Not this org's → 404
 *      (RLS; "forbidden" would confirm the id is real). Caller is not an owner
 *      or admin → 403. A moodboard still points at the script → 409 NAMING the
 *      boards. 0073 made that FK RESTRICT on purpose — a board's images are
 *      real work — and this route honours the decision rather than cascading
 *      through it. The person deletes or re-points the boards first.
 *   2. Count what the cascade will remove, per table, in this transaction.
 *      A number, not a claim. The counts go into the audit row.
 *   3. Delete the storage objects BEFORE the rows. Storage runs outside the
 *      transaction, so the question is which failure to leave behind: rows
 *      gone and bytes stranded with no pointer, or bytes gone and rows that
 *      point at nothing. The second is a state the API already handles
 *      (`StorageObjectMissingError`, "bytesUnreadable"), the first is a leak
 *      nobody can find. So objects first; a storage error throws, the
 *      transaction rolls back, and every record is still there.
 *   4. The upload object is REFERENCE-COUNTED. Its key is
 *      `orgs/<org>/projects/<project>/<sha256>`, and `moodboard_images` uses
 *      the same key scheme — a board image with the same bytes in the same
 *      project IS the same object. (Another script cannot share it:
 *      `scripts_project_sha256_key` makes (project, sha256) unique.) An object
 *      a board image still names is kept, and the audit row says so. Garment
 *      images are keyed per script and are never shared.
 *   5. `delete from scripts`. The cascade does the rest, as the table owner:
 *      0078 revokes DELETE on two of the child tables from this role, and the
 *      cascade is unaffected because RI triggers do not run as the caller.
 *      The test proves it with rows in both tables.
 *   6. One row in `deletion_audit`, same transaction. Append-only for this
 *      role. If the insert fails the delete rolls back with it: no deletion
 *      without its record.
 *
 * What the cascade SETS NULL rather than removes — `costumes.scene_id` and
 * `measurement_specifications.scene_id` — is reported in the response as
 * `unlinked`, not stored as removed. Those rows survive; they keep their
 * derived scene keys (0070, 0075) and lose a legacy pointer.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IP = /^[0-9a-f.:]+$/i;

/**
 * Every table with a `script_id` FK that cascades from `scripts`, from the
 * live catalogue of a 0077 database. `moodboards` is the twelfth child and is
 * RESTRICT, handled above as a 409 — it is deliberately not here. Identifiers
 * come from this list and never from a request.
 */
export const CASCADE_TABLES = [
  'scenes', 'scene_analyses', 'breakdown_operations', 'script_parse_events',
  'costume_looks', 'costume_images', 'costume_vendor_assignments',
  'garment_choices', 'garment_states', 'jobs_audit', 'wardrobe_spend',
] as const;

/** Tables whose rows survive with `scene_id` set to NULL by the cascade. */
const UNLINKED_TABLES = ['costumes', 'measurement_specifications'] as const;

interface ScriptRow { id: string; project_id: string; filename: string | null; storage_key: string | null }

async function countRemoved(tx: OrgTx, scriptId: string): Promise<Record<string, number>> {
  const removed: Record<string, number> = {};
  for (const table of CASCADE_TABLES) {
    const [row] = await tx<{ n: number }[]>`
      select count(*)::int as n from ${tx(table)} where script_id = ${scriptId}::uuid`;
    removed[table] = row?.n ?? 0;
  }
  // Grandchild: no script_id of its own, reached through scenes.
  const [sc] = await tx<{ n: number }[]>`
    select count(*)::int as n from scene_characters c
    join scenes s on s.id = c.scene_id where s.script_id = ${scriptId}::uuid`;
  removed['scene_characters'] = sc?.n ?? 0;
  return removed;
}

async function countUnlinked(tx: OrgTx, scriptId: string): Promise<Record<string, number>> {
  const unlinked: Record<string, number> = {};
  for (const table of UNLINKED_TABLES) {
    const [row] = await tx<{ n: number }[]>`
      select count(*)::int as n from ${tx(table)}
      where scene_id in (select id from scenes where script_id = ${scriptId}::uuid)`;
    unlinked[table] = row?.n ?? 0;
  }
  return unlinked;
}

export function registerScriptDelete(
  app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage,
): void {
  app.delete('/v1/scripts/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });

    const body = (request.body ?? {}) as { reason?: unknown };
    let reason: string | null = null;
    if (body.reason !== undefined && body.reason !== null) {
      if (typeof body.reason !== 'string' || body.reason.trim() === '' || body.reason.length > 500) {
        return reply.code(400).send({ error: 'reason, when given, is 1-500 characters of text' });
      }
      reason = body.reason;
    }

    const [script] = await tx<ScriptRow[]>`
      select id, project_id, filename, storage_key from scripts where id = ${scriptId}::uuid`;
    if (script === undefined) return reply.code(404).send({ error: 'script not found' });

    // After the 404, so a viewer learns nothing about another org's ids that
    // an owner would not.
    if (membership.role !== 'owner' && membership.role !== 'admin') {
      return reply.code(403).send({ error: 'only an owner or admin may delete a script' });
    }

    const boards = await tx<{ id: string; name: string }[]>`
      select id, name from moodboards where script_id = ${scriptId}::uuid order by name, id`;
    if (boards.length > 0) {
      return reply.code(409).send({
        error: 'moodboards still reference this script; delete or re-point them first',
        moodboards: boards,
      });
    }

    const rowsRemoved = await countRemoved(tx, scriptId);
    const unlinked = await countUnlinked(tx, scriptId);

    // Objects first (see the header). Garment images are per-script and never
    // shared; each goes.
    const images = await tx<{ storage_key: string }[]>`
      select storage_key from costume_images where script_id = ${scriptId}::uuid order by storage_key`;
    let objectsDeleted = 0;
    let objectsKept = 0;
    for (const image of images) {
      await storage.delete(image.storage_key);
      objectsDeleted += 1;
    }
    if (script.storage_key !== null) {
      const [ref] = await tx<{ n: number }[]>`
        select count(*)::int as n from moodboard_images where storage_key = ${script.storage_key}`;
      if ((ref?.n ?? 0) > 0) {
        objectsKept += 1;
      } else {
        await storage.delete(script.storage_key);
        objectsDeleted += 1;
      }
    }

    await tx`delete from scripts where id = ${scriptId}::uuid`;

    const ip = IP.test(request.ip) ? request.ip : null;
    await tx`
      insert into deletion_audit (
        org_id, kind, target_id, project_id, target_label, rows_removed,
        objects_deleted, objects_kept, reason, created_by, request_ip
      ) values (
        ${membership.orgId}::uuid, 'script', ${scriptId}::uuid, ${script.project_id}::uuid,
        ${script.filename ?? scriptId}, ${tx.json(rowsRemoved)},
        ${objectsDeleted}, ${objectsKept}, ${reason}, ${membership.userId}::uuid, ${ip}::inet
      )`;

    return {
      id: scriptId,
      projectId: script.project_id,
      filename: script.filename,
      rowsRemoved,
      unlinked,
      objectsDeleted,
      objectsKept,
    };
  }));
}
