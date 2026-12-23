/**
 * SHARE, THE DEMO PAGE AND PASTED LINKS — THROUGH THE ROUTES (0248; routes/assistant-share.ts, assistant/pasted-turn.ts).
 *
 *   /v1/admin/cms/assistant/share, …/tutorials   the admin's tab: read, saved, refused in words, tutorials by their id
 *   /v1/assistant/config, /v1/sites/:id/settings  the corner reads the share settings and where "Book a demo" goes
 *   /v1/assistant/demo, /v1/sites/:id/demo        the demo page, and a request that lands in the CMS's Leads
 *   /v1/assistant/chat                            a pasted link read by the server (the local stand-in, never the
 *                                                 internet), cited "Page: <title>", kept with its chat, or refused
 *                                                 with the reason
 *
 * Every website, address, person and page here is invented for the test. The fake provider writes any answer.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type {
  AssistantAdminState, AssistantConfig, AssistantDemoPage, AssistantLinkRead, AssistantReply, AssistantShareAdmin, AssistantShareInput,
  AssistantSiteSettings, AssistantWebsite, AssistantWebsiteKeyed,
} from '../src/assistant/contract.js';
import { readMoodboardConfig } from '../src/moodboards/config.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME_ORG = 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b7b7';
const STUDIO_ORG = 'b8b8b8b8-b8b8-4b8b-8b8b-b8b8b8b8b8b8';
const BASE = '/v1/admin/cms/assistant';
const SHOP = 'https://shop.example.com';
const ELSEWHERE = 'https://elsewhere.example.org';
const VISITOR = 'visitor-cccccccccccccccc';

let app: FastifyInstance;
let owner: postgres.Sql;
let boss = '';
let member = '';
let fake: http.Server;

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const as = (method: Method, url: string, payload?: Record<string, unknown>, who: 'boss' | 'member' = 'boss') => app.inject({
  method, url,
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: who === 'boss' ? boss : member })}`, 'x-org-id': who === 'boss' ? HOME_ORG : STUDIO_ORG },
  ...(payload === undefined ? {} : { payload }),
});
const tab = async (website?: string): Promise<AssistantShareAdmin> => {
  const r = await as('GET', `${BASE}/share${website === undefined ? '' : `?website=${website}`}`);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as AssistantShareAdmin;
};
const saveShare = async (change: Partial<AssistantShareInput>, website?: string) => {
  const t = await tab(website);
  const input: AssistantShareInput = { ...t.share, demo: t.demo, ...change };
  return as('PUT', `${BASE}/share${website === undefined ? '' : `?website=${website}`}`, input as unknown as Record<string, unknown>);
};
type Reply = AssistantReply & { link?: AssistantLinkRead; chat?: { id: string } };
const ask = async (body: Record<string, unknown>, visitor?: string): Promise<{ status: number; body: Reply }> => {
  const r = await app.inject({ method: 'POST', url: '/v1/assistant/chat', payload: body, headers: visitor === undefined ? {} : { 'x-assistant-visitor': visitor } });
  return { status: r.statusCode, body: r.json() as Reply };
};
const visit = (method: 'GET' | 'POST', url: string, origin: string | null, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: origin === null ? {} : { origin }, ...(payload === undefined ? {} : { payload }),
});

const CARE = `<!doctype html><html><head><title>Fabric care</title></head><body><nav>Home · Shop</nav><main>
<h1>Fabric care</h1><p>Qorvelline wool is stored folded with cedar blocks, never on a hanger, so the shoulders keep their line.</p>
<p>Qorvelline silk is washed cold by hand and dried flat, out of the sun.</p></main></body></html>`;

beforeAll(async () => {
  fake = http.createServer((req, res) => {
    const host = String(req.headers['x-original-host'] ?? '');
    const path = req.url ?? '/';
    if (host === 'pages.example' && path === '/care') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(CARE);
    } else if (host === 'pages.example' && path === '/members') {
      res.writeHead(401, { 'content-type': 'text/html' });
      res.end('<p>Sign in</p>');
    } else if (host === 'pages.example' && path === '/brochure.pdf') {
      res.writeHead(200, { 'content-type': 'application/pdf' });
      res.end('%PDF-1.7');
    } else {
      res.writeHead(404, { 'content-type': 'text/html' });
      res.end('<p>Not here</p>');
    }
  });
  await new Promise<void>((resolve) => fake.listen(0, '127.0.0.1', resolve));
  const fakeOrigin = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;

  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME_ORG}, ${HOME_ORG}, 'Platform Home'), (${STUDIO_ORG}, ${STUDIO_ORG}, 'Example Studio')`;
  boss = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
    values ('boss@share.test', 'Person boss', true, now(), 'designer') returning id`)[0]?.id ?? '';
  member = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
    values ('member@share.test', 'Vesna Kovac', false, now(), 'designer') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${HOME_ORG}, ${boss}::uuid, 'designer'), (${STUDIO_ORG}, ${member}::uuid, 'designer')`;
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 },
    publicUrl: 'https://studio.example', moodboards: { ...readMoodboardConfig({}), fetchTestOrigin: new URL(fakeOrigin) },
  });
  await app.ready();
  // A question is answered only once the library has something in it (an unstocked assistant refuses, as before 0248).
  const state = (await as('GET', BASE)).json() as AssistantAdminState;
  const project = state.projects[0];
  if (project === undefined) throw new Error('0232 seeds a project');
  const note = await as('POST', `${BASE}/items`, { projectId: project.id, title: 'Opening hours', text: 'The studio opens at nine and closes at six.', places: ['all'] });
  expect(note.statusCode, note.body).toBe(201);
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
  await new Promise<void>((resolve) => { fake?.close(() => resolve()); });
});

describe('the share settings, as the admin sets them', () => {
  it('start with every button, the plain layout, no team address and no slots, for Costume AI at /demo', async () => {
    const t = await tab();
    expect(t.share).toEqual({ teamEmail: '', teamWhatsapp: '', buttons: ['team', 'whatsapp', 'email', 'copy'], layout: '{title}\n\n{text}\n\n{link}' });
    expect(t.demo).toEqual({ heading: 'Book a demo', intro: 'See it with our team, or watch the short tutorials below first.', slots: [] });
    expect(t).toMatchObject({ tutorials: [], site: { name: 'Costume AI', home: true }, demoHref: '/demo' });
    expect(t.site).not.toHaveProperty('publicId');
  });

  it('saves a number typed with spaces as + and digits, the buttons chosen and the slots, and the corner reads them', async () => {
    const r = await saveShare({
      teamEmail: 'Team@Example.test', teamWhatsapp: '+91 98765-43210', buttons: ['email', 'whatsapp', 'copy'],
      layout: 'Asked: {title}\n{text}\nSee {link}', demo: { heading: 'See it with us', intro: 'Twenty minutes, on a call.', slots: ['Monday morning', 'Tuesday 4 pm'] },
    });
    expect(r.statusCode, r.body).toBe(200);
    const t = r.json() as AssistantShareAdmin;
    expect(t.share).toEqual({ teamEmail: 'team@example.test', teamWhatsapp: '+919876543210', buttons: ['email', 'whatsapp', 'copy'], layout: 'Asked: {title}\n{text}\nSee {link}' });
    expect(t.demo.slots).toEqual(['Monday morning', 'Tuesday 4 pm']);
    const config = (await app.inject({ method: 'GET', url: '/v1/assistant/config?path=/' })).json() as AssistantConfig;
    expect(config.share).toEqual({ teamEmail: 'team@example.test', teamWhatsapp: '+919876543210', buttons: ['email', 'whatsapp', 'copy'],
      layout: 'Asked: {title}\n{text}\nSee {link}', demoHref: '/demo' });
  });

  it('refuses a number without its country code, a layout without the answer, and an unknown button, in words', async () => {
    for (const [change, words] of [
      [{ teamWhatsapp: '98765 43210' }, /country code/i],
      [{ layout: '{title} {link}' }, /\{text\}/],
      [{ buttons: ['fax'] }, /button/i],
      [{ teamEmail: 'nobody' }, /email/i],
    ] as const) {
      const r = await saveShare(change as Partial<AssistantShareInput>);
      expect(r.statusCode, r.body).toBe(400);
      expect((r.json() as { error: string }).error).toMatch(words);
    }
    expect((await tab()).share.teamWhatsapp, 'a refused save changed nothing').toBe('+919876543210');
  });

  it('is the platform admin\'s alone', async () => {
    expect((await as('GET', `${BASE}/share`, undefined, 'member')).statusCode).toBe(403);
    expect((await as('POST', `${BASE}/tutorials`, { title: 'x', duration: '', menu: '', url: 'https://youtu.be/abc', description: '' }, 'member')).statusCode).toBe(403);
  });
});

describe('the tutorials, by their id', () => {
  const add = async (title: string, url: string) => {
    const r = await as('POST', `${BASE}/tutorials`, { title, duration: '3:20', menu: '', url, description: 'One line about it.' });
    expect(r.statusCode, r.body).toBe(201);
    const t = r.json() as AssistantShareAdmin;
    const row = t.tutorials.find((x) => x.title === title);
    expect(row, `${title} is not in the list`).toBeDefined();
    return row?.id ?? '';
  };

  it('are added, changed, moved and removed, each by its id, and the order is what was asked', async () => {
    const first = await add('Starting a project', 'https://www.youtube.com/watch?v=abcdefghijk');
    const second = await add('Reading a breakdown', 'https://vimeo.com/123456');
    expect((await tab()).tutorials.map((t) => t.id)).toEqual([first, second]);

    const edited = await as('PUT', `${BASE}/tutorials/${second}`, { title: 'Reading the breakdown', duration: '1:02:03', menu: 'Content Studio › Scene Studio', url: 'https://vimeo.com/123456', description: 'Scenes, cast and costumes.' });
    expect(edited.statusCode, edited.body).toBe(200);
    expect((edited.json() as AssistantShareAdmin).tutorials.find((t) => t.id === second)).toMatchObject({ title: 'Reading the breakdown', duration: '1:02:03', menu: 'Content Studio › Scene Studio' });

    const moved = await as('POST', `${BASE}/tutorials/${second}/move`, { direction: 'up' });
    expect(moved.statusCode, moved.body).toBe(200);
    expect((moved.json() as AssistantShareAdmin).tutorials.map((t) => t.id)).toEqual([second, first]);
    // Moving the top one up again changes nothing.
    expect(((await as('POST', `${BASE}/tutorials/${second}/move`, { direction: 'up' })).json() as AssistantShareAdmin).tutorials.map((t) => t.id)).toEqual([second, first]);

    const removed = await as('DELETE', `${BASE}/tutorials/${first}`);
    expect(removed.statusCode, removed.body).toBe(200);
    expect((removed.json() as AssistantShareAdmin).tutorials.map((t) => t.id)).toEqual([second]);
  });

  it('refuses an address that is not YouTube or Vimeo, a bad duration, and a tutorial that does not exist, in words', async () => {
    const bad = await as('POST', `${BASE}/tutorials`, { title: 'Elsewhere', duration: '', menu: '', url: 'https://example.com/video.mp4', description: '' });
    expect(bad.statusCode, bad.body).toBe(400);
    expect((bad.json() as { error: string }).error).toMatch(/YouTube|Vimeo/);
    const time = await as('POST', `${BASE}/tutorials`, { title: 'Timed', duration: 'three minutes', menu: '', url: 'https://youtu.be/abcdefghijk', description: '' });
    expect(time.statusCode, time.body).toBe(400);
    const menu = await as('POST', `${BASE}/tutorials`, { title: 'Menued', duration: '', menu: 'm'.repeat(161), url: 'https://youtu.be/abcdefghijk', description: '' });
    expect(menu.statusCode, menu.body).toBe(400);
    expect((menu.json() as { error: string }).error).toBe('A menu name is 160 characters at most.');
    expect((await as('DELETE', `${BASE}/tutorials/00000000-0000-4000-8000-000000000000`)).statusCode).toBe(404);
    expect((await as('POST', `${BASE}/tutorials/not-an-id/move`, { direction: 'up' })).statusCode).toBe(404);
  });
});

describe('Costume AI\'s demo page', () => {
  it('shows its heading, slots and tutorials to anyone', async () => {
    const r = await visit('GET', '/v1/assistant/demo', null);
    expect(r.statusCode, r.body).toBe(200);
    const p = r.json() as AssistantDemoPage;
    expect(p).toMatchObject({ heading: 'See it with us', intro: 'Twenty minutes, on a call.', slots: ['Monday morning', 'Tuesday 4 pm'], site: { name: 'Costume AI', home: true }, back: '/' });
    expect(p.tutorials.map((t) => t.title)).toEqual(['Reading the breakdown']);
    expect(p.menus).toContain('Content Studio › Scene Studio');
  });

  it('refuses a time it did not offer, and no way to reach the person, in words', async () => {
    const off = await visit('POST', '/v1/assistant/demo', null, { name: 'Vesna Petrovic', contact: 'vesna@example.test', slot: 'Sunday at midnight', interest: '', note: '' });
    expect(off.statusCode, off.body).toBe(400);
    expect((off.json() as { error: string }).error).toBe('Pick one of the times offered.');
    const none = await visit('POST', '/v1/assistant/demo', null, { name: 'Vesna Petrovic', contact: '', slot: 'Monday morning', interest: '', note: '' });
    expect(none.statusCode, none.body).toBe(400);
  });

  it('lands a request in the CMS\'s Leads as a demo request from the demo page, saying where it came from', async () => {
    const r = await visit('POST', '/v1/assistant/demo', null, { name: 'Dragutin Milosavljevic', contact: 'dragutin@example.test', slot: 'Tuesday 4 pm', interest: 'Design Studio › Moodboards', note: 'Our team of six.' });
    expect(r.statusCode, r.body).toBe(201);
    const leads = await as('GET', '/v1/admin/cms/leads');
    expect(leads.statusCode, leads.body).toBe(200);
    const mine = (leads.json() as { leads: { name: string; email: string; type: string; src: string; origin: string }[] }).leads
      .filter((l) => l.email === 'dragutin@example.test');
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ name: 'Dragutin Milosavljevic', type: 'Demo request', src: 'Demo page' });
    expect(mine[0]?.origin).toBe('Demo page of Costume AI · Tuesday 4 pm · wants to see Design Studio › Moodboards · “Our team of six.”');
  });
});

describe('a website\'s demo page, under this app\'s /embed address', () => {
  let shop: AssistantWebsite;

  it('is closed until the website is published, then open for its origins and this app, and not for another', async () => {
    const r = await as('POST', `${BASE}/websites`, { name: 'Sample shop', address: SHOP, origins: [SHOP] });
    expect(r.statusCode, r.body).toBe(201);
    shop = (r.json() as AssistantWebsiteKeyed).website;
    const url = `/v1/sites/${shop.publicId}/demo`;
    const closed = await visit('GET', url, SHOP);
    expect(closed.statusCode, closed.body).toBe(403);
    expect((closed.json() as { error: string }).error).toBe('This website\'s demo page is not open just now.');

    expect((await as('POST', `${BASE}/websites/${shop.id}/publish`)).statusCode).toBe(201);
    const open = await visit('GET', url, 'https://studio.example');
    expect(open.statusCode, open.body).toBe(200);
    expect(open.json() as AssistantDemoPage).toMatchObject({ heading: 'Book a demo', site: { name: 'Sample shop', home: false }, back: SHOP, tutorials: [] });
    expect((await visit('GET', url, SHOP)).statusCode).toBe(200);
    expect((await visit('GET', url, ELSEWHERE)).statusCode).toBe(403);
    expect((await visit('GET', '/v1/sites/site_nope/demo', SHOP)).statusCode).toBe(404);
  });

  it('is where the website\'s corner sends "Book a demo", and its share settings are its own', async () => {
    expect((await saveShare({ teamWhatsapp: '+447700900123', buttons: ['whatsapp'] }, shop.id)).statusCode).toBe(200);
    const s = await visit('GET', `/v1/sites/${shop.publicId}/settings?path=/`, SHOP);
    expect(s.statusCode, s.body).toBe(200);
    expect((s.json() as AssistantSiteSettings & { share?: unknown }).share).toEqual({
      teamEmail: '', teamWhatsapp: '+447700900123', buttons: ['whatsapp'], layout: '{title}\n\n{text}\n\n{link}',
      demoHref: `https://studio.example/embed/${shop.publicId}/demo`,
    });
    expect((await tab(shop.id)).demoHref).toBe(`https://studio.example/embed/${shop.publicId}/demo`);
    expect((await tab()).share.teamWhatsapp, 'Costume AI\'s own is unchanged').toBe('+919876543210');
  });

  it('lands its request in Leads with the website\'s name, and refuses once the website is paused', async () => {
    const r = await visit('POST', `/v1/sites/${shop.publicId}/demo`, 'https://studio.example', { name: 'Vesna Petrovic', contact: '+44 7700 900456', slot: 'Next week', interest: '', note: '' });
    expect(r.statusCode, r.body).toBe(201);
    const leads = (await as('GET', '/v1/admin/cms/leads')).json() as { leads: { name: string; phone: string; origin: string }[] };
    const mine = leads.leads.filter((l) => l.phone === '+44 7700 900456');
    expect(mine).toHaveLength(1);
    expect(mine[0]?.origin).toBe('Demo page of Sample shop · Next week');

    const paused = await as('PUT', `${BASE}/websites/${shop.id}`, { name: shop.name, address: SHOP, origins: [SHOP], status: 'paused', dailyLimit: 1000 });
    expect(paused.statusCode, paused.body).toBe(200);
    expect((await visit('GET', `/v1/sites/${shop.publicId}/demo`, SHOP)).statusCode).toBe(403);
    expect((await visit('POST', `/v1/sites/${shop.publicId}/demo`, SHOP, { name: 'Late', contact: 'late@example.test', slot: 'Any', interest: '', note: '' })).statusCode).toBe(403);
  });
});

describe('a link pasted in the chat', () => {
  it('is read by the server and answered from, cited "Page: <title>" with its address', async () => {
    const r = await ask({ question: 'How is Qorvelline wool stored, according to https://pages.example/care ?', path: '/' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.link).toMatchObject({ url: 'https://pages.example/care', title: 'Fabric care', read: 'text', reason: null });
    const cited = r.body.sources.find((s) => s.title === 'Page: Fabric care');
    expect(cited, JSON.stringify(r.body.sources)).toMatchObject({ itemId: null, href: 'https://pages.example/care', from: 'link' });
  });

  it('says plainly why a page could not be read', async () => {
    const signIn = await ask({ question: 'What does https://pages.example/members say about wool?', path: '/' });
    expect(signIn.status).toBe(200);
    expect(signIn.body.link).toMatchObject({ url: 'https://pages.example/members', read: 'failed', reason: 'it needs a sign-in', title: null });
    expect(signIn.body.sources.some((s) => s.from === 'link')).toBe(false);
    const pdf = await ask({ question: 'Summarise https://pages.example/brochure.pdf for wool', path: '/' });
    expect(pdf.body.link).toMatchObject({ read: 'failed', reason: 'it is not a web page' });
  });

  it('alone, is answered by one line that the page was read, and kept with the chat for the next question', async () => {
    const first = await ask({ question: 'https://pages.example/care', path: '/fabrics', chatId: null }, VISITOR);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body).toMatchObject({ kind: 'greet', text: 'I have read “Fabric care”. Ask me anything about it.', sources: [] });
    const chatId = first.body.chat?.id ?? '';
    expect(chatId).not.toBe('');

    const later = await ask({ question: 'How is Qorvelline silk washed?', path: '/fabrics', chatId }, VISITOR);
    expect(later.status, JSON.stringify(later.body)).toBe(200);
    expect(later.body.link, 'no link in this question').toBeUndefined();
    expect(later.body.sources.map((s) => s.title)).toContain('Page: Fabric care');

    // Another visitor's chat does not have it.
    const other = await ask({ question: 'How is Qorvelline silk washed?', path: '/fabrics', chatId: null }, 'visitor-dddddddddddddddd');
    expect(other.body.sources.map((s) => s.title)).not.toContain('Page: Fabric care');
  });

  it('that cannot be read, alone, asks for another link or the question in words', async () => {
    const r = await ask({ question: 'https://pages.example/members', path: '/' });
    expect(r.body).toMatchObject({ kind: 'greet', text: 'Paste another link, or ask your question in words.', link: { read: 'failed', reason: 'it needs a sign-in' } });
  });
});
