/**
 * ONE ASSISTANT, MANY WEBSITES (0242; sir's RAG blueprint §11; assistant/contract.ts lists every route).
 *
 * His Websites tab, under /v1/admin/cms/assistant/websites (a platform administrator with Content, as every tab):
 * add a website, change it, make its secret key again, read its site map into menus, publish it as version N, read a
 * version back, remove it.
 *
 * The public API every website uses, with no session (routes/auth.ts isPublicAuthPath):
 *
 *   GET  /v1/sites/:siteId/settings?path=   the corner's config for that page, from the latest published version, and
 *                                           the website's human assistant as she is now (0243, `human`)
 *   POST /v1/sites/:siteId/messages         one question, answered as the in-app chat answers, from that website's library
 *   GET  /v1/sites/:siteId/frame            the origins allowed to show /embed/<siteId> (the web's middleware reads it)
 *   GET  /v1/sites/:siteId/rules?path=      "How this chat works" for that website (0247, routes/assistant-rules.ts)
 *
 * 0247: every question here is a VISITOR's. The key identifies the website's server and `session` is that server's
 * own label for a conversation; neither is a person this app has verified, so members-only and staff-only items are
 * never searched for another website.
 *
 * Who is answered, in this order: a server that sends the website's secret key (`Authorization: Bearer`), or a
 * browser whose Origin is one of the website's origins, or this app itself, which is what the /embed window is. CORS
 * headers go to the website's own origins alone, and never allow the Authorization header: the key lives on a
 * server, never in a web page. Then: a paused website, and one with nothing published, are refused in plain words.
 *
 * Limits, all in this process as every public limit of the assistant is (auth/throttle.ts says why): every website's
 * questions together a minute; one visitor's a minute (their address behind the trusted proxies, or the session a
 * server names); and the website's questions a day, counted in the database (app.assistant_site_count), so a
 * restart does not hand out a second day.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type postgres from 'postgres';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import { clientKey, LoginThrottle, type ThrottleConfig } from '../auth/throttle.js';
import { configOf } from '../assistant/config.js';
import type {
  AssistantMenu, AssistantPublished, AssistantSiteMap, AssistantSiteSettings, AssistantVersion, AssistantWebsite,
} from '../assistant/contract.js';
import { FILE_BODY_LIMIT } from '../assistant/files.js';
import { fetchSiteMap } from '../assistant/sitemap-fetch.js';
import { readSiteMap, SITEMAP_TEXT_MAX } from '../assistant/sitemap.js';
import {
  bearerKey, itemsForVersion, newSiteKey, onWebsite, originAllowed, originOfUrl, PUBLIC_ID, publishedOf, requestOrigin, VisitorWindow,
  type SiteItem,
} from '../assistant/websites.js';
import type { NetDeps } from '../moodboards/link-import/net.js';
import type { OrgTx } from '../org-context.js';
import { notePictures, replyMedia } from './assistant-media.js';
import { sealerFor } from '../assistant/answer.js';
import { answer, call, callJson, idOf, NO_WEBSITE, obj, outputsOf, PDFS_PER_MINUTE, readAsk, sendAnswerPdf, written, type Snapshot } from './assistant.js';
import type { AssistantChats } from './assistant-chats.js';
import { withLinks, type PastedLinks } from '../assistant/pasted-turn.js';
import { demoHrefOf, shareOf } from './assistant-share.js';
import { isReply } from './cms.js';
import { humanAssistantOf } from './human-assistant.js';
import { rulesOf, rulesPageFor, shapeAnswered, shapeAsk } from './assistant-rules.js';

/** Every website's questions together, a minute: the bound that holds whatever else does not. */
const SITE_CHAT_PER_MINUTE = 240;
/** Every website's settings reads together, a minute: one per page view of every host page. */
const SITE_READS_PER_MINUTE = 1200;
/** One visitor's questions a minute, on one website. */
const VISITOR_PER_MINUTE = 20;
const FILES_PER_MINUTE = 30;

