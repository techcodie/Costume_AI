/**
 * SIR'S COSTUME ASSISTANT, THROUGH ITS ROUTES (0232; routes/assistant.ts; assistant/contract.ts).
 *
 * Pinned, each by what a customer or an admin would see:
 *   - on a fresh database the switch is on and the library empty, and the corner is NOT the assistant: its config
 *     says off and a question is refused, so a member keeps the helper over the guides; a searched item in a second
 *     project leaves it off (the corner answers from the first); one searched item there turns it on, and removing
 *     it turns it off again;
 *   - the chat corner answers with no session: its config, and a question;
 *   - a note an admin adds is quoted, with its source, under "You could also visit" its menu;
 *   - a note placed under Scene Studio never answers in a lane that does not read Scene Studio;
 *   - a question with no costume word and no match gets his refusal; one on topic with no match, his "not found";
 *   - a customer's file is searched for that one question as "Your file: <name>" and nothing of it is kept;
 *   - Try it shows how the answer was found; the customer's chat never does;
 *   - deleting a menu takes it off every item, lane and page;
 *   - the admin tabs refuse a signed-in member who is not an administrator, and an admin whose role lacks Content;
 *   - the app's help imported twice adds nothing the second time, and keeps where an admin moved a guide;
 *   - a PDF in the library loses its header and footer and says so on its row, and an answer from it names its page;
 *     so does a customer's PDF, and a .txt's repeated passage is kept once and counted.
 *
 * Every library text here is invented for the test.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import PDFDocument from 'pdfkit';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type {
  AssistantAdminState, AssistantConfig, AssistantItem, AssistantItemDetail, AssistantLane, AssistantMenu, AssistantPage, AssistantReply,
  AssistantTryReply,
} from '../src/assistant/contract.js';
import { guideNotes } from '../src/assistant/guides.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'a5a5a5a5-a5a5-4a5a-8a5a-a5a5a5a5a5a5';
const STUDIO = 'a6a6a6a6-a6a6-4a6a-8a6a-a6a6a6a6a6a6';
const BASE = '/v1/admin/cms/assistant';

let app: FastifyInstance;
let owner: postgres.Sql;
const who: Record<'boss' | 'analyst' | 'member', { id: string; org: string }> = {
  boss: { id: '', org: HOME }, analyst: { id: '', org: HOME }, member: { id: '', org: STUDIO },
};
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const as = (k: keyof typeof who, method: Method, url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k].id })}`, 'x-org-id': who[k].org },
  ...(payload === undefined ? {} : { payload }),
});
/** The chat corner: no token, no organisation. */
const anyoneGet = (url: string) => app.inject({ method: 'GET', url });
const anyoneAsk = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/v1/assistant/chat', payload });

const state = async (): Promise<AssistantAdminState> => {
  const r = await as('boss', 'GET', BASE);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as AssistantAdminState;
};
const itemCount = async (): Promise<number> => Number((await owner<{ n: string }[]>`select count(*)::text as n from assistant_items`)[0]?.n ?? '-1');
const audits = async (): Promise<number> => Number((await owner<{ n: string }[]>`select count(*)::text as n from admin_audit`)[0]?.n ?? '-1');

/** His seeded menus and lanes, found by the path and name he gave them. */
const menu = (s: AssistantAdminState, path: string): AssistantMenu => {
  const m = s.menus.find((x) => x.path === path);
  if (m === undefined) throw new Error(`no menu ${path}`);
  return m;
};
const lane = (s: AssistantAdminState, name: string): AssistantLane => {
  const l = s.lanes.find((x) => x.name === name);
  if (l === undefined) throw new Error(`no lane ${name}`);
  return l;
};
const FABRICS = 'Design Studio › Fabrics and prints';
const SCENE_STUDIO = 'Content Studio › Scene Studio';
const SCENE_ANALYSIS = 'Content Studio › Scene analysis';

