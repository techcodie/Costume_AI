/**
 * WHO SEES WHAT, MENU LINKS, ANSWER OPTIONS AND THE RULES (0247; the client's assistant v2, tabs 01, 09, 10 and 11).
 * The rules themselves are pure, in assistant/rules.ts; this file reads them from the database, applies them around a
 * question (both question routes call `shapeAsk` before the engine and `shapeAnswered` after it), and serves the
 * admin's tabs and the visitor's "How this chat works".
 *
 *   for anyone, no session (routes/auth.ts isPublicAuthPath)
 *     GET    /v1/assistant/rules?path=            this app's corner: the rules, as the person asking reads them
 *     (GET   /v1/sites/:siteId/rules?path=        the same for another website: routes/assistant-sites.ts)
 *
 *   the admin's tabs, under /v1/admin/cms/assistant, each with ?website=<id> as every tab
 *     PATCH  /items/:id/visibility                { visibility }       → the item, with who can see it
 *     PUT    /options                             { options }          → AssistantRulesAdmin
 *     PUT    /rules                               { text }             → AssistantRulesAdmin
 *     GET    /rules/preview?customerIs=&path=                          → AssistantRulesPage, as that person reads it
 *     POST   /links                               AssistantMenuLinkInput → AssistantMenuLink
 *     PUT    /links/:id                           AssistantMenuLinkInput → AssistantMenuLink
 *     DELETE /links/:id                                                → { removed: true }
 *     POST   /links/test                          { question }         → AssistantLinkTest
 *
 * WHO IS ASKING is decided here, on the server, never by the browser: in this app's own corner a request with no
 * verified session is a visitor, a verified session is a member, and a member the admin console lets in is staff
 * (app.assistant_audience). Every other website's question is a VISITOR's: the website API identifies the website's
 * server by its key, and the `session` it sends is that server's own label for a conversation, not a person this app
 * has verified. Nothing a request body says changes the audience; only the admin's Try it may ask as someone else,
 * and only an admin reaches it.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type postgres from 'postgres';

import type { OrgRouteWrapper } from '../app.js';
import {
  ASSISTANT_AUDIENCES, ASSISTANT_OPTION_KEYS, ASSISTANT_VISIBILITIES,
  type AssistantAudience, type AssistantLinkTest, type AssistantMenuLink, type AssistantOptionKey, type AssistantOptions,
  type AssistantReply, type AssistantRulesAdmin, type AssistantRulesPage, type AssistantVisibility,
} from '../assistant/contract.js';
import type { ConfigSnapshot } from '../assistant/config.js';
import { VOICE_DEFAULTS, type VoicePrefs } from '../assistant/voice-notes.js';
import { applyOptions, FILES_OFF, linkedVisit, linkTest, rulesPage, visibleTo, withLinks, type Extra, type RulesRead } from '../assistant/rules.js';
import type { OrgTx } from '../org-context.js';
import { call, callJson, idOf, NO_WEBSITE, obj, outputsOf, websiteOf, type Answered, type Asked, type Snapshot } from './assistant.js';
import { isReply } from './cms.js';

/** What app.assistant_rules answers for a website (null: this app's own). */
export async function rulesOf(sql: postgres.ISql, websiteId: string | null): Promise<RulesRead> {
  const [row] = await sql<{ v: RulesRead }[]>`select app.assistant_rules(${websiteId}::uuid) as v`;
  if (row === undefined) throw new Error('impossible: a select of one function returned no row');
  return row.v;
}

/**
 * Whether one answer option is on for a website (null: this app's own). Every option is on until an admin saves
 * tab 09. `voiceNotes` and `pastedLinks` are kept here for the features that read them.
 */
export async function optionOn(sql: postgres.ISql, websiteId: string | null, key: AssistantOptionKey): Promise<boolean> {
  return (await rulesOf(sql, websiteId)).options[key];
}

/** Who is asking in this app's own corner, from the session the server verified. */
export type AudienceOf = (request: FastifyRequest) => Promise<AssistantAudience>;

export function audienceFrom(sql: postgres.Sql, member: (request: FastifyRequest) => Promise<string | null>): AudienceOf {
  return async (request) => {
    const user = await member(request);
    if (user === null) return 'visitor';
    const [row] = await sql<{ v: AssistantAudience }[]>`select app.assistant_audience(${user}::uuid) as v`;
    return row?.v ?? 'visitor';
  };
}

