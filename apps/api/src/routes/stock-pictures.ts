/**
 * STOCK PICTURES FOR THE IMAGE WORKSPACE — Update 5, Prompt 10e (D16).
 *
 *   GET  /v1/stock/pictures/sources                  which sources this server offers
 *   GET  /v1/stock/pictures/search?source=&q=&page=  pexels | freepik, in one shape
 *   POST /v1/stock/pictures {source, id}             copy one into the studio's files, with its licence
 *   GET  /v1/stock/licences/:fileId                  the licence a kept copy carries, or null
 *
 * A picked picture is COPIED into `org_files` — so a brief owns its reference
 * — with a `stock_licences` row saying where it came from, under which licence
 * and by whom. The server looks a picture up by its id at the source; an
 * address from the browser is never trusted, and the bytes come only from the
 * source's own image hosts, through the link importer's guarded network layer
 * (the same address checks, size cap and picture-signature check).
 *
 * Envato is NOT listed, although preview36 draws it. Envato Elements offers no
 * public API for searching or downloading its catalogue, and its user terms
 * forbid reaching it through scripts or other apps (Envato's help centre, read
 * 23 November 2026). No adapter can be built, so the page no longer shows a
 * source that can never be switched on. The decision is in the build log.
 */
import { createHash } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { MoodboardConfig } from '../moodboards/config.js';
import { defaultNetDeps, guardedGet } from '../moodboards/link-import/net.js';
import { sniffImage } from '../moodboards/link-import/page.js';
import { downloadStockPhoto, getStockPhoto, searchStock, type StockAnswer, type StockConfig } from '../moodboards/stock.js';
import { freepikDownloadUrl, getFreepikPhoto, searchFreepik, type FreepikConfig } from '../stock/freepik.js';
import { storageKeyFor, type Storage } from '../storage.js';

const PICTURE_BYTES = 20 * 1024 * 1024;
const SOURCES = ['pexels', 'freepik'] as const;
type Source = (typeof SOURCES)[number];
const NAMES: Record<Source, string> = { pexels: 'Pexels', freepik: 'Freepik' };
/** Pexels's licence page, which its guidelines ask a credit to point at. */
export const PEXELS_LICENCE_URL = 'https://www.pexels.com/license/';

export interface StockPicturesOptions { stock: StockConfig | null; freepik: FreepikConfig | null; moodboards: MoodboardConfig }

interface Licence { source: Source; sourceId: string; pageUrl: string; licenceName: string; licenceUrl: string | null; author: string | null; authorUrl: string | null }

function refuse(reply: DeferredReply, source: Source, answer: Exclude<StockAnswer<unknown>, { kind: 'ok' }> | { kind: 'premium' }): DeferredReply {
  if (answer.kind === 'rate_limited') return reply.code(429).send({ error: 'stock_rate_limited', message: `${NAMES[source]} is not taking more requests just now. Try again in a while.` });
  if (answer.kind === 'not_found') return reply.code(404).send({ error: 'stock_photo_not_found', message: `${NAMES[source]} has no such picture.` });
  if (answer.kind === 'premium') return reply.code(403).send({ error: 'stock_premium', message: 'This Freepik picture is premium, and the studio’s Freepik plan cannot download it.' });
  return reply.code(502).send({ error: 'stock_unavailable', message: `${NAMES[source]} did not answer. Try again in a while.` });
}

const ext = (type: string): string => (type === 'image/jpeg' ? 'jpg' : type.replace('image/', ''));