const BUSY = (s: number): string => `The assistant is answering a lot of questions just now. Ask again in ${s} second${s === 1 ? '' : 's'}.`;
const NOT_LISTED = 'This website is not on the list of websites allowed to use this assistant.';
const BAD_KEY = 'That is not the secret key of this website.';
const PAUSED = 'This website\'s assistant is paused.';
const UNPUBLISHED = 'This website\'s assistant has not been published yet.';
const SWITCHED_OFF = 'The assistant is switched off on this website.';
const UNSTOCKED = 'The assistant has nothing in its library to answer from yet.';
const DAY_DONE = 'This website\'s assistant has answered all its questions for today. Ask again tomorrow.';
const SESSION = /^[A-Za-z0-9._:-]{1,100}$/;

/** What app.assistant_site answers (0242). */
interface SiteRead {
  website: { id: string; publicId: string; name: string; address: string | null; origins: string[]; home: boolean; status: 'active' | 'paused' };
  keyOk: boolean | null;
  version: number | null;
  config: unknown;
  projectId: string | null;
  stocked: boolean;
  items: SiteItem[];
}

/** An address as an admin may type it ("https://Shop.example.com/"): its origin, or the text for the database to refuse in words. */
function asOrigin(raw: string): string {
  const text = raw.trim();
  try {
    const u = new URL(text);
    if ((u.pathname === '/' || u.pathname === '') && u.search === '' && u.hash === '' && u.username === '' && u.password === '' && !text.endsWith('//')) {
      return u.origin.toLowerCase();
    }
  } catch { /* not an address: the database says so */ }
  return text;
}

const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);
const strs = (v: unknown, maxItems: number, maxEach: number): string[] | null => {
  if (!Array.isArray(v) || v.length > maxItems) return null;
  const out: string[] = [];
  for (const x of v as unknown[]) {
    if (typeof x !== 'string' || x.length > maxEach) return null;
    out.push(x);
  }
  return out;
};