/** Where a question's rules stand once they are applied: what the trace and the reply need afterwards. */
export interface Shaping {
  rules: RulesRead;
  audience: AssistantAudience;
  /** Library items left out before the search for this person. */
  hidden: number;
  /** The file attached while "Visitors' files" is off: the reply says it was not read. */
  refusedFile: string | null;
  /** For each lane, the menus links added to what it reads. */
  laneAdded: Map<string, string[]>;
}

/**
 * BEFORE THE ENGINE: the items this person may not see are removed from the snapshot, lanes read their linked menus,
 * and the website's switches take away what they turn off. Nothing removed here can be scored, quoted, named as a
 * source or lift a menu into "You could also visit", because the engine never sees it.
 */
export function shapeAsk<S extends Snapshot>(rules: RulesRead, audience: AssistantAudience, s: S, a: Asked, extra: Extra | undefined): {
  s: S; a: Asked; extra: Extra | undefined; shaping: Shaping;
} {
  const seen = visibleTo(s.items, rules.restricted, audience);
  const laneAdded = new Map<string, string[]>();
  const lanes = rules.options.menuLinks
    ? s.lanes.map((l) => {
      const w = withLinks(l, rules.links);
      laneAdded.set(l.id, w.added);
      return w.lane;
    })
    : s.lanes;
  const o = applyOptions(rules.options, a, extra);
  return {
    s: { ...s, items: seen.items, lanes },
    a: o.a,
    extra: o.extra,
    shaping: { rules, audience, hidden: seen.hidden, refusedFile: o.refusedFile, laneAdded },
  };
}

/**
 * AFTER THE ENGINE: "You could also visit" as the switches say (none, or with the linked menus), and a file that was
 * not read said so. `linked`: the paths of the menus links added, for the admin's trace.
 */
export function shapeAnswered(r: Extract<Answered, { ok: true }>, menus: ConfigSnapshot['menus'], shaping: Shaping): {
  r: Extract<Answered, { ok: true }>; linked: string[];
} {
  const { options, links } = shaping.rules;
  let outcome = r.outcome;
  let reply: AssistantReply = r.reply;
  const linked: string[] = [];
  const pathOf = (id: string): string | null => menus.find((m) => m.id === id)?.path ?? null;
  for (const id of shaping.laneAdded.get(r.lane.id) ?? []) {
    const p = pathOf(id);
    if (p !== null && !linked.includes(p)) linked.push(p);
  }
  if (outcome.kind === 'answer') {
    let visit = outcome.visit;
    if (!options.menuSuggestions) visit = [];
    else if (options.menuLinks) {
      const lv = linkedVisit(visit, links, menus);
      visit = lv.visit;
      for (const m of lv.added) if (!linked.includes(m.path)) linked.push(m.path);
    }
    outcome = { ...outcome, visit };
    reply = { ...reply, visit: visit.map((m) => ({ path: m.path, href: m.href })) };
  }
  if (shaping.refusedFile !== null) reply = { ...reply, file: { name: shaping.refusedFile, read: 'refused', reason: FILES_OFF } };
  return { r: { ...r, outcome, reply }, linked };
}

/** The admin's view of tabs 09–11: the chat's own read, without the item map (each item carries its own). */
function adminOf(v: RulesRead & { defaultText: string; aiAnswers: boolean }): AssistantRulesAdmin {
  return { websiteId: v.websiteId, options: v.options, text: v.text, defaultText: v.defaultText, aiAnswers: v.aiAnswers, links: v.links };
}

/** GET …/assistant: the state, with tabs 09–11 and who can see each item. */
export async function withRules(tx: OrgTx, state: Record<string, unknown>, websiteId: string | null): Promise<Record<string, unknown>> {
  const [row] = await tx<{ v: RulesRead & { defaultText: string; aiAnswers: boolean } }[]>`select app.cms_assistant_rules(${websiteId}::uuid) as v`;
  if (row === undefined) throw new Error('impossible: a select of one function returned no row');
  const items = Array.isArray(state['items']) ? state['items'] as unknown[] : [];
  return {
    ...state,
    rules: adminOf(row.v),
    items: items.map((it) => {
      const id = obj(it)['id'];
      return { ...obj(it), visibility: typeof id === 'string' ? row.v.restricted[id] ?? 'everyone' : 'everyone' };
    }),
  };
}

/** A visibility sent by the admin; absent is everyone, anything else is refused. */
export function visibilityOf(v: unknown): AssistantVisibility | null {
  if (v === undefined || v === null) return 'everyone';
  return typeof v === 'string' && (ASSISTANT_VISIBILITIES as readonly string[]).includes(v) ? v as AssistantVisibility : null;
}
export const BAD_VISIBILITY = 'Who can see it is everyone, signed-in members, or staff only.';

