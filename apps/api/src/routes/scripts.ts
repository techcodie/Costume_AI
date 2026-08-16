/**
 * Upload, parse, persist, read back. Unit 2.
 *
 * PARSING IS INLINE, deliberately. A feature parses in well under a second —
 * pure CPU, no network — so a synchronous 202 is honest here. The queue arrives
 * with the LLM stage, which is where the seconds are (architecture.md §1.1
 * splits exactly these two SLOs). Building the queue now would be infrastructure
 * with nothing slow to put in it.
 */
import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';


import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { isParseError, mapParseError } from '../parse-errors.js';
import { insertScenes, parseAndPersist } from '../persist.js';
import { isStale, reparseScript, PARSER_VERSION } from '../reparse.js';
import { StorageObjectMissingError, type Storage } from '../storage.js';
import { decodeCursor, encodeCursor } from './projects.js';
import { AlreadyAnalysed, analyseScript, jobFor, PROMPT_VERSION } from '../analyse.js';
import { applyOperations } from '../breakdown/apply.js';
import { appendOperation, readLog } from '../breakdown/store.js';
import type { Operation, OperationBody, SceneRef } from '../breakdown/types.js';
import { defaultProviderName, ProviderUnavailableError } from '@costume/llm';

/**
 * Everything the scene card renders, in one query.
 *
 * The cast comes back as an aggregated JSON array rather than a second round
 * trip per scene: a 134-scene feature would otherwise be 135 queries, and the
 * costume-relevant fact — who is PHYSICALLY PRESENT versus heard only — is on
 * the join row, so it has to come from here.
 *
 * `mood_tag` and `mood_label` are joined from the CURRENT analysis and will be
 * null for every scene today: nothing has analysed anything. The columns are
 * selected anyway so the shape does not change on the day they light up.
 */
function sceneColumns(tx: OrgTx) {
  return tx`
  s.id, s.script_id, s.scene_index, s.display_number, s.slug, s.int_ext, s.location,
  -- Identity the operation log matches on. Sent to the client too: an edit
  -- layer the client cannot reason about is one it has to guess at.
  s.fingerprint, s.slug_fingerprint, s.slug_occurrence,
  s.time_of_day, s.time_of_day_raw, s.time_of_day_inherited,
  s.page_start, s.page_end, s.printed_page_start, s.printed_page_end,
  s.eighths, s.eighths_source, s.omitted, s.scene_kind, s.intercut_with,
  s.revision_marked, s.boundary_rule_id, s.location_parts,
  -- The scene TEXT and the parser's classification of it. The detail panel is
  -- where a costume director actually reads the scene, and until it existed
  -- there was nowhere to do that at all.
  s.body, s.body_elements,
  (select coalesce(json_agg(json_build_object(
       'cue', sc.cue, 'speaking', sc.speaking,
       'physicallyPresent', sc.physically_present, 'extensions', sc.extensions
     ) order by sc.first_line_index nulls last, sc.cue), '[]'::json)
   from scene_characters sc where sc.scene_id = s.id) as characters,
  -- THE WHOLE METADATA ROW, on the SAME endpoint as the scene.
  --
  -- A parallel /metadata endpoint would be two views of one thing, which is
  -- exactly how the header once said 1 scene while the contact sheet showed
  -- 85. One query, one answer, and NULL where nothing has been generated —
  -- which is a state the UI must render, not an absence it can ignore.
  --
  -- present_characters is deliberately NOT selected. It is stored and measured
  -- unreliable; see docs/parser-design.md §7. Not sending it is what stops it
  -- being rendered by accident.
  (select json_build_object(
     'moodTag', a.mood_tag,
     'moodDeclined', a.mood_declined,
     'moodLabel', a.mood_label,
     'moodConfidence', a.mood_confidence,
     'settingType', a.setting_type,
     'weather', a.weather,
     'backgroundCount', a.background_count,
     'continuityNotes', a.continuity_notes,
     'costumeBrief', a.costume_brief,
     'provider', a.provider,
     'model', a.model,
     'promptVersion', a.prompt_version,
     'parserVersion', a.parser_version,
     'tokensIn', a.tokens_in,
     'tokensOut', a.tokens_out,
     'costUsd', a.cost_usd,
     'status', a.status,
     'generatedAt', to_json(a.created_at)#>>'{}'
   ) from scene_analyses a
   where a.scene_id = s.id and a.is_current limit 1) as metadata,
  (select a.mood_tag from scene_analyses a
   where a.scene_id = s.id and a.is_current limit 1) as mood_tag,
  (select a.mood_label from scene_analyses a
   where a.scene_id = s.id and a.is_current limit 1) as mood_label`;
}

const SHA256 = /^[0-9a-f]{64}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

interface CreateScriptBody {
  storageKey?: string;
  sha256?: string;
  filename?: string;
  mime?: string;
  password?: string;
}

