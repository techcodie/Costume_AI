/**
 * THE CUSTOMIZE STUDIO'S ROUTES — back views and the AI request preview.
 *
 * A back view is an image already on the board, linked to its front through
 * `moodboard_images.back_of_image_id` (migration 0086). The database makes a
 * back on another board, a second back for one front, and an image as its own
 * back impossible; this file adds the one rule a CHECK cannot read: a back view
 * has no back view of its own, and a back cannot be made into a front.
 *
 * `edit-preview` answers with exactly the text an AI edit will send, built by
 * `moodboards/edit-prompt.ts`. The studio shows this and never builds its own.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import {
  buildEditPrompt, type EditPin, type EditView,
} from '../moodboards/edit-prompt.js';
import { paletteFor } from '../images/palette.js';
import { vocabularyTerms } from '../images/vocabulary.js';
import { UUID, requireProjectId, resolveBoardInProject } from './moodboards.js';

interface ViewImage { id: string; mediaType: string; storageKey: string }

export interface ResolvedViews {
  front: ViewImage;
  back: ViewImage | null;
}

/**
 * The image and its back view, from either side. `null` when the image is not
 * on this board. Shared with the AI edit route, so both agree on what "the
 * views of this image" are.
 */
export async function resolveViews(tx: OrgTx, boardId: string, imageId: string): Promise<ResolvedViews | null> {
  const rows = await tx<{ id: string; media_type: string; storage_key: string; back_of_image_id: string | null }[]>`
    select id, media_type, storage_key, back_of_image_id from moodboard_images
    where moodboard_id = ${boardId}::uuid
      and (id = ${imageId}::uuid or back_of_image_id = ${imageId}::uuid
           or id = (select back_of_image_id from moodboard_images where id = ${imageId}::uuid
                      and moodboard_id = ${boardId}::uuid))`;
  const named = rows.find((r) => r.id === imageId);
  if (named === undefined) return null;
  const frontRow = named.back_of_image_id === null ? named : rows.find((r) => r.id === named.back_of_image_id);
  if (frontRow === undefined) return null;
  const backRow = rows.find((r) => r.back_of_image_id === frontRow.id);
  const shape = (r: typeof named): ViewImage => ({ id: r.id, mediaType: r.media_type, storageKey: r.storage_key });
  return { front: shape(frontRow), back: backRow === undefined ? null : shape(backRow) };
}

export async function pinsFor(tx: OrgTx, imageId: string): Promise<EditPin[]> {
  const rows = await tx<{ id: string; type: string; label: string; comment: string; x: string; y: string; created_at: Date }[]>`
    select id, type, label, comment, x, y, created_at from moodboard_image_annotations
    where moodboard_image_id = ${imageId}::uuid`;
  // numeric(7,6) arrives as a string; converted here, once.
  return rows.map((r) => ({
    id: r.id, type: r.type, label: r.label, comment: r.comment,
    x: Number(r.x), y: Number(r.y), createdAt: r.created_at.toISOString(),
  }));
}

export interface PreviewView {
  imageId: string;
  view: EditView;
  pinCount: number;
  lines: string[];
  /** NULL when this view has no pins: nothing to ask for. */
  prompt: string | null;
}

export async function previewViews(tx: OrgTx, views: ResolvedViews): Promise<PreviewView[]> {
  const list: { image: ViewImage; view: EditView }[] = views.back === null
    ? [{ image: views.front, view: 'single' }]
    : [{ image: views.front, view: 'front' }, { image: views.back, view: 'back' }];
  const out: PreviewView[] = [];
  for (const { image, view } of list) {
    const pins = await pinsFor(tx, image.id);
    if (pins.length === 0) {
      out.push({ imageId: image.id, view, pinCount: 0, lines: [], prompt: null });
      continue;
    }
    const built = buildEditPrompt(view, pins);
    out.push({ imageId: image.id, view, pinCount: pins.length, lines: built.lines, prompt: built.prompt });
  }
  return out;
}