/** An item just added, set to its visibility in the same transaction when that is not everyone. */
export async function addedAs(sp: OrgTx, visibility: AssistantVisibility, rows: readonly { v: unknown }[]): Promise<{ v: unknown }[]> {
  const id = obj(rows[0]?.v)['id'];
  if (visibility === 'everyone' || typeof id !== 'string') return [...rows];
  return sp<{ v: unknown }[]>`select app.cms_assistant_item_visibility(${id}::uuid, ${visibility}::text) as v`;
}

/** Try it's "Customer is": who the admin asks as. Absent is a visitor, the first of the client's three. */
export function audienceOf(v: unknown): AssistantAudience | null {
  if (v === undefined || v === null || v === '') return 'visitor';
  return typeof v === 'string' && (ASSISTANT_AUDIENCES as readonly string[]).includes(v) ? v as AssistantAudience : null;
}

/** What a chat's rules page reads for one website. `snapshot`: the config the visitor's chat answers from. */
export async function rulesPageFor(sql: postgres.ISql, websiteId: string | null, snapshot: Pick<ConfigSnapshot, 'settings' | 'lanes'>,
  audience: AssistantAudience, home: boolean): Promise<AssistantRulesPage> {
  const rules = await rulesOf(sql, websiteId);
  const [prefs] = await sql<{ v: { keepDays: number; visitorFileMB: number; memberFileMB: number; answerFrom: 'first' | 'only' } }[]>`
    select app.assistant_chat_prefs(${rules.websiteId}::uuid) as v`;
  if (prefs === undefined) throw new Error('impossible: a select of one function returned no row');
  const outputs = await outputsOf(sql, rules.websiteId);
  const [voice] = await sql<{ v: VoicePrefs | null }[]>`select app.assistant_voice_prefs(${rules.websiteId}::uuid) as v`;
  return rulesPage({
    text: rules.text,
    options: rules.options,
    audience,
    home,
    restricted: rules.restricted,
    prefs: prefs.v,
    idleSeconds: snapshot.settings.idleSeconds,
    writes: outputs.aiAnswers && !outputs.capReached,
    lanes: snapshot.lanes.map((l) => l.name),
    voice: voice?.v ?? VOICE_DEFAULTS,
  });
}

/** Whether a website is this app's own: the only one where a person can be signed in. */
export async function isHome(sql: postgres.ISql, websiteId: string): Promise<boolean> {
  const [row] = await sql<{ v: string }[]>`select app.assistant_home()::text as v`;
  return row?.v === websiteId;
}

const NO_LINK = 'There is no such link.';
const linkInput = (raw: unknown): { a: string; b: string; name: string; reason: string } | null => {
  const b = obj(raw);
  const a = idOf(b['a']);
  const c = idOf(b['b']);
  const name = typeof b['name'] === 'string' ? b['name'] : null;
  const reason = b['reason'] === undefined || b['reason'] === null ? '' : typeof b['reason'] === 'string' ? b['reason'] : null;
  if (a === null || c === null || name === null || reason === null || name.length > 200 || reason.length > 2000) return null;
  return { a, b: c, name, reason };
};

