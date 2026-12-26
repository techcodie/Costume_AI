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
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';


import { ARCHIVED_SENTENCE, type OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { isParseError, mapParseError } from '../parse-errors.js';
import { insertScenes, parseAndPersist } from '../persist.js';
import { headingHintsEnabled, prepareUploadParse } from '../heading-hints.js';
import { historyFor } from '../history/history.js';
import { spendFor } from '../spend/usage.js';
import { previewReparse } from '../reparse-preview.js';
import {
  assertUnderImageCeiling, COSTUME_IMAGE_CEILING_USD, ImageSpendCeiling,
  imageStorageKey, promptFor, SCRIPT_IMAGE_CEILING_USD,
} from '../images/garment-image.js';
import {
  drawFailure, editGarmentImage, generateGarmentImage, ImageCapabilityMissing, ImageProviderUnavailable, ImageRefused,
  logNoPicture, noPictureSentence,
} from '../images/provider.js';
import { pictureType } from '../images/picture-type.js';
import { swatchPng } from '../images/swatch.js';
import { pathForGarment, pathForPlate, withoutColour, type PathDecision } from '../images/render-path.js';
import {
  GARMENT_POINT_MAX, garmentPrompt, GarmentPointsRefused, readGarmentPointEdits,
  type GarmentPointKey, type GarmentPromptInput,
} from '../images/garment-points.js';
import { findGarment, garmentsOf, promptSubject } from '../images/garments.js';
import { deleteState, StateNameRejected, statesFor, writeState } from '../images/states-store.js';
import { isStale, reparseScript, PARSER_VERSION } from '../reparse.js';
import { storageKeyFor, type Storage } from '../storage.js';
import { decodeCursor, encodeCursor } from './projects.js';
import {
  AlreadyAnalysed, analyseScript, firstScenes, jobFor, projectCost, PROMPT_VERSION, readLimit, ScriptCostCeiling,
  targetsFrom, type AnalysisScope,
} from '../analyse.js';
import { applyOperations, omittedMergeTargets, sceneRefNamer } from '../breakdown/apply.js';
import { appendOperation, readLog } from '../breakdown/store.js';
import { breakdownKeyOf, loadBreakdown, sceneColumns, toScene, type SceneRow } from '../scene-dto.js';
import { breakdownExport } from '../breakdown/export-view.js';
import { storyDayState } from '../breakdown/story-day.js';
import {
  correctionFields, readHeadingRequest, scriptHeadingValues, storedFields,
} from '../breakdown/heading-correction.js';
import { orphanedOperations } from '../breakdown/orphans.js';
import { continuityQuestions } from '../budget/continuity.js';
import { deriveCostumes } from '../budget/costumes.js';
import { userBoundaries } from '../budget/service.js';
// The RULE, not a copy of it. One implementation, shared with the browser.
import { storyDayCandidates } from '@costume/screenplay-parser/story-day';
import { rosterFrom } from '../cast/roster.js';
import { premisesByCostume } from '../budget/premises.js';
import { specifiedAttributes } from '../images/attributes.js';
import { numberedGarmentList, wholeCostumePromptFor } from '../images/costume-image.js';
import { proposeChoices } from '../images/choose.js';
import { choicesFor, storeEdited, storeProposed } from '../images/choices-store.js';
import { ATTRIBUTE_KINDS, type AttributeKind, type SpecifiedAttribute } from '../images/attributes.js';
import {
  addTerm, seedVocabulary, VocabularyRejected, vocabularyFor, vocabularyTerms,
} from '../images/vocabulary.js';
import {
  conflictsWithPalette, defaultPaletteFrom, paletteFor, PaletteRejected, writePalette,
} from '../images/palette.js';
import {
  estimateImageUsd, estimateProposalUsd, IMAGE_PRICE, PROPOSAL_COST_FIT, quoteFor, TOKEN_MODEL,
} from '../images/estimate.js';
import { limitRefusal, readOnlyRefusal } from '../billing/state.js';
import { budgetFor } from '../budget/service.js';
import { summaryFor } from '../summary/service.js';
import { propagationCandidates, tagsByScene } from '../breakdown/tags.js';
import { LookCostCeiling, projectLooks, runLooks } from '../budget/looks.js';
import type { Operation, OperationBody, SceneRef } from '../breakdown/types.js';
import {
  aggregationKey, atomicEntry, breakdownProviderName, getProvider, ProviderUnavailableError,
} from '@costume/llm';
import { recordActivity } from '../activity.js';

const SHA256 = /^[0-9a-f]{64}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** What a viewer or a guest is told when they ask for a garment picture (POST /v1/scripts/:id/images). */
export const GARMENT_DRAW_READ_ONLY = 'Your role on this studio can see garment pictures but not draw them.';
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/**
 * THERE IS NO `storageKey` HERE, AND THAT IS THE FIX.
 *
 * It used to be a field, checked only for being a non-empty string. A caller
 * could therefore name `orgs/<someone-else>/projects/<theirs>/<sha>` and this
 * route would fetch it, parse it, and file the result under the caller's own
 * organisation. The check was about the field's TYPE; the defect was about its
 * PROVENANCE, and no amount of validating a client-supplied path fixes that —
 * a value the client chooses is a value the client can choose badly.
 *
 * The key is a pure function of `(orgId, projectId, sha256)` — see
 * `storageKeyFor` — and this route already holds all three: the org from the
 * verified membership, the project from the path, the digest from the body it
 * verifies against the bytes anyway. So the input was redundant as well as
 * dangerous, and removing it costs the caller nothing.
 *
 * `password` is the one field here that is genuinely the caller's to supply
 * and is never persisted; it is used to open an encrypted PDF and discarded.
 */
interface CreateScriptBody {
  sha256?: string;
  filename?: string;
  mime?: string;
  password?: string;
}

/**
 * EVERY FIELD THIS ROUTE ACCEPTS, AND NOTHING ELSE.
 *
 * Fastify does not reject unknown properties without a JSON schema, so without
 * this a client could go on sending `storageKey` and get a 200 while the
 * server quietly ignored it. That is safe and dishonest: the caller believes
 * it named the object, the stale call site never fails, and the next person
 * reading the client cannot tell which half is real.
 *
 * So unknown fields are REFUSED, not ignored. Note this is not a guard on
 * `storageKey`'s value — it is an allow-list on the field set, which is why it
 * does not reintroduce what was just removed. Adding a field is a deliberate
 * edit here; arriving with one is a 400.
 */
const CREATE_SCRIPT_FIELDS = new Set(['sha256', 'filename', 'mime', 'password']);

/**
 * WHERE THE CHANGE BEGINS, for a span the client named by its id.
 *
 * Clients address a costume by `costume_key` — the extent hash — because that
 * is what the payloads render. Choices are stored against the CHANGE, so the
 * translation happens here, server-side, once.
 *
 * It is deliberately not done in the browser. The anchor is the first scene of
 * the span in document order, which is a fact about the derivation; a client
 * computing it would be a second opinion free to disagree with the panel it
 * sits in, and a wrong anchor writes a designer's choice onto a change they
 * were not looking at.
 *
 * Null when the id names no current span — the caller turns that into a 400
 * rather than inventing an anchor, because a choice stored under a fabricated
 * key is exactly the unreachable row this whole change removes.
 */
async function changeAnchor(
  tx: OrgTx, scriptId: string, costumeKey: string,
): Promise<string | null> {
  const breakdown = await loadBreakdown(tx, scriptId);
  const log = await readLog(tx, scriptId);
  const boundaries = await userBoundaries(tx, scriptId, breakdown.scenes, log);
  const span = deriveCostumes(breakdown.scenes, boundaries).find((c) => c.id === costumeKey);
  return span?.changeKey ?? null;
}

/**
 * WHAT `promptFor` IS CALLED WITH FOR ONE GARMENT, read one way for both callers: the garment's chosen attributes
 * under the costume's change, the project's palette, and the swatch-or-word decision the quote uses. Reads only.
 *
 * The draw route calls it after any proposal has been stored; the points preview calls it without one. So the points
 * a person reads (0239) are the prompt's own points — and `proposesFirst` says when the draw will propose a choice
 * first, which then arrives as one more point.
 */
async function garmentInputFor(tx: OrgTx, args: {
  scriptId: string; projectId: string; anchor: string | null;
  /** The unit drawn (`promptSubject`). */
  item: string;
  /** The entry as stored: what a choice row is keyed on. */
  label: string;
  state: string | null;
}): Promise<{ input: GarmentPromptInput; decision: PathDecision; proposesFirst: boolean }> {
  const choices = args.anchor === null ? null : await choicesFor(tx, { scriptId: args.scriptId, changeKey: args.anchor });
  const chosen = choices?.get(aggregationKey(args.item))?.chosen ?? [];
  const palette = await paletteFor(tx, { projectId: args.projectId });
  // NO PALETTE IS A REAL STATE: every colour then resolves through the representative table.
  const storedHex = (word: string): string | null =>
    palette?.colours.find((c) => c.word.toLowerCase() === word.trim().toLowerCase())?.hex ?? null;
  // READ, NEVER WRITTEN: nothing here turns `specified` into a choice row.
  const decision = pathForGarment({ chosen, specified: specifiedAttributes(args.item), storedHex });
  return {
    input: {
      item: args.item,
      // On the swatch path a CHOSEN colour is carried by the picture, so it comes out of the words (see the route).
      chosen: decision.path === 'swatch' && decision.colourFrom === 'chosen' ? withoutColour(chosen) : chosen,
      fromSwatch: decision.path === 'swatch',
      state: args.state,
    },
    decision,
    proposesFirst: choices !== null && !choices.has(aggregationKey(args.label)),
  };
}

/** A refused set of garment points, as the answer carries it: 409 when the garment's record moved under them. */
function garmentPointsRefusal(error: GarmentPointsRefused): { status: 400 | 409; body: { error: string; message: string; point?: string } } {
  return {
    status: error.code === 'point_not_on_garment' ? 409 : 400,
    body: { error: error.code, message: error.message, ...(error.key === null ? {} : { point: error.key }) },
  };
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

/**
 * PROJECT-SCOPED (Phase 22), NOT ONLY ORG-SCOPED. Before this phase, every
 * route below resolving a script (or, for `GET /v1/images/:id`, a
 * standalone `costume_images` row) by id alone trusted RLS's ORG boundary
 * only — the identical gap Phase 10/18/19/20/21 already closed on every
 * other route file in this codebase, found by this session's own full
 * audit (see the Phase 21/22 checkpoints). Nine of these routes are
 * writes — including `POST .../operations` (permanently corrupts another
 * project's breakdown edit log) and two that spend real money
 * (`POST .../analyse`, `POST .../looks`) — and Scene Studio's entire read
 * surface (cast, moods, palette, budget, summary, tags, stages, history,
 * breakdown-export...) was readable cross-project. `projectId` is a
 * REQUIRED query parameter, the identical shape used throughout this
 * session: none of these URLs carry a project id, and there is no
 * `Membership.projectId` either. Filtered directly into each row fetch,
 * so a project mismatch reads IDENTICALLY to "does not exist." Every
 * nested reference inside a script (`costumeKey`, `sceneId`, scene
 * identity) is already resolved by joining through `script_id`, so fixing
 * the script's own resolution closes those automatically — confirmed by
 * this session's own audit before any line was changed, not assumed.
 */
function requireProjectId(request: FastifyRequest): string | null {
  const query = request.query as { projectId?: string };
  if (typeof query.projectId !== 'string' || !UUID.test(query.projectId)) return null;
  return query.projectId;
}

/** A script, scoped to the project the caller named. */
async function resolveScriptInProject(
  tx: OrgTx, scriptId: string, projectId: string,
): Promise<{ id: string; project_id: string } | null> {
  const rows = await tx<{ id: string; project_id: string }[]>`
    select id, project_id from scripts where id = ${scriptId}::uuid and project_id = ${projectId}::uuid`;
  return rows[0] ?? null;
}

/** A `costume_images` row, scoped to the project the caller named — a
 * second, independent resource from `scripts` (see the row's own insert
 * in `POST /v1/scripts/:id/images`, which already derives `project_id`
 * from the script, so the column exists on every row). */
async function resolveImageInProject(
  tx: OrgTx, imageId: string, projectId: string,
): Promise<{ storage_key: string } | null> {
  const rows = await tx<{ storage_key: string }[]>`
    select storage_key from costume_images where id = ${imageId}::uuid and project_id = ${projectId}::uuid`;
  return rows[0] ?? null;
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
  app.post('/v1/projects/:id/scripts', orgRoute(async ({
    tx, membership, request, reply, bytes, bytesUnreadable, prepared,
  }) => {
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
    const unknown = Object.keys(body).filter((f) => !CREATE_SCRIPT_FIELDS.has(f));
    if (unknown.length > 0) {
      return reply.code(400).send({
        error: `unknown field${unknown.length === 1 ? '' : 's'}: ${unknown.sort().join(', ')}`,
        detail:
          'This route accepts sha256, filename, mime and password. The storage key is ' +
          'derived from your organisation, the project and the digest — it is not yours ' +
          'to name, and a request that names one is refused rather than silently ignored.',
      });
    }
    if (typeof body.sha256 !== 'string' || !SHA256.test(body.sha256)) {
      return reply.code(400).send({ error: 'sha256 must be a 64-character hex digest' });
    }

    /*
     * DERIVED, NOT RECEIVED. Same function the presign route used to mint it,
     * given the org this caller is a verified member of.
     */
    const storageKey = storageKeyFor(membership.orgId, projectId, body.sha256.toLowerCase());

    /*
     * The hash still covers the key, and it is the same string an honest
     * client used to send, so idempotency records written before this change
     * still replay rather than 409.
     */
    const requestHash = createHash('sha256')
      .update(JSON.stringify({ projectId, storageKey, sha256: body.sha256 }))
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

    /*
     * FETCHED BEFORE THIS TRANSACTION OPENED. See OrgRouteOptions in app.ts.
     *
     * Reported HERE, at exactly the point the old `storage.get` sat, so every
     * check above still answers first. The preload deliberately does not send
     * this itself — doing so turned a missing Idempotency-Key from 400 into
     * 409.
     */
    if (bytesUnreadable === true) {
      return reply.code(409).send({
        error: 'the uploaded object is not readable',
        detail:
          'The upload may not have completed, or the presigned URL expired before it ' +
          'finished. Request a new upload URL and send the file again.',
      });
    }
    // Undefined after all of the above means the preload found no key, which
    // the validation has already excluded. Loud rather than a quiet re-fetch:
    // re-fetching would put the S3 call back inside the transaction silently.
    if (bytes === undefined) throw new Error('bytes were not preloaded for a validated upload');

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

    // Update 5, Prompt 11: a new script counts against the plan's scripts and its storage (D14).
    // A replay and a duplicate answered above; only a new script reaches here, and nothing is parsed.
    const overLimit = await limitRefusal(tx, 'scripts', 1) ?? await limitRefusal(tx, 'storage', bytes.length);
    if (overLimit !== null) return reply.code(402).send(overLimit);

    try {
      const { result, persisted } = await parseAndPersist(tx, {
        orgId: membership.orgId,
        projectId,
        storageKey,
        sha256: actual,
        filename: body.filename ?? null,
        mime: body.mime ?? null,
        bytes,
        password: body.password,
        createdBy: membership.userId,
        prepared,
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
      // Update 5, Prompt 15e: "script uploaded", in the transaction that parsed and stored it.
      await recordActivity(tx, {
        orgId: membership.orgId, projectId, actorUserId: membership.userId, verb: 'uploaded',
        entityKind: 'script', entityIdentity: persisted.scriptId,
        summary: `Uploaded ${body.filename ?? 'a script'}: ${persisted.sceneCount} scenes, ${persisted.characterCount} characters`,
      }, request);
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
  }, {
    /*
     * THE FILE IS FETCHED BEFORE THE TRANSACTION OPENS. The key is in the
     * request body, so this costs no query — the short transaction runs and
     * commits without touching a table.
     */
    preloadBytes: {
      /*
       * DERIVED HERE TOO, from the same membership the handler will see.
       *
       * This is the half that actually performed the cross-org read: it ran
       * BEFORE the transaction and called `storage.get` on whatever string the
       * body carried. Deriving it from `membership.orgId` means the fetch
       * cannot address another organisation's prefix even in principle — there
       * is no longer an input that could say so.
       *
       * A malformed or absent digest returns null rather than guessing: no
       * key, no fetch, and the handler reports the 400 it already has.
       */
      key: async ({ request, membership }) => {
        const body = (request.body ?? {}) as CreateScriptBody;
        const projectId = (request.params as { id: string }).id;
        if (!UUID.test(projectId)) return null;
        if (typeof body.sha256 !== 'string' || !SHA256.test(body.sha256)) return null;
        return storageKeyFor(membership.orgId, projectId, body.sha256.toLowerCase());
      },
    },
    /*
     * OFF BY DEFAULT (HEADING_HINTS_ENABLED). On, a NEW upload is parsed before the transaction, and a script whose
     * headings the parser cannot read may be asked about once. A replay, a duplicate, or a production that is not
     * there is answered by the handler from what it has, so nothing is prepared for one.
     */
    prepareParse: {
      wanted: async ({ tx, request }) => {
        if (!headingHintsEnabled()) return false;
        const body = (request.body ?? {}) as CreateScriptBody;
        const projectId = (request.params as { id: string }).id;
        const key = request.headers['idempotency-key'];
        if (typeof key !== 'string' || key.trim() === '') return false;
        const [row] = await tx<{ fresh: boolean }[]>`
          select exists (select 1 from projects where id = ${projectId}::uuid)
            and not exists (select 1 from scripts where project_id = ${projectId}::uuid and sha256 = ${body.sha256 ?? ''})
            and not exists (select 1 from idempotency_keys where key = ${key} and expires_at > now()) as fresh`;
        return row?.fresh === true;
      },
      run: ({ request, bytes, key, inOrg, recordUsage }) => {
        const body = (request.body ?? {}) as CreateScriptBody;
        return prepareUploadParse({
          bytes, key, password: body.password, recordUsage,
          expectedSha256: body.sha256?.toLowerCase() ?? '',
          // An upload the plan refuses is not asked about: the handler is about to answer 402.
          mayAsk: () => inOrg(async (tx) => await readOnlyRefusal(tx) === null
            && await limitRefusal(tx, 'scripts', 1) === null && await limitRefusal(tx, 'storage', bytes.length) === null),
          log: (outcome) => request.log.info({ headingHints: outcome }, 'heading hints'),
        });
      },
    },
  }));

  /**
   * PATCH /v1/scripts/:id/reparse — run the CURRENT parser over the stored file.
   *
   * The bytes are already in storage; nothing is re-uploaded. The de-duplication
   * rule is unchanged — the same file in the same project still must not become
   * a second script row — and what changes is that the same script can be parsed
   * again, which is what makes a parser fix reach a breakdown that predates it.
   */
  app.patch('/v1/scripts/:id/reparse', orgRoute(async ({
    tx, membership, request, reply, bytes, bytesUnreadable,
  }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    const rows = await tx<{ id: string; project_id: string; storage_key: string | null }[]>`
      select id, project_id, storage_key from scripts
      where id = ${scriptId}::uuid and project_id = ${projectId}::uuid`;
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

    /*
     * FETCHED BEFORE THIS TRANSACTION OPENED, from a key read in a short one
     * of its own. Every check above still runs here, inside the transaction
     * that will do the replacing — the preload decided only WHICH object.
     */
    if (bytesUnreadable === true) {
      return reply.code(409).send({
        error: 'the stored file is not readable',
        detail: 'The object is missing from storage. Upload the script again.',
      });
    }
    if (bytes === undefined) throw new Error('bytes were not preloaded for a re-parse');

    const body = (request.body ?? {}) as { password?: string };
    try {
      const { outcome } = await reparseScript(tx, {
        orgId: membership.orgId,
        scriptId,
        projectId: script.project_id,
        storageKey: script.storage_key,
        bytes,
        password: body.password,
        createdBy: membership.userId,
        insertScenes,
      });
      /*
       * WHAT WAS CHECKED, AND WHAT WAS NOT.
       *
       * This route returned `conflicts: []` and nothing else, and that zero was
       * read as covering the whole operation. It never was: it reports
       * OPERATIONS that failed to reapply. A re-parse that reported no
       * conflicts also deleted ~500 scene analyses — 196 scenes of paid model
       * output — and no field on the response was wrong, because no field was
       * about that.
       *
       * A success signal scoped to one subsystem will be read as covering
       * everything unless it says what it covers. So the response now names
       * both, and where it cannot report on something it says so rather than
       * printing a zero next to silence.
       */
      const [after] = await tx<{
      analyses: string; tagged: string;
      orphaned_garment_images: string; orphaned_costume_plates: string;
      orphaned_images_usd: string; orphaned_choices: string;
    }[]>`
        select
          (select count(*)::text from scene_analyses
            where script_id = ${scriptId}::uuid and is_current) as analyses,
          (select count(*)::text from breakdown_operations
            where script_id = ${scriptId}::uuid and kind = 'tag') as tagged,
          /*
           * ── WHAT THIS RE-PARSE ORPHANED, COUNTED ──
           *
           * Two garment images were found orphaned from their costumes and
           * there was no before-figure to say whether this re-parse had done
           * it. The honest report was "I cannot prove it", which is correct
           * and is not a place to stay: a number nobody records is a number
           * nobody can baseline next time.
           *
           * Counted per SCOPE, because a plate and a garment shot are
           * different money — a plate is the expensive one — and a single
           * total would hide which.
           */
          (select count(*)::text from costume_images ci
            where ci.script_id = ${scriptId}::uuid and ci.scope = 'garment'
              and not exists (select 1 from costume_looks cl
                where cl.is_current and cl.costume_key = ci.costume_key)) as orphaned_garment_images,
          (select count(*)::text from costume_images ci
            where ci.script_id = ${scriptId}::uuid and ci.scope = 'costume'
              and not exists (select 1 from costume_looks cl
                where cl.is_current and cl.costume_key = ci.costume_key)) as orphaned_costume_plates,
          (select coalesce(sum(ci.cost_usd), 0)::text from costume_images ci
            where ci.script_id = ${scriptId}::uuid
              and not exists (select 1 from costume_looks cl
                where cl.is_current and cl.costume_key = ci.costume_key)) as orphaned_images_usd,
          /*
           * ── ORPHANED AGAINST THE ANCHOR, NOT AGAINST THE SPAN ──
           *
           * A choice is keyed on where the change BEGINS (0064), so it is
           * orphaned when no current costume still begins at that scene for
           * that character — not when the span's extent hash stopped matching,
           * which is now a routine consequence of a designer splitting a span
           * and no longer means anything was lost.
           *
           * scene_keys[1] is the span's first derived key, in document order,
           * which is the same value changeKey is built from server-side.
           * (No backticks in this comment: it lives inside a tagged template.)
           */
          (select count(*)::text from garment_choices gc
            where gc.script_id = ${scriptId}::uuid
              and not exists (select 1 from costume_looks cl
                where cl.is_current and cl.script_id = gc.script_id
                  and cl.scene_keys[1] is not null
                  and 'c:' || cl."character" || ':' || cl.scene_keys[1] = gc.change_key))
            as orphaned_choices`;
      return reply.code(200).send({
        ...outcome,
        checked: {
          operations: 'every entry in the log was replayed; conflicts lists any that could not be',
          analyses: `${after?.analyses ?? '0'} current after the re-parse`,
          /*
           * A CHECKED NUMBER, NOT A NOTE. Reported whether or not it is zero,
           * so the next re-parse has a before-figure to compare against — the
           * thing that was missing when two orphaned images turned up with no
           * way to say who had orphaned them.
           */
          orphanedImages:
            `${after?.orphaned_garment_images ?? '0'} garment, `
            + `${after?.orphaned_costume_plates ?? '0'} plate, `
            + `$${Number(after?.orphaned_images_usd ?? 0).toFixed(4)} spent on them`,
          orphanedChoices:
            `${after?.orphaned_choices ?? '0'} design decisions whose change no longer begins anywhere`,
        },
        notChecked: [
          /*
           * THIS LINE USED TO SAY costume looks were "keyed on the script, not
           * on scene rows, so a re-parse does not touch them". That was FALSE,
           * and it was false in the most expensive way: an asserted safety
           * property, printed in the API's own response, over a mechanism that
           * did not have it.
           *
           * A look keys on `costume_key`, which was a hash of scene ROW UUIDS.
           * One re-parse replaced the rows and orphaned every look on both
           * scripts — 110 and 70 current looks, intersection zero.
           *
           * Same failure as 0021, one level of indirection down, and for the
           * same reason: a comment claiming the key was derived is why nobody
           * checked whether it was. The key is now hashed over the derived
           * breakdown keys, so this line reports what it can still miss rather
           * than promising what it cannot.
           */
          'whether a look still DESCRIBES its costume — a costume whose extent is unchanged '
          + 'keeps its key and its look, and nothing here compares the garments to the scenes',
          'whether an analysis still DESCRIBES its scene — a scene whose body changed keeps its '
          + 'analysis and nothing here compares the two',
        ],
      });
    } catch (error) {
      // Thrown, not returned: the transaction must roll back so a failed
      // re-parse leaves the EXISTING breakdown intact rather than deleting it.
      if (isParseError(error)) throw new ParseFailure(error);
      throw error;
    }
  }, {
    /*
     * The key lives in the DATABASE here, so this preload does query — in a
     * short transaction that commits before the S3 request begins. That is the
     * trade: two brief transactions instead of one long one holding a
     * connection across a network call.
     *
     * Nothing is trusted across the gap. The handler re-reads this same row
     * inside its own transaction and re-checks that it exists and has a stored
     * file; a script deleted in between gets the handler's 404 and these bytes
     * are discarded.
     */
    preloadBytes: {
      key: async ({ tx, request }) => {
        const scriptId = (request.params as { id: string }).id;
        if (!UUID.test(scriptId)) return null;
        const rows = await tx<{ storage_key: string | null }[]>`
          select storage_key from scripts where id = ${scriptId}::uuid`;
        return rows[0]?.storage_key ?? null;
      },
    },
  }));

  /** GET /v1/scripts/:id — status, counts, parse_profile, warnings. */
  app.get('/v1/scripts/:id', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    const rows = await tx<ScriptRow[]>`
      select id, project_id, filename, status, source_format, mime, parser_version,
             page_count, scene_count, truncated, parse_profile, warnings, error
      from scripts where id = ${scriptId}::uuid and project_id = ${projectId}::uuid`;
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
      // The Word type when the API read a .docx as its text (script-source.ts):
      // sourceFormat alone says only 'text' for it.
      mime: script.mime,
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
   * GET /v1/scripts/:id/reparse/preview — what a re-parse WOULD do.
   *
   * The most destructive action in the product was the only one with no
   * preview. Shares `matchScenes` with the real thing, so the two cannot
   * disagree, and writes nothing.
   *
   * Same `preloadBytes` as the re-parse itself: the stored file is fetched
   * before the transaction opens, because parsing needs the bytes and an S3
   * read must not hold a pooled connection.
   */
  app.get('/v1/scripts/:id/reparse/preview', orgRoute(async ({
    tx, request, reply, bytes, bytesUnreadable,
  }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const [script] = await tx<{ storage_key: string | null }[]>`
      select storage_key from scripts where id = ${scriptId}::uuid and project_id = ${projectId}::uuid`;
    if (script === undefined) return reply.code(404).send({ error: 'script not found' });
    if (script.storage_key === null || script.storage_key === '') {
      return reply.code(409).send({
        error: 'this script has no stored file',
        detail: 'It was created before the file was retained, so there is nothing to re-read.',
      });
    }
    if (bytesUnreadable === true) {
      return reply.code(409).send({
        error: 'the stored file is not readable',
        detail: 'The object is missing from storage. Upload the script again.',
      });
    }
    if (bytes === undefined) throw new Error('bytes were not preloaded for a re-parse preview');

    try {
      const preview = await previewReparse(tx, { scriptId, bytes });
      if (preview === null) return reply.code(404).send({ error: 'script not found' });
      return preview;
    } catch (error) {
      // A file that no longer parses is exactly what a preview should surface,
      // and it is the strongest possible reason not to press the button.
      if (isParseError(error)) throw new ParseFailure(error);
      throw error;
    }
  }, {
    preloadBytes: {
      key: async ({ tx, request }) => {
        const scriptId = (request.params as { id: string }).id;
        if (!UUID.test(scriptId)) return null;
        const rows = await tx<{ storage_key: string | null }[]>`
          select storage_key from scripts where id = ${scriptId}::uuid`;
        return rows[0]?.storage_key ?? null;
      },
    },
  }));

  /**
   * POST /v1/scripts/:id/images — ONE GARMENT, ONE IMAGE.
   *
   * Per garment, never per costume: a costume holds 13.1 garments on average
   * and a single "make the costume" button would spend ~$0.70 a press.
   *
   * The prompt is built from `item` ALONE — not the brief, not `worn`. The
   * spike measured what positional context does to a render: asked for a badge
   * described by where it sits, the model drew the shirt.
   */
  /**
   * GET /v1/scripts/:id/images/prompt — WHAT WE WOULD ASK FOR.
   *
   * Its own endpoint rather than a field on the budget response, and the
   * reason is size: the costume page already ships 151KB, and attaching a
   * prompt to every garment would add roughly 283KB for 644 garments — text
   * nobody reads unless they open an editor. Fetched when that editor opens.
   *
   * It is the SERVER'S template, so the box a user edits starts from exactly
   * what would otherwise be sent. Rebuilding the template in the browser would
   * be a second copy of the one thing this feature must not have two of.
   *
   * Costs nothing and generates nothing.
   */
  app.get('/v1/scripts/:id/images/prompt', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const query = request.query as { costumeKey?: string; item?: string; stateName?: string };
    if (typeof query.item !== 'string' || query.item.trim() === '') {
      return reply.code(400).send({ error: 'item is required' });
    }
    if (typeof query.costumeKey !== 'string' || query.costumeKey.trim() === '') {
      return reply.code(400).send({ error: 'costumeKey is required' });
    }

    /*
     * SAME GATE AS GENERATION. Not because this spends — it does not — but
     * because a prompt for a garment nobody extracted is a prompt for a
     * garment that does not exist, and handing one out invites a POST that
     * would be refused a moment later.
     */
    const [look] = await tx<{ items: { item: string }[] }[]>`
      select items from costume_looks
      where script_id = ${scriptId}::uuid and costume_key = ${query.costumeKey}
      order by created_at desc limit 1`;
    /*
     * MATCHED ON A UNIT, not the raw entry. The grid asks about `purse`,
     * which is what its cell shows; the stored entry reads `purse or clutch`.
     * Comparing against the raw string would 400 a garment that is on screen.
     */
    const promptGarments = garmentsOf(look?.items);
    const promptGarment = findGarment(promptGarments, query.item);
    if (look === undefined || promptGarment === null) {
      return reply.code(400).send({ error: 'no such garment in this costume' });
    }

    /*
     * THE STATE'S PROMPT, WHEN ONE IS ASKED FOR.
     *
     * The editor must open on the text that would actually be sent. Showing
     * the garment's prompt for a state request would put a user in front of a
     * box that does not describe the image they are about to buy — and if they
     * edited it, `user_edited` would then record a prompt they were shown for
     * a different thing.
     *
     * The state is NOT verified to exist here. This endpoint spends nothing,
     * and the POST refuses an unknown state before it spends anything — one
     * gate on the paying path rather than two that can disagree.
     */
    const previewState = typeof query.stateName === 'string' && query.stateName.trim() !== ''
      ? query.stateName.trim().toLowerCase()
      : null;
    /*
     * ── THE POINTS (0239), READ AS THE DRAW READS THEM ──
     *
     * The garment's chosen attributes, the palette and the swatch decision, through the same helper the draw uses,
     * so each point is what the prompt will say. This used to pass no chosen attributes at all, so a garment with a
     * choice opened on a prompt without it. Still free: no proposal runs here — `proposesFirst` says one will.
     */
    const subject = promptGarment.unit ?? query.item;
    // `projectId` is the script's own: resolveScriptInProject found the script in it, above.
    const { input, proposesFirst } = await garmentInputFor(tx, {
      scriptId, projectId,
      anchor: await changeAnchor(tx, scriptId, query.costumeKey),
      item: subject, label: promptGarment.label, state: previewState,
    });
    const built = garmentPrompt(input);
    return {
      item: query.item,
      stateName: previewState,
      prompt: built.prompt,
      maxLength: 4000,
      points: built.points.map((p) => ({ key: p.key, label: p.label, suggested: p.suggested })),
      pointMax: GARMENT_POINT_MAX,
      /** The colour is carried by an attached colour swatch, not named in the words. */
      swatch: input.fromSwatch,
      /** Drawing will first propose what the script does not say, which then arrives as one more point. */
      proposesFirst,
    };
  }));

  app.post('/v1/scripts/:id/images', orgRoute(async ({
    tx, membership, request, reply, recordUsage,
  }) => {
    /*
     * A VIEWER OR A GUEST DRAWS NOTHING. A picture spends the studio's
     * allowance, and the Look studio's own write routes already refuse both
     * roles; a hidden button is a screen's courtesy, not a rule. Asked first,
     * before anything is read or spent.
     */
    if (membership.role === 'viewer' || membership.role === 'guest') {
      return reply.code(403).send({ error: 'read_only', message: GARMENT_DRAW_READ_ONLY });
    }
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const script = await resolveScriptInProject(tx, scriptId, projectId);
    if (script === null) return reply.code(404).send({ error: 'script not found' });
    /*
     * AN ARCHIVED PRODUCTION TAKES NO NEW PICTURE, and is told so before
     * anything is spent. 0133's trigger on costume_images refuses the row too,
     * with the same sentence, but only after the image service has drawn the
     * picture and the spend has been recorded on its own connection.
     */
    const [production] = await tx<{ archived: boolean }[]>`
      select archived_at is not null as archived from projects where id = ${projectId}::uuid`;
    if (production?.archived === true) return reply.code(409).send({ error: ARCHIVED_SENTENCE });

    const body = (request.body ?? {}) as {
      costumeKey?: unknown; item?: unknown; prompt?: unknown; scope?: unknown;
      stateName?: unknown; points?: unknown;
    };
    if (typeof body.costumeKey !== 'string' || body.costumeKey.trim() === '') {
      return reply.code(400).send({ error: 'costumeKey is required' });
    }
    /*
     * ── WHICH CONDITION STATE, IF ANY ──
     *
     * Absent is the garment itself, which is every request made before this
     * existed. The row is checked to EXIST further down, before anything is
     * spent — free text here would render a state nobody created and charge
     * for it, which is the model-invents-an-entity failure arriving through
     * the door beside the one already bolted.
     */
    const wantedState = typeof body.stateName === 'string' && body.stateName.trim() !== ''
      ? body.stateName.trim().toLowerCase()
      : null;
    /*
     * SCOPE decides what `item` means, and the two are validated together
     * because the database enforces the same equivalence. Rejecting here as
     * well means a caller gets a sentence rather than a constraint name.
     */
    const scope = body.scope === undefined ? 'garment' : body.scope;
    if (scope !== 'garment' && scope !== 'costume') {
      return reply.code(400).send({ error: 'scope must be garment or costume' });
    }
    if (scope === 'garment' && (typeof body.item !== 'string' || body.item.trim() === '')) {
      return reply.code(400).send({ error: 'item is required' });
    }
    if (scope === 'costume' && body.item !== undefined) {
      return reply.code(400).send({
        error: 'a costume-scope image names no item',
        detail: 'It is of the whole costume. Send scope garment to render one garment.',
      });
    }
    /*
     * A PLATE HAS NO SINGLE STATE. Eleven garments, and a state belongs to one
     * of them. Refused here as well as by the CHECK, so a caller gets a
     * sentence rather than a constraint name.
     */
    if (scope === 'costume' && wantedState !== null) {
      return reply.code(400).send({
        error: 'a costume plate is not of one state',
        detail: 'A condition state belongs to a single garment. Send scope garment '
          + 'with the item and the state.',
      });
    }

    /*
     * AN EDITED PROMPT — free text on its way to a paid endpoint.
     *
     * Validated here and constrained again by the database, because a limit
     * enforced only in a route is a limit the next caller does not have. 4000
     * characters: roughly three times the longest text we generate, enough for
     * a costume director to add real direction, and about 1000 input tokens —
     * half a cent — so what an edit can add to one request is bounded.
     *
     * It changes NOTHING about the money path below. The ceiling check runs
     * before this is read and does not consult it; an edited prompt is billed,
     * counted and refused exactly like a generated one. There is deliberately
     * no branch that skips a check for a user-supplied prompt, because that is
     * the branch somebody would find.
     */
    const PROMPT_MAX = 4000;
    const edited = typeof body.prompt === 'string' ? body.prompt.trim() : null;
    if (edited !== null && edited === '') {
      return reply.code(400).send({
        error: 'prompt is empty',
        detail: 'Send no prompt to use the generated one. An empty string is not an edit.',
      });
    }
    if (edited !== null && edited.length > PROMPT_MAX) {
      return reply.code(400).send({
        error: 'prompt too long',
        detail: `A prompt may be at most ${PROMPT_MAX} characters; this one is `
          + `${edited.length}. The generated prompt is about 440.`,
      });
    }

    /*
     * ── POINTS A PERSON CHANGED (sir, 20 December; 0239) ──
     *
     * Not free text: a person's words for some of the prompt's points (garment, script, chosen, state), put inside
     * the same template by `garmentPrompt`, so the framing and the exclusions cannot be removed. Their shape is
     * checked here, before anything is read or spent; that this garment has each point, before any proposal runs.
     * The money path below is unchanged by them, as it is by an edited prompt.
     */
    let pointEdits: Partial<Record<GarmentPointKey, string>>;
    try {
      pointEdits = readGarmentPointEdits(body.points);
    } catch (error) {
      if (!(error instanceof GarmentPointsRefused)) throw error;
      const refused = garmentPointsRefusal(error);
      return reply.code(refused.status).send(refused.body);
    }
    const pointsSent = Object.keys(pointEdits).length > 0;
    if (pointsSent && edited !== null) {
      return reply.code(400).send({
        error: 'points and a prompt',
        message: 'Send changed points or a whole prompt, not both.',
      });
    }
    if (pointsSent && scope === 'costume') {
      return reply.code(400).send({
        error: 'a costume plate has no points',
        message: 'Points belong to one garment\'s picture. Send scope garment with the item.',
      });
    }

    /*
     * THE GARMENT MUST EXIST IN THE STORED LOOK.
     *
     * Free text would let a client spend $0.05 rendering a garment nobody
     * extracted — the model-invents-an-entity failure arriving through a
     * different door, this time with a card attached.
     */
    const [look] = await tx<{ items: { item: string; layer?: string; note?: string | null }[] }[]>`
      select items from costume_looks
      where script_id = ${scriptId}::uuid and costume_key = ${body.costumeKey}
        and is_current
      order by created_at desc limit 1`;
    if (look === undefined) {
      return reply.code(400).send({
        error: 'no look for this costume',
        detail: 'Images are generated only from an extraction that exists.',
      });
    }

    /*
     * ── THE PATH THAT SPENDS, ON UNITS ──
     *
     * `garments[].label` is the designer's phrasing and 12.7% of entries are
     * not one garment. Prompting with the raw string ordered "a single purse
     * or clutch" — one image of two bags — while the grid counted one. The
     * prompt now takes `promptSubject`, which is the unit.
     */
    const garments = garmentsOf(look.items);
    if (scope === 'garment' && findGarment(garments, typeof body.item === 'string' ? body.item : '') === null) {
      return reply.code(400).send({
        error: 'no such garment in this costume',
        detail: 'Images are generated only for garments the extraction returned.',
      });
    }
    /*
     * A COSTUME WITH NO GARMENTS HAS NO WHOLE TO RENDER. Refused rather than
     * sent as an empty list, which would produce a plate of nothing and charge
     * for it.
     */
    if (scope === 'costume' && garments.length === 0) {
      return reply.code(400).send({
        error: 'this costume has no garments',
        detail: 'Run the look extraction first; there is nothing to render.',
      });
    }

    /*
     * ── THE STATE MUST ALREADY EXIST, AND THIS IS CHECKED BEFORE SPENDING ──
     *
     * The same guard as "the garment must exist in the stored look", for the
     * same reason: a state name reaches the image prompt, so an unchecked one
     * is free text on its way to a paid endpoint.
     *
     * It also sits ABOVE the choice proposal below, which itself costs money.
     * A refusal after the proposer has run would be a request that charged for
     * something and produced nothing.
     */
    if (wantedState !== null) {
      const stateGarment = findGarment(
        garments, typeof body.item === 'string' ? body.item : '',
      );
      const [existing] = stateGarment === null ? [] : await tx<{ state_name: string }[]>`
        select state_name from garment_states
        where script_id = ${scriptId}::uuid
          and costume_key = ${body.costumeKey}
          and aggregation_key = ${aggregationKey(stateGarment.label)}
          and state_name = ${wantedState}
        limit 1`;
      if (existing === undefined) {
        return reply.code(400).send({
          error: 'no such condition state on this garment',
          detail: `"${wantedState}" is not a state anybody has created for this garment. `
            + 'A state is a distinct physical garment and is created by a person, '
            + 'not by asking for a picture of one. Nothing has been charged.',
        });
      }
    }

    /*
     * THE CEILINGS, CHECKED BEFORE SPENDING. §3 — a guard whose only caller is
     * a test harness is a guard that does not exist, and this project has
     * already shipped one of those on money.
     */
    const [spend] = await tx<{
      costume_usd: string | null; costume_n: string;
      script_usd: string | null; script_n: string;
    }[]>`
      select
        (select sum(cost_usd) from costume_images
          where script_id = ${scriptId}::uuid and costume_key = ${body.costumeKey})::text
          as costume_usd,
        (select count(*) from costume_images
          where script_id = ${scriptId}::uuid and costume_key = ${body.costumeKey})::text
          as costume_n,
        (select sum(cost_usd) from costume_images
          where script_id = ${scriptId}::uuid)::text as script_usd,
        (select count(*) from costume_images
          where script_id = ${scriptId}::uuid)::text as script_n`;
    try {
      assertUnderImageCeiling({
        costumeSpentUsd: Number(spend?.costume_usd ?? 0),
        scriptSpentUsd: Number(spend?.script_usd ?? 0),
        costumeGenerated: Number(spend?.costume_n ?? 0),
        scriptGenerated: Number(spend?.script_n ?? 0),
      });
    } catch (error) {
      if (!(error instanceof ImageSpendCeiling)) throw error;
      // 409 WITH THE FIGURES. "It failed" would send somebody to the logs for
      // numbers the response already has.
      return reply.code(409).send({
        error: 'image_ceiling_reached',
        scope: error.scope,
        message: error.message,
        spentUsd: error.spentUsd,
        ceilingUsd: error.ceilingUsd,
        generated: error.generated,
      });
    }

    /*
     * WHAT WAS SENT IS WHAT IS STORED.
     *
     * The same string goes to the provider and into `costume_images.prompt`,
     * so the stored prompt stays true to the image it produced. An image
     * cannot decline to assert; the only checkable claim about what the
     * renderer chose is the text it was actually given, and storing the
     * GENERATED text beside an image made from an EDITED one would make that
     * claim false in the one place it is recorded.
     */
    /*
     * THE LIST TRAVELS WITH THE IMAGE, AND THE COUNT COMES OFF THE LIST.
     *
     * Recorded at generation time from the SAME ordered list the prompt was
     * built from, so the numbers a screen shows and the numbers the plate was
     * asked for cannot come apart. A list derived later from a look that has
     * since been re-extracted would name garments this plate never contained —
     * and re-extraction can change the ORDER on its own, by moving a garment's
     * layer, without changing membership at all.
     *
     * `garmentCount` is `named.length` rather than `garments.length` so the two
     * stored columns come from one expression. They are equal by construction
     * here and by CHECK constraint in the table; the constraint is what holds
     * when a second writer appears.
     */
    const named = scope === 'costume'
      // The LABEL here: this list is read by a person checking a plate, and
      // the designer's own phrasing is what they will recognise.
      ? numberedGarmentList(garments.map((g) => ({ item: g.label, layer: g.layer })))
      : null;
    const garmentCount = named === null ? null : named.length;

    /*
     * ── ONE BUTTON: GENERATING PROPOSES FIRST ──
     *
     * A garment the script says nothing about still has to be drawn in SOME
     * colour, and today the renderer picks it — silently, differently in each
     * scope, with no record that a choice was made. So the choice is made here
     * and written down before the image is asked for.
     *
     * FOLDED INTO GENERATE RATHER THAN ITS OWN ACTION, and not fired on opening
     * a workspace. A proposal on page load spends money on NAVIGATION, and
     * nothing else in this product does: images are a button, the analyse gate
     * is a button, the look run is a button with a projection in front of it.
     * Twenty clicks looking for the right costume would buy twenty proposals.
     *
     * It runs BEFORE the image, so §2.1 holds: the choice exists as text, in
     * the record, before any picture exists to read it off.
     *
     * The garments needing one are those with NO row at all. A row with
     * `chosen: []` is a designer having removed everything, and re-proposing
     * over that would be the same discarding this path exists to avoid.
     */
    /*
     * WHERE THE CHANGE BEGINS, resolved at the point choices are touched and
     * NOT at the top of the handler.
     *
     * Order matters here: the garment, state and ceiling guards above are more
     * specific, and hoisting this above them made a request for a garment that
     * is not in the look answer "costume not in this breakdown" — a true
     * sentence about the wrong problem, which sends the caller to the wrong
     * place. A guard that can pre-empt a better message belongs after it.
     */
    const imageAnchor = await changeAnchor(tx, scriptId, body.costumeKey);
    if (imageAnchor === null) {
      return reply.code(400).send({
        error: 'costume not in this breakdown',
        detail: 'The costume key names no current span, so there is no change to '
          + 'record a choice against.',
      });
    }

    const existingChoices = await choicesFor(tx, { scriptId, changeKey: imageAnchor });
    const wantChoice = garments
      .filter((g) => scope === 'costume'
        || g.label === body.item || g.units.includes(typeof body.item === 'string' ? body.item : ''))
      /*
       * KEYED ON THE ENTRY, asked about the UNIT.
       *
       * A choice belongs to the entry — one row per garment record, which is
       * what `garment_choices` is keyed on — but the question put to the
       * proposer names the thing that will be drawn. Asking about "purse or
       * clutch" invites an answer about two bags.
       */
      .map((g) => ({
        key: aggregationKey(g.label), item: promptSubject(g), note: g.note ?? null,
      }))
      .filter((g) => !existingChoices.has(g.key));

    /*
     * A CHANGED POINT THIS GARMENT DOES NOT HAVE IS REFUSED BEFORE THE PROPOSAL SPENDS. The script point exists only
     * where the item's own words name an attribute, the condition point only on a state picture, and the chosen
     * point only where a choice row already exists — with none, the draw would propose one, so nobody was shown it.
     */
    if (scope === 'garment' && pointsSent) {
      const early = findGarment(garments, typeof body.item === 'string' ? body.item : '');
      const earlyItem = early === null ? '' : promptSubject(early);
      const missing: GarmentPointKey | null = pointEdits.script !== undefined && specifiedAttributes(earlyItem).length === 0 ? 'script'
        : pointEdits.state !== undefined && wantedState === null ? 'state'
          : pointEdits.chosen !== undefined && wantChoice.length > 0 ? 'chosen' : null;
      if (missing !== null) {
        const refused = garmentPointsRefusal(new GarmentPointsRefused('point_not_on_garment',
          'This garment’s details changed since its points were read. Open the points again to see them as they are now.', missing));
        return reply.code(refused.status).send(refused.body);
      }
    }

    let proposal: Awaited<ReturnType<typeof proposeChoices>> | null = null;
    if (wantChoice.length > 0) {
      // No-op once seeded. Here rather than at org creation so an org made
      // before this existed gets a vocabulary the first time it needs one.
      await seedVocabulary(tx, { orgId: membership.orgId, addedBy: membership.userId });
      proposal = await proposeChoices(tx, {
        orgId: membership.orgId,
        // The project, so the proposer can narrow its colour enum to the
        // palette when one exists. Undefined would silently mean "no palette".
        projectId: script.project_id,
        model: getProvider(breakdownProviderName()).modelFor({ promptVersion: PROMPT_VERSION }),
        garments: wantChoice,
      });
      /*
       * A FAILED PROPOSAL DOES NOT STOP THE IMAGE. The garment simply has no
       * chosen attributes, which is exactly the state it was in a moment ago —
       * the image path has always worked without them. Failing the request
       * instead would take a working feature away over an optional one.
       */
      if (proposal.providerError === null && proposal.outcomes.length > 0) {
        await storeProposed(tx, {
          orgId: membership.orgId, scriptId, changeKey: imageAnchor,
          outcomes: proposal.outcomes,
        });
      }
      if (proposal.costUsd !== null && proposal.costUsd > 0) {
        await recordUsage({
          kind: 'attribute_choice',
          inputTokens: proposal.inputTokens,
          outputTokens: proposal.outputTokens,
          costUsd: proposal.costUsd,
        });
      }
    }

    /*
     * Re-read, so the prompt carries what was just written AND anything a
     * designer edited earlier. Rebuilding from `proposal` alone would miss the
     * edited rows, which are the ones that must never be overridden.
     */
    const choices = await choicesFor(tx, { scriptId, changeKey: imageAnchor });
    const chosenFor = (item: string): SpecifiedAttribute[] =>
      choices.get(aggregationKey(item))?.chosen ?? [];

    /*
     * ── SWATCH OR WORD, DECIDED ONCE ──
     *
     * The palette is read for the whole costume rather than per garment, and
     * the decision comes from `pathForGarment` — the same function the quote
     * uses, so what a user was told and what they are billed cannot diverge.
     *
     * A PLATE IS ALWAYS THE WORD PATH. One garment, one swatch: a sheet has no
     * single colour to attach, and nothing afterwards could say which garment
     * a swatch was meant for.
     */
    /*
     * NO PALETTE IS A REAL STATE, not an error. A project that has not set one
     * still generates images; every colour then resolves through the
     * representative table instead of through a designer's stored hex. Read in
     * `garmentInputFor`, which the points preview reads through too.
     */

    /*
     * ── THE SUBJECT OF THE PROMPT IS THE UNIT ──
     *
     * `body.item` is whatever the client sent, which for a grid cell IS a
     * unit. Resolving it through the loader means a client that sent the raw
     * label still gets a drawable subject, and an entry with no unit — a
     * hedge, a non-garment — is refused rather than ordered.
     */
    const asked = typeof body.item === 'string' ? body.item : '';
    const chosenGarment = findGarment(garments, asked);
    if (scope === 'garment' && chosenGarment !== null && chosenGarment.unit === null) {
      return reply.code(400).send({
        error: 'this entry is not one garment',
        detail: `"${chosenGarment.label}" is ${chosenGarment.kind === 'hedge'
          ? 'a question the breakdown was not sure about'
          : 'not something worn'}, so there is nothing to draw. Nothing has been charged.`,
      });
    }
    const item = chosenGarment === null ? asked : promptSubject(chosenGarment);
    const garmentInput = scope === 'costume' ? null : await garmentInputFor(tx, {
      scriptId, projectId: script.project_id, anchor: imageAnchor, item,
      label: chosenGarment?.label ?? asked, state: wantedState,
    });
    const decision = garmentInput === null ? pathForPlate() : garmentInput.decision;

    /*
     * ON THE SWATCH PATH THE COLOUR COMES OUT OF THE TEXT.
     *
     * Not tidying: the measured prompt withheld the colour word, and that is
     * what produced dE 7.62. Naming the colour AND attaching a swatch is an
     * unmeasured variant, and it is the variant where the text's own prior
     * (`emerald` read as bottle green) could pull against the reference.
     */
    /*
     * ── ONLY A *CHOSEN* COLOUR COMES OUT OF THE TEXT ──
     *
     * On the swatch path the colour is carried by the image, so naming it
     * again is the unmeasured variant where the text's prior could pull
     * against the reference. That reasoning applies to a CHOSEN colour, which
     * lives in the attribute block and can be removed.
     *
     * A SPECIFIED colour cannot be removed and must not be: it is part of the
     * item's own name — `navy wool overcoat` — so taking it out would change
     * which garment was asked for. It also does not need removing, because
     * the swatch is drawn from the representative for that exact word. The
     * text and the image cannot disagree when one is derived from the other.
     */
    /*
     * THE GARMENT'S PROMPT, FROM ITS POINTS AS THEY STAND (0239): `promptFor`
     * with the input above — the state included, and the swatch unaffected by
     * it: a bloodied navy coat is still navy, `chosen` belongs to the garment
     * record and is shared across every state (0042), so the colour path is
     * decided by the same call the quote uses — and a person's words for any
     * point. With none it is `promptFor`'s own text, byte for byte.
     */
    let pointsChanged: GarmentPointKey[] = [];
    let garmentText: string | null = null;
    if (garmentInput !== null && edited === null) {
      try {
        const built = garmentPrompt(garmentInput.input, pointEdits);
        garmentText = built.prompt;
        pointsChanged = built.changed;
      } catch (error) {
        if (!(error instanceof GarmentPointsRefused)) throw error;
        const refused = garmentPointsRefusal(error);
        return reply.code(refused.status).send(refused.body);
      }
    }
    const prompt = edited ?? garmentText ?? wholeCostumePromptFor(garments.map((g) => ({
      // ASKED FOR BY UNIT, chosen-for by ENTRY. The plate orders things that
      // can be drawn; the choices belong to the record they came from.
      item: promptSubject(g), layer: g.layer, chosen: chosenFor(g.label),
    })));
    // A changed point is an edit by a person, as a typed prompt is; the record says which (costume_images.points_changed).
    const promptSource = edited === null && pointsChanged.length === 0 ? 'generated' : 'user_edited';

    /*
     * THE SWATCH IS DRAWN HERE, FROM THE STORED WORD, AT REQUEST TIME.
     * Never uploaded by the browser and never cached: the bytes the model sees
     * are derived from the record on every call, so they cannot drift from it.
     */
    const swatch = decision.path === 'swatch' && decision.hex !== null
      ? swatchPng(decision.hex)
      : null;
    /*
     * WHY, WHEN THERE IS NO PICTURE. The costume page shows `message`, so each
     * answer below carries one in plain words rather than the error code. The
     * service's own words are the PLATFORM's (its account, its limits, the
     * platform's variables), so they go to the log for the platform team and
     * the studio gets `noPictureSentence`, chosen from the status alone.
     */
    const failure = drawFailure();
    let image;
    try {
      image = swatch === null
        ? await generateGarmentImage(prompt, failure)
        : await editGarmentImage(prompt, {
          bytes: swatch, filename: 'swatch.png', contentType: 'image/png',
        }, failure).catch((error: unknown) => {
          if (error instanceof ImageRefused) { failure.refused = true; return null; }
          throw error;
        });
    } catch (error) {
      // A swatch is a reference picture; a provider that draws from words only says so, before any spend.
      if (error instanceof ImageCapabilityMissing) {
        return reply.code(409).send({ error: 'image_capability_missing', message: error.message, detail: error.message });
      }
      if (error instanceof ImageProviderUnavailable) {
        return reply.code(503).send({
          error: 'image_provider_unavailable',
          message: 'Image generation is not set up for this studio yet, so no garment picture can be made.',
        });
      }
      throw error;
    }
    if (image === null && failure.refused) {
      return reply.code(422).send({
        error: 'image_refused',
        message: 'The image service declined to draw this garment, so nothing was kept. Change the prompt and try again.',
      });
    }
    if (image === null) {
      logNoPicture(request.log, failure);
      return reply.code(502).send({
        error: 'image_provider_failed',
        message: noPictureSentence(failure),
        detail: 'The provider returned no image. Nothing has been stored or charged here — '
          + 'check the spend meter, which records what actually left.',
      });
    }

    /*
     * THE RECEIPT FIRST. §4 — the money left when the model answered, and a
     * usage row inside this transaction would roll back with a failed store.
     */
    await recordUsage({
      kind: 'image',
      inputTokens: image.inputTokens,
      outputTokens: image.outputTokens,
      costUsd: image.costUsd,
    });

    const storageKey = imageStorageKey(membership.orgId, scriptId, prompt, image.contentType === 'image/png' ? 'png' : 'jpg');
    await storage.put(storageKey, image.bytes, image.contentType);

    const [row] = await tx<{ id: string; created_at: string }[]>`
      insert into costume_images (
        org_id, project_id, script_id, costume_key, item, storage_key,
        width, height, provider, model, prompt, prompt_source, scope, garment_count, garments,
        input_tokens, output_tokens, cost_usd, created_by,
        render_path, swatch_hex, swatch_source, state_name, points_changed
      ) values (
        ${membership.orgId}::uuid, ${script.project_id}::uuid, ${scriptId}::uuid,
        ${body.costumeKey}, ${scope === 'costume' ? null : (body.item as string)}, ${storageKey},
        1024, 1024, ${image.provider}, ${image.model}, ${prompt}, ${promptSource}, ${scope},
        ${garmentCount}, ${named === null ? null : tx.json(named)},
        ${image.inputTokens}, ${image.outputTokens}, ${image.costUsd},
        ${membership.userId}::uuid,
        ${swatch === null ? 'word' : 'swatch'}, ${swatch === null ? null : decision.hex},
        ${swatch === null ? null : decision.hexFrom}, ${wantedState}, ${tx.array(pointsChanged)}::text[]
      ) returning id, to_json(created_at)#>>'{}' as created_at`;

    return reply.code(201).send({
      id: row?.id,
      /*
       * ── THE PROVENANCE TRAVELS WITH THE NEW IMAGE ──
       *
       * Without these the client appends a row carrying neither, and the
       * detail then says "generated before we recorded how the colour was
       * supplied" about an image whose render path was in fact recorded one
       * statement ago. A false claim about our own record, on the screen whose
       * job is provenance.
       */
      scope,
      renderPath: swatch === null ? 'word' : 'swatch',
      swatchHex: swatch === null ? null : decision.hex,
      swatchSource: swatch === null ? null : decision.hexFrom,
      costumeKey: body.costumeKey,
      item: body.item,
      /*
       * WHICH STATE, TRAVELLING WITH THE NEW ROW FOR THE SAME REASON AS THE
       * RENDER PATH. Without it the client appends an image with no state and
       * files it under the garment — so the bloodied one would appear as the
       * coat, which is the merge the whole feature exists to prevent.
       */
      stateName: wantedState,
      /*
       * THE PROMPT TRAVELS WITH THE IMAGE, ALWAYS.
       *
       * §9: an image cannot decline to assert. Everything in it beyond this
       * text was chosen by the renderer and not by the script, and that
       * sentence is only checkable if the request is shown beside the result.
       */
      prompt,
      promptSource,
      /** Which of the prompt's points a person changed (0239), in the prompt's order. */
      pointsChanged,
      costUsd: image.costUsd,
      createdAt: row?.created_at ?? null,
    });
  }));

  /**
   * GET /v1/scripts/:id/cast — THE ROSTER FOR THIS SCRIPT, WITH THE CUES.
   *
   * `character_aliases` has been written on every parse since the beginning and
   * read by NOTHING. The comment in persist.ts says the rows exist so "a human
   * needs to audit a merge later" — and there was no surface on which to do it.
   *
   * Alias resolution is one of exactly two jobs the LLM is allowed, and its
   * evidence was invisible. This is the evidence.
   *
   * ── SCRIPT SCOPE MEANS SCRIPT SCOPE ──
   *
   * This selected `where c.project_id = ...` and returned every character in
   * the project, under a route named for a script and a page header naming a
   * file. The summary said 27 speaking cast; this said 55; both were honest
   * about different questions. Two unrelated screenplays in one project made
   * it visible — one script with three drafts would have hidden it forever,
   * because project scope and script scope would have agreed by coincidence.
   *
   * The roster now comes from the BREAKDOWN, via the derivation `summarise`
   * uses, so the two numbers cannot differ. `characters` stays project-level:
   * a character surviving across drafts is what that table is for, and the
   * alias rows it carries are the whole reason this endpoint exists. It is
   * consulted for EVIDENCE and never for counts — `speaking_scene_count` is
   * written by whichever parse ran last and held a mixture of both scripts'
   * figures on this very project.
   */
  app.get('/v1/scripts/:id/cast', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }

    const { scenes } = await loadBreakdown(tx, scriptId);
    const roster = rosterFrom(scenes);

    /*
     * Alias evidence, keyed by normalized name. A LEFT JOIN in spirit: a cue in
     * this draft with no `characters` row still appears on the page, carrying
     * no aliases. Dropping it would make the roster shorter than the breakdown
     * it describes, which is the failure this endpoint just had, inverted.
     */
    const evidence = await tx<{
      id: string; normalized: string; canonical_name: string;
      is_from_cast_input: boolean; aliases: string[] | null; sources: string[] | null;
    }[]>`
      select c.id, c.normalized, c.canonical_name, c.is_from_cast_input,
             array_agg(a.alias order by a.alias) filter (where a.alias is not null) as aliases,
             array_agg(distinct a.source) filter (where a.source is not null) as sources
      from characters c
      left join character_aliases a on a.character_id = c.id
      where c.project_id = ${projectId}::uuid
      group by c.id`;
    const byNormalized = new Map(evidence.map((r) => [r.normalized.trim().toUpperCase(), r]));

    /*
     * Most-seen first, ties by first appearance, then by name. Every key is an
     * exact integer from the parse, so the order is total and identical on
     * every run — a sort leaving ties to the engine would reorder the page
     * between requests for no reason anybody could point at.
     */
    const ordered = [...roster.values()].sort(
      (a, b) => b.speakingScenes - a.speakingScenes
        || b.scenes - a.scenes
        || a.firstAt - b.firstAt
        || a.normalized.localeCompare(b.normalized),
    );

    return {
      scriptId,
      cast: ordered.map((entry) => {
        const row = byNormalized.get(entry.normalized);
        return {
          /** Null when this draft names somebody the project roster does not. */
          id: row?.id ?? null,
          name: row?.canonical_name ?? entry.normalized,
          normalized: entry.normalized,
          /** Counted over THIS SCRIPT'S breakdown, never read off a column. */
          sceneCount: entry.scenes,
          speakingSceneCount: entry.speakingScenes,
          fromCastInput: row?.is_from_cast_input ?? false,
          /*
           * THE LITERAL CUES THE PARSER SAW IN THIS DRAFT. Not the model's
           * opinion of who they are — these are what is printed above the
           * dialogue, which is what a person needs to check a merge.
           */
          cues: entry.cues,
          /*
           * PROJECT-LEVEL alias rows, kept separate from `cues` above. One is
           * what this draft prints; the other is what something asserted about
           * the project. Conflating them makes a model's guess look like a
           * parse.
           */
          aliases: row?.aliases ?? [],
          sources: row?.sources ?? [],
        };
      }),
      /*
       * NOTHING HERE IS EDITABLE YET, and saying so beats a page that looks
       * like it accepts corrections and drops them.
       */
      editable: false,
    };
  }));

  /**
   * GET /v1/scripts/:id/moods — WHAT THE MODEL ASSIGNED AND WHAT IT DECLINED.
   *
   * `pnpm moods` and `pnpm label-moods` were CLI-only, so nobody but a
   * developer could assess mood quality — and mood is model output shown to
   * users. Declined is its own state, deliberately distinct from "not
   * analysed", and this is the only place the three are counted together.
   */
  app.get('/v1/scripts/:id/moods', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const [script] = await tx<{ id: string; scene_count: number | null }[]>`
      select id, scene_count from scripts
      where id = ${scriptId}::uuid and project_id = ${projectId}::uuid`;
    if (script === undefined) return reply.code(404).send({ error: 'script not found' });

    const rows = await tx<{ mood_tag: string | null; declined: boolean; n: string }[]>`
      select mood_tag, mood_declined as declined, count(*)::text as n
      from scene_analyses
      where script_id = ${scriptId}::uuid and is_current
      group by mood_tag, mood_declined
      order by count(*) desc`;

    const analysed = rows.reduce((n, r) => n + Number(r.n), 0);
    const declined = rows.filter((r) => r.declined).reduce((n, r) => n + Number(r.n), 0);
    const scenes = script.scene_count ?? 0;

    return {
      scenes,
      analysed,
      /*
       * THREE STATES, NEVER TWO. Declined is the model looking and saying none
       * of the seven apply — about a quarter of real scenes — and folding it
       * into "no mood" would read as a failure rather than an answer.
       */
      declined,
      assigned: analysed - declined,
      notAnalysed: Math.max(scenes - analysed, 0),
      byTag: rows
        .filter((r) => !r.declined && r.mood_tag !== null)
        .map((r) => ({ tag: r.mood_tag ?? '', scenes: Number(r.n) })),
    };
  }));

  /**
   * GET /v1/images/:id — THE BYTES.
   *
   * Served from OUR storage, not redirected to the provider: one of the two
   * viable providers hands back time-limited URLs, and an image somebody paid
   * $0.05 for must not expire. RLS scopes the row, so a caller cannot read
   * another org's image by guessing a uuid.
   */
  app.get('/v1/images/:id', orgRoute(async ({ tx, request, reply }) => {
    const imageId = (request.params as { id: string }).id;
    if (!UUID.test(imageId)) return reply.code(400).send({ error: 'image id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const row = await resolveImageInProject(tx, imageId, projectId);
    // 404 rather than 403 — another org's image does not exist to this caller.
    if (row === null) return reply.code(404).send({ error: 'image not found' });

    try {
      const bytes = await storage.get(row.storage_key);
      return reply
        // What the bytes ARE: OpenAI drew PNG, Cloudflare's FLUX draws JPEG.
        .header('content-type', pictureType(bytes) ?? 'image/png')
        // Immutable: a generated image never changes. A re-generation is a new
        // row with a new id, so nothing served here can go stale.
        .header('cache-control', 'private, max-age=31536000, immutable')
        .send(Buffer.from(bytes));
    } catch {
      return reply.code(409).send({
        error: 'the image is not readable',
        detail: 'The row exists and the bytes are missing from storage. This image was '
          + 'paid for; the record of that spend is on the spend meter.',
      });
    }
  }));

  /**
   * PUT /v1/scripts/:id/choices — a designer's decision about one garment.
   *
   * ── WHY THERE IS NO EDITOR FOR `specified` ──
   *
   * If the script's attributes are wrong, the EXTRACTION is wrong and the fix
   * is upstream. An editor here would let a correction to the record be
   * recorded as something the writer wrote, which is the one confusion this
   * whole design exists to prevent.
   *
   * ── AND WHY AN EDIT IS NEVER OVERWRITTEN BY A PROPOSAL ──
   *
   * `storeEdited` sets `user_edited`, and the proposal path refuses to write
   * over that. A background re-proposal quietly replacing a designer's decision
   * would be indistinguishable, afterwards, from the model having agreed with
   * them.
   */
  app.put('/v1/scripts/:id/choices', orgRoute(async ({ tx, request, reply, membership }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const body = (request.body ?? {}) as {
      costumeKey?: unknown; item?: unknown; chosen?: unknown;
    };
    if (typeof body.costumeKey !== 'string' || body.costumeKey === '') {
      return reply.code(400).send({ error: 'costumeKey is required' });
    }
    if (typeof body.item !== 'string' || body.item.trim() === '') {
      return reply.code(400).send({ error: 'item is required' });
    }
    if (!Array.isArray(body.chosen)) {
      return reply.code(400).send({
        error: 'chosen must be an array',
        detail: 'An empty array is a designer removing every attribute, which is a '
          + 'decision. Omitting the field is not — send [] to clear.',
      });
    }

    /*
     * THE GARMENT MUST EXIST IN THE STORED LOOK, same rule as the image route.
     * Free text would let a choice be recorded against a garment nobody
     * extracted, and it would then reach a prompt.
     */
    const [look] = await tx<{ items: { item: string }[] }[]>`
      select items from costume_looks
      where script_id = ${scriptId}::uuid and costume_key = ${body.costumeKey} and is_current
      order by created_at desc limit 1`;
    const garments = garmentsOf(look?.items);
    if (findGarment(garments, typeof body.item === 'string' ? body.item : '') === null) {
      return reply.code(400).send({
        error: 'no such garment in this costume',
        detail: 'A choice is recorded only for a garment the extraction returned.',
      });
    }

    /*
     * EVERY WORD MUST BE IN THE VOCABULARY.
     *
     * The same check the proposer's schema enforces, applied to a human. A
     * designer adding a term does it through the vocabulary, as a recorded act
     * with an author — never as a side effect of using it here, which would
     * make the table a log of whatever was typed.
     */
    await seedVocabulary(tx, { orgId: membership.orgId, addedBy: membership.userId });
    // CHOICE, so choosable only — a designer must not be able to store `muted`
    // as a colour through the editor either.
    const vocabulary = await vocabularyFor(tx, membership.orgId, { choosableOnly: true });
    const chosen: SpecifiedAttribute[] = [];
    const seenKinds = new Set<string>();
    for (const raw of body.chosen as unknown[]) {
      const entry = raw as { kind?: unknown; word?: unknown };
      const kind = typeof entry.kind === 'string' ? entry.kind : '';
      const word = typeof entry.word === 'string' ? entry.word.trim().toLowerCase() : '';
      if (!ATTRIBUTE_KINDS.includes(kind as never)) {
        return reply.code(400).send({ error: `unknown attribute kind "${kind}"` });
      }
      if (!vocabulary[kind as (typeof ATTRIBUTE_KINDS)[number]].includes(word)) {
        return reply.code(400).send({
          error: `"${word}" is not in the vocabulary`,
          detail: 'Add the term first. A term entering the vocabulary as a side effect '
            + 'of being used is how a controlled vocabulary stops being one.',
        });
      }
      // AT MOST ONE PER KIND. Two colours for one coat is two decisions in a
      // field with room for one, and the prompt would state both.
      if (seenKinds.has(kind)) {
        return reply.code(400).send({ error: `two values for ${kind}` });
      }
      seenKinds.add(kind);
      chosen.push({ kind: kind as (typeof ATTRIBUTE_KINDS)[number], word });
    }

    /*
     * THE CHOICE IS RECORDED AGAINST THE CHANGE, not against the span.
     *
     * This is the write that used to be destroyed by `costume_split`: the span
     * hash changed, both halves got new keys, and the designer's decision
     * belonged to neither — measured at 3 rows on one split, with no error.
     */
    const anchor = await changeAnchor(tx, scriptId, body.costumeKey);
    if (anchor === null) {
      return reply.code(400).send({
        error: 'costume not in this breakdown',
        detail: 'The costume key names no current span, so there is no change to '
          + 'record this choice against.',
      });
    }
    await storeEdited(tx, {
      orgId: membership.orgId, scriptId, changeKey: anchor,
      aggregationKey: aggregationKey(body.item), chosen,
    });
    return reply.code(200).send({ chosen, chosenSource: 'user_edited' });
  }));

  /**
   * GET /v1/scripts/:id/palette — the production's colours, the default this
   * script would propose, and the garments that fall outside.
   *
   * ── ALL THREE ON ONE RESPONSE, DELIBERATELY ──
   *
   * They are one question — "what are this film's colours, and does the script
   * agree" — and a screen answering it from three requests would be three
   * views of one thing, which is how the header once said 1 scene while the
   * contact sheet showed 84.
   *
   * `conflicts` is a NOTE, never an action. Nothing recolours, nothing warns,
   * nothing gates. The script says what it says; the palette is ours; the
   * tension between them is information for a person — and only we can compute
   * it, because only we kept script-stated and designer-chosen apart.
   */
  app.get('/v1/scripts/:id/palette', orgRoute(async ({ tx, request, reply, membership }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const script = await resolveScriptInProject(tx, scriptId, projectId);
    if (script === null) return reply.code(404).send({ error: 'script not found' });

    const looks = await tx<{ items: { item: string }[] }[]>`
      select items from costume_looks where script_id = ${scriptId}::uuid and is_current`;
    /*
     * THE LABEL, deliberately: the palette counts colours the WRITER used, and
     * those words live in the designer's phrasing. `defaultPaletteFrom` reads
     * `specifiedAttributes` off the text, and a unit has had its alternatives
     * stripped — so counting units would drop colours the script actually
     * named.
     */
    const garments = garmentsOf(looks.flatMap((l) => l.items ?? []))
      .map((g) => ({ item: g.label }));

    /*
     * A WRITE ON A READ, AND THE REASON IT IS ACCEPTABLE HERE.
     *
     * The vocabulary was seeded only on write paths, so an org that had never
     * saved a palette or generated an image had an EMPTY one — and the picker
     * showed a designer nothing to choose from on the screen whose whole job is
     * choosing. Found by the picker's own test: 0 swatches.
     *
     * `seedVocabulary` is idempotent and is a one-time copy of a hardcoded
     * constant into a per-org table. It is not a decision, it does not depend
     * on the request, and skipping it leaves a control that offers nothing. The
     * alternative — falling back to the lexicon on read — would mean the picker
     * offering words the table does not hold, which is the distinction the
     * table exists to draw.
     */
    await seedVocabulary(tx, { orgId: membership.orgId, addedBy: membership.userId });

    const palette = await paletteFor(tx, { projectId: script.project_id });
    return {
      palette,
      /**
       * WHAT THIS SCRIPT WOULD PROPOSE, whether or not a palette exists.
       *
       * Offered even when one does, because a designer comparing their palette
       * against the script's own counts is exactly the comparison this is for.
       */
      suggested: defaultPaletteFrom(garments),
      /** Empty array when there is no palette — nothing to fall outside of. */
      conflicts: palette === null ? [] : conflictsWithPalette(garments, palette),
      garmentsConsidered: garments.length,
      /*
       * EVERY COLOUR TERM THIS PRODUCTION MAY USE.
       *
       * Served so the picker's grid IS the vocabulary rather than a hardcoded
       * list beside it — a designer who adds `oxblood` gets a swatch for it,
       * and no screen can offer a word the rest of the system would refuse.
       */
      /**
       * ── EVERY CHOOSABLE KIND, NOT JUST COLOUR ──
       *
       * This served `.colour` alone while colour was the only editable
       * attribute. Material, pattern, era and fit are chosen from the same
       * controlled table, so the whole record travels and each editor takes
       * its own kind out of it — rather than four more round trips, or four
       * hardcoded lists beside a table that grows.
       *
       * `choosableOnly` stays, and is the reason `muted` and `dark` cannot
       * reappear in a picker: the detection lexicon leaking into the choice UI
       * is the defect that flag exists for.
       */
      vocabulary: await vocabularyFor(tx, membership.orgId, { choosableOnly: true }),
      /**
       * ── AND THE STATE NAMES, WHICH ARE A DIFFERENT SET ──
       *
       * Not `vocabulary.condition`. That list is `choosableOnly`, so it holds
       * only the single words a designer may pick as a garment ATTRIBUTE — and
       * a state name may be a phrase, which is deliberately never choosable.
       * Reusing the choosable list would give the state picker a vocabulary
       * missing exactly the names the feature was built for.
       *
       * Sent on the same request as the palette for the same reason: one round
       * trip, and no state where the screen has the words for one editor and
       * not the other.
       */
      stateNames: (await vocabularyFor(tx, membership.orgId)).condition,
    };
  }));

  /**
   * PUT /v1/scripts/:id/palette — set the production's colours.
   *
   * On the SCRIPT for routing convenience and stored against the PROJECT,
   * because draft 4 of the same film is the same production. A palette that
   * reset on re-upload is a palette nobody maintains.
   */
  app.put('/v1/scripts/:id/palette', orgRoute(async ({ tx, request, reply, membership }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const script = await resolveScriptInProject(tx, scriptId, projectId);
    if (script === null) return reply.code(404).send({ error: 'script not found' });

    const body = (request.body ?? {}) as { name?: unknown; colours?: unknown };
    if (typeof body.name !== 'string' || body.name.trim() === '') {
      return reply.code(400).send({ error: 'a palette needs a name' });
    }
    if (!Array.isArray(body.colours) || body.colours.length === 0) {
      return reply.code(400).send({
        error: 'a palette needs at least one colour',
        detail: 'An empty palette would leave the proposer nothing to choose from, '
          + 'which is worse than no palette at all — that falls back to the full '
          + 'vocabulary.',
      });
    }

    await seedVocabulary(tx, { orgId: membership.orgId, addedBy: membership.userId });
    try {
      const palette = await writePalette(tx, {
        orgId: membership.orgId,
        projectId: script.project_id,
        createdBy: membership.userId,
        name: body.name.trim(),
        colours: (body.colours as unknown[]).map((raw) => {
          const c = raw as { word?: unknown; hex?: unknown; role?: unknown; reason?: unknown };
          return {
            word: typeof c.word === 'string' ? c.word : '',
            hex: typeof c.hex === 'string' ? c.hex : null,
            role: c.role === 'neutral' ? 'neutral' as const : 'key' as const,
            reason: typeof c.reason === 'string' ? c.reason : '',
          };
        }),
      });
      return reply.code(200).send({ palette });
    } catch (error) {
      if (error instanceof PaletteRejected) {
        return reply.code(400).send({ error: error.message, word: error.word });
      }
      throw error;
    }
  }));

  /**
   * PUT /v1/scripts/:id/states — create or update a condition state.
   *
   * ── A HUMAN ACT, AND THERE IS NO OTHER WAY IN ──
   *
   * A condition state is a distinct physical garment: a blood double is a
   * second coat to buy. WHICH states a production builds is a design and
   * budget decision worth real money, and the script does not contain it — so
   * this route requires a user and the extraction has no path to it.
   *
   * The state NAME comes from the production's condition vocabulary. Free text
   * would give `bloodstained` and `blood-stained` as two states with nothing
   * able to tell they are one.
   */
  app.put('/v1/scripts/:id/states', orgRoute(async ({ tx, request, reply, membership }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const body = (request.body ?? {}) as {
      costumeKey?: unknown; item?: unknown; stateName?: unknown;
      multiples?: unknown; note?: unknown;
    };
    if (typeof body.costumeKey !== 'string' || typeof body.item !== 'string'
      || typeof body.stateName !== 'string') {
      return reply.code(400).send({ error: 'costumeKey, item and stateName are required' });
    }

    const [look] = await tx<{ items: { item: string }[] }[]>`
      select items from costume_looks
      where script_id = ${scriptId}::uuid and costume_key = ${body.costumeKey} and is_current
      order by created_at desc limit 1`;
    const garment = findGarment(garmentsOf(look?.items), body.item);
    if (garment === null) {
      return reply.code(400).send({
        error: 'no such garment in this costume',
        detail: 'A state belongs to a garment the extraction found.',
      });
    }

    await seedVocabulary(tx, { orgId: membership.orgId, addedBy: membership.userId });
    /*
     * NOT `choosableOnly` — that flag answers a different question.
     *
     * `choosable` means "a designer may pick this as a GARMENT ATTRIBUTE",
     * which is what reaches an image prompt and gets checked a word at a time.
     * A state NAME is neither: `blood stage one` is a phrase, deliberately not
     * choosable, and filtering it out here would make the authored-addition
     * path add a term the state route then refuses.
     */
    const vocabulary = await vocabularyFor(tx, membership.orgId);
    try {
      await writeState(tx, {
        orgId: membership.orgId,
        scriptId,
        costumeKey: body.costumeKey,
        // KEYED ON THE ENTRY, like every choice — a state belongs to the
        // garment record, and the record is what `aggregationKey` addresses.
        aggregationKey: aggregationKey(garment.label),
        stateName: body.stateName,
        /*
         * FINITE, or it is not a count. `typeof NaN === 'number'`, and
         * `Math.max(1, Math.floor(NaN))` is NaN — which reaches an integer
         * column and 500s where every other bad input here gets a 400.
         */
        multiples: Number.isFinite(body.multiples) ? Number(body.multiples) : 1,
        note: typeof body.note === 'string' && body.note.trim() !== '' ? body.note : null,
        createdBy: membership.userId,
        permitted: vocabulary.condition,
      });
    } catch (error) {
      if (error instanceof StateNameRejected) {
        return reply.code(400).send({
          error: 'state name not in the vocabulary',
          detail: error.message,
        });
      }
      throw error;
    }
    return reply.code(201).send({ scriptId, costumeKey: body.costumeKey, ok: true });
  }));

  /**
   * DELETE /v1/scripts/:id/states — remove one. Deleting is a decision too.
   */
  app.delete('/v1/scripts/:id/states', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const q = request.query as { costumeKey?: string; item?: string; stateName?: string };
    if (typeof q.costumeKey !== 'string' || typeof q.item !== 'string'
      || typeof q.stateName !== 'string') {
      return reply.code(400).send({ error: 'costumeKey, item and stateName are required' });
    }
    const [look] = await tx<{ items: { item: string }[] }[]>`
      select items from costume_looks
      where script_id = ${scriptId}::uuid and costume_key = ${q.costumeKey} and is_current
      order by created_at desc limit 1`;
    const garment = findGarment(garmentsOf(look?.items), q.item);
    if (garment === null) return reply.code(400).send({ error: 'no such garment in this costume' });
    await deleteState(tx, {
      scriptId, costumeKey: q.costumeKey,
      aggregationKey: aggregationKey(garment.label), stateName: q.stateName,
    });
    return { scriptId, ok: true };
  }));

  /** GET /v1/scripts/:id/images — what has been generated, and what it cost. */
  app.get('/v1/scripts/:id/images', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const rows = await tx<{
      id: string; costume_key: string; item: string | null; prompt: string;
      prompt_source: string; scope: string; garment_count: number | null;
      garments: string[] | null;
      render_path: string | null; swatch_hex: string | null;
      state_name: string | null; points_changed: string[];
      cost_usd: string | null; created_at: string;
    }[]>`
      select id, costume_key, item, prompt, prompt_source, scope, garment_count, garments,
             render_path, swatch_hex, state_name, points_changed,
             cost_usd::text,
             to_json(created_at)#>>'{}' as created_at
      from costume_images where script_id = ${scriptId}::uuid
      order by created_at desc`;
    return {
      images: rows.map((r) => ({
        id: r.id,
        costumeKey: r.costume_key,
        /** Null on a costume-scope image, which is not of an item. */
        item: r.item,
        /**
         * WHICH CONDITION STATE THIS IS A PICTURE OF.
         *
         * NULL is the garment itself — every image predating the column, and
         * the one the costume rate already covers. Filing a state image under
         * the garment would put a bloodied coat forward as the coat, which is
         * exactly the merge a state exists to prevent.
         */
        stateName: r.state_name,
        prompt: r.prompt,
        /**
         * WHO WROTE THE PROMPT. `user_edited` means the costume record no
         * longer describes this image, and the screen says so rather than
         * leaving a user to infer it from a picture that does not match.
         */
        promptSource: r.prompt_source,
        /** Which of the prompt's points a person changed before drawing (0239); empty for none. */
        pointsChanged: r.points_changed,
        scope: r.scope,
        /**
         * HOW MANY GARMENTS THE PLATE WAS ASKED FOR. Null on a garment image.
         *
         * The screen shows it beside a costume plate so "whole" is checkable
         * rather than asserted — a reader can count the frame against it.
         */
        garmentCount: r.garment_count,
        /**
         * WHICH GARMENTS, in the order the prompt numbered them.
         *
         * The count on its own is not enough to check a plate. A reader who
         * counts twelve shapes against a caption saying twelve has learned
         * nothing about whether they are the twelve that were asked for, and
         * the one invention found by scoring was a plate of twelve against a
         * list of eleven — findable only by reading the list.
         *
         * Null on a garment image, whose one item is already in `item`.
         */
        garments: r.garments,
        /**
         * ── HOW THE COLOUR GOT INTO THIS PICTURE ──
         *
         * `swatch` means a flat colour was posted with the request and the
         * garment was rendered from it; `word` means the colour was named in
         * the prompt. Measured, the two land at mean dE 7.62 and 41.76, and
         * they produce pictures that look equally finished — so "is this the
         * accurate render or the word render" is a question somebody WILL ask
         * of an image nobody remembers generating.
         *
         * NULL means the image predates the swatch path. Deliberately not
         * backfilled: labelling it would assert something nobody measured.
         */
        renderPath: r.render_path,
        /** The colour actually drawn, so the picture can be reproduced. */
        swatchHex: r.swatch_hex,
        costUsd: r.cost_usd === null ? null : Number(r.cost_usd),
        createdAt: r.created_at,
      })),
      ceilings: {
        costumeUsd: COSTUME_IMAGE_CEILING_USD,
        scriptUsd: SCRIPT_IMAGE_CEILING_USD,
      },
      /*
       * THE COST FIT, so a screen can quote a figure it did not invent.
       *
       * Coefficients rather than a computed number: the garment count is known
       * to the client and a round trip per hover would be absurd. One source
       * for the numbers, and the residual travels with them so a screen can
       * show a band instead of a point.
       */
      /*
       * THE PRICE AND THE TOKEN MODEL, SEPARATELY.
       *
       * The price is exact — zero residual over fourteen images. What is
       * estimated is how many input tokens the prompt will carry, and the
       * conditions that estimate rests on travel with it so a screen can
       * qualify a quote rather than state one confidently.
       */
      /*
       * THE QUOTES THEMSELVES, not the coefficients to compute them from.
       *
       * Coefficients invite a second implementation, and a review found the
       * browser had already built one — so the exact cost model stopped one
       * layer short of the screen and the number a user read came from a copy
       * that could drift. There is nothing here for a client to compute.
       *
       * Four cases because the screen has four buttons' worth of state, and
       * every one is derived from the same function. `proposing` is how many
       * garments a request would propose for, which is a count the server has.
       */
      /*
       * ── THE SWATCH IS IN THESE FIGURES, AND IT ROUNDS UP ──
       *
       * A garment with a chosen colour renders through `/v1/images/edits` with
       * a swatch attached, which adds about 1030 input tokens and nearly
       * doubles the price. These three quotes are GENERIC — they do not know
       * which garment — so whether a swatch applies cannot be decided here.
       *
       * `fresh` and `decided` therefore quote the SWATCH price. A garment with
       * chosen attributes usually has a colour among them, and proposing
       * almost always produces one. Where it does not, this over-quotes by
       * about half a cent; the opposite error is a user quoted the cheap path
       * and billed the dear one, which is the cost-estimate defect this file
       * already carries two scars from. `bare` has nothing chosen at all, so
       * there is no colour and no swatch, and it quotes the word path exactly.
       */
      quotes: {
        garment: {
          fresh: quoteFor({
            scope: 'garment', garmentCount: 1, hasAttributeBlock: true,
            proposing: 1, rendersFromSwatch: true,
          }),
          decided: quoteFor({
            scope: 'garment', garmentCount: 1, hasAttributeBlock: true,
            proposing: 0, rendersFromSwatch: true,
          }),
          bare: quoteFor({
            scope: 'garment', garmentCount: 1, hasAttributeBlock: false,
            proposing: 0, rendersFromSwatch: false,
          }),
        },
      },
      imagePrice: IMAGE_PRICE,
      tokenModel: TOKEN_MODEL,
      /*
       * AND WHAT PROPOSING COSTS, because the generate button now spends on
       * two things. A quote naming one of them is a figure a user budgets
       * against and is wrong.
       */
      proposalFit: PROPOSAL_COST_FIT,
    };
  }));

  /**
   * GET /v1/spend — WHAT THIS ORGANISATION HAS ACTUALLY SPENT.
   *
   * Org-scoped rather than script-scoped: money is spent by an account, and
   * "what has this cost me" is not a question about one screenplay.
   *
   * Until this existed the only record of any charge was a JSONL file on one
   * developer's machine. A user saw an estimate before every run and could
   * never see a total.
   */
  app.get('/v1/spend', orgRoute(async ({ tx }) => spendFor(tx)));

  /**
   * GET /v1/scripts/:id/history — what has been done to this breakdown.
   *
   * TWO HISTORIES, and this is the one for EDITS. The other is
   * `GET /v1/projects/:id/scripts` — the drafts in a project, where a revision
   * of the screenplay is a new script row rather than a change to this one.
   * They are deliberately separate endpoints: "somebody merged two scenes" and
   * "somebody sent a new draft" are different events with different
   * consequences, and a single merged feed would invite reverting the first
   * kind and the second kind with the same button.
   *
   * A re-parse appears HERE, because it happens to this breakdown.
   */
  app.get('/v1/scripts/:id/history', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const history = await historyFor(tx, scriptId);
    if (history === null) return reply.code(404).send({ error: 'script not found' });
    return history;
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
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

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

    // 404 before listing: a script in another org or project does not exist
    // to this caller, and an empty scene list would be the wrong answer to
    // that.
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }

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
    const breakdown = await loadBreakdown(tx, scriptId);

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
      /*
       * JOINED ON THE FINGERPRINT, NOT ON scene_id.
       *
       * scene_analyses.scene_id is ON DELETE SET NULL, so a re-parse empties
       * every one of them. This join then matched nothing and the endpoint
       * reported generated 0 and cost null — measured on the dev database,
       * 0 against 196 analyses that exist and cost $0.0298.
       *
       * A zero that means "no work done" over work that WAS done and billed is
       * the worst direction for this figure to fail in: a screen reading it
       * offers to re-run analysis somebody has already paid for.
       *
       * The p: fingerprint form is the identity the operation log already
       * trusts and the one loadBreakdown joins on. Same key, one place.
       */
      left join scene_analyses a
        on a.breakdown_key = 'p:' || s.fingerprint
       and a.script_id = s.script_id
       and a.is_current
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
        total: breakdown.operations,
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
        /**
         * PROVENANCE: an older prompt produced these.
         *
         * Renamed from `stalePrompt` alongside `staleParser`, and found by
         * going looking for the class rather than waiting for it — it is the
         * direct sibling of the flag that was fixed one commit earlier and it
         * was left behind, which is the §4 failure this repo had just written
         * a rule about.
         *
         * "Stale" is a conclusion — re-run this — drawn from provenance alone.
         * A prompt version moving does mean the answer would differ if asked
         * again, which makes it more defensible than the parser case; whether
         * that difference is worth re-paying for depends on what changed
         * between the two prompts, and this value cannot know that.
         */
        olderPrompt: promptVersions.some((v) => v !== PROMPT_VERSION),
        /**
         * PROVENANCE ONLY: an older parser produced these.
         *
         * Renamed from `staleParser`, which asserted a conclusion the value
         * cannot support. A parser version moving does not mean any boundary
         * moved — the 0.4.0 -> 0.5.0 bump changed the eighths denominator and
         * matched every scene on both scripts by fingerprint. See the field
         * comments in summary/summary.ts.
         *
         * Whether the analysed TEXT has changed is a different question with a
         * different answer, and the summary reports it as
         * `describingChangedScenes`.
         */
        olderParser:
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
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    return { scriptId, operations: await readLog(tx, scriptId) };
  }));

  /**
   * GET /v1/scripts/:id/story-day -> the corrections, resolved against this parse.
   *
   * ── WHY THIS RETURNS CORRECTIONS AND NOT DAYS ──
   *
   * The rule is pure, it lives in the parser package, and the browser runs it
   * at render time over times the parse already resolved. Returning derived
   * DAYS from here would put a second copy of the rule on the server, and two
   * parse paths eventually disagree — the one failure this product cannot
   * absorb. So this returns only the part the browser cannot compute: which
   * stored derived keys resolve to which scenes.
   *
   * `candidates` IS returned alongside, and is not a second implementation —
   * it is the same function, run on the same input, so a client that wants the
   * numbers without recomputing can have them and cannot get a different
   * answer.
   *
   * ── AND THE ORPHANS ARE HERE BECAUSE THIS IS WHERE THEY ARE VISIBLE ──
   *
   * A correction whose scene a re-parse removed is still in the log, pointing
   * at an identity no current scene has. `docs/story-day.md` §8A(b): dropped,
   * orphaned-and-hidden, orphaned-and-shown — and an operation that silently
   * stops applying is the worst of the three, because `costume_looks.scene_keys`
   * resolved 0 of 304 after one re-parse and nothing failed.
   */
  app.get('/v1/scripts/:id/story-day', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }

    const breakdown = await loadBreakdown(tx, scriptId);
    const log = await readLog(tx, scriptId);
    return { scriptId, ...storyDayState(breakdown.scenes, log) };
  }));

  /**
   * GET /v1/scripts/:id/heading-corrections -> the corrections that do NOT resolve.
   *
   * A heading correction names its scene by derived key. A re-parse that
   * rewrote the scene, or a merge that folded it into another, leaves the entry
   * in the log pointing at nothing — and the replay skips it, as it must: a
   * correction is never moved onto a scene somebody did not correct. This is
   * where that skip is SHOWN rather than silent. Same collector and same
   * resolver as the replay, so an entry is either drawn on its scene or listed
   * here, never neither.
   *
   * Resolved corrections are not repeated here: they ride on each scene as
   * `headingCorrection`, the one place a screen reads them from.
   */
  app.get('/v1/scripts/:id/heading-corrections', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const breakdown = await loadBreakdown(tx, scriptId);
    const bySeq = new Map(breakdown.log.map((o) => [o.seq, o]));
    const unresolved = orphanedOperations(breakdown.log, breakdown.scenes)
      .filter((o) => o.kind === 'correct_heading')
      .map((o) => {
        const entry = bySeq.get(o.seq);
        const fields = entry !== undefined && entry.body.kind === 'correct_heading' ? storedFields(entry.body) : {};
        return { ...o, fields };
      });
    return { scriptId, unresolved };
  }));

  /**
   * GET /v1/scripts/:id/continuity -> §5. Questions only; it asserts nothing.
   *
   * A costume spanning a story-day boundary is where to LOOK, not a defect —
   * spanning is routinely correct. The measurement behind that is in
   * `docs/story-day.md` §5: the one shape that could earn an assertion occurs 0
   * of 22 times on the corpus and 0 of 10 on the real scripts, so there is
   * nothing to assert and the response says so in a field.
   */
  app.get('/v1/scripts/:id/continuity', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }

    const breakdown = await loadBreakdown(tx, scriptId);
    const log = await readLog(tx, scriptId);
    /*
     * THE SAME TWO DERIVATIONS THE REST OF THE PRODUCT RUNS, over the same
     * scenes, in one request. A second copy of either would be free to disagree
     * with the screen this question is asked next to.
     */
    const story = storyDayState(breakdown.scenes, log);
    const boundaries = await userBoundaries(tx, scriptId, breakdown.scenes, log);
    const costumes = deriveCostumes(breakdown.scenes, boundaries);
    const report = continuityQuestions(
      costumes, breakdown.scenes.map((s) => s.id), story.candidates,
    );

    /*
     * CAN THIS QUESTION ACTUALLY BE ANSWERED BY A SPLIT?
     *
     * `costume_split` refuses to anchor to a hand-added scene — 409
     * `anchor_not_parsed`, because a boundary must replay onto the next draft
     * and an added scene has no parsed identity to replay onto. So a question
     * whose anchor is an added scene has no split available.
     *
     * Decided HERE rather than in the panel: scene origin is server-side, and a
     * client that guessed would draw a control that 409s on click. Drawing a
     * button that cannot work is the defect this whole change is undoing, one
     * layer down.
     *
     * Computed by identity — a Set of scene ids — never by position.
     */
    const addedSceneIds = new Set(
      breakdown.scenes.filter((s) => s.origin === 'added').map((s) => s.id),
    );
    return {
      scriptId,
      ...report,
      questions: report.questions.map((q) => ({
        ...q,
        splittable: !addedSceneIds.has(q.splitAtSceneId),
      })),
    };
  }));

  /**
   * GET /v1/scripts/:id/breakdown-export -> the master breakdown, for paper.
   *
   * A READ, and a new route rather than a shape change to an existing one. The
   * print view needs scenes, story days with provenance, costume spans and
   * garment provenance in ONE response: a page that made four calls could
   * render a story day from one and its heading fraction from another, and the
   * two could disagree by a revision. `docs/story-day.md` §8(c) is an
   * obligation about what appears NEXT TO what on a page, so the payload keeps
   * them together.
   *
   * Which columns this can fill was measured before it was written —
   * `scripts/breakdown-fields.mts`, thresholds registered first.
   */
  app.get('/v1/scripts/:id/breakdown-export', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const [script] = await tx<{
      id: string; filename: string | null; parser_version: string | null; project_id: string;
    }[]>`
      select id, filename, parser_version, project_id
      from scripts where id = ${scriptId}::uuid and project_id = ${projectId}::uuid`;
    if (script === undefined) return reply.code(404).send({ error: 'script not found' });

    const [project] = await tx<{ title: string | null }[]>`
      select title from projects where id = ${script.project_id}::uuid`;

    return breakdownExport(tx, {
      scriptId,
      filename: script.filename,
      parserVersion: script.parser_version,
      projectTitle: project?.title ?? 'Untitled production',
    });
  }));

  /**
   * GET /v1/scripts/:id/operations/preview?afterSceneId=…
   *
   * THE NUMBER AN ADDED SCENE WOULD GET, before committing to it. 47A is the
   * part a user checks, and checking it after the fact means undoing.
   *
   * Answered by SIMULATING the add against the current breakdown, so the
   * preview is produced by the same code that will produce the real thing. A
   * client-side "take the number and append A" would be a second
   * implementation of the numbering rule, free to disagree — and it would
   * disagree exactly when 47A already exists, which is the case worth
   * previewing.
   */
  app.get('/v1/scripts/:id/operations/preview', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const rows = await tx<SceneRow[]>`
      select ${sceneColumns(tx)}
      from scenes s where script_id = ${scriptId}::uuid
      order by order_key asc, id asc`;
    if (rows.length === 0) return reply.code(404).send({ error: 'script not found' });

    const parsedScenes = rows.map(toScene);
    const log = await readLog(tx, scriptId);
    const current = applyOperations(parsedScenes, log);
    const nextSeq = log.reduce((m, o) => Math.max(m, o.seq), 0) + 1;

    const afterSceneId = (request.query as { afterSceneId?: string }).afterSceneId;
    let after: SceneRef | null = null;
    if (afterSceneId !== undefined && afterSceneId !== '') {
      const anchor = current.scenes.find((s) => s.id === afterSceneId);
      if (anchor === undefined) return reply.code(400).send({ error: 'scene not in this breakdown' });
      if (anchor.origin === 'added') {
        return reply.code(409).send({
          error: 'anchor_not_parsed',
          message: 'A scene can only be added after a scene the parser found.',
        });
      }
      const parts = anchor.isMerged && anchor.mergedFrom !== null ? anchor.mergedFrom : [anchor];
      const last = parts[parts.length - 1];
      if (last === undefined) return reply.code(400).send({ error: 'anchor has no parsed scenes' });
      after = {
        fingerprint: last.fingerprint, slugFingerprint: last.slugFingerprint,
        slugOccurrence: last.slugOccurrence, index: last.index,
        displayNumber: last.displayNumber, slug: last.slug,
      };
    }

    const trial = applyOperations(parsedScenes, [...log, {
      seq: nextSeq,
      body: { kind: 'add', after, slug: 'PREVIEW', body: '' },
      createdBy: null,
      createdAt: new Date().toISOString(),
    }]);
    const refused = trial.conflicts.find((c) => c.seq === nextSeq);
    if (refused !== undefined) {
      return reply.code(409).send({ error: refused.code, message: refused.message });
    }
    const preview = trial.scenes.find((s) => s.addedBySeq === nextSeq);
    return {
      /** Null on a spec script, which numbers nothing. Not an error. */
      displayNumber: preview?.displayNumber ?? null,
      sceneCount: trial.scenes.length,
    };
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
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }

    const input = request.body as { kind?: unknown; sceneIds?: unknown; undoes?: unknown } | null;
    if (input === null || typeof input !== 'object') {
      return reply.code(400).send({ error: 'body must be an object' });
    }

    const rows = await tx<SceneRow[]>`
      select ${sceneColumns(tx)}
      from scenes s
      where script_id = ${scriptId}::uuid
      order by order_key asc, id asc`;
    const parsedScenes = rows.map(toScene);
    const log = await readLog(tx, scriptId);
    const current = applyOperations(parsedScenes, log);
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
      /*
       * AN OMITTED SLOT IS NEVER MERGED. `47 OMITTED` keeps its number for the
       * schedule. Asked over the flattened refs, so one inside an earlier merge
       * is caught too. Refused here, before anything is written; replay of an
       * entry already in the log is untouched.
       */
      const omitted = omittedMergeTargets(parsedScenes, targets);
      if (omitted.length > 0) {
        return reply.code(409).send({
          error: 'scene_omitted',
          message: 'An omitted scene keeps its number for the schedule and is never merged.',
          // Named as the breakdown on screen names them: a corrected heading as corrected (`sceneRefNamer`).
          detail: omitted.map(sceneRefNamer(parsedScenes, current.scenes)).join(', '),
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
    } else if (input.kind === 'tag' || input.kind === 'untag') {
      /*
       * A BREAKDOWN ELEMENT, TAGGED BY A PERSON.
       *
       * Not detected, and there is nothing to detect: no standard convention
       * exists for marking a musical number, and every scheduling tool in the
       * industry treats these categories as manual. The software propagates and
       * records; it never decides what an element is. See §7.
       *
       * The category is validated against `element_categories` rather than a
       * list in this file, because the vocabulary is DATA — a fourteenth
       * category is a row, and a hard-coded check here would quietly make it a
       * deploy.
       */
      const { category, sceneId, text, propagated } = input as {
        category?: unknown; sceneId?: unknown; text?: unknown; propagated?: unknown;
      };
      if (typeof category !== 'string' || category.trim() === '') {
        return reply.code(400).send({ error: 'category is required' });
      }
      const [known] = await tx<{ key: string; enabled: boolean }[]>`
        select key, enabled from element_categories where key = ${category}`;
      if (known === undefined) {
        return reply.code(400).send({ error: 'unknown element category', detail: category });
      }
      if (!known.enabled) {
        // Visible and unselectable, the same rule the sidebar follows for
        // unbuilt pages. Nothing pretends to work.
        return reply.code(409).send({
          error: 'category not enabled',
          detail: `${category} is in the vocabulary but not built yet.`,
        });
      }
      if (typeof text !== 'string' || text.trim() === '') {
        // The span is the EVIDENCE. A tag with no text is a count with nothing
        // behind it, which is the thing this whole mechanism exists to avoid.
        return reply.code(400).send({
          error: 'text is required',
          detail: 'A tag records what was highlighted. Without it the count has no evidence.',
        });
      }
      if (typeof sceneId !== 'string') {
        return reply.code(400).send({ error: 'sceneId is required' });
      }
      const scene = current.scenes.find((s) => s.id === sceneId);
      if (scene === undefined) {
        return reply.code(400).send({ error: 'scene not in this breakdown', detail: sceneId });
      }
      const parts = scene.isMerged && scene.mergedFrom !== null ? scene.mergedFrom : [scene];
      const first = parts[0];
      if (first === undefined) {
        return reply.code(400).send({ error: 'scene has no parsed identity' });
      }
      body = {
        kind: input.kind,
        category,
        text: text.trim(),
        ...(input.kind === 'tag' && propagated === true ? { propagated: true } : {}),
        at: {
          fingerprint: first.fingerprint, slugFingerprint: first.slugFingerprint,
          slugOccurrence: first.slugOccurrence, index: first.index,
          displayNumber: first.displayNumber, slug: first.slug,
        },
      } as OperationBody;
    } else if (input.kind === 'choose_garment') {
      /*
       * WHICH GARMENT, when the script offers a choice for one slot.
       *
       * Validated against the stored look rather than accepted as free text:
       * `chosen` must be the item itself or one of the alternatives the model
       * actually returned. An unvalidated choice would let a client write a
       * garment nobody extracted, which is the model-invents-a-character
       * failure arriving through a different door.
       */
      const { costumeKey, item, chosen } = input as {
        costumeKey?: unknown; item?: unknown; chosen?: unknown;
      };
      if (typeof costumeKey !== 'string' || costumeKey.trim() === '') {
        return reply.code(400).send({ error: 'costumeKey is required' });
      }
      if (typeof item !== 'string' || item.trim() === '') {
        return reply.code(400).send({ error: 'item is required' });
      }
      if (typeof chosen !== 'string' || chosen.trim() === '') {
        return reply.code(400).send({ error: 'chosen is required' });
      }
      const [look] = await tx<{ items: { item: string; alternatives?: string[] }[] }[]>`
        select items from costume_looks
        where script_id = ${scriptId}::uuid and costume_key = ${costumeKey}
        order by created_at desc limit 1`;
      /*
       * THROUGH THE LOADER, so a client that names the UNIT — which is what a
       * grid cell shows — finds the entry it belongs to. Matching the raw
       * string would refuse `purse` for an entry reading `purse or clutch`.
       */
      const slot = findGarment(garmentsOf(look?.items), item);
      if (slot === null) {
        return reply.code(400).send({
          error: 'no such garment in this costume',
          detail: `${costumeKey} has no entry "${item}"`,
        });
      }
      /*
       * The LABEL heads the offer, because choosing between alternatives is a
       * decision about the entry as written — and the alternatives are the
       * designer's own words, not derived units.
       */
      const offered = [slot.label, ...slot.alternatives].filter(
        (v, i, all) => all.indexOf(v) === i,
      );
      if (!offered.includes(chosen)) {
        return reply.code(400).send({
          error: 'that garment was not offered for this slot',
          detail: `the script offers: ${offered.join(', ')}`,
        });
      }
      body = { kind: 'choose_garment', costumeKey, item, chosen };
    } else if (input.kind === 'costume_split' || input.kind === 'costume_join') {
      /*
       * A DIRECTOR'S CORRECTION TO A DERIVED BOUNDARY.
       *
       * Anchored on the character and a scene REF rather than a costume id: a
       * costume id contains a scene row id, and row ids do not survive a
       * re-parse. This way the correction replays onto the next draft like
       * every other operation.
       */
      const { character, sceneId } = input as { character?: unknown; sceneId?: unknown };
      if (typeof character !== 'string' || character.trim() === '') {
        return reply.code(400).send({ error: 'character is required' });
      }
      if (typeof sceneId !== 'string') {
        return reply.code(400).send({ error: 'sceneId is required' });
      }
      const scene = current.scenes.find((s) => s.id === sceneId);
      if (scene === undefined) {
        return reply.code(400).send({ error: 'scene not in this breakdown', detail: sceneId });
      }
      if (scene.origin === 'added') {
        return reply.code(409).send({
          error: 'anchor_not_parsed',
          message: 'A costume boundary can only be anchored to a scene the parser found.',
        });
      }
      const parts = scene.isMerged && scene.mergedFrom !== null ? scene.mergedFrom : [scene];
      const first = parts[0];
      if (first === undefined) return reply.code(400).send({ error: 'scene has no parsed identity' });
      body = {
        kind: input.kind,
        character: character.trim().toUpperCase(),
        at: {
          fingerprint: first.fingerprint, slugFingerprint: first.slugFingerprint,
          slugOccurrence: first.slugOccurrence, index: first.index,
          displayNumber: first.displayNumber, slug: first.slug,
        },
      };
    } else if (
      input.kind === 'story_day_start'
      || input.kind === 'story_day_continue'
      || input.kind === 'story_day_examined'
    ) {
      /*
       * A DESIGNER'S CORRECTION TO A DERIVED STORY DAY.
       *
       * ── THE THREE KINDS ARE VALIDATED AGAINST THE RULE, NOT AGAINST EACH
       *    OTHER ──
       *
       * `story_day_continue` suppresses a CANDIDATE, so it is refused where the
       * rule proposed none — writing one there would be a no-op that a client
       * could not distinguish from a correction that took effect.
       * `story_day_examined` settles an OPEN TRANSITION, so it is refused where
       * there is none — an examination of nothing.
       *
       * Both refusals name the other kind, because a client that got it wrong
       * is one word away from the right request and the API is the only thing
       * that knows which.
       *
       * ── ADDRESSED BY DERIVED KEY, NOT BY ROW ID ──
       *
       * The client sends the scene id it has on screen; the log stores
       * `p:`/`m:`/`a:`. That translation happens here, once, and migration 0056
       * refuses anything else — a row uuid would be a reference with a shelf
       * life and a re-parse would orphan every correction silently.
       */
      const { sceneId } = input as { sceneId?: unknown };
      if (typeof sceneId !== 'string') {
        return reply.code(400).send({ error: 'sceneId is required' });
      }
      const at = current.scenes.findIndex((s) => s.id === sceneId);
      if (at < 0) {
        return reply.code(400).send({ error: 'scene not in this breakdown', detail: sceneId });
      }

      // The RULE's own proposals, uncorrected. What a correction is FOR.
      const proposed = storyDayCandidates(current.scenes as never);

      if (input.kind === 'story_day_start' && at === 0) {
        return reply.code(409).send({
          error: 'story_day_at_first_scene',
          message:
            'The first scene already begins the first story day. There is no '
            + 'transition into it to correct.',
        });
      }
      if (
        input.kind === 'story_day_continue'
        && !proposed.boundaries.some((b) => b.sceneIndex === at)
      ) {
        return reply.code(409).send({
          error: 'no_boundary_proposed',
          message:
            'The rule proposes no story-day boundary at this scene, so there is '
            + 'nothing to suppress. If the scene before this one is also NIGHT '
            + 'and you have decided it is the same night, record that with '
            + 'story_day_examined instead.',
        });
      }
      if (
        input.kind === 'story_day_examined'
        && !proposed.openTransitionScenes.includes(at)
      ) {
        return reply.code(409).send({
          error: 'no_open_transition',
          message:
            'There is no open NIGHT-to-NIGHT transition into this scene, so there '
            + 'is nothing here to examine. To assert a boundary the rule did not '
            + 'propose, use story_day_start.',
        });
      }

      const target = current.scenes[at];
      if (target === undefined) {
        // Unreachable: `at` came from findIndex over this very array. Thrown
        // rather than counted — continuing would write an operation keyed on a
        // scene nobody selected, which is a confident falsehood about a
        // person's judgement.
        throw new Error(`story-day target vanished between findIndex and read: ${sceneId}`);
      }
      body = { kind: input.kind, sceneKey: breakdownKeyOf(target) };
    } else if (input.kind === 'correct_heading') {
      /*
       * A PERSON'S CORRECTION TO A SCENE'S HEADING FACTS: INT/EXT, place, time.
       *
       * Logged beside the parse, never written over it — see
       * `CorrectHeadingOperation`. The request carries the WHOLE heading the
       * person wants (the form sends all three boxes); only the fields that
       * differ from the script are stored, each with the script's value, so
       * the entry says what it overruled.
       *
       * Addressed by DERIVED key, translated here from the id on screen, like
       * story day — and migration 0241 refuses anything else.
       */
      const { sceneId } = input as { sceneId?: unknown };
      if (typeof sceneId !== 'string') {
        return reply.code(400).send({ error: 'sceneId is required', message: 'Say which scene to correct.' });
      }
      const target = current.scenes.find((s) => s.id === sceneId);
      if (target === undefined) {
        return reply.code(400).send({
          error: 'scene not in this breakdown',
          message: 'That scene is not in this breakdown any more. Reload the page and try again.',
          detail: sceneId,
        });
      }
      if (target.origin === 'added') {
        return reply.code(409).send({
          error: 'not_in_script',
          message:
            'This scene was added by hand and is not in the script, so there is no script heading to '
            + 'correct. Undo the add and add it again with the heading you want.',
        });
      }
      if (target.omitted) {
        return reply.code(409).send({
          error: 'scene_omitted',
          message: 'An omitted scene keeps only its number for the schedule. It has no heading to correct.',
        });
      }
      const script = scriptHeadingValues(target);
      const read = readHeadingRequest(input as { intExt?: unknown; location?: unknown; timeOfDay?: unknown }, script);
      if (!read.ok) {
        return reply.code(400).send({ error: 'invalid_heading', field: read.field, message: read.message });
      }
      const fields = correctionFields(read.values, script);
      const now = target.headingCorrection;
      const nowFields = now === null ? {} : {
        ...(now.intExt === null ? {} : { intExt: now.intExt.corrected }),
        ...(now.location === null ? {} : { location: now.location.corrected }),
        ...(now.timeOfDay === null ? {} : { timeOfDay: now.timeOfDay.corrected }),
      };
      const askedFields = Object.fromEntries(
        Object.entries(fields).map(([k, v]) => [k, v.corrected]),
      );
      if (JSON.stringify(askedFields) === JSON.stringify(nowFields)) {
        return reply.code(409).send({
          error: now === null ? 'nothing_to_correct' : 'nothing_changed',
          message: now === null
            ? 'These are the values the script already has, so there is nothing to correct.'
            : 'This is already the heading on record for this scene. Nothing was changed.',
        });
      }
      body = { kind: 'correct_heading', sceneKey: breakdownKeyOf(target), ...fields };
    } else if (input.kind === 'undo') {
      const undoes = input.undoes;
      if (typeof undoes !== 'number' || !Number.isInteger(undoes) || undoes < 1) {
        return reply.code(400).send({ error: 'undoes must be a positive integer seq' });
      }
      body = { kind: 'undo', undoes };
    } else {
      return reply.code(400).send({
        error: 'unsupported operation kind',
        detail:
          'merge, undo, add, approve, tag, untag, choose_garment, costume_split, '
          + 'costume_join, story_day_start, story_day_continue, story_day_examined and '
          + 'correct_heading are implemented; override is declared but not built',
      });
    }

    // Simulate before writing.
    const candidate: Operation = {
      seq: nextSeq, body, createdBy: membership.userId, createdAt: new Date().toISOString(),
    };
    const trial = applyOperations(parsedScenes, [...log, candidate]);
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
        projectId,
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
   * GET  /v1/scripts/:id/looks?costumes=a,b  -> what re-asking would cost
   * POST /v1/scripts/:id/looks?costumes=a,b  -> ask, and write the answers
   *
   * `costumes` restricts to specific keys. After a split only the sub-spans
   * need asking, and re-asking all 35 to pick up two is money nobody agreed to
   * spend — the same rule as the analyse gate's default scope.
   */
  app.get('/v1/scripts/:id/looks', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }

    const providerName = breakdownProviderName();
    const model = getProvider(providerName).modelFor({ promptVersion: PROMPT_VERSION });
    const raw = (request.query as { costumes?: string }).costumes;
    const only = raw === undefined || raw === '' ? undefined : raw.split(',');
    return {
      scriptId,
      provider: providerName,
      model,
      ...(await projectLooks(tx, { scriptId, model, ...(only === undefined ? {} : { only }) })),
      /** A fake run spends nothing and writes nothing worth reading. */
      isFake: providerName === 'fake',
    };
  }));

  app.post('/v1/scripts/:id/looks', orgRoute(async ({
    tx, membership, request, reply, recordUsage,
  }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }

    const providerName = breakdownProviderName();
    if (providerName === 'fake') {
      // Refused rather than run: a fake look writes an empty outfit over a real
      // one, and the costume would silently drop out of the total.
      return reply.code(409).send({
        error: 'fake_provider',
        message:
          'The fake provider writes empty outfits, which would replace real ones and '
          + 'silently drop those costumes from the total. Set LLM_PROVIDER to run this.',
      });
    }
    const model = getProvider(providerName).modelFor({ promptVersion: PROMPT_VERSION });
    const raw = (request.query as { costumes?: string }).costumes;
    const only = raw === undefined || raw === '' ? undefined : raw.split(',');
    try {
      const run = await runLooks(tx, {
        orgId: membership.orgId, scriptId, model,
        ...(only === undefined ? {} : { only }),
      });
      /*
       * RECORDED EVEN THOUGH runLooks ALSO WRITES cost_usd ON EACH ROW.
       *
       * Not duplication — the two answer different questions. The rows say what
       * each costume's outfit cost; this says what left the account, and it
       * survives a rollback that would take the rows with it.
       */
      await recordUsage({
        kind: 'look',
        inputTokens: run.inputTokens ?? null,
        outputTokens: run.outputTokens ?? null,
        costUsd: run.costUsd,
      });
      return reply.code(202).send({ run });
    } catch (error) {
      /*
       * 409 WITH THE SPEND, not a 500. The run stopped on purpose and the
       * caller needs the figure to decide what to do — "it failed" would send
       * somebody to the logs for a number the response already had.
       */
      if (error instanceof LookCostCeiling) {
        // Billed like any other run, so it is on the receipt like any other.
        await recordUsage({ kind: 'look', inputTokens: null, outputTokens: null, costUsd: error.spentUsd });
        return reply.code(409).send({
          error: 'look run stopped at its cost ceiling',
          spentUsd: error.spentUsd,
          ceilingUsd: error.ceilingUsd,
          detail:
            'The run was drawing far more than this work has been measured to cost, so it '
            + 'was stopped between draws. Nothing further was spent.',
        });
      }
      if (error instanceof ProviderUnavailableError) {
        return reply.code(503).send({ error: 'provider unavailable', detail: error.message });
      }
      throw error;
    }
  }));

  /**
   * GET /v1/element-categories — the tagging vocabulary.
   *
   * DATA, not code. Thirteen rows, all enabled since 0195. A category added
   * later arrives disabled and is returned too, because the UI shows it greyed
   * out so a user can see where the product is going. Filtering it server-side
   * would make that a lie by omission.
   */
  app.get('/v1/element-categories', orgRoute(async ({ tx }) => {
    const rows = await tx<{
      key: string; label: string; description: string; sort: number; enabled: boolean;
    }[]>`
      select key, label, description, sort, enabled
      from element_categories order by sort`;
    return { categories: rows };
  }));

  /**
   * GET /v1/vocabulary — the production's attribute and condition words.
   *
   * `choosable` travels with each term rather than being filtered out, because
   * two different screens want two different subsets and a route that decides
   * for them makes the other one wrong. The attribute picker takes the
   * choosable ones; the state-name picker takes every `condition` term,
   * phrases included.
   */
  app.get('/v1/vocabulary', orgRoute(async ({ tx, membership }) => {
    await seedVocabulary(tx, { orgId: membership.orgId, addedBy: membership.userId });
    // The query lives in images/vocabulary.ts, not here: a route that writes
    // its own `org_id =` is a route that can forget to, and RLS is what
    // isolates. `api.test.ts` refuses one on sight.
    return { terms: await vocabularyTerms(tx, membership.orgId) };
  }));

  /**
   * POST /v1/vocabulary — THE AUTHORED-ADDITION PATH.
   *
   * `addTerm` existed with no route for as long as the table has, which made
   * the vocabulary a fixed list of thirty-odd seeded words with a comment
   * calling it open. "It grows by an authored act" is only true if there is an
   * act somebody can perform.
   *
   * The act is recorded: `added_by` is the caller, and `source` is `designer`
   * rather than `seed`, so a word a person chose is distinguishable from a word
   * that arrived with the schema.
   */
  app.post('/v1/vocabulary', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as { word?: unknown; kind?: unknown };
    if (typeof body.word !== 'string' || body.word.trim() === '') {
      return reply.code(400).send({ error: 'word is required' });
    }
    if (typeof body.kind !== 'string' || !ATTRIBUTE_KINDS.includes(body.kind as AttributeKind)) {
      return reply.code(400).send({
        error: 'kind must be one of the attribute kinds',
        detail: ATTRIBUTE_KINDS.join(', '),
      });
    }
    await seedVocabulary(tx, { orgId: membership.orgId, addedBy: membership.userId });
    try {
      const term = await addTerm(tx, {
        orgId: membership.orgId,
        addedBy: membership.userId,
        word: body.word,
        kind: body.kind as AttributeKind,
      });
      return reply.code(201).send({ term });
    } catch (error) {
      // The reason is the product here: a refusal that does not say why sends a
      // designer to retype the same word.
      if (error instanceof VocabularyRejected) {
        return reply.code(400).send({ error: error.message, word: error.word });
      }
      throw error;
    }
  }));

  /**
   * GET /v1/scripts/:id/tags — every element a PERSON has tagged.
   *
   * Replayed from the operation log, so it survives a re-parse and reflects
   * undos. Nothing here was detected.
   */
  app.get('/v1/scripts/:id/tags', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const { scenes, log } = await loadBreakdown(tx, scriptId);
    const byScene = tagsByScene(log, scenes);
    return {
      scriptId,
      tags: [...byScene].map(([sceneId, list]) => ({ sceneId, tags: list })),
    };
  }));

  /**
   * GET /v1/scripts/:id/tags/propagate?category=&text= — WHERE ELSE this text
   * occurs. An OFFER. It writes nothing.
   *
   * A GET on purpose: a route that proposes must not be able to change
   * anything, and the method says so before the handler does.
   */
  app.get('/v1/scripts/:id/tags/propagate', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const q = request.query as { category?: string; text?: string };
    if (typeof q.category !== 'string' || typeof q.text !== 'string' || q.text.trim() === '') {
      return reply.code(400).send({ error: 'category and text are required' });
    }
    const { scenes, log } = await loadBreakdown(tx, scriptId);
    const byScene = tagsByScene(log, scenes);
    const sceneIds = propagationCandidates(q.text, q.category, scenes, byScene);
    return { scriptId, category: q.category, text: q.text, sceneIds };
  }));

  /**
   * GET /v1/scripts/:id/summary — the one-page production summary.
   *
   * EVERY FIGURE IS A COUNT AND THE PARSER COUNTS IT. No provider is called
   * here and none ever should be: scenes, characters, locations, pages,
   * eighths, INT/EXT and DAY/NIGHT are arithmetic over a parse, and a page
   * labelled AI-generated hands away the only property that makes a summary
   * worth reading. See design/README.md, claim 3.
   */
  /**
   * GET /v1/scripts/:id/stages — WHERE THIS SCRIPT HAS GOT TO.
   *
   * ── STATE, NOT A SEQUENCE ──
   *
   * Every stage is reachable at any time and this says which have been
   * reached, not which step somebody is "on". The work is not linear: a
   * costume director sets a palette, works a character, comes back and changes
   * the palette, and reworks. A wizard would tell them they are going
   * backwards while they are doing the job correctly.
   *
   * ── DERIVED ON READ, NEVER STORED ──
   *
   * There is deliberately no `current_step` column. A stored counter would be
   * a second copy of what these tables already say, and it would drift the
   * first moment somebody deletes a palette or re-parses — the same class as a
   * stored scene id, one axis over. Every field below is a count over data
   * that already exists, so it cannot disagree with the thing it describes.
   *
   * ── AND NOTHING HERE LOCKS ──
   *
   * No stage is a gate, nothing is "finalised", and no count is a target. A
   * script with images and no palette is a perfectly ordinary state and this
   * reports it without complaint.
   */
  app.get('/v1/scripts/:id/stages', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }

    /*
     * ── `analyses` COUNTS SCENES, NOT ROWS ──
     *
     * It was `count(*)` over `scene_analyses`, which counts every row ever
     * written including every superseded one. Re-analysing a draft raised it
     * without limit, so this bar printed numbers that cannot exist: "8
     * analysed" on a 4-scene draft and "90" on an 84-scene one, beside a Scene
     * Studio panel correctly saying "4 of 4" and "84 of 84".
     *
     * Measured on the dev database when this was fixed:
     *
     *   scenes  rows  is_current  distinct is_current
     *        4    16           4                   4
     *       84    90          84                  84
     *
     * A visibly impossible number is worse than a missing one. It is the
     * cheapest possible proof that a screen is not to be trusted, and it costs
     * the trust of every other number beside it.
     *
     * DISTINCT ON THE KEY RATHER THAN A JOIN TO `scenes`. An analysis anchors
     * on its `breakdown_key` — `p:` / `m:` / `a:` — precisely because merged
     * and added scenes have no row in `scenes`. Joining would undercount
     * exactly the scenes a designer edited by hand, which is the opposite
     * mistake and a quieter one.
     */
    const [counts] = await tx<{
      scenes: string; analyses: string; palette_colours: string;
      looks_stored: string; chosen: string; images: string;
    }[]>`
      select
        (select count(*) from scenes where script_id = ${scriptId}::uuid)::text as scenes,
        -- scenes that HAVE an analysis, not analysis rows. See above.
        (select count(distinct breakdown_key) from scene_analyses
          where script_id = ${scriptId}::uuid and is_current)::text as analyses,
        (select count(*) from palette_colours pc
           join palettes p on p.id = pc.palette_id
          where p.project_id = ${projectId}::uuid)::text as palette_colours,
        (select count(*) from costume_looks
          where script_id = ${scriptId}::uuid and is_current)::text as looks_stored,
        (select count(*) from garment_choices
          where script_id = ${scriptId}::uuid
            and jsonb_array_length(chosen) > 0)::text as chosen,
        (select count(*) from costume_images where script_id = ${scriptId}::uuid)::text as images`;

    const n = (v: string | undefined): number => Number(v ?? '0');

    /*
     * ── THE COSTUME COUNT COMES FROM THE DERIVATION, NOT FROM STORED ROWS ──
     *
     * This stage used to report `count(costume_looks where is_current)`, while
     * `GET /continuity` reported `deriveCostumes(...).length`. Two counters for
     * one word, and they disagreed: 35 against 36 on one real script, 56
     * against 56 on the other.
     *
     * The equal pair is the dangerous half. A disagreement that only appears on
     * the second script is invisible on the first, and the first is the one
     * anybody demos.
     *
     * WHAT THE THREE-KEY DIFFERENCE ACTUALLY WAS, because "off by one" is not
     * what happened. Set difference on the costume keys: TWO derived spans had
     * no stored look, and ONE stored look matched no derived span — a net of
     * one, and three keys wrong. The orphan carried `u:`-prefixed scene keys,
     * the marker for a reference that stopped resolving across a re-parse, and
     * all three keys belong to the same character: one span was re-cut into
     * two, and the look describing the old shape outlived it.
     *
     * So a stored row is not evidence that a costume exists. The spans are what
     * exist; a look is a DESCRIPTION OF one, and it can outlive its subject.
     * `deriveCostumes` is the source here and in `/continuity`, over the same
     * scenes and the same boundaries, so the two cannot drift apart again.
     */
    const breakdown = await loadBreakdown(tx, scriptId);
    const log = await readLog(tx, scriptId);
    const boundaries = await userBoundaries(tx, scriptId, breakdown.scenes, log);
    const spans = deriveCostumes(breakdown.scenes, boundaries);

    const storedKeys = new Set((await tx<{ costume_key: string }[]>`
      select costume_key from costume_looks
       where script_id = ${scriptId}::uuid and is_current`).map((r) => r.costume_key));
    const described = spans.filter((s) => storedKeys.has(s.id)).length;
    /*
     * COUNTED, NOT THROWN, and not silently dropped either. A look whose span
     * is gone is a true-but-partial state: the work happened and the money was
     * spent, and only its subject moved. Reporting it as nothing would make a
     * re-parse look like it cost nothing.
     *
     * Rendered only when non-zero — a permanently-zero field teaches a reader
     * to skip the line, which is the one place it must not be skipped.
     */
    const orphanedLooks = n(counts?.looks_stored) - described;

    /*
     * The order is the order the work USUALLY happens in, which is what makes
     * "next" a useful suggestion. It is not an order anything enforces.
     */
    const stages = [
      {
        key: 'parsed',
        label: 'Script read',
        done: n(counts?.scenes) > 0,
        detail: `${n(counts?.scenes)} scenes`,
      },
      {
        key: 'analysed',
        label: 'Scenes analysed',
        done: n(counts?.analyses) > 0,
        detail: `${n(counts?.analyses)} analysed`,
      },
      {
        key: 'palette',
        label: 'Palette set',
        done: n(counts?.palette_colours) > 0,
        detail: `${n(counts?.palette_colours)} colours`,
      },
      {
        key: 'wardrobe',
        label: 'Wardrobe extracted',
        done: described > 0,
        /*
         * A DENOMINATOR, because "35 costumes" answered neither question a
         * reader has: how many are there, and how many have been described.
         */
        detail: `${described} of ${spans.length} costumes described`
          + (orphanedLooks > 0
            ? ` · ${orphanedLooks} described a span that no longer exists`
            : ''),
        costumes: spans.length,
        described,
        orphanedLooks,
      },
      {
        key: 'choices',
        label: 'Attributes chosen',
        done: n(counts?.chosen) > 0,
        detail: `${n(counts?.chosen)} garments`,
      },
      {
        key: 'images',
        label: 'References generated',
        done: n(counts?.images) > 0,
        detail: `${n(counts?.images)} images`,
      },
    ];

    return {
      scriptId,
      stages,
      /*
       * A SUGGESTION, NOT A POSITION. The first stage not yet reached, which is
       * where somebody starting fresh would usually go. Null when everything
       * has been reached — and that is not "finished", it is "nothing obvious
       * to suggest".
       */
      suggested: stages.find((s) => !s.done)?.key ?? null,
      /*
       * Said on the interface rather than in a comment, because a progress
       * display is exactly where people expect a gate to exist.
       */
      note: 'Nothing here locks. Every stage stays open, in any order, and a '
        + 'count is a fact rather than a target.',
    };
  }));

  app.get('/v1/scripts/:id/summary', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const script = await resolveScriptInProject(tx, scriptId, projectId);
    if (script === null) return reply.code(404).send({ error: 'script not found' });

    const summary = await summaryFor(tx, { scriptId, projectId: script.project_id });
    if (summary === null) return reply.code(404).send({ error: 'script not found' });
    return { summary };
  }));

  /**
   * GET /v1/scripts/:id/budget
   *
   * Costumes, their looks, and the arithmetic — ONE endpoint, because "what
   * does this wardrobe cost" is one question. A separate /costumes would be a
   * second answer to it, which is how the header once said 1 scene while the
   * contact sheet showed 85.
   *
   * With no rate card the budget comes back `cannot_estimate`. That is a
   * state the UI renders, not an error: the production has entered no rates
   * and there is nothing honest to put in the column.
   */
  app.get('/v1/scripts/:id/budget', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const script = await resolveScriptInProject(tx, scriptId, projectId);
    if (script === null) return reply.code(404).send({ error: 'script not found' });

    // ONE breakdown per request. This used to load a second one purely to
    // label the split control, which doubled the scan on every scene load.
    const { costumes, budget, rateCard, scenes } = await budgetFor(tx, {
      scriptId, projectId: script.project_id,
    });
    const sceneByKey = new Map(scenes.map((s) => [s.id, s]));
    // Set operation over the parse. No model, no cost — see premises.ts.
    const premises = premisesByCostume(costumes, scenes);

    /*
     * DESIGN DECISIONS, read once for the whole script.
     *
     * Keyed by costume and then by aggregation key, because that is the
     * identity a choice is stored against — the item string is what a
     * re-extraction changes.
     */
    const choiceRows = await tx<{
      change_key: string; aggregation_key: string;
      chosen: SpecifiedAttribute[] | null; chosen_source: string | null;
      state: string; reason: string | null; repairs: number | null;
    }[]>`
      select change_key, aggregation_key, chosen, chosen_source, state, reason, repairs
      from garment_choices where script_id = ${scriptId}::uuid`;
    /*
     * The palette once for the whole response, not once per garment. Six
     * hundred garments would otherwise be six hundred lookups of a table with
     * nine rows in it.
     */
    /*
     * Spent per costume, so the grid can show what is LEFT before somebody
     * starts rather than only when the ceiling refuses. One query for the
     * response; a per-costume lookup would be one round trip per row.
     */
    const spendRows = await tx<{ costume_key: string; spent: string }[]>`
      select costume_key, coalesce(sum(cost_usd), 0)::text as spent
      from costume_images where script_id = ${scriptId}::uuid
      group by costume_key`;
    const spentByCostume = new Map(spendRows.map((r) => [r.costume_key, Number(r.spent)]));

    /*
     * WHICH GARMENTS ALREADY HAVE AN IMAGE, so "to fill the rest" prices the
     * rest. Garment scope only — a costume plate is not an image OF an item.
     */
    /*
     * ── `state_name IS NULL`, AND LEAVING IT OUT WOULD BE SILENT ──
     *
     * This set answers "which garments already have an image", and it prices
     * the rest. A state image is a picture of a SECOND PHYSICAL GARMENT, so
     * counting it here would mark the coat as done because somebody rendered
     * the bloodied one — dropping the coat from the fill quote and from the
     * fill itself, with no error anywhere. The garment would simply never be
     * offered again.
     */
    const imagedRows = await tx<{ costume_key: string; item: string }[]>`
      select distinct costume_key, item from costume_images
      where script_id = ${scriptId}::uuid and scope = 'garment' and item is not null
        and state_name is null`;
    const imagedItems = new Map<string, Set<string>>();
    for (const r of imagedRows) {
      const at = imagedItems.get(r.costume_key) ?? new Set<string>();
      at.add(r.item);
      imagedItems.set(r.costume_key, at);
    }

    // Read once for the response; a per-garment query would be one round trip
    // per row across ~1045 garments.
    const costumeStates = await statesFor(tx, { scriptId });

    const costumePalette = await paletteFor(tx, { projectId: script.project_id });
    const paletteHex = (word: string): string | null =>
      costumePalette?.colours.find(
        (c) => c.word.toLowerCase() === word.trim().toLowerCase(),
      )?.hex ?? null;

    /*
     * MATCHED ON THE CHANGE ANCHOR, not the span id (0064). A choice belongs to
     * the change it was made about; the span's extent hash moves whenever a
     * designer splits or joins, and matching on it is what made a split lose
     * three decisions with no error.
     */
    const choiceFor = (anchor: string, item: string) => choiceRows.find(
      (r) => r.change_key === anchor && r.aggregation_key === aggregationKey(item),
    );
    return {
      scriptId,
      /** Null means CANNOT ESTIMATE. The client must not substitute defaults. */
      rateCard,
      budget,
      costumes: costumes.map((c, i, all) => ({
        id: c.id,
        /*
         * WHERE THE CHANGE BEGINS (0064). Sent so a client addressing a choice
         * never has to derive it — the anchor is a fact about the derivation,
         * and a browser computing its own would be free to disagree with the
         * payload it is rendering.
         */
        changeKey: c.changeKey,
        /*
         * HOW MANY GARMENT CHOICES THIS CHANGE IS HOLDING.
         *
         * A COUNT, NOT A "was split" FLAG. The flag would be a proxy: what the
         * screen needs to know is whether anything is held, and a split is only
         * one of the ways that becomes true. The count is the premise itself.
         *
         * It counts rows that would RENDER — `chosen` present and non-empty —
         * not every row resolving to the anchor. That is narrower than "rows
         * with this change_key" on purpose: a row with `chosen: []` is a
         * cleared or empty-proposal row that shows a designer nothing, and a
         * message promising held choices on the strength of one would be the
         * same false claim in a new place. On the dev database that is the
         * difference between 4 and 0 for the two continuity spans that carry
         * rows at all.
         */
        heldChoices: choiceRows.filter(
          (r) => r.change_key === c.changeKey && (r.chosen?.length ?? 0) > 0,
        ).length,
        character: c.character,
        sceneRowIds: c.sceneRowIds,
        /**
         * WHERE this costume is worn, and how firm that count is.
         *
         * Premises — what a production secures — not setups. A long span
         * covering many places is the visible symptom of an over-merged
         * costume, which is the error this derivation makes most often.
         */
        premises: premises.get(c.id) ?? { names: [], places: [], couldCollapseTo: 0 },
        /** Enough to label a split control without a second request. */
        scenes: c.sceneRowIds.map((k) => {
          const scene = sceneByKey.get(k);
          return {
            key: k,
            displayNumber: scene?.displayNumber ?? null,
            slug: scene?.slug ?? '',
            // A person's correction, beside the script's heading (✎ Edit scene); the split control draws its mark.
            headingCorrection: scene?.headingCorrection ?? null,
          };
        }),
        /**
         * The costume immediately before this one for the SAME character, when
         * there is one. Join is only meaningful between adjacent spans, and
         * working that out in the client would be a second implementation of
         * what "adjacent" means.
         */
        /**
         * WHAT GENERATING WOULD COST, RENDERED HERE.
         *
         * Per costume, because the figure depends on this costume's garment
         * count and on how many of its garments still need proposing — both of
         * which the server has and the client would otherwise recompute.
         *
         * A review found the browser had built its own copy of the cost model,
         * so the exact one (residual zero over fourteen images) stopped a layer
         * short of the screen. Returning the string leaves nothing to compute
         * and therefore nothing to drift.
         */
        quotes: (() => {
          const gs = c.garments ?? [];
          const proposing = gs.filter((g) => {
            const choice = choiceFor(c.changeKey, g.item);
            return choice?.chosen === undefined || choice?.chosen === null;
          }).length;
          const hasBlock = proposing > 0
            || gs.some((g) => specifiedAttributes(g.item).length > 0)
            || gs.some((g) => (choiceFor(c.changeKey, g.item)?.chosen ?? []).length > 0);
          return {
            costume: quoteFor({
              scope: 'costume', garmentCount: gs.length, hasAttributeBlock: hasBlock, proposing,
              // A PLATE IS ALWAYS THE WORD PATH. One garment, one swatch — a
              // sheet of garments has no single colour to attach, so no swatch
              // is sent and none is charged for. See pathForPlate().
              rendersFromSwatch: false,
            }),
            /*
             * ── WHAT FILLING THE WHOLE GRID WOULD COST ──
             *
             * Summed HERE, per garment, using each garment's OWN path — not an
             * average times a count. Half of them may render from a swatch at
             * nearly double the price, and an average would be a figure that is
             * right about nobody.
             *
             * Sixteen clicks feel like sixteen small decisions precisely
             * because nobody sums them. This is the sum, so the decision is
             * made with the total visible rather than at the boundary where a
             * ceiling refuses.
             *
             * The per-cell quote at click time is still the one that governs a
             * spend. This is orientation, not the price of anything.
             */
            fillAll: (() => {
              /*
               * ── ONLY WHAT IS NOT ALREADY THERE ──
               *
               * The header reads "to fill the rest", so pricing garments that
               * already have an image quotes a cost for filling nothing — and
               * the count beside it makes the disagreement visible on the same
               * line.
               */
              const done = imagedItems.get(c.id) ?? new Set<string>();
              const usd = gs.filter((g) => !done.has(g.item)).reduce((total, g) => {
                const choice = choiceFor(c.changeKey, g.item);
                const chosen = choice?.chosen ?? [];
                const specified = specifiedAttributes(g.item);
                const d = pathForGarment({ chosen, specified, storedHex: paletteHex });
                /*
                 * ── A GARMENT WITH NO CHOICE ROW IS QUOTED AT THE SWATCH PRICE ──
                 *
                 * Generating one PROPOSES attributes first, re-reads them, and
                 * only then picks the path — so a proposal that returns a
                 * colour renders from a swatch at nearly double. Pricing it as
                 * `word` because it has no colour YET is quoting the cheap path
                 * and billing the dear one, which is the defect this file
                 * already carries two scars from. The generic per-garment
                 * quotes round up for the same reason.
                 */
                const willPropose = choice?.chosen === undefined || choice.chosen === null;
                return total + estimateImageUsd({
                  scope: 'garment',
                  garmentCount: 1,
                  hasAttributeBlock: specified.length > 0 || chosen.length > 0 || willPropose,
                  rendersFromSwatch: d.path === 'swatch' || willPropose,
                }).usd
                  // The proposal is part of what a fill spends, and `quoteFor`
                  // includes it — leaving it out here would make the header and
                  // the buttons disagree about the same garments.
                  + (willPropose ? estimateProposalUsd(1) : 0);
              }, 0);
              return `$${usd.toFixed(4)}`;
            })(),
            /** Spent on THIS costume's images so far, against its ceiling. */
            spentUsd: Number(spentByCostume.get(c.id) ?? 0),
            ceilingUsd: COSTUME_IMAGE_CEILING_USD,
            /** How many of this costume's garments generating would propose for. */
            proposing,
          };
        })(),
        joinableWith: (() => {
          const previous = all.slice(0, i).reverse()
            .find((other) => other.character === c.character);
          return previous === undefined ? null : previous.id;
        })(),
        sceneCount: c.sceneRowIds.length,
        startedBy: c.startedBy,
        source: c.source,
        /*
         * THE RECORD, WITH WHAT THE SCRIPT SPECIFIED MADE EXPLICIT.
         *
         * `specified` is attached here rather than computed in the browser so
         * ONE lexicon answers everywhere — the summary a user reads, the
         * prompt built from it, and the test that enforces the prompt invents
         * nothing all consult the same list. Two copies of that vocabulary
         * would let a word be absent from the summary, present in the prompt,
         * and invisible to the check.
         *
         * It carries the words, not a sentence. A rendered summary cannot
         * drift from data it is rendered FROM; a summary stored as prose
         * beside the data can, and would be the thing that eventually
         * disagreed with the garment it describes.
         */
        garments: c.garments.map((g) => {
          const choice = choiceFor(c.changeKey, g.item);
          return {
            ...g,
            /**
             * WHAT THE SCRIPT SAYS. Derived, immutable, no write path.
             */
            specified: specifiedAttributes(g.item),
            /**
             * WHAT WE DECIDED. A SEPARATE KEY, ALWAYS.
             *
             * Never merged into `specified`, and there is deliberately no
             * convenience field holding both. The merge is the failure this
             * shape exists to prevent, and it does not arrive as a decision —
             * it arrives six months on as "so the UI doesn't have to
             * concatenate", in a commit that reads as tidying.
             *
             * `null` means nobody has proposed anything; `[]` means a designer
             * looked and removed everything. Different facts about who has
             * been here.
             */
            chosen: choice?.chosen ?? null,
            /** `proposed` or `user_edited`. Null when nothing is chosen. */
            chosenSource: choice?.chosen_source ?? null,
            /** `not_applicable` when the entry does not denote one garment. */
            choiceState: choice?.state ?? 'chosen',
            choiceReason: choice?.reason ?? null,
            /** Repairs the proposal needed. Null when nothing was proposed. */
            choiceRepairs: choice?.repairs ?? null,
            /**
             * ── WHAT A GRID CAN ACTUALLY DRAW FROM THIS ENTRY ──
             *
             * The label is the designer's phrasing and is never rewritten. The
             * UNITS are what a cell counts, and there are 0, 1 or 2 of them:
             * "purse or clutch" is one bag whose identity is undecided,
             * "sweat clothes" is an outfit, and "furnace manual or tools?" is
             * a question nobody can draw.
             *
             * Derived here rather than filtered at display, because a display
             * filter leaves the bad rows in the store and the next surface
             * renders them again — which is how the plate found this and four
             * tables did not.
             */
            /**
             * ── THE CONDITION STATES OF THIS GARMENT ──
             *
             * Extra states only: every garment has an implicit default that is
             * not stored, because storing it would make "nobody has touched
             * this" indistinguishable from "somebody chose clean".
             */
            states: (costumeStates.get(c.id) ?? [])
              .filter((st) => st.aggregationKey === aggregationKey(g.item))
              .map((st) => ({
                stateName: st.stateName, multiples: st.multiples, note: st.note,
              })),
            atomic: (() => {
              const a = atomicEntry(g.item, {
                // The extraction's OWN label outranks anything inferred.
                categoryLabelled: choice?.state === 'not_applicable',
              });
              return {
                kind: a.kind, units: a.units, alternatives: a.alternatives,
              };
            })(),
            /**
             * ── HOW THIS GARMENT'S COLOUR WOULD REACH THE MODEL ──
             *
             * Decided HERE, by the same function the generate route and the
             * quote use, because the hex resolution is server-side: a client
             * recomputing it would be a second copy of the decision and the
             * two would eventually disagree about what a picture cost.
             *
             * It is on the response so a screen can show WHICH of the two a
             * garment is getting. Measured, they are not close — mean dE 7.62
             * against 41.76 — so two garments rendering through different
             * paths should not look identical before you click.
             */
            render: (() => {
              const d = pathForGarment({
                chosen: choice?.chosen ?? [],
                // The script's own words, READ for rendering and written
                // nowhere. `chosen` above is untouched by this.
                specified: specifiedAttributes(g.item),
                storedHex: paletteHex,
              });
              return {
                path: d.path, reason: d.reason, colourWord: d.word, hex: d.hex,
                colourFrom: d.colourFrom, hexFrom: d.hexFrom,
              };
            })(),
          };
        }),
        /** The model's own number. Kept for provenance; ranks nothing. */
        confidence: c.confidence,
        /**
         * AGREEMENT ACROSS DRAWS — the confidence the panel actually shows.
         *
         * Computed from our own repeated calls rather than reported by the
         * thing being measured. Null means asked once, never 1.0.
         */
        agreement: c.agreement,
        lookStatus: c.look?.status ?? null,
        notes: c.look?.notes ?? null,
        /**
         * Accepted, but not on every draw.
         *
         * `refused 1 of 3` is a different claim from a clean answer and from a
         * refusal: the model produced something the validator would not take,
         * and the figure on screen came from another sample of the same
         * question. The costume is still costed, so it is not in `notCosted` —
         * this is the only place that fact can be said.
         */
        unstable: c.unstable,
      })),
    };
  }));

  /**
   * GET /v1/scripts/:id/analyse/estimate?scope=missing|all
   *
   * WHAT IT WOULD COST, BEFORE IT RUNS. Same estimator and same price table as
   * the real call — a second projection would drift from what is billed, and
   * the drift would only show up on the invoice.
   *
   * Returns costUsd: null for a provider we hold no prices for, never zero.
   * Unknown cost is not free cost; the ledger and --max-cost follow the same
   * rule and this must not be the one place that rounds it down.
   */
  app.get('/v1/scripts/:id/analyse/estimate', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }

    const q = request.query as { scope?: string; scene?: string; limit?: string };
    const scope: AnalysisScope =
      q.scope === 'all' ? 'all' : q.scope === 'scene' ? 'scene' : 'missing';
    const limit = readLimit(q.limit);
    if (limit === null) return reply.code(400).send({ error: 'limit must be a whole number from 1 to 1000' });
    const providerName = breakdownProviderName();
    const model = getProvider(providerName).modelFor({ promptVersion: PROMPT_VERSION });

    /*
     * ONE breakdown, both scopes derived from it.
     *
     * This used to call analysisTargets twice in a Promise.all, and each call
     * computed a whole breakdown — so answering "what would this cost" scanned
     * every scene twice, concurrently, on every scene load.
     */
    const { scenes: breakdownScenes } = await loadBreakdown(tx, scriptId);
    const all = targetsFrom(breakdownScenes, 'all');
    const missing = targetsFrom(breakdownScenes, 'missing');
    const targets = firstScenes(scope === 'all' ? all
      : scope === 'scene' ? targetsFrom(breakdownScenes, 'scene', q.scene)
        : missing, limit);
    return {
      scriptId,
      scope,
      /** The run's own size when a limit was asked for: `scenes` below is at most this. Null for the whole scope. */
      limit: limit ?? null,
      provider: providerName,
      model,
      /** Both counts, so the UI can offer the choice without a second call. */
      missingScenes: missing.length,
      totalScenes: all.length,
      ...projectCost(targets, model, providerName),
      /**
       * A FAKE provider spends nothing and produces nothing worth reading. Said
       * here so the button can say it too, rather than showing $0.0000 and
       * letting a user conclude the model is free.
       */
      isFake: providerName === 'fake',
    };
  }));

  /**
   * POST /v1/scripts/:id/analyse -> 202 with the job.
   *
   * Synchronous today: a 112-scene script is ~14 calls and under a minute, and
   * the response returns when the work is done. GET polls for a client that
   * disconnects. BullMQ when concurrency is real, not before.
   *
   * ON A FREE AI PLAN IT IS NOT A MINUTE: one request a scene, one at a time,
   * and about three scenes a minute at 8,000 tokens a minute (measured 22 Dec)
   * — a 55-scene script is near twenty minutes. A proxy gives up on the
   * request long before; the run carries on, and Scene Studio waits on GET
   * for its end. `limit` lets a person write the next N scenes instead.
   */
  app.post('/v1/scripts/:id/analyse', orgRoute(async ({ tx, request, reply, recordUsage }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }

    /*
     * `missing` by default, and `all` only when asked for by name.
     *
     * Regenerating 112 briefs to pick up the two a merge invalidated is money
     * nobody agreed to spend, so the default is the narrow one and the wide
     * one has to be typed.
     */
    const q = request.query as { scope?: string; scene?: string; limit?: string };
    if (q.scope !== undefined && !['all', 'missing', 'scene'].includes(q.scope)) {
      return reply.code(400).send({ error: 'scope must be "all", "missing" or "scene"' });
    }
    const limit = readLimit(q.limit);
    if (limit === null) return reply.code(400).send({ error: 'limit must be a whole number from 1 to 1000' });
    const scope: AnalysisScope =
      q.scope === 'all' ? 'all' : q.scope === 'scene' ? 'scene' : 'missing';
    if (scope === 'scene' && (q.scene === undefined || q.scene === '')) {
      return reply.code(400).send({ error: 'scope=scene requires a scene key' });
    }
    const providerName = breakdownProviderName();

    try {
      const job = await analyseScript(tx, {
        orgId: (request.headers['x-org-id'] as string), scriptId, providerName, scope,
        ...(q.scene === undefined ? {} : { sceneKey: q.scene }),
        ...(limit === undefined ? {} : { limit }),
        // The receipt, on its own connection. See spend/usage.ts.
        onSpend: (usage) => recordUsage({ kind: 'analysis', ...usage }),
      });
      return reply.code(202).send({ job });
    } catch (error) {
      if (error instanceof AlreadyAnalysed) {
        // 409, WITH the cost so far, so a UI can say "a run is already going"
        // instead of starting a second one to find out.
        return reply.code(409).send({
          error: 'analysis already running',
          costUsd: error.costUsd,
          detail: 'A run is already in flight for this script. Wait for it to finish.',
        });
      }
      /*
       * 409 WITH THE SPEND. Fires two ways: before the run, when the script is
       * already over its allowance and nothing is spent at all; and between
       * batches, when this run crossed what was left of it.
       */
      if (error instanceof ScriptCostCeiling) {
        return reply.code(409).send({
          error: 'analysis stopped at the per-script cost ceiling',
          spentUsd: error.spentUsd,
          ceilingUsd: error.ceilingUsd,
          detail:
            'This script has spent its allowance. The run was stopped between scenes; '
            + 'whatever had been written is kept.',
        });
      }
      if (error instanceof ProviderUnavailableError) {
        return reply.code(503).send({ error: 'provider unavailable', detail: error.message });
      }
      throw error;
    }
  }));

  /**
   * GET /v1/scripts/:id/analyse — poll. In-memory, so null after a restart.
   *
   * ORG-SCOPED (Phase 21), PROJECT-SCOPED (Phase 22). Phase 21 closed the
   * route's own org-RLS bypass (`jobFor(scriptId)` is a bare lookup in a
   * process-wide in-memory `Map`, so it previously answered for ANY script
   * id in the whole process with NO authorization whatsoever) by adding a
   * real `tx` query before `jobFor`, identical to the sibling
   * `POST .../analyse` handler. This phase closes the remaining
   * project-scoping gap the same way every other route in this file was
   * closed — `resolveScriptInProject`, not a second bespoke query.
   */
  app.get('/v1/scripts/:id/analyse', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if ((await resolveScriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const job = jobFor(scriptId);
    if (job === null) return reply.code(404).send({ error: 'no job for this script' });
    return { job };
  }));
}

/** One row to the shape the client renders. */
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
  mime: string | null;
  parser_version: string;
  page_count: number | null;
  scene_count: number | null;
  truncated: boolean;
  parse_profile: unknown;
  warnings: unknown;
  error: unknown;
}

