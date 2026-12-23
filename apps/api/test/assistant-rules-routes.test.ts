/**
 * WHO SEES WHAT, MENU LINKS, ANSWER OPTIONS AND THE RULES — THROUGH THE ROUTES (0247; routes/assistant-rules.ts).
 *
 *   who is asking       decided by the server: no session a visitor, a session a member, a console admin staff;
 *                       another website's questions are all visitors'; nothing in a request body changes it
 *   Try it              "Customer is" picks who the admin asks as, and only an admin reaches it
 *   menu links          saved, refused (itself, a pair twice), tested, and followed into "You could also visit"
 *   answer options      saved, refused, and honoured by the chat
 *   the rules           saved, and read by the person asking, from the real settings
 *
 * The fake provider writes every answer: no model runs and nothing is spent. The library's words are invented.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type {
  AssistantAdminState, AssistantConfig, AssistantLinkTest, AssistantMenuLink, AssistantOptions, AssistantReply, AssistantRulesAdmin, AssistantRulesPage,
  AssistantTryReply, AssistantWebsite, AssistantWebsiteKeyed,
} from '../src/assistant/contract.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'b5b5b5b5-b5b5-4b5b-8b5b-b5b5b5b5b5b5';
const STUDIO = 'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b6b6';
const BASE = '/v1/admin/cms/assistant';
const SHOP = 'https://shop.example.com';

let app: FastifyInstance;
let owner: postgres.Sql;
const who: Record<'boss' | 'member', { id: string; org: string }> = { boss: { id: '', org: HOME }, member: { id: '', org: STUDIO } };
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const as = (k: keyof typeof who, method: Method, url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k].id })}`, 'x-org-id': who[k].org },
  ...(payload === undefined ? {} : { payload }),
});
type Reply = AssistantReply & { restricted?: true };
/** The corner's question, from nobody (a visitor) or from a signed-in person, as the web forwards their session. */
const ask = async (payload: Record<string, unknown>, k?: keyof typeof who): Promise<Reply> => {
  const r = await app.inject({
    method: 'POST', url: '/v1/assistant/chat', payload,
    ...(k === undefined ? {} : { headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k].id })}` } }),
  });
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Reply;
};
const titles = (r: Reply): string[] => r.sources.map((s) => s.title);
const state = async (website?: string): Promise<AssistantAdminState> => {
  const r = await as('boss', 'GET', website === undefined ? BASE : `${BASE}?website=${website}`);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as AssistantAdminState;
};

/** Invented words: a question matches them only when it asks for them. */
const PUBLIC_Q = 'When is the brindlecote deposit returned?';
const MEMBERS_Q = 'What is the vantrello member rate?';
const STAFF_Q = 'What is the quorvane margin for production houses?';
const ALPHA_Q = 'Where do I find zorblat lining?';

let project = '';
let alpha = '';
let beta = '';
let staffItem = '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${STUDIO}, ${STUDIO}, 'Example Studio')`;
  for (const [k, admin] of [['boss', true], ['member', false]] as const) {
    who[k].id = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
      values (${`${k}@rules.test`}, ${`Person ${k}`}, ${admin}, now(), 'designer') returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${who[k].org}, ${who[k].id}::uuid, 'designer')`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
  project = (await state()).projects[0]?.id ?? '';
  const menu = async (path: string, keywords: string, href: string): Promise<string> => {
    const r = await as('boss', 'POST', `${BASE}/menus`, { path, keywords, href });
    expect(r.statusCode, r.body).toBe(201);
    return (r.json() as { id: string }).id;
  };
  alpha = await menu('Rules › Alpha', 'zorblat', '/alpha');
  beta = await menu('Rules › Beta', 'plinthwick', '/beta');
  const note = async (title: string, text: string, places: string[], visibility?: string): Promise<{ id: string; visibility?: string }> => {
    const r = await as('boss', 'POST', `${BASE}/items`, { projectId: project, title, text, places, ...(visibility === undefined ? {} : { visibility }) });
    expect(r.statusCode, r.body).toBe(201);
    return r.json() as { id: string; visibility?: string };
  };
  await note('Deposit rules', 'The brindlecote deposit is returned on inspection.', ['all']);
  await note('Member rates', 'The vantrello member rate is forty percent off.', ['all'], 'members');
  staffItem = (await note('Internal margins', 'The quorvane margin for production houses is thirty percent.', ['all'], 'staff')).id;
  await note('Alpha lining', 'Zorblat lining is kept on the second shelf.', [alpha]);
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('who can see each item', () => {
  it('the admin\'s state carries each item\'s visibility, and a new item is for everyone unless the admin picked otherwise', async () => {
    const s = await state();
    const vis = Object.fromEntries(s.items.map((i) => [i.title, i.visibility]));
    expect(vis).toMatchObject({ 'Deposit rules': 'everyone', 'Member rates': 'members', 'Internal margins': 'staff', 'Alpha lining': 'everyone' });
  });

  it('refuses a visibility that is not one of the three, and nobody but an admin may change one', async () => {
    const bad = await as('boss', 'POST', `${BASE}/items`, { projectId: project, title: 'Bad', text: 'Some words here.', places: ['all'], visibility: 'public' });
    expect(bad.statusCode, bad.body).toBe(400);
    expect((await as('boss', 'PATCH', `${BASE}/items/${staffItem}/visibility`, { visibility: 'secret' })).statusCode).toBe(400);
    expect((await as('member', 'PATCH', `${BASE}/items/${staffItem}/visibility`, { visibility: 'everyone' })).statusCode).toBe(403);
    const same = await as('boss', 'PATCH', `${BASE}/items/${staffItem}/visibility`, { visibility: 'staff' });
    expect(same.statusCode, same.body).toBe(200);
    expect((same.json() as { visibility: string }).visibility).toBe('staff');
  });

  it('a signed-out visitor is answered from neither members-only nor staff-only items, whatever the body says', async () => {
    expect(titles(await ask({ question: PUBLIC_Q }))).toContain('Deposit rules');
    expect(titles(await ask({ question: MEMBERS_Q }))).not.toContain('Member rates');
    expect(titles(await ask({ question: STAFF_Q }))).not.toContain('Internal margins');
    // The public chat never reads who the caller says they are.
    expect(titles(await ask({ question: STAFF_Q, customerIs: 'staff', audience: 'staff' }))).not.toContain('Internal margins');
  });

  it('a signed-in member is answered from members-only items and not staff-only ones; such an answer is marked restricted', async () => {
    const m = await ask({ question: MEMBERS_Q }, 'member');
    expect(titles(m)).toContain('Member rates');
    expect(m.restricted).toBe(true);
    expect(titles(await ask({ question: STAFF_Q }, 'member'))).not.toContain('Internal margins');
    // An answer from public items alone is not restricted.
    expect((await ask({ question: PUBLIC_Q }, 'member')).restricted).toBeUndefined();
  });

  it('staff (a console admin) are answered from staff-only items', async () => {
    const s = await ask({ question: STAFF_Q }, 'boss');
    expect(titles(s)).toContain('Internal margins');
    expect(s.restricted).toBe(true);
  });
});

describe('Try it: "Customer is"', () => {
  const tryAs = (payload: Record<string, unknown>, k: keyof typeof who = 'boss') => as(k, 'POST', `${BASE}/try`, payload);

  it('asks as a visitor by default, and the trace says how many items were left out', async () => {
    const r = await tryAs({ question: STAFF_Q });
    expect(r.statusCode, r.body).toBe(200);
    const t = r.json() as AssistantTryReply & Reply;
    expect(titles(t)).not.toContain('Internal margins');
    expect(t.trace.customerIs).toBe('visitor');
    expect(t.trace.hidden).toBe(2);
  });

  it('as a member, one item is left out; as staff, none, and the staff-only item answers', async () => {
    expect(((await tryAs({ question: STAFF_Q, customerIs: 'member' })).json() as AssistantTryReply).trace.hidden).toBe(1);
    const staff = (await tryAs({ question: STAFF_Q, customerIs: 'staff' })).json() as AssistantTryReply & Reply;
    expect(staff.trace).toMatchObject({ customerIs: 'staff', hidden: 0 });
    expect(titles(staff)).toContain('Internal margins');
  });

  it('refuses a customer that is not one of the three, and a non-admin cannot ask at all, as staff or otherwise', async () => {
    expect((await tryAs({ question: STAFF_Q, customerIs: 'owner' })).statusCode).toBe(400);
    expect((await tryAs({ question: STAFF_Q, customerIs: 'staff' }, 'member')).statusCode).toBe(403);
  });
});

describe('menu links', () => {
  let linkId = '';
  it('links two menus with a name and a reason, and refuses a menu with itself or a pair twice in either order', async () => {
    const made = await as('boss', 'POST', `${BASE}/links`, { a: alpha, b: beta, name: 'Lining and trims', reason: 'Linings are chosen with trims.' });
    expect(made.statusCode, made.body).toBe(201);
    const link = made.json() as AssistantMenuLink;
    linkId = link.id;
    expect(link).toMatchObject({ a: alpha, b: beta, name: 'Lining and trims', reason: 'Linings are chosen with trims.' });
    const self = await as('boss', 'POST', `${BASE}/links`, { a: alpha, b: alpha, name: 'Itself' });
    expect(self.statusCode, self.body).toBe(400);
    const twice = await as('boss', 'POST', `${BASE}/links`, { a: beta, b: alpha, name: 'Again' });
    expect(twice.statusCode, twice.body).toBe(409);
    expect((twice.json() as { error: string }).error).toBe('These two menus are already linked.');
    expect((await as('boss', 'POST', `${BASE}/links`, { a: alpha, b: beta, name: '   ' })).statusCode).toBe(400);
    expect((await as('member', 'POST', `${BASE}/links`, { a: alpha, b: beta, name: 'Not mine' })).statusCode).toBe(403);
    expect((await state()).rules?.links.map((l) => l.name)).toEqual(['Lining and trims']);
  });

  it('"Test a question" shows the menus that answer and the linked menus added', async () => {
    const r = await as('boss', 'POST', `${BASE}/links/test`, { question: ALPHA_Q });
    expect(r.statusCode, r.body).toBe(200);
    const t = r.json() as AssistantLinkTest;
    expect(t.answering.map((m) => m.path)).toEqual(['Rules › Alpha']);
    expect(t.added).toEqual([{ id: beta, path: 'Rules › Beta', link: 'Lining and trims' }]);
  });

  it('a question that matches the first menu offers the linked one under "You could also visit"', async () => {
    const r = await ask({ question: ALPHA_Q });
    expect(r.kind).toBe('answer');
    expect(r.visit.map((v) => v.path)).toEqual(expect.arrayContaining(['Rules › Alpha', 'Rules › Beta']));
    const t = (await as('boss', 'POST', `${BASE}/try`, { question: ALPHA_Q })).json() as AssistantTryReply;
    expect(t.trace.linked).toContain('Rules › Beta');
  });

  it('renames a link, and removing it takes the linked menu away again', async () => {
    const renamed = await as('boss', 'PUT', `${BASE}/links/${linkId}`, { a: alpha, b: beta, name: 'Linings', reason: '' });
    expect(renamed.statusCode, renamed.body).toBe(200);
    expect((renamed.json() as AssistantMenuLink).name).toBe('Linings');
    expect((await as('boss', 'DELETE', `${BASE}/links/${linkId}`)).statusCode).toBe(200);
    expect((await ask({ question: ALPHA_Q })).visit.map((v) => v.path)).not.toContain('Rules › Beta');
    expect((await as('boss', 'DELETE', `${BASE}/links/${linkId}`)).statusCode).toBe(404);
  });
});

describe('answer options', () => {
  const rules = async (): Promise<AssistantRulesAdmin> => {
    const r = (await state()).rules;
    if (r === undefined) throw new Error('the state carries no rules');
    return r;
  };
  const saveOptions = (change: Partial<AssistantOptions>, base: AssistantOptions) => as('boss', 'PUT', `${BASE}/options`, { options: { ...base, ...change } });

  it('start all on, and a save without every option, or with one that is not on or off, is refused', async () => {
    const o = (await rules()).options;
    expect(Object.values(o).every((v) => v === true)).toBe(true);
    const { voiceNotes: _gone, ...missing } = o;
    expect((await as('boss', 'PUT', `${BASE}/options`, { options: missing })).statusCode).toBe(400);
    expect((await as('boss', 'PUT', `${BASE}/options`, { options: { ...o, menuLinks: 'yes' } })).statusCode).toBe(400);
    expect((await as('member', 'PUT', `${BASE}/options`, { options: o })).statusCode).toBe(403);
  });

  it('"You could also visit" off: the same question offers no menu; back on, it does', async () => {
    const base = (await rules()).options;
    expect((await ask({ question: ALPHA_Q })).visit.length).toBeGreaterThan(0);
    const off = await saveOptions({ menuSuggestions: false }, base);
    expect(off.statusCode, off.body).toBe(200);
    expect((off.json() as AssistantRulesAdmin).options.menuSuggestions).toBe(false);
    expect((await ask({ question: ALPHA_Q })).visit).toEqual([]);
    expect((await saveOptions({}, base)).statusCode).toBe(200);
    expect((await ask({ question: ALPHA_Q })).visit.length).toBeGreaterThan(0);
  });

  it('visitors\' files off: the corner hides the attach button, an attached file is not read, and an upload is refused', async () => {
    const base = (await rules()).options;
    expect((await saveOptions({ visitorFiles: false }, base)).statusCode).toBe(200);
    try {
      const config = (await app.inject({ method: 'GET', url: '/v1/assistant/config?path=/' })).json() as AssistantConfig;
      expect(config.visitorFiles).toBe(false);
      const data = Buffer.from('Brindlecote coats are pressed cold.').toString('base64');
      const r = await ask({ question: PUBLIC_Q, file: { name: 'care.txt', type: 'text/plain', data } });
      expect(r.file).toEqual({ name: 'care.txt', read: 'refused', reason: 'This chat does not take files, so your file was not read.' });
      expect(titles(r)).not.toContain('Your file: care.txt');
      const up = await app.inject({
        method: 'POST', url: '/v1/chats/home/files', headers: { 'x-assistant-visitor': `visitor-${randomUUID()}` },
        payload: { name: 'care.txt', size: 100, path: '/' },
      });
      expect(up.statusCode, up.body).toBe(403);
    } finally {
      expect((await saveOptions({}, base)).statusCode).toBe(200);
    }
    expect(((await app.inject({ method: 'GET', url: '/v1/assistant/config?path=/' })).json() as AssistantConfig).visitorFiles).toBe(true);
  });
});

describe('the rules, as visitors read them', () => {
  it('start as the client\'s steps, are saved by the admin, and refused past 4,000 characters', async () => {
    const r = (await state()).rules;
    expect(r?.text).toBe(r?.defaultText);
    expect(r?.text.split('\n')[0]).toBe('Opens the chat. Chooses voice or text, and can switch at any time. A human assistant is one tap away.');
    const saved = await as('boss', 'PUT', `${BASE}/rules`, { text: 'Ask about costumes.\nBe kind to the team.' });
    expect(saved.statusCode, saved.body).toBe(200);
    expect((saved.json() as AssistantRulesAdmin).text).toBe('Ask about costumes.\nBe kind to the team.');
    expect((await as('boss', 'PUT', `${BASE}/rules`, { text: 'x'.repeat(4001) })).statusCode).toBe(400);
    expect((await as('member', 'PUT', `${BASE}/rules`, { text: 'Mine now.' })).statusCode).toBe(403);
  });

  it('the corner reads them with the facts of its own settings, for the person asking', async () => {
    const visitor = (await app.inject({ method: 'GET', url: '/v1/assistant/rules?path=/' }));
    expect(visitor.statusCode, visitor.body).toBe(200);
    const v = visitor.json() as AssistantRulesPage;
    expect(v.steps).toEqual(['Ask about costumes.', 'Be kind to the team.']);
    const fact = (p: AssistantRulesPage, key: string) => p.facts.find((f) => f.key === key)?.text ?? '';
    expect(fact(v, 'files')).toContain('up to 5 MB (signed in, up to 50 MB)');
    expect(fact(v, 'keep')).toMatch(/^Chats are kept for 30 days/);
    expect(fact(v, 'who')).toContain('until you sign in');
    const m = (await app.inject({ method: 'GET', url: '/v1/assistant/rules?path=/', headers: { authorization: `Bearer ${app.jwt.sign({ sub: who.member.id })}` } })).json() as AssistantRulesPage;
    expect(fact(m, 'who')).toContain('You are signed in');
    const preview = await as('boss', 'GET', `${BASE}/rules/preview?customerIs=staff`);
    expect(preview.statusCode, preview.body).toBe(200);
    expect(fact(preview.json() as AssistantRulesPage, 'who')).toContain('signed in as staff');
  });
});

describe('another website: every question is a visitor\'s', () => {
  let shop: AssistantWebsite;
  let key = '';
  beforeAll(async () => {
    const r = await as('boss', 'POST', `${BASE}/websites`, { name: 'Sample shop', address: `${SHOP}/`, origins: [SHOP] });
    expect(r.statusCode, r.body).toBe(201);
    const made = r.json() as AssistantWebsiteKeyed;
    shop = made.website;
    key = made.key;
    const shopProject = (await state(shop.id)).projects[0]?.id ?? '';
    for (const [title, text, visibility] of [['Shop returns', 'Brindlecote parcels are returned within a week.', 'everyone'],
      ['Shop margins', 'The quorvane margin for production houses is thirty percent.', 'staff']] as const) {
      const n = await as('boss', 'POST', `${BASE}/items`, { projectId: shopProject, title, text, places: ['all'], visibility });
      expect(n.statusCode, n.body).toBe(201);
    }
    expect((await as('boss', 'POST', `${BASE}/websites/${shop.id}/publish`)).statusCode).toBe(201);
  });

  it('from a browser on the website, or from its server with its key and a session, a staff-only item is never used', async () => {
    const browser = await app.inject({ method: 'POST', url: `/v1/sites/${shop.publicId}/messages`, headers: { origin: SHOP }, payload: { question: STAFF_Q } });
    expect(browser.statusCode, browser.body).toBe(200);
    expect(titles(browser.json() as Reply)).not.toContain('Shop margins');
    const server = await app.inject({ method: 'POST', url: `/v1/sites/${shop.publicId}/messages`, headers: { authorization: `Bearer ${key}` },
      payload: { question: STAFF_Q, session: 'staff-session-1', customerIs: 'staff' } });
    expect(server.statusCode, server.body).toBe(200);
    expect(titles(server.json() as Reply)).not.toContain('Shop margins');
    // The control: the public item on the same website is answered.
    const ok = await app.inject({ method: 'POST', url: `/v1/sites/${shop.publicId}/messages`, headers: { origin: SHOP }, payload: { question: 'When are brindlecote parcels returned?' } });
    expect(titles(ok.json() as Reply)).toContain('Shop returns');
  });

  it('its Try it asks as a visitor even when the admin asks as staff, so the staff-only item is not used there either', async () => {
    const r = await as('boss', 'POST', `${BASE}/try?website=${shop.id}`, { question: STAFF_Q, customerIs: 'staff' });
    expect(r.statusCode, r.body).toBe(200);
    const t = r.json() as AssistantTryReply & Reply;
    expect(t.trace).toMatchObject({ customerIs: 'visitor', hidden: 1 });
    expect(titles(t)).not.toContain('Shop margins');
  });

  it('its rules page says so, and is served to the website\'s own origin', async () => {
    const r = await app.inject({ method: 'GET', url: `/v1/sites/${shop.publicId}/rules?path=/`, headers: { origin: SHOP } });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.headers['access-control-allow-origin']).toBe(SHOP);
    const page = r.json() as AssistantRulesPage;
    expect(page.facts.find((f) => f.key === 'who')?.text).toContain('answered as a visitor');
    expect((await app.inject({ method: 'GET', url: `/v1/sites/${shop.publicId}/rules`, headers: { origin: 'https://elsewhere.example.org' } })).statusCode).toBe(403);
  });
});