/**
 * Replay a previous response for a repeated Idempotency-Key.
 *
 * Returns the stored response, or null when this key is new. A key reused with
 * a DIFFERENT request body is a client bug, and replaying the old answer would
 * hide it — that case is a 409.
 */
async function replay(
  tx: OrgTx,
  key: string,
  requestHash: string,
): Promise<{ statusCode: number; response: unknown } | 'conflict' | null> {
  // No org_id predicate: the policy already scopes this to the caller's org,
  // and a second copy of the rule here would keep working on the day RLS is
  // misconfigured — which is exactly when it should stop. The guard in
  // test/api.test.ts caught this on the first draft of this file.
  const rows = await tx<{ request_hash: string; status_code: number; response: unknown }[]>`
    select request_hash, status_code, response
    from idempotency_keys
    where key = ${key} and expires_at > now()`;
  const row = rows[0];
  if (row === undefined) return null;
  if (row.request_hash !== requestHash) return 'conflict';
  return { statusCode: row.status_code, response: row.response };
}

async function remember(
  tx: OrgTx,
  orgId: string,
  key: string,
  requestHash: string,
  statusCode: number,
  response: unknown,
): Promise<void> {
  await tx`
    insert into idempotency_keys (org_id, key, request_hash, status_code, response)
    values (${orgId}::uuid, ${key}, ${requestHash}, ${statusCode}, ${tx.json(response as never)})
    on conflict (org_id, key) do nothing`;
}