export function registerAssistantRules(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql, options: { audience: AudienceOf }): void {
  /* ── for anyone ── */

  app.get('/v1/assistant/rules', async (request, reply) => {
    const [row] = await sql<{ v: Snapshot | null }[]>`select app.assistant_snapshot(${null}::uuid, ${null}::uuid, false) as v`;
    if (row === undefined || row.v === null) throw new Error('impossible: the assistant has no settings row');
    const page = await rulesPageFor(sql, null, row.v, await options.audience(request), true);
    return reply.header('cache-control', 'no-store').send(page);
  });

  /* ── the admin's tabs ── */

  const base = '/v1/admin/cms/assistant';

  app.patch(`${base}/items/:id/visibility`, orgRoute(async ({ tx, request, reply }) => {
    const id = idOf((request.params as { id: string }).id);
    if (id === null) return reply.code(404).send({ error: 'There is no such item.' });
    const v = obj(request.body)['visibility'];
    if (typeof v !== 'string' || visibilityOf(v) === null) return reply.code(400).send({ error: BAD_VISIBILITY });
    return callJson<unknown>(tx, request, reply, (sp) => sp`select app.cms_assistant_item_visibility(${id}::uuid, ${v}::text) as v`);
  }));

  app.put(`${base}/options`, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const raw = obj(obj(request.body)['options']);
    const picked: Partial<AssistantOptions> = {};
    for (const k of ASSISTANT_OPTION_KEYS) {
      const v = raw[k];
      if (typeof v !== 'boolean') return reply.code(400).send({ error: 'Send every option, on or off.' });
      picked[k] = v;
    }
    const done = await callJson<RulesRead & { defaultText: string; aiAnswers: boolean }>(tx, request, reply,
      (sp) => sp`select app.cms_assistant_options_save(${site.id}::uuid, ${JSON.stringify(picked)}::text::jsonb) as v`);
    return isReply(done) ? done : adminOf(done);
  }));

  app.put(`${base}/rules`, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const t = obj(request.body)['text'];
    if (typeof t !== 'string' || t.length > 8000) return reply.code(400).send({ error: 'The rules are 4,000 characters at most.' });
    const done = await callJson<RulesRead & { defaultText: string; aiAnswers: boolean }>(tx, request, reply,
      (sp) => sp`select app.cms_assistant_rules_text_save(${site.id}::uuid, ${t}::text) as v`);
    return isReply(done) ? done : adminOf(done);
  }));

  // The rules page as a visitor, a member or staff would read it, from the website's LIVE settings.
  app.get(`${base}/rules/preview`, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const audience = audienceOf(obj(request.query)['customerIs']);
    if (audience === null) return reply.code(400).send({ error: 'The customer is a visitor, a member or staff.' });
    const page = await call(tx, request, reply, async (sp) => {
      await sp`select app.require_cms('Content')`;
      const [row] = await sp<{ v: Snapshot | null }[]>`select app.assistant_snapshot(${site.id}::uuid, ${null}::uuid, false) as v`;
      if (row === undefined || row.v === null) throw new Error('impossible: the assistant has no settings row');
      const rules = await rulesOf(sp, site.id);
      const home = await isHome(sp, rules.websiteId);
      // Another website's visitors are all visitors, whatever the admin picked.
      return rulesPageFor(sp, site.id, row.v, home ? audience : 'visitor', home);
    });
    return page;
  }));

  app.post(`${base}/links`, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const l = linkInput(request.body);
    if (l === null) return reply.code(400).send({ error: 'Pick two menus and give the link a name.' });
    const done = await callJson<AssistantMenuLink>(tx, request, reply, (sp) => sp`select app.cms_assistant_link_save(${site.id}::uuid, ${null}::uuid,
      ${l.a}::uuid, ${l.b}::uuid, ${l.name}::text, ${l.reason}::text) as v`);
    return isReply(done) ? done : reply.code(201).send(done);
  }));

  app.put(`${base}/links/:id`, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const id = idOf((request.params as { id: string }).id);
    if (id === null) return reply.code(404).send({ error: NO_LINK });
    const l = linkInput(request.body);
    if (l === null) return reply.code(400).send({ error: 'Pick two menus and give the link a name.' });
    return callJson<AssistantMenuLink>(tx, request, reply, (sp) => sp`select app.cms_assistant_link_save(${site.id}::uuid, ${id}::uuid,
      ${l.a}::uuid, ${l.b}::uuid, ${l.name}::text, ${l.reason}::text) as v`);
  }));

  app.delete(`${base}/links/:id`, orgRoute(async ({ tx, request, reply }) => {
    const id = idOf((request.params as { id: string }).id);
    if (id === null) return reply.code(404).send({ error: NO_LINK });
    const done = await call(tx, request, reply, (sp) => sp`select app.cms_assistant_link_delete(${id}::uuid)`);
    return isReply(done) ? done : { removed: true };
  }));

  // Tab 11's "Test a question": which menus the words match, and which their links add. The LIVE menus and links.
  app.post(`${base}/links/test`, orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const q = obj(request.body)['question'];
    if (typeof q !== 'string' || q.trim() === '' || q.length > 1000) return reply.code(400).send({ error: 'Type a question first, 1,000 characters at most.' });
    return call<AssistantLinkTest>(tx, request, reply, async (sp) => {
      await sp`select app.require_cms('Content')`;
      const [row] = await sp<{ v: Snapshot | null }[]>`select app.assistant_snapshot(${site.id}::uuid, ${null}::uuid, false) as v`;
      if (row === undefined || row.v === null) throw new Error('impossible: the assistant has no settings row');
      const rules = await rulesOf(sp, site.id);
      return linkTest(q, row.v.menus, rules.links);
    });
  }));
}