export function registerStockPictures(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, options: StockPicturesOptions): void {
  const { stock, freepik, moodboards } = options;
  const offered = (source: Source): boolean => (source === 'pexels' ? stock !== null : freepik !== null);
  const notSetUp = (reply: DeferredReply, source: Source) => reply.code(404).send({ error: 'stock_not_set_up', message: `${NAMES[source]} is not set up on this server.` });
  const readSource = (raw: unknown): Source | null => (typeof raw === 'string' && (SOURCES as readonly string[]).includes(raw) ? raw as Source : null);

  app.get('/v1/stock/pictures/sources', orgRoute(async () => ({
    sources: [
      { key: 'pexels', name: 'Pexels', offered: offered('pexels') },
      { key: 'freepik', name: 'Freepik', offered: offered('freepik') },
    ],
  })));

  app.get('/v1/stock/pictures/search', orgRoute(async ({ request, reply }) => {
    const query = request.query as { source?: string; q?: string; page?: string };
    const source = readSource(query.source);
    if (source === null) return reply.code(400).send({ error: 'source must be pexels or freepik' });
    if (!offered(source)) return notSetUp(reply, source);
    const q = (query.q ?? '').trim();
    if (q.length < 2 || q.length > 100) return reply.code(400).send({ error: 'q must be 2 to 100 characters' });
    const page = query.page === undefined ? 1 : Number(query.page);
    if (!Number.isInteger(page) || page < 1 || page > 100) return reply.code(400).send({ error: 'page must be a whole number from 1 to 100' });
    if (source === 'pexels' && stock !== null) {
      const answer = await searchStock(stock, q, page);
      if (answer.kind !== 'ok') return refuse(reply, source, answer);
      return {
        source, query: q, page, hasMore: answer.value.hasMore, totalResults: answer.value.totalResults,
        results: answer.value.photos.map((p) => ({
          source, id: p.id, title: p.alt ?? `Photo by ${p.photographer}`, author: p.photographer, pageUrl: p.pexelsUrl, previewUrl: p.imageUrl, licence: 'Pexels licence',
        })),
      };
    }
    if (freepik === null) return notSetUp(reply, source);
    const answer = await searchFreepik(freepik, q, page);
    if (answer.kind !== 'ok') return refuse(reply, source, answer);
    return {
      source, query: q, page, hasMore: answer.value.hasMore, totalResults: answer.value.totalResults,
      results: answer.value.photos.map((p) => ({
        source, id: p.id, title: p.title, author: p.author, pageUrl: p.pageUrl, previewUrl: p.previewUrl, licence: `Freepik ${p.licenceType} licence`,
      })),
    };
  }));

  app.post('/v1/stock/pictures', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => k !== 'source' && k !== 'id');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const source = readSource(body['source']);
    if (source === null) return reply.code(400).send({ error: 'source must be pexels or freepik' });
    if (!offered(source)) return notSetUp(reply, source);
    const id = body['id'];
    if (typeof id !== 'string' || !/^[0-9]{1,20}$/.test(id)) return reply.code(400).send({ error: `id must be a ${NAMES[source]} picture id` });

    let bytes: Buffer;
    let mediaType: string;
    let licence: Licence;
    const net = defaultNetDeps(moodboards.fetchTestOrigin);
    if (source === 'pexels' && stock !== null) {
      const answer = await getStockPhoto(stock, id);
      if (answer.kind !== 'ok') return refuse(reply, source, answer);
      const photo = answer.value;
      if (!/^https:\/\/www\.pexels\.com\/photo\//.test(photo.pexelsUrl) || !/^https:\/\/www\.pexels\.com\//.test(photo.photographerUrl)) {
        return reply.code(502).send({ error: 'stock_unavailable', message: 'Pexels answered with links this server does not recognise.' });
      }
      const download = await downloadStockPhoto(photo.originalUrl, net);
      if (download.outcome !== 'ok') {
        const status = download.outcome === 'image_too_large' ? 413 : download.outcome === 'not_an_image' ? 415 : 502;
        return reply.code(status).send({ error: download.outcome === 'disallowed' ? 'stock_unavailable' : download.outcome });
      }
      bytes = download.bytes;
      mediaType = download.mediaType;
      licence = { source, sourceId: id, pageUrl: photo.pexelsUrl, licenceName: 'Pexels licence', licenceUrl: PEXELS_LICENCE_URL, author: photo.photographer, authorUrl: photo.photographerUrl };
    } else {
      if (freepik === null) return notSetUp(reply, source);
      const found = await getFreepikPhoto(freepik, id);
      if (found.kind !== 'ok') return refuse(reply, source, found);
      const where = await freepikDownloadUrl(freepik, id);
      if (where.kind !== 'ok') return refuse(reply, source, where);
      const result = await guardedGet(where.value, {
        allowedHosts: new Set([where.value.hostname.toLowerCase()]), maxBytes: PICTURE_BYTES, overCap: 'fail',
        connectTimeoutMs: 5_000, requestTimeoutMs: 30_000,
      }, net);
      if (result.kind === 'too_large') return reply.code(413).send({ error: 'image_too_large' });
      if (result.kind !== 'response' || result.status !== 200) return reply.code(502).send({ error: 'stock_unavailable', message: 'Freepik did not hand over the picture. Try again in a while.' });
      const sniffed = sniffImage(result.body);
      if (sniffed === null) return reply.code(415).send({ error: 'not_an_image' });
      bytes = result.body;
      mediaType = sniffed;
      licence = { source, sourceId: id, pageUrl: found.value.pageUrl, licenceName: `Freepik ${found.value.licenceType} licence`, licenceUrl: found.value.licenceUrl, author: found.value.author, authorUrl: null };
    }

    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = storageKeyFor(membership.orgId, 'org', sha);
    await storage.put(key, bytes, mediaType);
    const name = `${source}-${id}.${ext(mediaType)}`;
    const [file] = await tx<{ id: string }[]>`
      insert into org_files (org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${membership.orgId}, null, 'picture', ${key}, ${sha}, ${bytes.length}, ${mediaType}, ${name}, ${membership.userId})
      returning id`;
    if (file === undefined) throw new Error('org_files insert returned no row');
    await tx`insert into stock_licences (org_id, file_id, source, source_id, page_url, licence_name, licence_url, author, author_url, created_by)
             values (${membership.orgId}::uuid, ${file.id}::uuid, ${licence.source}, ${licence.sourceId}, ${licence.pageUrl}, ${licence.licenceName},
                     ${licence.licenceUrl}, ${licence.author}, ${licence.authorUrl}, ${membership.userId}::uuid)`;
    return reply.code(201).send({ file: { id: file.id, contentType: mediaType, byteSize: bytes.length, name }, licence });
  }));

  app.get('/v1/stock/licences/:fileId', orgRoute(async ({ tx, request, reply }) => {
    const { fileId } = request.params as { fileId: string };
    if (!/^[0-9a-f-]{36}$/i.test(fileId)) return reply.code(404).send({ error: 'file not found' });
    const [row] = await tx<{ source: Source; source_id: string; page_url: string; licence_name: string; licence_url: string | null; author: string | null; author_url: string | null }[]>`
      select source, source_id, page_url, licence_name, licence_url, author, author_url from stock_licences where file_id = ${fileId}::uuid`;
    return {
      licence: row === undefined ? null : {
        source: row.source, sourceId: row.source_id, pageUrl: row.page_url, licenceName: row.licence_name,
        licenceUrl: row.licence_url, author: row.author, authorUrl: row.author_url,
      },
    };
  }));
}