export function registerScripts(
  app: FastifyInstance,
  orgRoute: OrgRouteWrapper,
  storage: Storage,
): void {
  /**
   * POST /v1/projects/:id/uploads -> a presigned PUT.
   *
   * The response is a URL the BROWSER uses. No file byte ever reaches this
   * process, on this route or any other.
   */
  app.post('/v1/projects/:id/uploads', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });

    const body = (request.body ?? {}) as { sha256?: string };
    if (typeof body.sha256 !== 'string' || !SHA256.test(body.sha256)) {
      // The client hashes before uploading. That is what makes the storage key
      // content-addressed, so the same file twice is the same object.
      return reply.code(400).send({ error: 'sha256 must be a 64-character hex digest' });
    }

    // Confirm the project exists AND is ours. RLS does the second half: a
    // project in another org simply is not there, so this is one query rather
    // than a lookup plus an ownership check that could disagree with it.
    const project = await tx<{ id: string; org_id: string }[]>`
      select id, org_id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const upload = storage.presignUpload(project[0].org_id, projectId, body.sha256);
    return reply.code(200).send(upload);
  }));

  /**
   * POST /v1/projects/:id/scripts -> 202, the script row.
   *
   * Idempotency-Key required. Two clicks 40ms apart on hotel wifi must not
   * produce two breakdowns and two bills.
   */
  app.post('/v1/projects/:id/scripts', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });

    const key = request.headers['idempotency-key'];
    if (typeof key !== 'string' || key.trim() === '') {
      return reply.code(400).send({
        error: 'Idempotency-Key header is required',
        detail:
          'Generate one per user action and reuse it on retries. Without it a dropped ' +
          'response is indistinguishable from a dropped request, and retrying produces a ' +
          'second breakdown and a second bill.',
      });
    }

    const body = (request.body ?? {}) as CreateScriptBody;
    if (typeof body.storageKey !== 'string' || body.storageKey === '') {
      return reply.code(400).send({ error: 'storageKey is required' });
    }
    if (typeof body.sha256 !== 'string' || !SHA256.test(body.sha256)) {
      return reply.code(400).send({ error: 'sha256 must be a 64-character hex digest' });
    }

    const requestHash = createHash('sha256')
      .update(JSON.stringify({ projectId, storageKey: body.storageKey, sha256: body.sha256 }))
      .digest('hex');

    const previous = await replay(tx, key, requestHash);
    if (previous === 'conflict') {
      return reply.code(409).send({
        error: 'idempotency key reused with a different request',
        detail: 'Use a fresh Idempotency-Key for a different upload.',
      });
    }
    if (previous !== null) {
      // Byte-identical replay. `Idempotent-Replay` so a client can tell the
      // difference when debugging, without the body changing.
      return reply.code(previous.statusCode).header('idempotent-replay', 'true')
        .send(previous.response);
    }

    const project = await tx<{ id: string }[]>`
      select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    // SAME FILE, SAME PROJECT — return what we already have.
    //
    // A different question from the idempotency key. That is "the same request
    // twice"; this is "the same script again", possibly weeks later from a
    // different person. Re-parsing would produce a second breakdown of
    // identical content and bill for it.
    const existing = await tx<ExistingScript[]>`
      select id, scene_count, page_count, status from scripts
      where project_id = ${projectId}::uuid and sha256 = ${body.sha256}`;
    if (existing[0] !== undefined) {
      const payload = {
        scriptId: existing[0].id,
        status: existing[0].status,
        sceneCount: existing[0].scene_count,
        duplicateOf: 'sha256',
      };
      await remember(tx, membership.orgId, key, requestHash, 200, payload);
      return reply.code(200).send(payload);
    }

    let bytes: Uint8Array;
    try {
      bytes = await storage.get(body.storageKey);
    } catch (error) {
      if (error instanceof StorageObjectMissingError) {
        return reply.code(409).send({
          error: 'the uploaded object is not readable',
          detail:
            'The upload may not have completed, or the presigned URL expired before it ' +
            'finished. Request a new upload URL and send the file again.',
        });
      }
      throw error;
    }

    // The client TELLS us a hash; storage does not. Verifying here is what
    // makes de-duplication by sha256 safe — otherwise a client could claim any
    // digest and collide with somebody else's script inside the project.
    const actual = createHash('sha256').update(bytes).digest('hex');
    if (actual !== body.sha256.toLowerCase()) {
      return reply.code(400).send({
        error: 'sha256 does not match the stored object',
        detail: 'The file changed between hashing and upload, or the digest was computed ' +
          'over different bytes. Re-hash the file and upload again.',
      });
    }

    try {
      const { result, persisted } = await parseAndPersist(tx, {
        orgId: membership.orgId,
        projectId,
        storageKey: body.storageKey,
        sha256: actual,
        filename: body.filename ?? null,
        mime: body.mime ?? null,
        bytes,
        password: body.password,
      });

      const payload = {
        scriptId: persisted.scriptId,
        status: 'ready',
        sceneCount: persisted.sceneCount,
        characterCount: persisted.characterCount,
        pageCount: result.pageCount,
        warnings: result.warnings,
      };
      await remember(tx, membership.orgId, key, requestHash, 202, payload);
      return reply.code(202).send(payload);
    } catch (error) {
      if (isParseError(error)) {
        // THROWN, not returned. Returning here would let the transaction COMMIT
        // — and with it the idempotency row and anything already inserted. The
        // whole point is that a failed parse leaves nothing behind, so the
        // failure has to propagate out of the transaction callback and be
        // rendered after the rollback.
        throw new ParseFailure(error);
      }
      throw error;
    }
  }));

  /**
   * PATCH /v1/scripts/:id/reparse — run the CURRENT parser over the stored file.
   *
   * The bytes are already in storage; nothing is re-uploaded. The de-duplication
   * rule is unchanged — the same file in the same project still must not become
   * a second script row — and what changes is that the same script can be parsed
   * again, which is what makes a parser fix reach a breakdown that predates it.
   */
  app.patch('/v1/scripts/:id/reparse', orgRoute(async ({ tx, membership, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });

    const rows = await tx<{ id: string; project_id: string; storage_key: string | null }[]>`
      select id, project_id, storage_key from scripts where id = ${scriptId}::uuid`;
    const script = rows[0];
    // 404, not 403 — another org's script does not exist to this caller.
    if (script === undefined) return reply.code(404).send({ error: 'script not found' });
    if (script.storage_key === null || script.storage_key === '') {
      return reply.code(409).send({
        error: 'this script has no stored file',
        detail: 'It was created before the file was retained, so there is nothing to re-read. ' +
          'Upload it again to get a fresh breakdown.',
      });
    }

    let bytes: Uint8Array;
    try {
      bytes = await storage.get(script.storage_key);
    } catch (error) {
      if (error instanceof StorageObjectMissingError) {
        return reply.code(409).send({
          error: 'the stored file is not readable',
          detail: 'The object is missing from storage. Upload the script again.',
        });
      }
      throw error;
    }

    const body = (request.body ?? {}) as { password?: string };
    try {
      const { outcome } = await reparseScript(tx, {
        orgId: membership.orgId,
        scriptId,
        projectId: script.project_id,
        storageKey: script.storage_key,
        bytes,
        password: body.password,
        insertScenes,
      });
      return reply.code(200).send(outcome);
    } catch (error) {
      // Thrown, not returned: the transaction must roll back so a failed
      // re-parse leaves the EXISTING breakdown intact rather than deleting it.
      if (isParseError(error)) throw new ParseFailure(error);
      throw error;
    }
  }));

  /** GET /v1/scripts/:id — status, counts, parse_profile, warnings. */
  app.get('/v1/scripts/:id', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });

    const rows = await tx<ScriptRow[]>`
      select id, project_id, filename, status, source_format, parser_version,
             page_count, scene_count, truncated, parse_profile, warnings, error
      from scripts where id = ${scriptId}::uuid`;
    const script = rows[0];
    // 404, not 403. Another org's script does not exist as far as this caller
    // is concerned, and saying "forbidden" would confirm the id is real.
    if (script === undefined) return reply.code(404).send({ error: 'script not found' });

    return {
      id: script.id,
      projectId: script.project_id,
      filename: script.filename,
      status: script.status,
      sourceFormat: script.source_format,
      parserVersion: script.parser_version,
      /**
       * The parser running NOW, and whether this breakdown predates it.
       *
       * Sent on every script so the client never has to know a version number
       * to ask the question. Without it a user sees a wrong breakdown, we ship
       * a fix, and they never find out — which is precisely what happened.
       */
      currentParserVersion: PARSER_VERSION,
      stale: isStale(script.parser_version),
      pageCount: script.page_count,
      sceneCount: script.scene_count,
      truncated: script.truncated,
      parseProfile: script.parse_profile,
      // The G2 fix reaching the client. A parse the parser is unsure about must
      // not arrive looking identical to a confident one.
      warnings: script.warnings ?? [],
      error: script.error,
    };
  }));

  /**
   * GET /v1/projects/:id/scripts — the drafts in this project, newest first.
   *
   * Multiple scripts per project is the NORMAL case: a revision is a new
   * script, and the old draft stays. This is what makes that navigable.
   */
  app.get('/v1/projects/:id/scripts', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });

    const rows = await tx<ScriptListRow[]>`
      select id, filename, status, source_format, page_count, scene_count,
             parser_version, to_json(created_at)#>>'{}' as created_at
      from scripts where project_id = ${projectId}::uuid
      order by created_at desc, id desc`;
    return {
      scripts: rows.map((r) => ({
        id: r.id,
        filename: r.filename,
        status: r.status,
        sourceFormat: r.source_format,
        pageCount: r.page_count,
        sceneCount: r.scene_count,
        uploadedAt: r.created_at,
        parserVersion: r.parser_version,
        stale: isStale(r.parser_version),
      })),
    };
  }));

  /**
   * GET /v1/scripts/:id/scenes — the scenes OF ONE SCRIPT.
   *
   * This replaced a project-scoped route, and the replacement is a correctness
   * fix rather than a refactor. Scenes belong to a script; a project holds
   * every draft ever uploaded. Asking a project for "its scenes" returned the
   * union across drafts — so a second upload produced a contact sheet of 85
   * scenes, being 84 from draft one plus 1 from draft two, while the header
   * read "1 scenes" from the script row.
   *
   * That mismatch was the tell, and it is now impossible to express: there is
   * no endpoint that returns scenes across scripts, because no caller wants
   * one. Old drafts are untouched — a revision is a new script, not a
   * replacement.
   */
  app.get('/v1/scripts/:id/scenes', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });

    const query = request.query as { cursor?: string; limit?: string };
    const limit = Math.min(
      MAX_LIMIT,
      Math.max(1, Number.parseInt(query.limit ?? `${DEFAULT_LIMIT}`, 10) || DEFAULT_LIMIT),
    );

    let cursor: { id: string } | null = null;
    if (query.cursor !== undefined && query.cursor !== '') {
      cursor = decodeCursor(query.cursor);
      if (cursor === null) return reply.code(400).send({ error: 'malformed cursor' });
    }

    // 404 before listing: a script in another org does not exist to this
    // caller, and an empty scene list would be the wrong answer to that.
    const script = await tx<{ id: string }[]>`
      select id from scripts where id = ${scriptId}::uuid`;
    if (script[0] === undefined) return reply.code(404).send({ error: 'script not found' });

    /**
     * THE WHOLE SCRIPT IS LOADED, THE LOG IS APPLIED, AND THE RESULT IS
     * PAGINATED — in that order, and the order is the point.
     *
     * Applying operations to a PAGE would be wrong in a way nobody would see
     * for months: a merge whose constituents straddle the page boundary has
     * one scene in this page and one in the next, so page 1 reports
     * `not_adjacent` and page 2 reports `scene_not_found`. Two different wrong
     * answers to one question, both plausible, neither an error.
     *
     * The cost is a full scan per request. At 112 scenes for a feature and
     * ~1,500 for a series that is nothing; when it stops being nothing the fix
     * is a materialised breakdown, not a page-wise apply.
     *
     * Ordered by order_key — the USER's order — not scene_index, which is
     * where the parser found them.
     */
    const rows = await tx<SceneRow[]>`
      select ${sceneColumns(tx)}
      from scenes s
      where script_id = ${scriptId}::uuid
      order by order_key asc, id asc`;

    const log = await readLog(tx, scriptId);
    const breakdown = applyOperations(rows.map(toScene), log);

    // A cursor names a scene in the BREAKDOWN, which may be a merged scene.
    // Merged ids are derived from their constituents, so a cursor stays valid
    // across a re-parse that did not change those scenes.
    let from = 0;
    if (cursor !== null) {
      const at = breakdown.scenes.findIndex((s) => s.id === cursor.id);
      if (at === -1) {
        return reply.code(400).send({
          error: 'cursor does not name a scene in this breakdown',
          detail: 'The breakdown changed under the cursor — most likely a merge. Restart the listing.',
        });
      }
      from = at + 1;
    }
    const page = breakdown.scenes.slice(from, from + limit);
    const last = page[page.length - 1];
    const hasMore = from + limit < breakdown.scenes.length;

    /**
     * PER-SCRIPT METADATA SUMMARY, on the same response.
     *
     * Computed over the WHOLE script rather than the page, because "does this
     * script have metadata" is a property of the script and a paginated answer
     * to it would change with the page size. That is the scene-count bug's
     * shape: one question, two answers, depending where you looked.
     */
    const [summary] = await tx<{
      generated: number; total: number; cost: string | null;
      providers: string[]; prompt_versions: string[]; parser_versions: (string | null)[];
    }[]>`
      select
        count(a.id)::int as generated,
        (select count(*)::int from scenes where script_id = ${scriptId}::uuid) as total,
        sum(a.cost_usd) as cost,
        coalesce(array_agg(distinct a.provider) filter (where a.provider is not null), '{}') as providers,
        coalesce(array_agg(distinct a.prompt_version) filter (where a.prompt_version is not null), '{}') as prompt_versions,
        coalesce(array_agg(distinct a.parser_version), '{}') as parser_versions
      from scenes s
      left join scene_analyses a on a.scene_id = s.id and a.is_current
      where s.script_id = ${scriptId}::uuid`;

    const scriptRow = await tx<{ parser_version: string }[]>`
      select parser_version from scripts where id = ${scriptId}::uuid`;
    const currentParser = scriptRow[0]?.parser_version ?? null;
    const parserVersions = (summary?.parser_versions ?? []).filter((v): v is string => v !== null);
    const promptVersions = summary?.prompt_versions ?? [];

    return {
      scriptId,
      scenes: page,
      nextCursor: hasMore && last !== undefined ? encodeCursor({ id: last.id }) : null,
      /**
       * THE EDIT LAYER, reported alongside the scenes it produced.
       *
       * `conflicts` is entries in the log that could not be applied to this
       * parse — a merge whose scenes were cut or moved apart in a revision.
       * They are reported, never dropped: a merge that silently vanishes is a
       * costume director's work disappearing with no event to point at.
       */
      operations: {
        total: log.length,
        applied: breakdown.applied,
        conflicts: breakdown.conflicts,
      },
      /**
       * Everything the UI needs to say WHAT it is showing and whether to
       * believe it. Staleness is a COMPARISON reported here rather than an
       * assumption made in the client — the lesson from a PARSER_VERSION that
       * never moved and therefore asserted freshness it did not have.
       */
      metadataSummary: {
        exists: breakdown.scenes.some((s) => s.metadata !== null),
        /**
         * Counted over the BREAKDOWN, not over the scene rows.
         *
         * A merged scene has no metadata — its constituents' briefs describe
         * something that no longer exists — so a SQL count of analysis rows
         * would say "112 of 111 analysed". One question, one answer, and it
         * comes from the same array the contact sheet renders.
         */
        scenesWithMetadata: breakdown.scenes.filter((s) => s.metadata !== null).length,
        scenesTotal: breakdown.scenes.length,
        /** null is UNKNOWN cost, never zero. See ProviderResult.costUsd. */
        costUsd: summary?.cost === null || summary?.cost === undefined ? null : Number(summary.cost),
        providers: summary?.providers ?? [],
        promptVersions,
        parserVersions,
        currentPromptVersion: PROMPT_VERSION,
        currentParserVersion: currentParser,
        /** Generated by a prompt that is no longer the one we run. */
        stalePrompt: promptVersions.some((v) => v !== PROMPT_VERSION),
        /**
         * Generated against a parse that has since changed. A re-parse can move
         * boundaries, so this metadata may describe a scene that no longer says
         * what it said. Reported, not resolved.
         */
        staleParser:
          currentParser !== null && parserVersions.some((v) => v !== currentParser),
        /** A FAKE run must never be mistaken for a real one, anywhere. */
        anyFake: (summary?.providers ?? []).includes('fake'),
      },
    };
  }));

  /**
   * GET /v1/scripts/:id/operations -> the edit log, oldest first.
   *
   * The log is the audit trail: who merged what, when, and what was undone.
   * Undone entries are RETURNED, not filtered — "they merged 9 and 10 and then
   * changed their mind" is the fact this table exists to keep.
   */
  app.get('/v1/scripts/:id/operations', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const script = await tx<{ id: string }[]>`
      select id from scripts where id = ${scriptId}::uuid`;
    if (script[0] === undefined) return reply.code(404).send({ error: 'script not found' });
    return { scriptId, operations: await readLog(tx, scriptId) };
  }));

  /**
   * POST /v1/scripts/:id/operations -> append one entry.
   *
   * Body is `{ kind: "merge", sceneIds: [...] }` or `{ kind: "undo", undoes: n }`.
   *
   * ── THE CLIENT SENDS IDS; THE LOG STORES REFS ──
   *
   * Scene ids are what the client has on screen, and they are per-parse. The
   * translation to re-parse-stable refs happens here, at the edge, once.
   *
   * ── A REFUSED MERGE IS NOT WRITTEN ──
   *
   * The operation is applied to a COPY of the current breakdown first. If that
   * produces a conflict, the request is refused with the conflict's own message
   * and nothing is appended: the log is for decisions that took effect, and a
   * log full of entries that never applied is a log nobody can read.
   *
   * Validating by simulation rather than by a second set of checks is
   * deliberate. A hand-written "are these adjacent" here would be a second
   * implementation of the rule, free to disagree with the one that actually
   * renders — and the disagreement would show up as a merge the API accepted
   * and the breakdown then refused to perform.
   */
  app.post('/v1/scripts/:id/operations', orgRoute(async ({ tx, membership, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });

    const script = await tx<{ id: string; project_id: string }[]>`
      select id, project_id from scripts where id = ${scriptId}::uuid`;
    const scriptRow = script[0];
    if (scriptRow === undefined) return reply.code(404).send({ error: 'script not found' });

    const input = request.body as { kind?: unknown; sceneIds?: unknown; undoes?: unknown } | null;
    if (input === null || typeof input !== 'object') {
      return reply.code(400).send({ error: 'body must be an object' });
    }

    const rows = await tx<SceneRow[]>`
      select ${sceneColumns(tx)}
      from scenes s
      where script_id = ${scriptId}::uuid
      order by order_key asc, id asc`;
    const log = await readLog(tx, scriptId);
    const current = applyOperations(rows.map(toScene), log);
    const nextSeq = log.reduce((m, o) => Math.max(m, o.seq), 0) + 1;

    let body: OperationBody;

    if (input.kind === 'merge') {
      const ids = input.sceneIds;
      if (!Array.isArray(ids) || ids.some((v) => typeof v !== 'string')) {
        return reply.code(400).send({ error: 'sceneIds must be an array of strings' });
      }
      if (ids.length < 2) {
        return reply.code(400).send({
          error: 'a merge needs at least two scenes',
          detail: `received ${ids.length}`,
        });
      }

      /*
       * Flatten to PARSED refs.
       *
       * A selected scene may already be merged, in which case its id is
       * synthetic and has no row. Its constituents already carry their refs, so
       * they are expanded here and the log never names a synthetic id — which
       * is what keeps every entry readable without replaying the ones before it.
       */
      const targets: SceneRef[] = [];
      const unknown: string[] = [];
      for (const id of ids as string[]) {
        const found = current.scenes.find((s) => s.id === id);
        if (found === undefined) { unknown.push(id); continue; }
        if (found.isMerged && found.mergedFrom !== null) {
          for (const c of found.mergedFrom) {
            targets.push({
              fingerprint: c.fingerprint,
              slugFingerprint: c.slugFingerprint,
              slugOccurrence: c.slugOccurrence,
              index: c.index,
              displayNumber: c.displayNumber,
              slug: c.slug,
            });
          }
        } else {
          targets.push({
            fingerprint: found.fingerprint,
            slugFingerprint: found.slugFingerprint,
            slugOccurrence: found.slugOccurrence,
            index: found.index,
            displayNumber: found.displayNumber,
            slug: found.slug,
          });
        }
      }
      if (unknown.length > 0) {
        return reply.code(400).send({
          error: 'scene not in this breakdown',
          detail: `unknown scene id(s): ${unknown.join(", ")}`,
        });
      }
      body = { kind: 'merge', targets };
    } else if (input.kind === 'add') {
      const { afterSceneId, slug, body: text } = input as {
        afterSceneId?: unknown; slug?: unknown; body?: unknown;
      };
      if (typeof slug !== 'string' || slug.trim() === '') {
        return reply.code(400).send({ error: 'slug is required' });
      }
      if (typeof text !== 'string') {
        return reply.code(400).send({ error: 'body must be a string' });
      }
      // null anchors at the very top — the one position no scene can name.
      let after: SceneRef | null = null;
      if (afterSceneId !== null && afterSceneId !== undefined) {
        if (typeof afterSceneId !== 'string') {
          return reply.code(400).send({ error: 'afterSceneId must be a string or null' });
        }
        const anchor = current.scenes.find((s) => s.id === afterSceneId);
        if (anchor === undefined) {
          return reply.code(400).send({ error: 'scene not in this breakdown', detail: afterSceneId });
        }
        // An added scene has no parsed identity to anchor to, so it cannot be
        // an anchor itself. Refused with a reason rather than accepted and
        // then failing to replay.
        if (anchor.origin === 'added') {
          return reply.code(409).send({
            error: 'anchor_not_parsed',
            message:
              'A scene can only be added after a scene the parser found. '
              + 'Anchor it to the parsed scene before this one.',
          });
        }
        const parts = anchor.isMerged && anchor.mergedFrom !== null
          ? anchor.mergedFrom
          : [anchor];
        const last = parts[parts.length - 1];
        if (last === undefined) {
          return reply.code(400).send({ error: 'anchor has no parsed scenes' });
        }
        after = {
          fingerprint: last.fingerprint,
          slugFingerprint: last.slugFingerprint,
          slugOccurrence: last.slugOccurrence,
          index: last.index,
          displayNumber: last.displayNumber,
          slug: last.slug,
        };
      }
      body = { kind: 'add', after, slug: slug.trim(), body: text };
    } else if (input.kind === 'approve') {
      const { sceneId } = input as { sceneId?: unknown };
      if (typeof sceneId !== 'string') {
        return reply.code(400).send({ error: 'sceneId is required' });
      }
      const target = current.scenes.find((s) => s.id === sceneId);
      if (target === undefined) {
        return reply.code(400).send({ error: 'scene not in this breakdown', detail: sceneId });
      }
      if (target.origin === 'added') {
        return reply.code(409).send({
          error: 'cannot_approve_added',
          message:
            'An added scene has no parsed identity to record an approval against yet. '
            + 'Approving one is not built.',
        });
      }
      /*
       * THE EXACT CONSTITUENT SET, not the scene id.
       *
       * This is what makes an approval fail to survive a later merge without
       * any code saying so: the entry names {9}, the merged scene is {9, 10},
       * and set equality does the rest.
       */
      const parts = target.isMerged && target.mergedFrom !== null ? target.mergedFrom : [target];
      body = {
        kind: 'approve',
        targets: parts.map((c) => ({
          fingerprint: c.fingerprint,
          slugFingerprint: c.slugFingerprint,
          slugOccurrence: c.slugOccurrence,
          index: c.index,
          displayNumber: c.displayNumber,
          slug: c.slug,
        })),
      };
    } else if (input.kind === 'undo') {
      const undoes = input.undoes;
      if (typeof undoes !== 'number' || !Number.isInteger(undoes) || undoes < 1) {
        return reply.code(400).send({ error: 'undoes must be a positive integer seq' });
      }
      body = { kind: 'undo', undoes };
    } else {
      return reply.code(400).send({
        error: 'unsupported operation kind',
        detail: 'merge, undo, add and approve are implemented; override is declared but not built',
      });
    }

    // Simulate before writing.
    const candidate: Operation = {
      seq: nextSeq, body, createdBy: membership.userId, createdAt: new Date().toISOString(),
    };
    const trial = applyOperations(rows.map(toScene), [...log, candidate]);
    const refused = trial.conflicts.find((c) => c.seq === nextSeq);
    if (refused !== undefined) {
      // 409, not 400: the request is well formed and would have been valid
      // against a different breakdown. The reason is the conflict's own
      // message, so the UI never has to invent one.
      return reply.code(409).send({
        error: refused.code,
        message: refused.message,
        targets: refused.targets,
      });
    }

    const appended = await appendOperation(
      tx,
      {
        orgId: membership.orgId,
        projectId: scriptRow.project_id,
        scriptId,
        userId: membership.userId,
      },
      body,
    );

    return reply.code(201).send({
      operation: appended,
      /** The counts the header shows, so the client need not refetch to update. */
      sceneCount: trial.scenes.length,
      previousSceneCount: current.scenes.length,
      conflicts: trial.conflicts,
    });
  }));

  /**
   * POST /v1/scripts/:id/analyse -> 202 with the job.
   *
   * Synchronous today: a 112-scene script is ~14 calls and under a minute, and
   * the response returns when the work is done. GET polls for a client that
   * disconnects. BullMQ when concurrency is real, not before.
   */
  app.post('/v1/scripts/:id/analyse', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });

    const script = await tx<{ id: string }[]>`
      select id from scripts where id = ${scriptId}::uuid`;
    if (script[0] === undefined) return reply.code(404).send({ error: 'script not found' });

    const force = (request.query as { force?: string }).force === 'true';
    const providerName = defaultProviderName();

    try {
      const job = await analyseScript(tx, {
        orgId: (request.headers['x-org-id'] as string), scriptId, providerName, force,
      });
      return reply.code(202).send({ job });
    } catch (error) {
      if (error instanceof AlreadyAnalysed) {
        // 409, WITH the cost of the run that already happened, so a UI can say
        // "this exists and cost $x" instead of spending again to find out.
        return reply.code(409).send({
          error: 'already analysed',
          costUsd: error.costUsd,
          detail:
            'This script already has metadata. Re-generating spends money again — ' +
            'pass ?force=true to do it deliberately.',
        });
      }
      if (error instanceof ProviderUnavailableError) {
        return reply.code(503).send({ error: 'provider unavailable', detail: error.message });
      }
      throw error;
    }
  }));

  /** GET /v1/scripts/:id/analyse — poll. In-memory, so null after a restart. */
  app.get('/v1/scripts/:id/analyse', orgRoute(async ({ request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const job = jobFor(scriptId);
    if (job === null) return reply.code(404).send({ error: 'no job for this script' });
    return { job };
  }));
}

