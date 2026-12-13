/**
 * SIR'S 14 DECEMBER SCRIPTS PAGE (Projects → Scripts; 0205).
 *
 *   GET  /v1/admin/cms/scripts               every script any studio uploaded, with its breakdown
 *   GET  /v1/admin/cms/scripts/:id/file      a five-minute link to the original file (audited)
 *   POST /v1/admin/cms/scripts/:id/review    Mark reviewed, on a breakdown that needs a review
 *
 * The storage key the link is signed for comes from the script's own row, read
 * by an admin-gated function: nothing the request carries names an object.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { Storage } from '../storage.js';
import { cms, cmsJson, isReply } from './cms.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LINK_SECONDS = 300;

const idOf = (params: unknown): string | null => {
  const id = (params as { id?: unknown } | null)?.id;
  return typeof id === 'string' && UUID.test(id) ? id : null;
};

export function registerCmsScripts(app: FastifyInstance, orgRoute: OrgRouteWrapper, options: { storage: Storage }): void {
  app.get('/v1/admin/cms/scripts', orgRoute(async ({ tx, request, reply }) => (
    cmsJson(tx, request, reply, (sp) => sp`select app.cms_scripts() as v`)
  )));

  app.get('/v1/admin/cms/scripts/:id/file', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such script.' });
    const v = await cmsJson<{ key: string; name: string; mime: string | null }>(tx, request, reply, (sp) => sp`select app.cms_script_file(${id}::uuid) as v`);
    if (isReply(v)) return v;
    return reply.header('cache-control', 'no-store').send({
      url: options.storage.presignDownload(v.key, LINK_SECONDS).url, name: v.name, mime: v.mime, expiresInSeconds: LINK_SECONDS,
    });
  }));

  app.post('/v1/admin/cms/scripts/:id/review', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such script.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_script_review(${id}::uuid)`);
    return isReply(done) ? done : { status: 'Breakdown ready' };
  }));
}