let projectId = '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${STUDIO}, ${STUDIO}, 'Indigo Thread Studio')`;
  for (const [k, admin] of [['boss', true], ['analyst', true], ['member', false]] as const) {
    who[k].id = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
      values (${`${k}@assistant.test`}, ${`Person ${k}`}, ${admin}, now(), 'designer') returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${who[k].org}, ${who[k].id}::uuid, ${k === 'member' ? 'owner' : 'designer'})`;
  }
  await owner`update users set admin_role = 'analyst' where id = ${who.analyst.id}`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
  // 0245: these tests hold the quoted answers; a website writes with AI by default, held by assistant-outputs.test.ts.
  const quoted = await as('boss', 'PUT', `${BASE}/outputs`, {
    aiAnswers: false, longAs: 'ask', longPages: 20, capUsd: 10,
    letterhead: { company: '', tagline: '', address: '', web: '', accent: '', paper: 'A4', pageNumbers: true, sourcesTable: true, footer: '', signOff: '', confidential: '' },
  });
  expect(quoted.statusCode, quoted.body).toBe(200);
  const s = await state();
  const seeded = s.projects.find((p) => p.name === 'CostumeAI Studio');
  if (seeded === undefined) throw new Error('0232 seeds the project CostumeAI Studio');
  projectId = seeded.id;
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

/** The words of the note that stocks the library for every test after the first: in no question anything here asks. */
const STOCK = 'Quillwort zephyrine marbleflax glimmerspoke.';
const UNSTOCKED = 'The assistant has nothing in its library to answer from yet.';
const configOn = async (): Promise<boolean> => ((await anyoneGet('/v1/assistant/config?path=/scene')).json() as AssistantConfig).on;
const addStock = async (): Promise<string> => {
  const r = await as('boss', 'POST', `${BASE}/items`, { projectId, title: 'Stocking note', text: STOCK, places: ['all'] });
  expect(r.statusCode, r.body).toBe(201);
  const item = r.json() as AssistantItem;
  expect(item.status).toBe('indexed');
  return item.id;
};

describe('an empty library', () => {
  it('on a fresh database the switch is on and nothing is searched: the corner is not the assistant, and a question is refused', async () => {
    // The premise, read rather than assumed: 0232 seeds the switch on, and no item.
    expect((await state()).settings.onSite).toBe(true);
    expect(await itemCount()).toBe(0);
    expect(await configOn()).toBe(false);
    expect((await state()).corner).toEqual({ projectId, stocked: false });
    const r = await anyoneAsk({ question: 'hello' });
    expect(r.statusCode, r.body).toBe(403);
    expect((r.json() as { error: string }).error).toBe(UNSTOCKED);
  });

  it('a searched item in another project leaves the corner off: it answers from the first project, which is still empty', async () => {
    const made = await as('boss', 'POST', `${BASE}/projects`, { name: 'Second project' });
    expect(made.statusCode, made.body).toBe(201);
    const other = (made.json() as { id: string }).id;
    const added = await as('boss', 'POST', `${BASE}/items`, { projectId: other, title: 'Elsewhere note', text: STOCK, places: ['all'] });
    expect(added.statusCode, added.body).toBe(201);
    const item = added.json() as AssistantItem;
    expect(item.status).toBe('indexed');
    // Premise: something IS searched, only not where the corner looks.
    expect(await itemCount()).toBe(1);
    expect(await configOn()).toBe(false);
    // The admin is told the corner's own reading: the first project, with nothing searched.
    expect((await state()).corner).toEqual({ projectId, stocked: false });
    const r = await anyoneAsk({ question: 'hello' });
    expect(r.statusCode, r.body).toBe(403);
    expect((r.json() as { error: string }).error).toBe(UNSTOCKED);
    // Asked for by id, that project is stocked and answers; an id that is no project is still the 404 it was.
    expect((await anyoneAsk({ question: 'hello', projectId: other })).statusCode).toBe(200);
    const none = await anyoneAsk({ question: 'hello', projectId: '00000000-0000-4000-8000-000000000000' });
    expect(none.statusCode, none.body).toBe(404);
    expect((await as('boss', 'DELETE', `${BASE}/items/${item.id}`)).statusCode).toBe(200);
    expect((await as('boss', 'DELETE', `${BASE}/projects/${other}`)).statusCode).toBe(200);
    expect(await itemCount()).toBe(0);
  });

  it('one searched item turns the corner on; removing it turns it off; it stays stocked for what follows', async () => {
    const first = await addStock();
    expect(await configOn()).toBe(true);
    expect((await state()).corner).toEqual({ projectId, stocked: true });
    expect((await anyoneAsk({ question: 'hello' })).statusCode).toBe(200);
    expect((await as('boss', 'DELETE', `${BASE}/items/${first}`)).statusCode).toBe(200);
    expect(await itemCount()).toBe(0);
    expect(await configOn()).toBe(false);
    expect((await anyoneAsk({ question: 'hello' })).statusCode).toBe(403);
    await addStock();
    expect(await configOn()).toBe(true);
  });
});

describe('the chat corner, for anyone', () => {
  it('reads its config with no session: the page opening for the path, his lines with {bot} filled', async () => {
    const r = await anyoneGet('/v1/assistant/config?path=/scene/abc');
    expect(r.statusCode, r.body).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    const c = r.json() as AssistantConfig;
    expect(c.on).toBe(true);
    expect(c.bot).toBe('Costume assistant');
    expect(c.contactHref).toBe('/consult');
    expect(c.lanes.map((l) => l.name)).toEqual(['Ask anything', 'Costume ideas', 'Scene analysis', 'Movie analysis']);
    expect(c.opening.name).toBe('Scene Studio');
    expect(c.opening.text).toBe('You are in Scene Studio. Which scene are you working on?');
    expect(c.messages.greet).toBe('Hi! I am Costume assistant. What are you working on today?');
    // A path no page opens on falls back to his Home page opening.
    const home = (await anyoneGet('/v1/assistant/config?path=/nowhere')).json() as AssistantConfig;
    expect(home.opening.name).toBe('Home page');
    expect(home.opening.text).toContain('Costume assistant');
  });

  it('answers a question with no session, and never with a trace', async () => {
    const r = await anyoneAsk({ question: 'hello' });
    expect(r.statusCode, r.body).toBe(200);
    const a = r.json() as AssistantReply & { trace?: unknown };
    expect(a.kind).toBe('greet');
    expect(a.text).toBe('Hi! I am Costume assistant. What are you working on today?');
    expect(a.trace).toBeUndefined();
  });

  it('refuses an empty question and one over 1,000 characters', async () => {
    expect((await anyoneAsk({ question: '   ' })).statusCode).toBe(400);
    expect((await anyoneAsk({ question: 'a'.repeat(1001) })).statusCode).toBe(400);
    expect((await anyoneAsk({ question: 'silk '.repeat(199).trim() })).statusCode).toBe(200);
  });

  it('an unknown lane or project is a 404, never an answer from another', async () => {
    expect((await anyoneAsk({ question: 'silk', laneId: '00000000-0000-4000-8000-000000000000' })).statusCode).toBe(404);
    expect((await anyoneAsk({ question: 'silk', projectId: '00000000-0000-4000-8000-000000000000' })).statusCode).toBe(404);
    expect((await anyoneAsk({ question: 'silk', projectId: 'not-an-id' })).statusCode).toBe(404);
  });
});

describe('the admin tabs refuse anyone who may not use them', () => {
  it('a signed-in member who is not an administrator is refused every tab, and nothing is written', async () => {
    const before = await itemCount();
    for (const [method, url, payload] of [
      ['GET', BASE, undefined],
      ['POST', `${BASE}/items`, { projectId, title: 'x', text: 'Silk frays.', places: ['all'] }],
      ['POST', `${BASE}/try`, { question: 'silk' }],
      ['POST', `${BASE}/import-guides`, {}],
      ['PUT', `${BASE}/settings`, {}],
    ] as const) {
      const r = await as('member', method, url, payload);
      expect(r.statusCode, `${method} ${url}`).toBe(403);
    }
    expect(await itemCount()).toBe(before);
  });

  it('an administrator whose role lacks Content is refused the writes', async () => {
    const r = await as('analyst', 'POST', `${BASE}/items`, { projectId, title: 'x', text: 'Silk frays.', places: ['all'] });
    expect(r.statusCode).toBe(403);
  });
});

describe('a note, quoted with its source', () => {
  let silkId = '';

  it('is added under a menu, cut into passages and listed', async () => {
    const s = await state();
    const r = await as('boss', 'POST', `${BASE}/items`, {
      projectId, title: 'Silk care', places: [menu(s, FABRICS).id],
      text: 'Silk should be washed in cold water. Hang silk to dry in the shade. Never wring it.',
    });
    expect(r.statusCode, r.body).toBe(201);
    const item = r.json() as AssistantItem;
    expect(item).toMatchObject({ projectId, title: 'Silk care', kind: 'note', status: 'indexed', passages: 2, source: null, places: [menu(s, FABRICS).id] });
    // A note is not a file that was read: it says nothing about what was left out, not even zero.
    expect('cleaned' in item).toBe(false);
    silkId = item.id;
    const detail = (await as('boss', 'GET', `${BASE}/items/${silkId}`)).json() as AssistantItemDetail;
    expect(detail.text).toBe('Silk should be washed in cold water. Hang silk to dry in the shade. Never wring it.');
  });

  it('answers a customer with the passage and its source, and offers its menu', async () => {
    const s = await state();
    const r = await anyoneAsk({ question: 'How should I wash silk?', laneId: lane(s, 'Ask anything').id, path: '/' });
    expect(r.statusCode, r.body).toBe(200);
    const a = r.json() as AssistantReply;
    expect(a.kind).toBe('answer');
    expect(a.text).toBe('');
    expect(a.passages).toEqual([{ text: 'Silk should be washed in cold water. Hang silk to dry in the shade.', source: 1 }]);
    expect(a.sources).toEqual([{ n: 1, title: 'Silk care', itemId: silkId }]);
    expect(a.visit).toEqual([{ path: FABRICS, href: '/components/fabrics' }]);
    expect(a.file).toBeNull();
  });

  it('Try it gives the same answer with how it was found, places by name, whatever projectId the proxy adds to the query', async () => {
    const s = await state();
    const r = await as('boss', 'POST', `${BASE}/try?projectId=${STUDIO}`, { question: 'How should I wash silk?', laneId: lane(s, 'Ask anything').id });
    expect(r.statusCode, r.body).toBe(200);
    const t = r.json() as AssistantTryReply;
    expect(t.sources).toEqual([{ n: 1, title: 'Silk care', itemId: silkId }]);
    expect(t.trace.lane).toBe('Ask anything');
    expect(t.trace.words).toEqual(['wash', 'silk']);
    expect(t.trace.used).toEqual([{ source: 1, title: 'Silk care', places: [FABRICS], hit: ['wash', 'silk'], score: 2 }]);
    expect(t.trace.menus).toEqual([FABRICS]);
  });

  it('a project with items is not removed (409)', async () => {
    const r = await as('boss', 'DELETE', `${BASE}/projects/${projectId}`);
    expect(r.statusCode).toBe(409);
  });
});

describe('lanes', () => {
  it('a note under Scene Studio never answers in a lane that does not read Scene Studio', async () => {
    const s = await state();
    const added = await as('boss', 'POST', `${BASE}/items`, {
      projectId, title: 'Scene cards', places: [menu(s, SCENE_STUDIO).id],
      text: 'Each scene card lists the characters who speak in it. Click a card to read the whole scene.',
    });
    expect(added.statusCode, added.body).toBe(201);
    const q = 'Which characters speak in a scene card?';
    for (const name of ['Costume ideas', 'Movie analysis']) {
      const a = (await anyoneAsk({ question: q, laneId: lane(s, name).id })).json() as AssistantReply;
      expect(a.kind, name).not.toBe('answer');
      expect(a.sources, name).toEqual([]);
    }
    for (const name of ['Scene analysis', 'Ask anything']) {
      const a = (await anyoneAsk({ question: q, laneId: lane(s, name).id })).json() as AssistantReply;
      expect(a.kind, name).toBe('answer');
      expect(a.sources.map((x) => x.title), name).toEqual(['Scene cards']);
    }
  });

  it('the last lane is not removed (409)', async () => {
    const s = await state();
    const keep = lane(s, 'Ask anything').id;
    expect(s.lanes).toHaveLength(4);
    for (const l of s.lanes) if (l.id !== keep) expect((await as('boss', 'DELETE', `${BASE}/lanes/${l.id}`)).statusCode).toBe(200);
    const left = await as('boss', 'DELETE', `${BASE}/lanes/${keep}`);
    expect(left.statusCode).toBe(409);
    expect((left.json() as { error: string }).error).toBe('Keep at least one lane.');
    // Put his lanes back for what follows: each by name, with its menus by path.
    const again = await state();
    for (const [name, paths] of [
      ['Costume ideas', ['Design Studio › Size chart', 'Design Studio › Product glossary', FABRICS, 'Design Studio › Moodboards']],
      ['Scene analysis', [SCENE_STUDIO, SCENE_ANALYSIS]],
      ['Movie analysis', ['Content Studio › Video analysis']],
    ] as const) {
      const r = await as('boss', 'POST', `${BASE}/lanes`, { name, everything: false, menuIds: paths.map((p) => menu(again, p).id) });
      expect(r.statusCode, r.body).toBe(201);
    }
  });
});

describe('off topic and not found', () => {
  it('a question with no costume word and no match gets his refusal', async () => {
    const a = (await anyoneAsk({ question: 'What is the weather in Paris tomorrow?' })).json() as AssistantReply;
    expect(a.kind).toBe('offtopic');
    expect(a.text).toBe('I can only help with costumes, scenes and our products.');
    expect(a.passages).toEqual([]);
  });

  it('a question on topic that matches nothing gets his "not found"', async () => {
    const a = (await anyoneAsk({ question: 'Which fabric suits a wedding costume?' })).json() as AssistantReply;
    expect(a.kind).toBe('notfound');
    expect(a.text).toBe('I could not find this in our material. Try other words, or ask our team.');
  });
});

describe('a customer’s file', () => {
  it('is searched for that one question as "Your file: <name>", with no item, and nothing is kept', async () => {
    const before = await itemCount();
    const data = Buffer.from('Press linen while it is still damp. Use a hot iron on the reverse.').toString('base64');
    const r = await anyoneAsk({ question: 'How do I press linen?', file: { name: 'care.txt', type: 'text/plain', data } });
    expect(r.statusCode, r.body).toBe(200);
    const a = r.json() as AssistantReply;
    expect(a.kind).toBe('answer');
    expect(a.sources).toEqual([{ n: 1, title: 'Your file: care.txt', itemId: null }]);
    expect(a.file).toEqual({ name: 'care.txt', read: 'text', reason: null });
    expect(await itemCount()).toBe(before);
  });

  it('a picture is refused with his line, and the question is still answered', async () => {
    const r = await anyoneAsk({ question: 'How should I wash silk?', file: { name: 'sketch.png', type: 'image/png', data: 'iVBORw0K' } });
    expect(r.statusCode, r.body).toBe(200);
    const a = r.json() as AssistantReply;
    expect(a.file).toEqual({ name: 'sketch.png', read: 'refused', reason: 'Only PDF or Word files can be attached.' });
    expect(a.kind).toBe('answer');
  });

  it('an old .doc is read as unreadable, saying to save it as .docx or PDF', async () => {
    const r = await anyoneAsk({ question: 'silk', file: { name: 'old.doc', type: 'application/msword', data: '0M8R4KGxGuE=' } });
    const a = r.json() as AssistantReply;
    expect(a.file?.read).toBe('unreadable');
    expect(a.file?.reason).toMatch(/\.docx or PDF/);
  });

  it('data that is not base64 is refused with a sentence', async () => {
    const r = await anyoneAsk({ question: 'silk', file: { name: 'care.txt', type: 'text/plain', data: 'this is not base64' } });
    expect(r.statusCode).toBe(400);
    expect((r.json() as { error: string }).error).toMatch(/could not be read/);
  });
});

describe('deleting a menu', () => {
  it('takes it off every item, lane and page that named it', async () => {
    const s = await state();
    const fabrics = menu(s, FABRICS).id;
    const made = await as('boss', 'POST', `${BASE}/menus`, { path: 'Support › Care guide', keywords: 'care wash iron', href: '/consult' });
    expect(made.statusCode, made.body).toBe(201);
    const care = (made.json() as AssistantMenu).id;
    const laneR = await as('boss', 'POST', `${BASE}/lanes`, { name: 'Care', everything: false, menuIds: [care, fabrics] });
    const pageR = await as('boss', 'POST', `${BASE}/pages`, { name: 'Care', match: '/care', menuId: care, opening: 'Ask me about care.', quick: [] });
    const itemR = await as('boss', 'POST', `${BASE}/items`, { projectId, title: 'Ironing', text: 'Iron wool through a damp cloth.', places: [care, fabrics] });
    for (const r of [laneR, pageR, itemR]) expect(r.statusCode, r.body).toBe(201);
    const laneId = (laneR.json() as AssistantLane).id, pageId = (pageR.json() as AssistantPage).id, itemId = (itemR.json() as AssistantItem).id;

    const del = await as('boss', 'DELETE', `${BASE}/menus/${care}`);
    expect(del.statusCode, del.body).toBe(200);
    expect(del.json()).toEqual({ removed: true });

    const after = await state();
    expect(after.menus.some((m) => m.id === care)).toBe(false);
    expect(after.lanes.find((l) => l.id === laneId)?.menuIds).toEqual([fabrics]);
    expect(after.pages.find((p) => p.id === pageId)?.menuId).toBeNull();
    expect(after.items.find((i) => i.id === itemId)?.places).toEqual([fabrics]);
  });
});

describe('the assistant switched off the site', () => {
  it('the corner says so in its config and the chat refuses; Try it still answers', async () => {
    const s = await state();
    const save = (onSite: boolean) => as('boss', 'PUT', `${BASE}/settings`, { settings: { ...s.settings, onSite }, messages: s.messages });
    expect((await save(false)).statusCode).toBe(200);
    expect(((await anyoneGet('/v1/assistant/config')).json() as AssistantConfig).on).toBe(false);
    expect((await anyoneAsk({ question: 'silk' })).statusCode).toBe(403);
    expect((await as('boss', 'POST', `${BASE}/try`, { question: 'How should I wash silk?' })).statusCode).toBe(200);
    expect((await save(true)).statusCode).toBe(200);
    expect((await anyoneAsk({ question: 'hello' })).statusCode).toBe(200);
  });
});

describe('the app’s own help', () => {
  const expected = guideNotes();

  it('imports one note per page with a guide, under the menus that link to its page, else All places', async () => {
    const before = await itemCount();
    const r = await as('boss', 'POST', `${BASE}/import-guides`, {});
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ added: expected.length, updated: 0 });
    expect(await itemCount()).toBe(before + expected.length);
    const s = await state();
    const scene = s.items.find((i) => i.source === 'guide:scene');
    if (scene === undefined) throw new Error('the Scene Studio guide was not imported');
    expect([...scene.places].sort()).toEqual([menu(s, SCENE_STUDIO).id, menu(s, SCENE_ANALYSIS).id].sort());
    expect(scene).toMatchObject({ kind: 'note', status: 'indexed', title: 'Scene Studio' });
    const unlinked = expected.find((n) => !s.menus.some((m) => m.href === n.href));
    if (unlinked === undefined) throw new Error('every guide page has a menu: the All places case is not exercised');
    expect(s.items.find((i) => i.source === unlinked.source)?.places).toEqual(['all']);
  });

  it('a second import adds nothing, changes nothing, audits nothing, and keeps where an admin moved a guide', async () => {
    const s = await state();
    const scene = s.items.find((i) => i.source === 'guide:scene');
    if (scene === undefined) throw new Error('the Scene Studio guide was not imported');
    const moved = await as('boss', 'PATCH', `${BASE}/items/${scene.id}`, { places: ['all'] });
    expect(moved.statusCode, moved.body).toBe(200);
    const items = await itemCount();
    const logged = await audits();
    const r = await as('boss', 'POST', `${BASE}/import-guides`, {});
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ added: 0, updated: 0 });
    expect(await itemCount()).toBe(items);
    expect(await audits()).toBe(logged);
    expect((await state()).items.find((i) => i.id === scene.id)?.places).toEqual(['all']);
  });
});

/** A PDF of `pages`, each line drawn on a line of its own, top to bottom, as pdfkit writes one. */
async function pdf(pages: readonly (readonly string[])[]): Promise<string> {
  const doc = new PDFDocument({ autoFirstPage: false });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve) => doc.on('end', () => resolve()));
  for (const lines of pages) {
    doc.addPage({ margins: { top: 20, bottom: 20, left: 72, right: 72 } });
    lines.forEach((line, j) => { doc.fontSize(11).text(line, 72, 40 + j * 24, { lineBreak: false }); });
  }
  doc.end();
  await done;
  return Buffer.concat(chunks).toString('base64');
}
/** A page of its own sentences, between a header and "Page N of n". Invented for the test. */
const sheet = (header: string, words: readonly string[]): string[][] => words.map((w, i) => [
  header, `${w} is pressed on the reverse.`, `Store ${w.toLowerCase()} folded in tissue.`, `${w} costumes are aired after each show.`,
  `Page ${i + 1} of ${words.length}`,
]);

describe('a file’s page furniture is left out, and an answer from a PDF names its page', () => {
  const RULES = ['Silk', 'Linen', 'Wool', 'Cotton', 'Velvet', 'Organza', 'Chiffon', 'Denim', 'Tweed', 'Satin'];
  let rulesId = '';

  it('a 10-page PDF in the library loses its header and footer from every page, and its row says how many lines went', async () => {
    const r = await as('boss', 'POST', `${BASE}/items/file`, {
      projectId, places: ['all'], file: { name: 'house-rules.pdf', type: 'application/pdf', data: await pdf(sheet('Atelier Ltd - Confidential', RULES)) },
    });
    expect(r.statusCode, r.body).toBe(201);
    const item = r.json() as AssistantItem;
    expect(item).toMatchObject({ title: 'house-rules.pdf', kind: 'pdf', status: 'indexed', passages: 20 });
    expect(item.cleaned).toEqual({ repeatedLines: 20, duplicatePassages: 0 });
    rulesId = item.id;
    expect((await state()).items.find((i) => i.id === rulesId)?.cleaned).toEqual({ repeatedLines: 20, duplicatePassages: 0 });
    const detail = (await as('boss', 'GET', `${BASE}/items/${rulesId}`)).json() as AssistantItemDetail;
    expect(detail.text).not.toContain('Confidential');
    expect(detail.text).not.toMatch(/Page \d+ of 10/);
    // Stored one page for each passage, the seventh page's two passages on page 7.
    const [row] = await owner<{ pages: number[] }[]>`select passage_pages as pages from assistant_items where id = ${rulesId}::uuid`;
    expect(row?.pages).toEqual(RULES.flatMap((_, i) => [i + 1, i + 1]));
  });

  it('an answer from it names the page the passage is on, to the customer and in Try it', async () => {
    const s = await state();
    const ask = { question: 'When is chiffon aired?', laneId: lane(s, 'Ask anything').id };
    const a = (await anyoneAsk(ask)).json() as AssistantReply;
    expect(a.kind).toBe('answer');
    expect(a.passages).toEqual([{ text: 'Chiffon costumes are aired after each show.', source: 1 }]);
    expect(a.sources).toEqual([{ n: 1, title: 'house-rules.pdf', itemId: rulesId, page: 7 }]);
    const t = (await as('boss', 'POST', `${BASE}/try`, ask)).json() as AssistantTryReply;
    expect(t.sources).toEqual(a.sources);
    expect(t.trace.used.map((u) => u.source)).toEqual([1]);
  });

  it('a customer’s PDF is cleaned the same way, its answer names its page, and nothing of it is kept', async () => {
    const before = await itemCount();
    const data = await pdf(sheet('Client brief - draft', ['Brocade', 'Muslin', 'Jersey', 'Taffeta']));
    const r = await anyoneAsk({ question: 'How is muslin pressed?', file: { name: 'brief.pdf', type: 'application/pdf', data } });
    expect(r.statusCode, r.body).toBe(200);
    const a = r.json() as AssistantReply;
    expect(a.kind).toBe('answer');
    expect(a.sources).toEqual([{ n: 1, title: 'Your file: brief.pdf', itemId: null, page: 2 }]);
    expect(a.passages.map((p) => p.text).join(' ')).not.toContain('Client brief');
    expect(await itemCount()).toBe(before);
  });

  it('a .txt names no page, and a passage it repeats is kept once and counted on its row', async () => {
    const data = Buffer.from('Steam velvet from the back. Never press the pile.\nSteam velvet from the back. Never press the pile.\nHang it to rest.').toString('base64');
    const r = await as('boss', 'POST', `${BASE}/items/file`, { projectId, places: ['all'], file: { name: 'velvet.txt', type: 'text/plain', data } });
    expect(r.statusCode, r.body).toBe(201);
    const item = r.json() as AssistantItem;
    expect(item).toMatchObject({ kind: 'txt', status: 'indexed', passages: 2 });
    expect(item.cleaned).toEqual({ repeatedLines: 0, duplicatePassages: 1 });
    const s = await state();
    const a = (await anyoneAsk({ question: 'Can I press the velvet pile?', laneId: lane(s, 'Ask anything').id })).json() as AssistantReply;
    const own = a.sources.find((x) => x.itemId === item.id);
    if (own === undefined) throw new Error('the velvet note was not quoted');
    expect('page' in own).toBe(false);
  });
});