/** One row to the shape the client renders. */
function toScene(s: SceneRow) {
  return {
    id: s.id,
    scriptId: s.script_id,
    index: s.scene_index,
    fingerprint: s.fingerprint,
    slugFingerprint: s.slug_fingerprint,
    slugOccurrence: s.slug_occurrence,
    displayNumber: s.display_number,
    slug: s.slug,
    intExt: s.int_ext,
    location: s.location,
    // EVERY segment, not just the first. Grouping every scene at STATE
    // HOSPITAL is how a breakdown is scheduled, and a rejoined
    // "ADMINISTRATION - THIRD FLOOR" cannot be re-split — a segment is free
    // to contain a hyphen of its own.
    locationParts: s.location_parts ?? [],
    timeOfDay: s.time_of_day,
    // Exactly as printed. "MAGIC HOUR" is a costume decision in a way
    // "DUSK" is not, and normalisation is lossy in precisely that way.
    timeOfDayRaw: s.time_of_day_raw,
    // An inherited value is only as good as the chain behind it.
    timeOfDayInherited: s.time_of_day_inherited,
    pageStart: s.page_start,
    pageEnd: s.page_end,
    printedPageStart: s.printed_page_start,
    printedPageEnd: s.printed_page_end,
    eighths: s.eighths,
    // Never sent without its source. An estimate presented as a measurement
    // is a day of shooting nobody costed.
    eighthsSource: s.eighths_source,
    omitted: s.omitted,
    sceneKind: s.scene_kind,
    // An intercut's characters are NOT all at the heading's location.
    intercutWith: s.intercut_with ?? [],
    revisionMarked: s.revision_marked,
    boundaryRuleId: s.boundary_rule_id,
    // Speaking vs physically present: a (V.O.) character needs no costume,
    // and a flat count cannot say so.
    characters: s.characters ?? [],
    body: s.body,
    bodyElements: s.body_elements ?? [],
    // Kept for the card, which reads only the mood. The panel reads `metadata`.
    moodTag: s.mood_tag,
    moodLabel: s.mood_label,
    /**
     * The whole generated row, or NULL where nothing has been generated.
     *
     * Null is a STATE the UI renders ("not analysed"), never an absence it
     * quietly skips — the same reason the mood chip shows a visible hole
     * rather than nothing at all.
     */
    metadata: s.metadata ?? null,
  };
}

