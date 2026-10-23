/**
 * STOCK PHOTO SEARCH (Pexels) — search, and add one photo to a moodboard with
 * its photographer credited. See ../moodboards/stock.ts for the facts this
 * follows. The server looks a photo up by its id; an address from the client
 * is never trusted, and the only host it downloads from is images.pexels.com,
 * through the link importer's guarded network layer.
 */
import type { FastifyInstance } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { MoodboardConfig } from '../moodboards/config.js';
import { defaultNetDeps } from '../moodboards/link-import/net.js';
import {
  downloadStockPhoto, getStockPhoto, searchStock, type StockAnswer, type StockConfig,
} from '../moodboards/stock.js';
import type { Storage } from '../storage.js';
import {
  CATEGORIES, MAX_NOTE, UUID, readCategory, readNote, requireProjectId, resolveBoardInProject,
} from './moodboards.js';
import { saveImportedImage } from './moodboard-imports.js';

export interface StockRouteOptions { stock: StockConfig | null; moodboards: MoodboardConfig }

function refuse(reply: DeferredReply, answer: Exclude<StockAnswer<unknown>, { kind: 'ok' }>): DeferredReply {
  if (answer.kind === 'rate_limited') return reply.code(429).send({ error: 'stock_rate_limited', resetAt: answer.resetAt });
  if (answer.kind === 'not_found') return reply.code(404).send({ error: 'stock_photo_not_found' });
  return reply.code(502).send({ error: 'stock_unavailable' });
}

export function registerStock(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, options: StockRouteOptions): void {
  const { stock, moodboards } = options;

  app.get('/v1/stock/search', orgRoute(async ({ request, reply }) => {
    if (stock === null) return reply.code(404).send({ error: 'stock search is not set up on this server' });
    const query = request.query as { q?: string; page?: string };
    const q = (query.q ?? '').trim();
    if (q.length < 2 || q.length > 100) return reply.code(400).send({ error: 'q must be 2 to 100 characters' });
    const page = query.page === undefined ? 1 : Number(query.page);
    if (!Number.isInteger(page) || page < 1 || page > 1000) return reply.code(400).send({ error: 'page must be a whole number from 1' });
    const answer = await searchStock(stock, q, page);
    if (answer.kind !== 'ok') return refuse(reply, answer);
    return {
      query: q,
      page: answer.value.page,
      totalResults: answer.value.totalResults,
      hasMore: answer.value.hasMore,
      photos: answer.value.photos.map(({ originalUrl: _original, ...shown }) => shown),
    };
  }));

  app.post('/v1/moodboards/:id/images/from-stock', orgRoute(async ({ tx, membership, request, reply }) => {
    if (stock === null) return reply.code(404).send({ error: 'stock search is not set up on this server' });
    const boardId = (request.params as { id: string }).id;
    if (!UUID.test(boardId)) return reply.code(400).send({ error: 'moodboard id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    const board = await resolveBoardInProject(tx, boardId, projectId);
    if (board === null) return reply.code(404).send({ error: 'moodboard not found' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const KNOWN = new Set(['photoId', 'category', 'note']);
    const unknown = Object.keys(body).filter((k) => !KNOWN.has(k));
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const photoId = body['photoId'];
    if (typeof photoId !== 'string' || !/^[0-9]{1,20}$/.test(photoId)) return reply.code(400).send({ error: 'photoId must be a Pexels photo id' });
    const category = readCategory(body['category']);
    if (category === 'invalid') return reply.code(400).send({ error: `category must be one of ${CATEGORIES.join(', ')}` });
    const note = readNote(body['note']);
    if (note === 'invalid') return reply.code(400).send({ error: `note must be 1-${MAX_NOTE} characters, or omitted` });

    const answer = await getStockPhoto(stock, photoId);
    if (answer.kind !== 'ok') return refuse(reply, answer);
    const photo = answer.value;
    if (!/^https:\/\/www\.pexels\.com\/photo\//.test(photo.pexelsUrl) || !/^https:\/\/www\.pexels\.com\//.test(photo.photographerUrl)) {
      return reply.code(502).send({ error: 'stock_unavailable', detail: 'Pexels answered with links this server does not recognise.' });
    }
    const download = await downloadStockPhoto(photo.originalUrl, defaultNetDeps(moodboards.fetchTestOrigin));
    if (download.outcome !== 'ok') {
      const status = download.outcome === 'image_too_large' ? 413 : download.outcome === 'not_an_image' ? 415 : 502;
      return reply.code(status).send({ error: download.outcome === 'disallowed' ? 'stock_unavailable' : download.outcome });
    }
    const saved = await saveImportedImage(tx, storage, {
      orgId: membership.orgId, userId: membership.userId, boardId, projectId: board.project_id,
      bytes: download.bytes, mediaType: download.mediaType, sourceUrl: photo.pexelsUrl,
      title: photo.alt, author: photo.photographer, authorUrl: photo.photographerUrl,
      category, note, sourceKind: 'stock',
    });
    return reply.code(saved.duplicate ? 200 : 201).send(saved.duplicate ? { image: saved.image, duplicate: true } : { image: saved.image });
  }));
}
