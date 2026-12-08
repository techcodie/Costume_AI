/**
 * SIR'S 7 DECEMBER SEND PROPOSAL — the proposal as a paged document (0182).
 *
 * Pinned here:
 *   - the editor saves its pages, title, template, watermark and signing
 *     checks; a field left out is unchanged; the pages are read back with the
 *     proposal, so the printed proposal is the saved document;
 *   - a save from the records tab (PUT …/records/proposal) never puts back an
 *     older document: it does not touch the editor's fields;
 *   - a page is admitted only when every tag and attribute is on the list —
 *     a script, an event handler, a style, a javascript: link, a picture by
 *     address are refused, each by the sentence naming what was found;
 *   - once its mail is queued, the document is refused with the reason, and
 *     the version kept at sending holds the document;
 *   - Send's message reaches the house in the same mail; nothing else is sent;
 *   - only a draft never sent can be deleted;
 *   - his Drafts and Sent read every proposal of the studio, and another
 *     organisation sees none of them.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { pageProblem, pagesProblem } from '../src/proposal-body.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'b8b8b8b8-b8b8-4b8b-8b8b-b8b8b8b8b8b8';
const OTHER = 'b9b9b9b9-b9b9-4b9b-8b9b-b9b9b9b9b9b9';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
let project = '';
let quiet = '';
let house = '';

const call = (who: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown, org = ORG) => app.inject({
  method, url,
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org },
  ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

interface Kept { status: string; intro: string; title: string | null; templateKey: string | null; body: string[] | null; bodySavedAt: string | null; watermark: string | null; signingChecks: string[] }
const kept = async (id = project): Promise<Kept> => (await call('designer', 'GET', `/v1/projects/${id}/records/proposal`)).json().proposal as Kept;

const PAGE_ONE = '<h1>Feature film proposal</h1><p class="meta">Monsoon Letters · prepared for Harbour Films</p><h2>Overview</h2><p data-align="center">Costume design for the full cast.</p>';
const PAGE_TWO = '<h2>Investment</h2><table><tbody><tr><th>Item</th><th>Amount</th></tr><tr><td>Costumes</td><td>₹1,20,000.00</td></tr></tbody></table><h2>Payment schedule</h2><p>An advance of ___% is due.</p>';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG, 'Letters Studio'], [OTHER, 'Elsewhere Studio']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  for (const [who, org] of [['designer', ORG], ['outsider', OTHER]] as const) {
    users[who] = await one(owner<{ id: string }[]>`insert into users (email, display_name) values (${`${who}@letters.test`}, ${who}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, 'owner')`;
  }
  const by = users['designer'] ?? '';
  house = await one(owner<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${ORG}, 'Harbour Films', ${by}::uuid) returning id`);
  await owner`insert into house_profiles (org_id, client_id, house_id, email, contact_name, created_by) values (${ORG}, ${house}, ${house}::uuid, 'meera@harbour.test', 'Meera Iyer', ${by}::uuid)`;
  project = await one(owner<{ id: string }[]>`insert into projects (org_id, title, production_house_id) values (${ORG}, 'Monsoon Letters', ${house}::uuid) returning id`);
  quiet = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Quiet Reel') returning id`);
  await owner`insert into projects (org_id, title) values (${OTHER}, 'Elsewhere Film')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('what a page may hold', () => {
  it('admits his editor’s blocks, lists, tables, marks, a link and a moodboard picture by id', () => {
    expect(pageProblem(PAGE_ONE)).toBeNull();
    expect(pageProblem(PAGE_TWO)).toBeNull();
    expect(pageProblem('<ul data-cont="1"><li><b>Fittings</b> · <i>to be agreed</i></li></ul><p class="cont">rest of a line</p><br>')).toBeNull();
    expect(pageProblem('<p><a href="https://example.com/look?a=1&amp;b=2">board</a> <span data-size="18">big</span></p>')).toBeNull();
    expect(pageProblem('<p><img data-image="0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b" alt="Monsoon greys"></p>')).toBeNull();
  });

  it('refuses everything else, naming what it found', () => {
    expect(pageProblem('<p>hi</p><script>alert(1)</script>')).toBe('<script> is not allowed on a page');
    expect(pageProblem('<p onclick="alert(1)">hi</p>')).toBe('onclick is not allowed on <p>');
    expect(pageProblem('<p style="color:red">hi</p>')).toBe('style is not allowed on <p>');
    expect(pageProblem('<a href="javascript:alert(1)">x</a>')).toBe('href="javascript:alert(1)" is not allowed on <a>');
    expect(pageProblem('<a href="jav&#97;script:alert(1)">x</a>')).toBe('href="jav&#97;script:alert(1)" is not allowed on <a>');
    expect(pageProblem('<img src="https://elsewhere.test/x.png">')).toBe('src is not allowed on <img>');
    expect(pageProblem('<p>a</p><!-- a note -->')).toBe('"<!-- a note -->" is not a tag a page may hold');
    expect(pageProblem('<p class="evil">x</p>')).toBe('class="evil" is not allowed on <p>');
    expect(pageProblem('<a href=https://x.test>x</a>')).toBe('"<a href=https://x.test>x" is not a tag a page may hold');
    expect(pagesProblem([])).toBe('body needs at least one page');
    expect(pagesProblem('<p>x</p>')).toBe('body must be a list of pages');
    expect(pagesProblem(['<p>ok</p>', 7])).toBe('page 2 must be text');
    expect(pagesProblem(Array.from({ length: 61 }, () => '<p>x</p>'))).toBe('body may have at most 60 pages');
  });
});

describe('PATCH /v1/projects/:id/proposal', () => {
  it('saves the document, starts a draft when there was none, and reads it back with the proposal', async () => {
    expect(await owner`select id from proposals where project_id = ${project}::uuid`).toHaveLength(0);
    const r = await call('designer', 'PATCH', `/v1/projects/${project}/proposal`, {
      title: '  Monsoon Letters · costume proposal ', templateKey: 'film', body: [PAGE_ONE, PAGE_TWO], watermark: 'DRAFT', signingChecks: ['parties', 'gstin', 'parties'],
    });
    expect(r.statusCode, r.body).toBe(200);
    const p = await kept();
    expect(p).toMatchObject({ status: 'draft', title: 'Monsoon Letters · costume proposal', templateKey: 'film', body: [PAGE_ONE, PAGE_TWO], watermark: 'DRAFT', signingChecks: ['parties', 'gstin'] });
    expect(p.bodySavedAt).not.toBeNull();
    const [row] = await owner<{ n: number; created_by: string }[]>`select jsonb_array_length(body_pages)::int as n, created_by from proposals where project_id = ${project}::uuid`;
    expect(row).toEqual({ n: 2, created_by: users['designer'] });
  });

  it('leaves a field it is not sent alone; saved again unchanged, the pages keep their time; null clears', async () => {
    const before = await kept();
    expect((await call('designer', 'PATCH', `/v1/projects/${project}/proposal`, { signingChecks: ['deposit'] })).statusCode).toBe(200);
    const after = await kept();
    expect(after).toMatchObject({ title: before.title, templateKey: 'film', body: [PAGE_ONE, PAGE_TWO], watermark: 'DRAFT', signingChecks: ['deposit'] });
    expect((await call('designer', 'PATCH', `/v1/projects/${project}/proposal`, { body: [PAGE_ONE, PAGE_TWO] })).statusCode).toBe(200);
    expect((await kept()).bodySavedAt).toBe(before.bodySavedAt);
    expect((await call('designer', 'PATCH', `/v1/projects/${project}/proposal`, { watermark: null })).statusCode).toBe(200);
    expect((await kept()).watermark).toBeNull();
  });

  it('a save from the records tab never puts back an older document', async () => {
    const r = await call('designer', 'PUT', `/v1/projects/${project}/records/proposal`, { intro: 'A palette of monsoon greys.', off: ['tailors'], refs: [], timeline: [], sentOn: '' });
    expect(r.statusCode, r.body).toBe(200);
    expect(await kept()).toMatchObject({ intro: 'A palette of monsoon greys.', body: [PAGE_ONE, PAGE_TWO], templateKey: 'film' });
  });

  it('refuses a page that is not on the list, a template, a watermark or a check it does not know — and writes nothing', async () => {
    const refuse = async (payload: Record<string, unknown>, error: string) => {
      const r = await call('designer', 'PATCH', `/v1/projects/${project}/proposal`, payload);
      expect(r.statusCode, r.body).toBe(400);
      expect(r.json()).toEqual({ error });
    };
    await refuse({ body: [PAGE_ONE, '<p>x</p><script>alert(1)</script>'] }, 'page 2: <script> is not allowed on a page');
    await refuse({ body: ['<p><img src="https://elsewhere.test/a.png"></p>'] }, 'page 1: src is not allowed on <img>');
    await refuse({ templateKey: 'sitcom' }, 'templateKey must be one of film, ott, ad, bridal, period, rental, tailor, mood, budget, merch, fit, intro');
    await refuse({ watermark: 'TOP SECRET' }, 'watermark must be one of DRAFT, CONFIDENTIAL, FOR REVIEW, or none');
    await refuse({ signingChecks: ['lunch'] }, 'signingChecks may name only parties, authority, gstin, inventory, fittings, deposit');
    await refuse({ title: 'x'.repeat(201) }, 'title may be at most 200 characters');
    await refuse({}, 'nothing to save: send title, templateKey, body, watermark or signingChecks');
    expect((await kept()).body).toEqual([PAGE_ONE, PAGE_TWO]);
  });

  it('another organisation cannot reach it', async () => {
    const r = await call('outsider', 'PATCH', `/v1/projects/${project}/proposal`, { title: 'Taken' }, OTHER);
    expect(r.statusCode).toBe(404);
    expect((await kept()).title).toBe('Monsoon Letters · costume proposal');
  });
});

describe('sending the edited document', () => {
  it('refuses a message that is not text, or too long, and queues no mail', async () => {
    const third = await one(owner<{ id: string }[]>`insert into projects (org_id, title, production_house_id) values (${ORG}, 'Third Reel', ${house}::uuid) returning id`);
    expect((await call('designer', 'PATCH', `/v1/projects/${third}/proposal`, { title: 'Third Reel · costume proposal' })).statusCode).toBe(200);
    const notText = await call('designer', 'POST', `/v1/projects/${third}/proposal/send`, { message: 123 });
    expect(notText.statusCode).toBe(400);
    expect(notText.json()).toEqual({ error: 'message must be text' });
    const tooLong = await call('designer', 'POST', `/v1/projects/${third}/proposal/send`, { message: 'x'.repeat(2001) });
    expect(tooLong.statusCode).toBe(400);
    expect(tooLong.json()).toEqual({ error: 'message may be at most 2000 characters' });
    expect(await owner`select id from mail_outbox`).toHaveLength(0);
    await owner`delete from projects where id = ${third}::uuid`;
  });

  it('carries the designer’s message to the house in the same mail, then keeps the document as it was sent', async () => {
    const sent = await call('designer', 'POST', `/v1/projects/${project}/proposal/send`, { message: 'Sharing our costume proposal for Monsoon Letters. Happy to walk you through it.' });
    expect(sent.statusCode, sent.body).toBe(202);
    const mailId = sent.json().mailId as string;
    const mails = await owner<{ id: string; text_body: string }[]>`select id, text_body from mail_outbox where to_email = 'meera@harbour.test'`;
    expect(mails.map((m) => m.id)).toEqual([mailId]);
    expect(mails[0]?.text_body).toContain('Sharing our costume proposal for Monsoon Letters. Happy to walk you through it.');
    expect(mails[0]?.text_body).toContain(`https://studio.example/projects/${project}/proposal/print`);
    const [{ n: everyMail } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from mail_outbox`;
    expect(everyMail, 'nothing was sent anywhere else').toBe(1);

    // While it is being sent, the document is refused with the reason.
    const busy = await call('designer', 'PATCH', `/v1/projects/${project}/proposal`, { body: ['<p>a different proposal</p>'] });
    expect(busy.statusCode).toBe(409);
    expect(busy.json()).toEqual({ error: 'This proposal is being sent; its document stays as it is being sent.' });

    await owner`update mail_outbox set status = 'sent', sent_at = '2026-12-08T06:30:00Z' where id = ${mailId}::uuid`;
    expect((await kept()).status).toBe('sent');
    const after = await call('designer', 'PATCH', `/v1/projects/${project}/proposal`, { title: 'Changed later' });
    expect(after.statusCode).toBe(409);
    expect(after.json()).toEqual({ error: 'This proposal was sent on 8 Dec 2026; its document stays as it was sent.' });
    // The designer's own ticks stay open.
    expect((await call('designer', 'PATCH', `/v1/projects/${project}/proposal`, { signingChecks: ['deposit', 'authority'] })).statusCode).toBe(200);
    const [version] = await owner<{ snapshot: { body: string[]; title: string } }[]>`
      select pv.snapshot from proposal_versions pv join proposals p on p.id = pv.proposal_id where p.project_id = ${project}::uuid`;
    expect(version?.snapshot.body).toEqual([PAGE_ONE, PAGE_TWO]);
    expect(version?.snapshot.title).toBe('Monsoon Letters · costume proposal');
  });
});

describe('his Drafts and Sent, and deleting a draft', () => {
  it('lists every proposal of the studio with where it stands, and nothing of another studio', async () => {
    expect((await call('designer', 'PATCH', `/v1/projects/${quiet}/proposal`, { title: 'Quiet Reel · costume proposal' })).statusCode).toBe(200);
    const r = await call('designer', 'GET', '/v1/proposals/list');
    expect(r.statusCode, r.body).toBe(200);
    const rows = r.json().proposals as { projectId: string; projectTitle: string; houseName: string | null; status: string; sentAt: string | null; title: string | null; templateKey: string | null; pages: number | null; bodySavedAt: string | null }[];
    const byId = new Map(rows.map((x) => [x.projectId, x]));
    expect(rows).toHaveLength(2);
    expect(byId.get(project)).toMatchObject({ projectTitle: 'Monsoon Letters', houseName: 'Harbour Films', status: 'sent', sentAt: '2026-12-08T06:30:00.000Z', templateKey: 'film', pages: 2 });
    expect(byId.get(quiet)).toMatchObject({ projectTitle: 'Quiet Reel', houseName: null, status: 'draft', title: 'Quiet Reel · costume proposal', pages: null, bodySavedAt: null });
    const elsewhere = await call('outsider', 'GET', '/v1/proposals/list', undefined, OTHER);
    expect(elsewhere.json()).toEqual({ proposals: [] });
  });

  it('deletes a draft, and keeps a sent proposal', async () => {
    const kept409 = await call('designer', 'DELETE', `/v1/projects/${project}/proposal`);
    expect(kept409.statusCode).toBe(409);
    expect(kept409.json()).toEqual({ error: 'A proposal that was sent is kept: only a draft can be deleted.' });
    expect(await owner`select id from proposals where project_id = ${project}::uuid`).toHaveLength(1);
    expect((await call('designer', 'DELETE', `/v1/projects/${quiet}/proposal`)).statusCode).toBe(204);
    expect(await owner`select id from proposals where project_id = ${quiet}::uuid`).toHaveLength(0);
    expect((await call('designer', 'DELETE', `/v1/projects/${quiet}/proposal`)).statusCode).toBe(404);
  });
});