interface ScriptListRow {
  id: string;
  filename: string | null;
  status: string;
  parser_version: string;
  source_format: string;
  page_count: number | null;
  scene_count: number | null;
  created_at: string;
}

/**
 * Carries a ParseError out through the transaction so the rollback happens
 * first and the HTTP mapping happens after. Rendering inside the callback would
 * commit the very rows the failure is supposed to discard.
 */
export class ParseFailure extends Error {
  readonly parseError: unknown;
  constructor(parseError: unknown) {
    super('parse failed');
    this.name = 'ParseFailure';
    this.parseError = parseError;
  }
}

export function renderParseFailure(error: ParseFailure, reply: FastifyReply): FastifyReply {
  const mapped = mapParseError(error.parseError as Parameters<typeof mapParseError>[0]);
  return reply.code(mapped.status).send({
    error: mapped.code,
    message: mapped.message,
    retryable: mapped.retryable,
  });
}

interface ExistingScript {
  id: string;
  scene_count: number | null;
  page_count: number | null;
  status: string;
}

interface ScriptRow {
  id: string;
  project_id: string;
  filename: string | null;
  status: string;
  source_format: string;
  parser_version: string;
  page_count: number | null;
  scene_count: number | null;
  truncated: boolean;
  parse_profile: unknown;
  warnings: unknown;
  error: unknown;
}