export function registerAssistantSites(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql, options: {
  throttle: ThrottleConfig; publicUrl: string; net: NetDeps; jwtSecret: string;
  /** 0244: saved chats and the page's own text (routes/assistant-chats.ts); absent, every question is answered as before. */
  chats?: AssistantChats;
  /** 0248: a link pasted in the question, read and quoted (assistant/pasted-turn.ts); absent, a link is only words. */
  links?: PastedLinks;
}): void {
  const own = originOfUrl(options.publicUrl) ?? options.publicUrl;
  const sealer = sealerFor(options.jwtSecret);
  const pdfGate = new LoginThrottle(options.throttle, PDFS_PER_MINUTE);
  const chatGate = new LoginThrottle(options.throttle, SITE_CHAT_PER_MINUTE);
  const readGate = new LoginThrottle(options.throttle, SITE_READS_PER_MINUTE);
  const fileGate = new LoginThrottle(options.throttle, FILES_PER_MINUTE);
  const visitors = new VisitorWindow(VISITOR_PER_MINUTE);

  /* ── his Websites tab ── */

  const base = '/v1/admin/cms/assistant/websites';
  const idParam = (request: FastifyRequest): string | null => idOf((request.params as { id: string }).id);

  app.post(base, orgRoute(async ({ tx, request, reply }) => {
    const b = obj(request.body);
    const name = str(b['name'], 500), address = str(b['address'], 2000), origins = strs(b['origins'] ?? [], 50, 2000);
    const contact = b['contactHref'] === undefined ? '' : str(b['contactHref'], 2000);
    if (name === null || address === null || origins === null || contact === null) {
      return reply.code(400).send({ error: 'Send the website\'s name, its address and the origins allowed to show it.' });
    }
    // Made here and shown this once; only its sha256 and last four characters reach the database.
    const key = newSiteKey();
    const done = await callJson<AssistantWebsite>(tx, request, reply, (sp) => sp`select app.cms_assistant_website_add(${name}::text, ${asOrigin(address)}::text,
      ${sp.array(origins.map(asOrigin))}::text[], ${contact}::text, ${key.hash}::text, ${key.hint}::text) as v`);
    return isReply(done) ? done : reply.code(201).header('cache-control', 'no-store').send({ website: done, key: key.key });
  }));

  app.put(`${base}/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = idParam(request);
    if (id === null) return reply.code(404).send({ error: NO_WEBSITE });
    const b = obj(request.body);
    const name = str(b['name'], 500), origins = strs(b['origins'] ?? [], 50, 2000), status = str(b['status'], 20);
    const address = b['address'] === null ? null : str(b['address'], 2000);
    const limit = b['dailyLimit'];
    if (name === null || origins === null || status === null || (address === null && b['address'] !== null)) {
      return reply.code(400).send({ error: 'Send the website\'s name, address, origins, status and questions a day.' });
    }
    if (typeof limit !== 'number' || !Number.isInteger(limit)) return reply.code(400).send({ error: 'Questions a day is a whole number from 1 to 1,000,000.' });
    return callJson<AssistantWebsite>(tx, request, reply, (sp) => sp`select app.cms_assistant_website_edit(${id}::uuid, ${name}::text,
      ${address === null ? null : asOrigin(address)}::text, ${sp.array(origins.map(asOrigin))}::text[], ${status}::text, ${limit}::integer) as v`);
  }));

  app.post(`${base}/:id/key`, orgRoute(async ({ tx, request, reply }) => {
    const id = idParam(request);
    if (id === null) return reply.code(404).send({ error: NO_WEBSITE });
    const key = newSiteKey();
    const done = await callJson<AssistantWebsite>(tx, request, reply, (sp) => sp`select app.cms_assistant_website_key(${id}::uuid, ${key.hash}::text, ${key.hint}::text) as v`);
    return isReply(done) ? done : reply.header('cache-control', 'no-store').send({ website: done, key: key.key });
  }));

  app.post(`${base}/:id/publish`, orgRoute(async ({ tx, request, reply }) => {
    const id = idParam(request);
    if (id === null) return reply.code(404).send({ error: NO_WEBSITE });
    const done = await callJson<AssistantPublished>(tx, request, reply, (sp) => sp`select app.cms_assistant_website_publish(${id}::uuid) as v`);
    return isReply(done) ? done : reply.code(201).send(done);
  }));

  app.get(`${base}/:id/versions/:version`, orgRoute(async ({ tx, request, reply }) => {
    const id = idParam(request);
    const n = Number((request.params as { version: string }).version);
    if (id === null || !Number.isInteger(n) || n < 1 || n > 1_000_000) return reply.code(404).send({ error: 'There is no such version.' });
    return callJson<AssistantVersion>(tx, request, reply, (sp) => sp`select app.cms_assistant_website_version(${id}::uuid, ${n}::integer) as v`);
  }));

  app.delete(`${base}/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = idParam(request);
    if (id === null) return reply.code(404).send({ error: NO_WEBSITE });
    const done = await call(tx, request, reply, (sp) => sp`select app.cms_assistant_website_delete(${id}::uuid)`);
    return isReply(done) ? done : { removed: true };
  }));

  /** The website's address and menus, read as an admin (the function checks the role). */
  const websiteMenus = async (tx: OrgTx, request: FastifyRequest, reply: DeferredReply, id: string) =>
    callJson<{ website: AssistantWebsite; menus: AssistantMenu[] }>(tx, request, reply, (sp) => sp`select app.cms_assistant(${id}::uuid) as v`);
  const addressOf = (w: AssistantWebsite): string => w.address ?? own;

  app.post(`${base}/:id/sitemap`, { bodyLimit: SITEMAP_TEXT_MAX + 64 * 1024 }, orgRoute(async ({ tx, request, reply }) => {
    const id = idParam(request);
    if (id === null) return reply.code(404).send({ error: NO_WEBSITE });
    const text = str(obj(request.body)['text'], SITEMAP_TEXT_MAX);
    if (text === null || text.trim() === '') return reply.code(400).send({ error: 'Paste a sitemap.xml, a list of addresses or a menu outline first.' });
    const s = await websiteMenus(tx, request, reply, id);
    if (isReply(s)) return s;
    return readSiteMap(text, addressOf(s.website), s.menus) satisfies AssistantSiteMap;
  }));

  app.post(`${base}/:id/sitemap/fetch`, orgRoute(async ({ tx, request, reply }) => {
    const id = idParam(request);
    if (id === null) return reply.code(404).send({ error: NO_WEBSITE });
    const s = await websiteMenus(tx, request, reply, id);
    if (isReply(s)) return s;
    const address = addressOf(s.website);
    const got = await fetchSiteMap(address, options.net);
    if (!got.ok) return reply.code(422).send({ error: got.error });
    // An index whose sitemaps were fetched is read as their pages; one whose sitemaps were not, as the list of them.
    const text = got.texts.length > 1 ? got.texts.slice(1).join('\n') : got.texts[0] ?? '';
    return { ...readSiteMap(text, address, s.menus), fetched: got.url } satisfies AssistantSiteMap;
  }));

  app.post(`${base}/:id/menus/import`, orgRoute(async ({ tx, request, reply }) => {
    const id = idParam(request);
    if (id === null) return reply.code(404).send({ error: NO_WEBSITE });
    const rows = obj(request.body)['rows'];
    if (!Array.isArray(rows) || rows.length > 500) return reply.code(400).send({ error: 'Send the ticked rows, five hundred at most.' });
    const clean: { path: string; keywords: string; href: string; laneId: string | null }[] = [];
    for (const r of rows as unknown[]) {
      const o = obj(r);
      const path = str(o['path'], 2000), keywords = str(o['keywords'] ?? '', 5000), href = str(o['href'], 2000);
      const lane = o['laneId'] === null || o['laneId'] === undefined || o['laneId'] === '' ? null : idOf(o['laneId']);
      if (path === null || keywords === null || href === null) return reply.code(400).send({ error: 'A row is its menu path, its keywords and its link.' });
      if (lane === null && o['laneId'] !== null && o['laneId'] !== undefined && o['laneId'] !== '') {
        return reply.code(404).send({ error: 'A lane picked for a row is no longer there. Reload the page and pick again.' });
      }
      clean.push({ path, keywords, href, laneId: lane });
    }
    return callJson<unknown>(tx, request, reply, (sp) => sp`select app.cms_assistant_menus_import(${id}::uuid, ${JSON.stringify(clean)}::text::jsonb) as v`);
  }));

  /* ── the public API ── */

  type Admitted = { ok: true; site: SiteRead; cors: string | null; byKey: boolean } | { ok: false; status: number; error: string; cors: string | null };

  /** Who is asking, and whether this website answers them now. `cors`: the origin to send CORS headers to, if any. */
  async function admit(request: FastifyRequest, items: boolean): Promise<Admitted> {
    const siteId = (request.params as { siteId: string }).siteId;
    if (!PUBLIC_ID.test(siteId)) return { ok: false, status: 404, error: NO_WEBSITE, cors: null };
    const key = bearerKey(request.headers.authorization);
    if (key.kind === 'malformed') return { ok: false, status: 401, error: BAD_KEY, cors: null };
    const [row] = await sql<{ v: SiteRead | null }[]>`select app.assistant_site(${siteId}, ${key.kind === 'key' ? key.hash : null}, ${items}) as v`;
    const site = row?.v ?? null;
    if (site === null) return { ok: false, status: 404, error: NO_WEBSITE, cors: null };
    const origin = requestOrigin(request.headers, own);
    // CORS for the website's own origins only; this app's own window is same-origin and needs none.
    const cors = origin !== null && origin !== own && site.website.origins.includes(origin) ? origin : null;
    if (key.kind === 'key') {
      if (site.keyOk !== true) return { ok: false, status: 401, error: BAD_KEY, cors };
    } else if (!originAllowed(origin, own, site.website.origins)) {
      return { ok: false, status: 403, error: NOT_LISTED, cors: null };
    }
    if (site.website.status === 'paused') return { ok: false, status: 403, error: PAUSED, cors };
    if (site.version === null || site.config === null) return { ok: false, status: 403, error: UNPUBLISHED, cors };
    return { ok: true, site, cors, byKey: key.kind === 'key' };
  }

  const withCors = (reply: FastifyReply, cors: string | null): FastifyReply => {
    reply.header('vary', 'Origin');
    if (cors !== null) reply.header('access-control-allow-origin', cors);
    return reply;
  };

  /** The website's published version as the engine reads it, with the live library placed on that version's menus. */
  function snapshotFor(site: SiteRead): Snapshot & { address: string; version: number } {
    const config = publishedOf(site.config);
    const placed = itemsForVersion(site.items, config.menus);
    return {
      ...config,
      stocked: site.stocked,
      projects: [],
      projectId: site.projectId,
      items: placed.items,
      address: site.website.address ?? own,
      version: site.version ?? 0,
    };
  }

  // A browser's preflight, for the two calls a website's page may make itself.
  const preflight = async (request: FastifyRequest, reply: FastifyReply) => {
    const siteId = (request.params as { siteId: string }).siteId;
    const origin = requestOrigin(request.headers, own);
    if (!PUBLIC_ID.test(siteId) || origin === null) return reply.code(403).send();
    const [row] = await sql<{ v: SiteRead | null }[]>`select app.assistant_site(${siteId}, ${null}, false) as v`;
    const site = row?.v ?? null;
    if (site === null || !site.website.origins.includes(origin)) return reply.code(403).header('vary', 'Origin').send();
    return withCors(reply, origin).code(204)
      .header('access-control-allow-methods', 'GET, POST, OPTIONS')
      .header('access-control-allow-headers', 'content-type')
      .header('access-control-max-age', '600')
      .send();
  };
  app.options('/v1/sites/:siteId/settings', preflight);
  app.options('/v1/sites/:siteId/messages', preflight);
  app.options('/v1/sites/:siteId/pdf', preflight);
  app.options('/v1/sites/:siteId/rules', preflight);

  app.get('/v1/sites/:siteId/settings', async (request, reply) => {
    const gate = readGate.check(null, Date.now());
    if (!gate.ok) return reply.code(429).header('retry-after', String(gate.retryAfterSeconds)).send({ error: BUSY(gate.retryAfterSeconds) });
    const a = await admit(request, false);
    if (!a.ok) return withCors(reply, a.cors).code(a.status).send({ error: a.error });
    const q = obj(request.query);
    const path = typeof q['path'] === 'string' && q['path'].length <= 2000 ? q['path'] : '/';
    const s = snapshotFor(a.site);
    const config = configOf(s, path);
    const outputs = await outputsOf(sql, a.site.website.id);
    const rules = await rulesOf(sql, a.site.website.id);
    const out: AssistantSiteSettings = {
      ...config,
      writes: outputs.aiAnswers && !outputs.capReached,
      visitorFiles: rules.options.visitorFiles,
      // "Talk to our team" and "Book a demo" open the WEBSITE's contact page, not this app's.
      contactHref: onWebsite(s.address, config.contactHref),
      site: { id: a.site.website.publicId, name: a.site.website.name, address: s.address, version: s.version },
      // Her voice and lines are the website's own, and live: no version freezes them (0243).
      human: await humanAssistantOf(sql, a.site.website.id),
      // The menus she may open when asked: this version's, on the website's own address, never this app's pages.
      menus: s.menus.map((m) => ({ path: m.path, href: onWebsite(s.address, m.href) })),
      // 0248: where shared answers go, and "Book a demo": the website's demo page, under this app's /embed address. Live.
      share: await shareOf(sql, a.site.website.id, demoHrefOf({ home: false, publicId: a.site.website.publicId }, options.publicUrl)),
    };
    return withCors(reply, a.cors).header('cache-control', 'no-store').send(out);
  });

  app.post('/v1/sites/:siteId/messages', { bodyLimit: FILE_BODY_LIMIT }, async (request, reply) => {
    const gate = chatGate.check(null, Date.now());
    if (!gate.ok) return reply.code(429).header('retry-after', String(gate.retryAfterSeconds)).send({ error: BUSY(gate.retryAfterSeconds) });
    const a = await admit(request, true);
    if (!a.ok) return withCors(reply, a.cors).code(a.status).send({ error: a.error });
    const send = (status: number, error: string) => withCors(reply, a.cors).code(status).send({ error });
    const b = obj(request.body);
    const session = b['session'] === undefined ? null : typeof b['session'] === 'string' && SESSION.test(b['session']) ? b['session'] : 'bad';
    if (session === 'bad') return send(400, 'A session is up to 100 letters, digits, dots, colons, dashes or underscores.');
    const s = snapshotFor(a.site);
    // `lane` is a lane's id or its name, as a server finds it easier to say; `laneId` is the corner's id.
    const laneRaw = b['laneId'] ?? b['lane'];
    const lane = typeof laneRaw === 'string' && laneRaw !== ''
      ? (s.lanes.find((l) => l.id === laneRaw.toLowerCase() || l.name.toLowerCase() === laneRaw.trim().toLowerCase())?.id ?? laneRaw)
      : laneRaw;
    // A website's visitor picks no project: the website answers from its own library.
    const asked = readAsk({ ...b, laneId: lane, projectId: undefined });
    if ('error' in asked) return send(asked.status, asked.error);
    if (!s.settings.onSite) return send(403, SWITCHED_OFF);
    if (!s.stocked) return send(403, UNSTOCKED);
    // One visitor: their address behind the trusted proxies, or the session a server names. With neither, the
    // website's own day and every website's minute still hold; a shared bucket for the unknown would lock out all.
    const visitor = a.byKey ? (session === null ? null : `s:${session}`) : clientKey(request, options.throttle);
    if (visitor !== null) {
      const v = visitors.take(`${a.site.website.id}|${visitor}`, Date.now());
      if (!v.ok) return withCors(reply, a.cors).code(429).header('retry-after', String(v.retryAfterSeconds)).send({ error: BUSY(v.retryAfterSeconds) });
    }
    const [count] = await sql<{ v: { ok: boolean } }[]>`select app.assistant_site_count(${a.site.website.id}::uuid) as v`;
    if (count?.v.ok !== true) return send(429, DAY_DONE);
    // 0244: the page's own text and the visitor's saved files first, and the question and its reply kept in their chat.
    const turn = options.chats === undefined || !options.chats.wanted(b) ? null : await options.chats.begin(request, b, { websiteId: a.site.website.id, home: false }, asked);
    if (turn !== null && !turn.ok) return send(turn.status, turn.error);
    // 0248: a pasted link's page, read now, and the chat's earlier pages, searched first; a link alone gets one line.
    const pasted = options.links === undefined ? null : await options.links.take(asked.question, a.site.website.id, turn?.chat ?? null);
    const linked = pasted?.link === null || pasted === null ? {} : { link: pasted.link };
    if (pasted !== null && pasted.only !== null) {
      const said = turn === null ? null : await turn.save(pasted.only);
      await pasted.keep(said?.id ?? null);
      return withCors(reply, a.cors).header('cache-control', 'no-store')
        .send({ ...pasted.only, ...linked, version: s.version, ...(session === null ? {} : { session }), ...(said === null ? {} : { chat: said }) });
    }
    const question = pasted === null ? asked : { ...asked, question: pasted.question };
    // 0247: a visitor's question, as this website's switches say (routes/assistant-rules.ts); the pasted page joins
    // after them, under its own switch.
    const rules = await rulesOf(sql, a.site.website.id);
    const shaped = shapeAsk(rules, 'visitor', s, question, turn?.extra);
    const found = await answer(shaped.s, shaped.a, fileGate, pasted === null ? shaped.extra : withLinks(shaped.extra, pasted.items));
    if (!found.ok) {
      if (found.retryAfter !== undefined) reply.header('retry-after', String(found.retryAfter));
      return send(found.status, found.error);
    }
    const { r } = shapeAnswered(found, shaped.s.menus, shaped.shaping);
    // 0245: written from what was found when this website's AI switch is on, the exact passages otherwise; the chat
    // keeps the reply as it was shown, written or quoted, with its sources.
    const composed = await written(sql, shaped.s, shaped.a, r, a.site.website.id, sealer, request.log, rules.restricted);
    const chat = turn === null ? null : await turn.save(composed);
    await pasted?.keep(chat?.id ?? null);
    const shown = {
      ...composed,
      visit: composed.visit.map((v) => ({ ...v, href: onWebsite(s.address, v.href) })),
      sources: composed.sources.map((src) => (src.href === undefined ? src : { ...src, href: onWebsite(s.address, src.href) })),
    };
    const media = await replyMedia(shown, {
      talk: b['talk'] === true,
      read: (ids) => notePictures(sql, ids),
      missing: (err) => request.log.warn({ err }, 'website assistant reply sent without its pictures'),
    });
    return withCors(reply, a.cors).header('cache-control', 'no-store')
      .send({ ...shown, ...media, ...linked, version: s.version, ...(session === null ? {} : { session }), ...(chat === null ? {} : { chat }) });
  });

  // 0247: "How this chat works" on this website, as its visitors read it, from its published version's settings.
  app.get('/v1/sites/:siteId/rules', async (request, reply) => {
    const gate = readGate.check(null, Date.now());
    if (!gate.ok) return reply.code(429).header('retry-after', String(gate.retryAfterSeconds)).send({ error: BUSY(gate.retryAfterSeconds) });
    const a = await admit(request, false);
    if (!a.ok) return withCors(reply, a.cors).code(a.status).send({ error: a.error });
    const page = await rulesPageFor(sql, a.site.website.id, snapshotFor(a.site), 'visitor', false);
    return withCors(reply, a.cors).header('cache-control', 'no-store').send(page);
  });

  // 0245: a reply's answer as a PDF on this website's letterhead, for the same callers as a question.
  app.post('/v1/sites/:siteId/pdf', { bodyLimit: 512 * 1024 }, async (request, reply) => {
    const gate = pdfGate.check(null, Date.now());
    if (!gate.ok) return reply.code(429).header('retry-after', String(gate.retryAfterSeconds)).send({ error: BUSY(gate.retryAfterSeconds) });
    const a = await admit(request, false);
    if (!a.ok) return withCors(reply, a.cors).code(a.status).send({ error: a.error });
    return sendAnswerPdf(sql, sealer, request.body, a.site.website.id, a.site.website.address ?? own, withCors(reply, a.cors));
  });

  // For the web's middleware: who may show /embed/<siteId>. Nothing while it would refuse every question anyway.
  app.get('/v1/sites/:siteId/frame', async (request, reply) => {
    const siteId = (request.params as { siteId: string }).siteId;
    if (!PUBLIC_ID.test(siteId)) return reply.code(404).send({ error: NO_WEBSITE });
    const [row] = await sql<{ v: SiteRead | null }[]>`select app.assistant_site(${siteId}, ${null}, false) as v`;
    const site = row?.v ?? null;
    if (site === null) return reply.code(404).send({ error: NO_WEBSITE });
    const live = site.website.status === 'active' && site.version !== null;
    return reply.header('cache-control', 'no-store').send({ origins: live ? site.website.origins : [] });
  });
}
