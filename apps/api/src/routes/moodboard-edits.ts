/**
 * AI EDITS OF A REFERENCE: the pins applied to the actual picture, every
 * result kept as a new version, inside a monthly spending limit.
 *
 * ── THE ORDER, AND WHY ──
 *
 *   1. Validate, then take a NON-BLOCKING transaction-level advisory lock on the
 *      image pair. Busy: 409 edit_in_progress at once, never a wait. The lock is
 *      held until this transaction ends, so a retry of a running click is
 *      refused rather than paid for twice. Advisory locks ignore RLS, which is
 *      fine: the key is the image's own id.
 *   2. An Idempotency-Key already used for this image returns the stored result
 *      and spends nothing.
 *   3. Every requested view needs a pin and an editable source (not a GIF).
 *   4. The limit is checked BEFORE any provider call.
 *   5. Per view: read the source bytes, build the prompt (the same builder the
 *      studio previews), call `editGarmentImage`, then record usage, store the
 *      PNG under the key derived from its bytes, and insert the edit row.
 *   6. A null result stops the run. Views already done are kept and reported
 *      with `failedViews`; nothing succeeded is a 502 with nothing stored.
 *
 * `moodboard_image_edits` is append-only (migration 0087 revokes UPDATE and
 * DELETE from the app role). Nothing here updates or deletes an edit.
 *
 * provider is 'fake' whenever the fake is installed, else 'openai' — unlike
 * design-requests.ts, which records 'openai' for fake runs (finding 2 in the
 * build log).
 */
import { createHash, randomUUID } from 'node:crypto';
import process from 'node:process';

import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { fakeImagesInstalled } from '../images/fake-image.js';
import { IMAGE_MODEL, IMAGE_QUALITY, IMAGE_SIZE } from '../images/garment-image.js';
import {
  editGarmentImage, ImageCapabilityMissing, ImageProviderUnavailable, ImageRefused, imageProviderName, type GeneratedImage,
} from '../images/provider.js';
import type { MoodboardConfig } from '../moodboards/config.js';
import { quoteEdit } from '../moodboards/edit-estimate.js';
import { buildEditPrompt, type EditView } from '../moodboards/edit-prompt.js';
import { PINTEREST_NOT_EDITABLE } from '../moodboards/pinterest-policy.js';
import { storageKeyFor, type Storage } from '../storage.js';
import { UUID, requireProjectId, resolveBoardInProject } from './moodboards.js';
import { pinsFor, resolveViews, type ResolvedViews } from './moodboard-studio.js';

/** Namespace for this feature's advisory locks (the two-key form): "mbe". */
const LOCK_NAMESPACE = 0x6d6265;
const EDITABLE = new Set(['image/png', 'image/jpeg', 'image/webp']);

export type EditImageFn = (
  prompt: string, reference: { bytes: Uint8Array; filename: string; contentType: string },
) => Promise<GeneratedImage | null>;

export interface MoodboardEditOptions {
  config: MoodboardConfig;
  /** The provider call. Tests pass one that fails or waits. */
  editImage?: EditImageFn;
}

interface EditRow {
  id: string; moodboard_image_id: string; run_id: string; seq: number; base_edit_id: string | null;
  prompt: string; pins_snapshot: unknown; storage_key: string; width: number; height: number;
  provider: string; model: string; input_tokens: number; output_tokens: number; cost_usd: string | null;
  created_at: Date;
}

const EDIT_COLUMNS = `id, moodboard_image_id, run_id, seq, base_edit_id, prompt, pins_snapshot, storage_key,
  width, height, provider, model, input_tokens, output_tokens, cost_usd, created_at`;

type ProviderState = { state: 'fake' } | { state: 'openai'; model: string } | { state: 'unavailable'; reason: string };