interface SceneRow {
  id: string;
  script_id: string;
  scene_index: number;
  /** Identity for the operation log. Per-CONTENT, so it survives a re-parse. */
  fingerprint: string;
  slug_fingerprint: string;
  slug_occurrence: number;
  display_number: string | null;
  slug: string;
  int_ext: string | null;
  location: string | null;
  time_of_day: string | null;
  time_of_day_raw: string | null;
  time_of_day_inherited: boolean;
  page_start: number | null;
  page_end: number | null;
  printed_page_start: string | null;
  printed_page_end: string | null;
  eighths: number | null;
  /**
   * Narrowed against the database, not by hope: `scenes_eighths_source_valid`
   * restricts the column to these two values, and `scenes_eighths_needs_source`
   * makes (eighths IS NULL) = (eighths_source IS NULL). The merged figure
   * upholds the same pairing — an unknown length carries an unknown source.
   */
  eighths_source: 'measured' | 'estimated' | null;
  omitted: boolean;
  scene_kind: string;
  intercut_with: string[] | null;
  revision_marked: boolean;
  boundary_rule_id: string;
  location_parts: string[] | null;
  body: string;
  body_elements: { type: string; text: string }[] | null;
  /** The whole generated row, or null where nothing has been generated. */
  metadata: Record<string, unknown> | null;
  characters: { cue: string; speaking: boolean; physicallyPresent: boolean; extensions: string[] }[];
  mood_tag: string | null;
  mood_label: string | null;
}
