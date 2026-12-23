/**
 * SHARE AND THE DEMO PAGE (0248; the client's assistant v2, tabs 13 and 15; assistant/contract.ts lists every route).
 *
 * His Share and demo tab, under /v1/admin/cms/assistant/share and …/tutorials (a platform administrator with Content,
 * as every tab, for the website picked above the tabs): the team's email and WhatsApp number, the buttons under an
 * answer and the layout a shared answer is written in, the demo page's heading, introduction and time slots, and its
 * video tutorials, added, changed, moved by their id and removed.
 *
 * The demo page, for anyone (routes/auth.ts isPublicAuthPath):
 *
 *   GET/POST /v1/assistant/demo           Costume AI's own, at /demo
 *   GET/POST /v1/sites/:siteId/demo       a website's, at this app's /embed/<siteId>/demo, so a website needs to build
 *                                         nothing: answered for this app's own window and the website's origins, and
 *                                         refused for a paused website or one with nothing published, as its chat is
 *
 * A request is kept and made a lead in the CMS's Leads in one statement (app.assistant_demo_request): kind "Demo
 * request", source "Demo page", and the website's name where the lead says what it came from. Limits, in this process
 * as every public limit of the assistant is (auth/throttle.ts says why): requests from every visitor together a
 * minute, and one visitor's a minute.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type postgres from 'postgres';

import type { OrgRouteWrapper } from '../app.js';
import { clientKey, LoginThrottle, type ThrottleConfig } from '../auth/throttle.js';
import type { AssistantDemoPage, AssistantShare, AssistantShareAdmin, AssistantShareButton } from '../assistant/contract.js';
import { originAllowed, originOfUrl, PUBLIC_ID, requestOrigin, VisitorWindow } from '../assistant/websites.js';
import { callJson, idOf, NO_WEBSITE, obj, websiteOf } from './assistant.js';
import { isReply } from './cms.js';

/** Demo requests from every visitor of every website together, a minute. */
const REQUESTS_PER_MINUTE = 30;
/** One visitor's demo requests a minute. */
const VISITOR_PER_MINUTE = 3;
/** Demo page reads, every website together, a minute. */
const READS_PER_MINUTE = 600;

const BUSY = (s: number): string => `A lot of requests are coming in just now. Try again in ${s} second${s === 1 ? '' : 's'}.`;
const NOT_LISTED = 'This website is not on the list of websites allowed to use this assistant.';
const CLOSED = 'This website\'s demo page is not open just now.';

/** Where a website's "Book a demo" goes: this app's /demo for Costume AI, else the page under the website's embed. */
export function demoHrefOf(site: { home: boolean; publicId: string }, publicUrl: string): string {
  return site.home ? '/demo' : `${publicUrl.replace(/\/+$/, '')}/embed/${site.publicId}/demo`;
}

interface ShareRow { websiteId: string; teamEmail: string; teamWhatsapp: string; buttons: AssistantShareButton[]; layout: string }

/** What the corner needs to share an answer (AssistantConfig.share): the website's settings, and its demo page. */
export async function shareOf(sql: postgres.Sql, websiteId: string | null, demoHref: string): Promise<AssistantShare> {
  const [row] = await sql<{ v: ShareRow }[]>`select app.assistant_share(${websiteId}::uuid) as v`;
  if (row === undefined) throw new Error('impossible: a select of one function returned no row');
  return { teamEmail: row.v.teamEmail, teamWhatsapp: row.v.teamWhatsapp, buttons: row.v.buttons, layout: row.v.layout, demoHref };
}

/** A Postgres refusal in words (a function's RAISE), as the 4xx it is; anything else is thrown on. */
function refusal(error: unknown): { status: number; error: string } | null {
  const e = error as { code?: string; message?: string };
  if (e.code === '22023') return { status: 400, error: e.message ?? 'That request could not be sent.' };
  if (e.code === 'P0002') return { status: 404, error: e.message ?? NO_WEBSITE };
  return null;
}