export function registerMoodboardStudio(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /*
   * ── what the studio's pickers offer ──
   *
   * The project's palette (project-level, docs/palette.md) and the org's
   * choosable material words, read — never seeded here. An org with neither
   * gets empty lists and the tabs say so; free text always works.
   */
  app.get('/v1/moodboards/pickers', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });
    const palette = await paletteFor(tx, { projectId });
    const terms = await vocabularyTerms(tx, membership.orgId);
    return {
      palette: palette === null ? null : {
        name: palette.name,
        colours: palette.colours.map((c) => ({ word: c.word, hex: c.hex, role: c.role })),
      },
      fabrics: terms.filter((t) => t.kind === 'material' && t.choosable).map((t) => t.word),
    };
  }));

  /* ── make an image on this board the back view of :imageId ── */
  app.put('/v1/moodboards/:id/images/:imageId/back-view', orgRoute(async ({ tx, request, reply }) => {
    const { id: boardId, imageId } = request.params as { id: string; imageId: string };
    if (!UUID.test(boardId) || !UUID.test(imageId)) return reply.code(400).send({ error: 'ids must be uuids' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if (await resolveBoardInProject(tx, boardId, projectId) === null) {
      return reply.code(404).send({ error: 'image not found on this moodboard' });
    }
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => k !== 'backImageId');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const backImageId = body['backImageId'];
    if (typeof backImageId !== 'string' || !UUID.test(backImageId)) {
      return reply.code(400).send({ error: 'backImageId must be a uuid' });
    }
    if (backImageId === imageId) {
      return reply.code(400).send({ error: 'same_image', detail: 'An image cannot be its own back view.' });
    }

    // Both rows locked: two links racing for one front must not both pass the
    // checks below (the unique index would still refuse the second, as a 500).
    const rows = await tx<{ id: string; moodboard_id: string; back_of_image_id: string | null }[]>`
      select id, moodboard_id, back_of_image_id from moodboard_images
      where id in (${imageId}::uuid, ${backImageId}::uuid) order by id for update`;
    const front = rows.find((r) => r.id === imageId);
    const back = rows.find((r) => r.id === backImageId);
    if (front === undefined || front.moodboard_id !== boardId) {
      return reply.code(404).send({ error: 'image not found on this moodboard' });
    }
    if (back === undefined || back.moodboard_id !== boardId) {
      return reply.code(400).send({ error: 'other_board', detail: 'The back view must be an image on this same board.' });
    }
    if (front.back_of_image_id !== null) {
      return reply.code(409).send({ error: 'front_is_a_back', detail: 'This image is itself a back view; a back view cannot have its own.' });
    }
    if (back.back_of_image_id !== null) {
      return reply.code(409).send({ error: 'already_a_back', detail: 'That image is already the back view of another image.' });
    }
    const backs = await tx<{ back_of_image_id: string }[]>`
      select back_of_image_id from moodboard_images
      where back_of_image_id in (${imageId}::uuid, ${backImageId}::uuid)`;
    if (backs.some((r) => r.back_of_image_id === imageId)) {
      return reply.code(409).send({ error: 'already_has_back', detail: 'This image already has a back view. Remove it first.' });
    }
    if (backs.some((r) => r.back_of_image_id === backImageId)) {
      return reply.code(409).send({ error: 'back_has_back', detail: 'That image has a back view of its own, so it cannot be a back view.' });
    }

    await tx`update moodboard_images set back_of_image_id = ${imageId}::uuid where id = ${backImageId}::uuid`;
    return reply.code(200).send({ frontImageId: imageId, backImageId });
  }));

  /* ── unlink: the back becomes a normal image again ── */
  app.delete('/v1/moodboards/:id/images/:imageId/back-view', orgRoute(async ({ tx, request, reply }) => {
    const { id: boardId, imageId } = request.params as { id: string; imageId: string };
    if (!UUID.test(boardId) || !UUID.test(imageId)) return reply.code(400).send({ error: 'ids must be uuids' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if (await resolveBoardInProject(tx, boardId, projectId) === null) {
      return reply.code(404).send({ error: 'back view not found' });
    }
    const unlinked = await tx<{ id: string }[]>`
      update moodboard_images set back_of_image_id = null
      where back_of_image_id = ${imageId}::uuid and moodboard_id = ${boardId}::uuid returning id`;
    if (unlinked[0] === undefined) return reply.code(404).send({ error: 'back view not found' });
    return reply.code(204).send(undefined);
  }));

  /* ── exactly what an AI edit would be asked, per view ── */
  app.get('/v1/moodboards/:id/images/:imageId/edit-preview', orgRoute(async ({ tx, request, reply }) => {
    const { id: boardId, imageId } = request.params as { id: string; imageId: string };
    if (!UUID.test(boardId) || !UUID.test(imageId)) return reply.code(400).send({ error: 'ids must be uuids' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    if (await resolveBoardInProject(tx, boardId, projectId) === null) {
      return reply.code(404).send({ error: 'image not found on this moodboard' });
    }
    const views = await resolveViews(tx, boardId, imageId);
    if (views === null) return reply.code(404).send({ error: 'image not found on this moodboard' });
    const preview = await previewViews(tx, views);
    if (preview.every((v) => v.pinCount === 0)) {
      return reply.code(400).send({
        error: 'nothing_to_change',
        detail: 'Place at least one pin saying what should change.',
        views: preview,
      });
    }
    return { views: preview };
  }));
}