/** Checked by NAME only; a key's value is never read into a response or a log. */
function providerState(): ProviderState {
  if (fakeImagesInstalled()) return { state: 'fake' };
  let name;
  try { name = imageProviderName(); } catch (error) { return { state: 'unavailable', reason: (error as Error).message }; }
  if (name === 'cloudflare') {
    return { state: 'unavailable', reason: 'The image service set up here (Cloudflare) draws from words only and cannot edit a picture. Pinned edits need OpenAI images (IMAGE_PROVIDER=openai).' };
  }
  const key = (process.env['IMAGE_API_KEY'] ?? '').trim() || (process.env['OPENAI_API_KEY'] ?? '').trim();
  if (key === '') return { state: 'unavailable', reason: new ImageProviderUnavailable().message };
  return { state: 'openai', model: IMAGE_MODEL };
}

/** PNG width and height from the IHDR header — read, never assumed. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || sig.some((b, i) => bytes[i] !== b)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  return width > 0 && height > 0 ? { width, height } : null;
}

async function monthSpend(tx: OrgTx): Promise<{ spentUsd: number; includesFake: boolean }> {
  // RLS scopes this to the caller's org. numeric arrives as a string; converted here.
  const [row] = await tx<{ spent: string | null; fakes: number }[]>`
    select coalesce(sum(cost_usd), 0)::text as spent,
           count(*) filter (where provider = 'fake')::int as fakes
    from moodboard_image_edits
    where created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'`;
  return { spentUsd: Number(row?.spent ?? '0'), includesFake: (row?.fakes ?? 0) > 0 };
}

function viewList(views: ResolvedViews): { view: EditView; side: 'front' | 'back'; image: NonNullable<ResolvedViews['back']> }[] {
  return views.back === null
    ? [{ view: 'single', side: 'front', image: views.front }]
    : [{ view: 'front', side: 'front', image: views.front }, { view: 'back', side: 'back', image: views.back }];
}

export function registerMoodboardEdits(
  app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, options: MoodboardEditOptions,
): void {
  const { config } = options;
  const editImage: EditImageFn = options.editImage ?? editGarmentImage;
  const url = (key: string): string => (config.editUrlTtlSeconds === null
    ? storage.presignDownload(key).url : storage.presignDownload(key, config.editUrlTtlSeconds).url);

  const shape = async (row: EditRow, sideOf: (imageId: string) => string) => {
    const head = await storage.head(row.storage_key);
    return {
      id: row.id,
      imageId: row.moodboard_image_id,
      view: sideOf(row.moodboard_image_id),
      seq: row.seq,
      runId: row.run_id,
      baseEditId: row.base_edit_id,
      prompt: row.prompt,
      pinsSnapshot: row.pins_snapshot,
      width: row.width,
      height: row.height,
      provider: row.provider,
      model: row.model,
      inputTokens: row.input_tokens,
      outputTokens: row.output_tokens,
      costUsd: row.cost_usd === null ? null : Number(row.cost_usd),
      createdAt: row.created_at.toISOString(),
      available: head !== null,
      url: head === null ? null : url(row.storage_key),
    };
  };

  /** Shared preamble: ids, project scope, the image pair. */
  const resolvePair = async (tx: OrgTx, params: unknown, request: Parameters<typeof requireProjectId>[0]) => {
    const { id: boardId, imageId } = params as { id: string; imageId: string };
    if (!UUID.test(boardId) || !UUID.test(imageId)) return { ok: false, status: 400, body: { error: 'ids must be uuids' } } as const;
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return { ok: false, status: 400, body: { error: 'projectId query parameter is required and must be a uuid' } } as const;
    }
    const board = await resolveBoardInProject(tx, boardId, projectId);
    if (board === null) return { ok: false, status: 404, body: { error: 'image not found on this moodboard' } } as const;
    const views = await resolveViews(tx, boardId, imageId);
    if (views === null) return { ok: false, status: 404, body: { error: 'image not found on this moodboard' } } as const;
    return { ok: true, boardId, projectId: board.project_id, views } as const;
  };

  /* ── what an edit would cost, and what is left this month ── */
  app.get('/v1/moodboards/:id/images/:imageId/edit-estimate', orgRoute(async ({ tx, request, reply }) => {
    const pair = await resolvePair(tx, request.params, request);
    if (!pair.ok) return reply.code(pair.status).send(pair.body);
    const views = [];
    for (const v of viewList(pair.views)) {
      const pins = await pinsFor(tx, v.image.id);
      const editable = EDITABLE.has(v.image.mediaType);
      if (pins.length === 0) {
        views.push({ imageId: v.image.id, view: v.view, pinCount: 0, editable, calls: 0, costPerCallUsd: null });
        continue;
      }
      const quote = quoteEdit(buildEditPrompt(v.view, pins).prompt);
      views.push({
        imageId: v.image.id, view: v.view, pinCount: pins.length, editable, calls: 1,
        costPerCallUsd: quote.usd, assumedInputTokens: quote.assumedInputTokens, thinlyMeasured: quote.thinlyMeasured,
      });
    }
    const priced = views.filter((v) => v.calls > 0);
    const totalUsd = priced.some((v) => v.costPerCallUsd === null) ? null
      : priced.reduce((sum, v) => sum + (v.costPerCallUsd ?? 0), 0);
    const { spentUsd, includesFake } = await monthSpend(tx);
    return {
      views,
      totalUsd,
      model: IMAGE_MODEL,
      size: IMAGE_SIZE,
      quality: IMAGE_QUALITY,
      provider: providerState(),
      limit: {
        ceilingUsd: config.editMonthlyCeilingUsd,
        spentUsd,
        remainingUsd: Math.max(0, config.editMonthlyCeilingUsd - spentUsd),
        period: 'calendar month (UTC)',
        includesFakeSpend: includesFake,
      },
    };
  }));

  /* ── every version of the image and its back view, newest first ── */
  app.get('/v1/moodboards/:id/images/:imageId/edits', orgRoute(async ({ tx, request, reply }) => {
    const pair = await resolvePair(tx, request.params, request);
    if (!pair.ok) return reply.code(pair.status).send(pair.body);
    const ids = [pair.views.front.id, ...(pair.views.back === null ? [] : [pair.views.back.id])];
    const rows = await tx<EditRow[]>`
      select ${tx.unsafe(EDIT_COLUMNS)} from moodboard_image_edits
      where moodboard_image_id = any(${ids}::uuid[]) order by created_at desc, seq desc`;
    const sideOf = (imageId: string): string => (pair.views.back === null ? 'single' : imageId === pair.views.front.id ? 'front' : 'back');
    return { edits: await Promise.all(rows.map((r) => shape(r, sideOf))) };
  }));

  /* ── apply the pins with AI ── */
  app.post('/v1/moodboards/:id/images/:imageId/edits', orgRoute(async ({ tx, membership, request, reply, recordUsage }) => {
    const pair = await resolvePair(tx, request.params, request);
    if (!pair.ok) return reply.code(pair.status).send(pair.body);
    const requestKey = request.headers['idempotency-key'];
    if (typeof requestKey !== 'string' || requestKey.trim() === '' || requestKey.length > 200) {
      return reply.code(400).send({ error: 'an Idempotency-Key header is required (one per click, reused on retry)' });
    }
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => k !== 'views' && k !== 'base');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });

    const all = viewList(pair.views);
    const sides = all.map((v) => v.side);
    let wanted = all;
    if (body['views'] !== undefined) {
      const raw = body['views'];
      if (!Array.isArray(raw) || raw.length === 0 || !raw.every((v) => v === 'front' || v === 'back') || new Set(raw).size !== raw.length) {
        return reply.code(400).send({ error: "views must be a non-empty list of 'front' and/or 'back'" });
      }
      if (raw.some((v) => !sides.includes(v as 'front' | 'back'))) {
        return reply.code(400).send({ error: 'this image has no back view' });
      }
      wanted = all.filter((v) => (raw as string[]).includes(v.side));
    }
    const base: Record<string, string> = {};
    if (body['base'] !== undefined) {
      const raw = body['base'];
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return reply.code(400).send({ error: 'base must be an object' });
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        if ((k !== 'front' && k !== 'back') || typeof v !== 'string' || !UUID.test(v)) {
          return reply.code(400).send({ error: "base takes 'front' and/or 'back', each an edit id" });
        }
        base[k] = v;
      }
    }

    // 0. NOT A PICTURE THAT CAME FROM PINTEREST. Its guidelines forbid making new
    //    content from a pin (moodboards/pinterest-policy.ts). Checked before the
    //    lock and the spend, so a refusal costs nothing.
    const fromPinterest = await tx<{ n: number }[]>`
      select count(*)::int as n from moodboard_images
      where id = any(${all.map((v) => v.image.id)}::uuid[]) and source_kind = 'pinterest_link'`;
    if ((fromPinterest[0]?.n ?? 0) > 0) return reply.code(422).send(PINTEREST_NOT_EDITABLE);

    // 1. ONE CLICK AT A TIME PER IMAGE PAIR. Never waits.
    const [lock] = await tx<{ locked: boolean }[]>`
      select pg_try_advisory_xact_lock(${LOCK_NAMESPACE}::int, hashtext(${pair.views.front.id})) as locked`;
    if (lock?.locked !== true) {
      return reply.code(409).send({ error: 'edit_in_progress', detail: 'An edit of this picture is already running. Try again when it finishes.' });
    }

    const sideOf = (imageId: string): string => (pair.views.back === null ? 'single' : imageId === pair.views.front.id ? 'front' : 'back');

    // 2. THE SAME CLICK AGAIN: the stored result, nothing spent. Scoped to
    // the views asked for, so one click may send front and back as two
    // requests (the studio does, to say which side is being edited) and both
    // land in one run.
    const sameKey = await tx<EditRow[]>`
      select ${tx.unsafe(EDIT_COLUMNS)} from moodboard_image_edits
      where request_key = ${requestKey}
        and moodboard_image_id = any(${all.map((v) => v.image.id)}::uuid[])
      order by seq`;
    const seen = sameKey.filter((r) => wanted.some((v) => v.image.id === r.moodboard_image_id));
    if (seen.length > 0) {
      return reply.code(200).send({
        runId: seen[0]?.run_id, replayed: true, edits: await Promise.all(seen.map((r) => shape(r, sideOf))), failedViews: [],
      });
    }

    // 3. Each view: pins, an editable source, a base of this same image.
    const plan: { view: EditView; side: 'front' | 'back'; imageId: string; prompt: string; pins: Awaited<ReturnType<typeof pinsFor>>;
      sourceKey: string; contentType: string; baseEditId: string | null }[] = [];
    for (const v of wanted) {
      const pins = await pinsFor(tx, v.image.id);
      if (pins.length === 0) {
        return reply.code(400).send({ error: 'nothing_to_change', detail: `Place at least one pin on the ${v.side === 'front' && v.view === 'single' ? 'picture' : v.side} first.` });
      }
      let sourceKey = v.image.storageKey;
      let contentType = v.image.mediaType;
      const baseId = base[v.side] ?? null;
      if (baseId !== null) {
        const [b] = await tx<{ storage_key: string }[]>`
          select storage_key from moodboard_image_edits where id = ${baseId}::uuid and moodboard_image_id = ${v.image.id}::uuid`;
        if (b === undefined) return reply.code(400).send({ error: 'base_not_this_image', detail: `That version is not a version of the ${v.side}.` });
        sourceKey = b.storage_key;
        contentType = 'image/png';
      } else if (!EDITABLE.has(contentType)) {
        return reply.code(415).send({ error: 'cannot_edit_gif', detail: 'Convert it to PNG or JPEG and upload it again.' });
      }
      const { prompt } = buildEditPrompt(v.view, pins);
      plan.push({ view: v.view, side: v.side, imageId: v.image.id, prompt, pins, sourceKey, contentType, baseEditId: baseId });
    }

    // 4. THE LIMIT, BEFORE ANY PROVIDER CALL.
    const quotes = plan.map((p) => quoteEdit(p.prompt));
    if (quotes.some((q) => q.usd === null)) {
      return reply.code(409).send({ error: 'unpriced_model', detail: `${IMAGE_MODEL} has no price on file, so the spending limit cannot protect it.` });
    }
    const { spentUsd } = await monthSpend(tx);
    const runUsd = quotes.reduce((sum, q) => sum + (q.usd ?? 0), 0);
    if (spentUsd + runUsd > config.editMonthlyCeilingUsd) {
      return reply.code(409).send({ error: 'ceiling_reached', spentUsd, ceilingUsd: config.editMonthlyCeilingUsd });
    }

    // 5. Per view, in order.
    const runId = sameKey[0]?.run_id ?? randomUUID();
    const provider = fakeImagesInstalled() ? 'fake' : 'openai';
    const done: EditRow[] = [];
    const failedViews: string[] = [];
    for (const [index, p] of plan.entries()) {
      let result: GeneratedImage | null;
      try {
        const bytes = await storage.get(p.sourceKey);
        result = await editImage(p.prompt, {
          bytes, filename: `source.${p.contentType.split('/')[1] ?? 'png'}`, contentType: p.contentType,
        });
      } catch (error) {
        if (error instanceof ImageProviderUnavailable && done.length === 0) {
          return reply.code(503).send({ error: 'image_provider_unavailable', detail: error.message });
        }
        if (error instanceof ImageCapabilityMissing && done.length === 0) {
          return reply.code(409).send({ error: 'image_capability_missing', detail: error.message });
        }
        if (error instanceof ImageRefused && done.length === 0) {
          return reply.code(422).send({
            error: 'image_refused',
            detail: "The AI's safety system refused this picture, often because it shows a brand's characters or logos. "
              + 'Nothing was stored. Try a different picture, or change the pins.',
          });
        }
        if (!(error instanceof ImageRefused)) throw error;
        result = null;
      }
      const size = result === null ? null : pngSize(result.bytes);
      if (result === null || size === null) {
        // 6. A failed view stops the run; what is done stays.
        failedViews.push(...plan.slice(index).map((q) => q.side));
        if (result !== null) {
          await recordUsage({ kind: 'image', inputTokens: result.inputTokens, outputTokens: result.outputTokens, costUsd: result.costUsd });
        }
        break;
      }
      await recordUsage({ kind: 'image', inputTokens: result.inputTokens, outputTokens: result.outputTokens, costUsd: result.costUsd });
      const sha = createHash('sha256').update(result.bytes).digest('hex');
      const key = storageKeyFor(membership.orgId, pair.projectId, sha);
      await storage.put(key, new Uint8Array(result.bytes), 'image/png');
      const [seqRow] = await tx<{ next: number }[]>`
        select coalesce(max(seq), 0)::int + 1 as next from moodboard_image_edits where moodboard_image_id = ${p.imageId}::uuid`;
      const snapshot = p.pins.map((pin) => ({ id: pin.id, type: pin.type, label: pin.label, comment: pin.comment, x: pin.x, y: pin.y }));
      const [row] = await tx<EditRow[]>`
        insert into moodboard_image_edits
          (org_id, project_id, moodboard_image_id, run_id, seq, base_edit_id, request_key, prompt, pins_snapshot,
           storage_key, content_hash, byte_size, media_type, width, height, provider, model,
           input_tokens, output_tokens, cost_usd, created_by)
        values (${membership.orgId}::uuid, ${pair.projectId}::uuid, ${p.imageId}::uuid, ${runId}::uuid, ${seqRow?.next ?? 1},
                ${p.baseEditId}::uuid, ${requestKey}, ${p.prompt}, ${tx.json(snapshot)},
                ${key}, ${sha}, ${result.bytes.length}, 'image/png', ${size.width}, ${size.height}, ${provider}, ${IMAGE_MODEL},
                ${result.inputTokens}, ${result.outputTokens}, ${result.costUsd}, ${membership.userId}::uuid)
        returning ${tx.unsafe(EDIT_COLUMNS)}`;
      if (row === undefined) throw new Error('edit insert returned no row');
      done.push(row);
    }

    if (done.length === 0) {
      return reply.code(502).send({
        error: 'image_provider_failed',
        detail: 'The provider returned no picture. Nothing was stored. Try again, or change the pins.',
        failedViews,
      });
    }
    return reply.code(201).send({
      runId,
      edits: await Promise.all(done.map((r) => shape(r, sideOf))),
      failedViews,
      ...(failedViews.length > 0 ? { remedy: `The ${failedViews.join(' and ')} did not come back. Retry ${failedViews.join(' and ')} on its own.` } : {}),
    });
  }));
}