/** A demo request's fields as the function reads them: the one contact split into an email or a phone number. */
function requestOf(raw: unknown): Record<string, string> | null {
  const b = obj(raw);
  const s = (k: string, max: number): string | null => (b[k] === undefined || b[k] === null ? '' : typeof b[k] === 'string' && (b[k] as string).length <= max ? b[k] as string : null);
  const name = s('name', 500), contact = s('contact', 500), slot = s('slot', 500), interest = s('interest', 500), note = s('note', 4000);
  if (name === null || contact === null || slot === null || interest === null || note === null) return null;
  const c = contact.trim();
  return { name, slot, interest, note, ...(c.includes('@') ? { email: c } : { phone: c }) };
}

interface SiteRead { website: { id: string; publicId: string; name: string; address: string | null; origins: string[]; home: boolean; status: 'active' | 'paused' }; version: number | null }

export function registerAssistantShare(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql, options: { throttle: ThrottleConfig; publicUrl: string }): void {
  const own = originOfUrl(options.publicUrl) ?? options.publicUrl;
  const requestGate = new LoginThrottle(options.throttle, REQUESTS_PER_MINUTE);
  const readGate = new LoginThrottle(options.throttle, READS_PER_MINUTE);
  const visitors = new VisitorWindow(VISITOR_PER_MINUTE);

  /* ── his tab ── */

  const base = '/v1/admin/cms/assistant';
  /** The tab as read, with where its demo page is; the website's public id goes no further than that. */
  type Read = Omit<AssistantShareAdmin, 'demoHref' | 'site'> & { site: { name: string; home: boolean; publicId: string } };
  const withHref = async (v: Read | FastifyReply): Promise<AssistantShareAdmin | FastifyReply> => {
    if (isReply(v)) return v;
    const { publicId, ...site } = v.site;
    return { ...v, site, demoHref: demoHrefOf({ home: site.home, publicId }, options.publicUrl) };
  };

  app.get(`${base}/share`, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    return withHref(await callJson<Read>(tx, request, reply, (sp) => sp`select app.cms_assistant_share(${site.id}::uuid) as v`) as Read | FastifyReply);
  }));

  app.put(`${base}/share`, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const b = obj(request.body);
    // The function checks every field and refuses in words; only the shape is checked here.
    if (typeof b['demo'] !== 'object' || b['demo'] === null) return reply.code(400).send({ error: 'Send the share settings and the demo page.' });
    return withHref(await callJson<Read>(tx, request, reply,
      (sp) => sp`select app.cms_assistant_share_save(${site.id}::uuid, ${JSON.stringify(b)}::text::jsonb) as v`) as Read | FastifyReply);
  }));

  app.post(`${base}/tutorials`, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const done = await withHref(await callJson<Read>(tx, request, reply,
      (sp) => sp`select app.cms_assistant_tutorial_save(${site.id}::uuid, ${null}::uuid, ${JSON.stringify(obj(request.body))}::text::jsonb) as v`) as Read | FastifyReply);
    return isReply(done) ? done : reply.code(201).send(done);
  }));

  const tutorialId = (request: FastifyRequest): string | null => idOf((request.params as { id: string }).id);
  const NO_TUTORIAL = 'There is no such tutorial.';

  app.put(`${base}/tutorials/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = tutorialId(request);
    if (id === null) return reply.code(404).send({ error: NO_TUTORIAL });
    return withHref(await callJson<Read>(tx, request, reply,
      (sp) => sp`select app.cms_assistant_tutorial_save(${null}::uuid, ${id}::uuid, ${JSON.stringify(obj(request.body))}::text::jsonb) as v`) as Read | FastifyReply);
  }));

  app.post(`${base}/tutorials/:id/move`, orgRoute(async ({ tx, request, reply }) => {
    const id = tutorialId(request);
    if (id === null) return reply.code(404).send({ error: NO_TUTORIAL });
    const direction = obj(request.body)['direction'];
    if (direction !== 'up' && direction !== 'down') return reply.code(400).send({ error: 'Move a tutorial up or down.' });
    return withHref(await callJson<Read>(tx, request, reply,
      (sp) => sp`select app.cms_assistant_tutorial_move(${id}::uuid, ${direction}::text) as v`) as Read | FastifyReply);
  }));

  app.delete(`${base}/tutorials/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = tutorialId(request);
    if (id === null) return reply.code(404).send({ error: NO_TUTORIAL });
    return withHref(await callJson<Read>(tx, request, reply,
      (sp) => sp`select app.cms_assistant_tutorial_remove(${id}::uuid) as v`) as Read | FastifyReply);
  }));

  /* ── the demo page, for anyone ── */

  type Admitted = { ok: true; websiteId: string | null; back: string } | { ok: false; status: number; error: string };
  /** Costume AI's own (`siteId` null), or a website's, answered as its chat is: this app's window or its own origins, open. */
  async function admit(request: FastifyRequest, siteId: string | null): Promise<Admitted> {
    if (siteId === null) return { ok: true, websiteId: null, back: '/' };
    if (!PUBLIC_ID.test(siteId)) return { ok: false, status: 404, error: NO_WEBSITE };
    const [row] = await sql<{ v: SiteRead | null }[]>`select app.assistant_site(${siteId}, ${null}, false) as v`;
    const site = row?.v ?? null;
    if (site === null) return { ok: false, status: 404, error: NO_WEBSITE };
    if (!originAllowed(requestOrigin(request.headers, own), own, site.website.origins)) return { ok: false, status: 403, error: NOT_LISTED };
    if (site.website.status !== 'active' || site.version === null) return { ok: false, status: 403, error: CLOSED };
    return { ok: true, websiteId: site.website.id, back: site.website.address ?? '/' };
  }

  const page = async (request: FastifyRequest, reply: FastifyReply, siteId: string | null) => {
    reply.header('cache-control', 'no-store');
    const gate = readGate.check(null, Date.now());
    if (!gate.ok) return reply.code(429).header('retry-after', String(gate.retryAfterSeconds)).send({ error: BUSY(gate.retryAfterSeconds) });
    const a = await admit(request, siteId);
    if (!a.ok) return reply.code(a.status).send({ error: a.error });
    const [row] = await sql<{ v: Omit<AssistantDemoPage, 'back'> }[]>`select app.assistant_demo(${a.websiteId}::uuid) as v`;
    if (row === undefined) throw new Error('impossible: a select of one function returned no row');
    const out: AssistantDemoPage = { ...row.v, back: a.back };
    return out;
  };

  const book = async (request: FastifyRequest, reply: FastifyReply, siteId: string | null) => {
    reply.header('cache-control', 'no-store');
    const gate = requestGate.check(null, Date.now());
    if (!gate.ok) return reply.code(429).header('retry-after', String(gate.retryAfterSeconds)).send({ error: BUSY(gate.retryAfterSeconds) });
    const a = await admit(request, siteId);
    if (!a.ok) return reply.code(a.status).send({ error: a.error });
    const visitor = clientKey(request, options.throttle);
    if (visitor !== null) {
      const v = visitors.take(`${a.websiteId ?? 'home'}|${visitor}`, Date.now());
      if (!v.ok) return reply.code(429).header('retry-after', String(v.retryAfterSeconds)).send({ error: BUSY(v.retryAfterSeconds) });
    }
    const fields = requestOf(request.body);
    if (fields === null) return reply.code(400).send({ error: 'Send your name, how to reach you and a time.' });
    try {
      await sql`select app.assistant_demo_request(${a.websiteId}::uuid, ${JSON.stringify(fields)}::text::jsonb)`;
    } catch (error) {
      const r = refusal(error);
      if (r === null) throw error;
      return reply.code(r.status).send({ error: r.error });
    }
    return reply.code(201).send({ ok: true });
  };

  app.get('/v1/assistant/demo', (request, reply) => page(request, reply, null));
  app.post('/v1/assistant/demo', (request, reply) => book(request, reply, null));
  app.get('/v1/sites/:siteId/demo', (request, reply) => page(request, reply, (request.params as { siteId: string }).siteId));
  app.post('/v1/sites/:siteId/demo', (request, reply) => book(request, reply, (request.params as { siteId: string }).siteId));
}
