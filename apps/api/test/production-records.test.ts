/**
 * UPDATE 5 · PROMPT 3 — a production's records on the server (0120).
 *
 * Pinned here:
 *   - each list round-trips in the screen's own shape (strings, rupees, '' for unset);
 *   - two people saving the same list never delete each other's new rows —
 *     a save carries its items and the ids it REMOVED, never "the list is now";
 *   - every refusal names the field and why; nothing is written on a refusal;
 *   - another organisation's production, file and character are refused;
 *   - a client id that belongs to another production cannot be taken over;
 *   - details and the proposal round-trip; a send is versioned once;
 *   - planned scenes are refused (409) once a script is parsed;
 *   - KYC needs consent, a KYC file, and goes with its member; a designer
 *     cannot open it and an owner's opening is audited;
 *   - importing kept items twice changes nothing the second time.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createS3Storage, ensureBucket, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7';
const OTHER = 'a8a8a8a8-a8a8-4a8a-8a8a-a8a8a8a8a8a8';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
let project = '';
let second = '';
let otherProject = '';
let characterId = '';
let otherCharacter = '';
const storage = createS3Storage(TEST_STORAGE);

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const put = (who: string, path: string, payload: unknown, org = ORG) => app.inject({ method: 'PUT', url: path, headers: h(who, org), payload: payload as Record<string, unknown> });
const get = (who: string, path: string, org = ORG) => app.inject({ method: 'GET', url: path, headers: h(who, org) });
const rec = (p: string, c: string) => `/v1/projects/${p}/records/${c}`;

async function fileRow(org: string, user: string, kind: string, contentType: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${kind}-${randomUUID()}`);
  const sha = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex');
  const key = storageKeyFor(org, 'org', sha);
  await storage.put(key, bytes, contentType);
  const [f] = await owner<{ id: string }[]>`
    insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${org}, ${kind}, ${key}, ${sha}, ${bytes.length}, ${contentType}, ${`${kind}.bin`}, ${user}::uuid) returning id`;
  return f?.id ?? '';
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Records Co')`;
  for (const [who, org, role] of [['designer', ORG, 'designer'], ['owner', ORG, 'owner'], ['outsider', OTHER, 'designer']] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@records.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  const mk = async (org: string, title: string) => (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${org}, ${title}) returning id`)[0]?.id ?? '';
  project = await mk(ORG, 'Monsoon Letters');
  second = await mk(ORG, 'Second Reel');
  otherProject = await mk(OTHER, 'Elsewhere');
  const ch = async (org: string, p: string, name: string) => (await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, canonical_name, normalized) values (${org}, ${p}, ${name}, ${name}) returning id`)[0]?.id ?? '';
  characterId = await ch(ORG, project, 'VESNA');
  otherCharacter = await ch(OTHER, otherProject, 'DRAGUTIN MILOSAVLJEVIC');
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('lists, in the screen’s shape', () => {
  it('team: round-trips, links a manager by client id, and reports KYC badges', async () => {
    const r = await put('designer', rec(project, 'team'), {
      items: [
        { id: 'm-lead', name: 'Ira Menon', role: 'Costume designer', department: 'Costume', mobile: '+91 90000 11111', city: 'Pune', from: '2026-12-01', to: '', reportsToId: '' },
        { id: 'm-asst', name: 'Kabir Rao', role: 'Assistant', department: 'Costume', mobile: '', city: '', from: '', to: '', reportsToId: 'm-lead' },
      ],
      removed: [],
    });
    expect(r.statusCode, r.body).toBe(200);
    const items = r.json().items as Record<string, unknown>[];
    expect(items.map((i) => i['id'])).toEqual(['m-lead', 'm-asst']);
    expect(items[1]).toMatchObject({ name: 'Kabir Rao', reportsToId: 'm-lead', mobile: '', from: '', kyc: [] });
    expect(items[0]).toMatchObject({ from: '2026-12-01', createdBy: users['designer'] });
  });

  it('two people saving the same list never delete each other’s new rows', async () => {
    const path = rec(project, 'locations');
    // Both loaded the empty list; each adds a different location.
    const a = await put('designer', path, { items: [{ id: 'loc-a', name: 'Old mill', address: '', intExt: 'INT', scenes: 'Sc 12' }], removed: [] });
    expect(a.statusCode, a.body).toBe(200);
    const b = await put('owner', path, { items: [{ id: 'loc-b', name: 'River ghat', address: 'Nashik', intExt: 'EXT', scenes: '' }], removed: [] });
    expect((b.json().items as { id: string }[]).map((i) => i.id).sort()).toEqual(['loc-a', 'loc-b']);
    // Removing is explicit, by id.
    const c = await put('designer', path, { items: [], removed: ['loc-a'] });
    expect((c.json().items as { id: string }[]).map((i) => i.id)).toEqual(['loc-b']);
  });

  it('merch and brand deals: rupees in and out, sizes per size, a character of this production', async () => {
    const m = await put('designer', rec(project, 'merch-plan'), {
      items: [{ id: 'mp-1', imageFileId: '', category: 'Hoodie', forWhom: 'Crew', name: 'Wrap hoodie', colour: 'Navy', graphics: '', embroidery: 'Logo', sizes: { S: '10', M: '20', L: '', XL: '5', XXL: '' }, unitBudget: '850.50', review: 'Pending' }],
      removed: [],
    });
    expect(m.statusCode, m.body).toBe(200);
    expect(m.json().items[0]).toMatchObject({ unitBudget: '850.5', sizes: { S: '10', M: '20', L: '', XL: '5', XXL: '' } });
    const [row] = await owner<{ unit_budget_minor: string; currency: string }[]>`select unit_budget_minor, currency from merch_plan_items where client_id = 'mp-1'`;
    expect(Number(row?.unit_budget_minor)).toBe(85050);
    expect(row?.currency).toBe('INR');

    const d = await put('designer', rec(project, 'brand-deals'), {
      items: [{ id: 'bd-1', brand: 'Tea Co', product: 'Tin', characterId, sceneKey: 'p:abc123', dialogue: '', dealType: 'Barter', value: '25000', contact: '', phone: '', email: 'deals@tea.example', status: 'Signed', imageFileId: '' }],
      removed: [],
    });
    expect(d.statusCode, d.body).toBe(200);
    expect(d.json().items[0]).toMatchObject({ characterId, value: '25000', status: 'Signed' });
  });

  it('refuses with the field and the reason, and writes nothing', async () => {
    const bad = async (collection: string, item: Record<string, unknown>, expected: RegExp) => {
      const r = await put('designer', rec(project, collection), { items: [{ id: `bad-${randomUUID()}`, ...item }], removed: [] });
      expect(r.statusCode, collection).toBe(400);
      expect(r.json().error).toMatch(expected);
    };
    await bad('team', { name: 'X', email: 'nope' }, /email must be an email address/);
    await bad('team', { name: 'X', from: '12 Dec' }, /from must be a date \(YYYY-MM-DD\)/);
    await bad('songs', { title: 'X', sceneKey: 'scene 4' }, /sceneKey must name a scene of the breakdown/);
    await bad('songs', { title: 'X', youtube: 'http://youtube.example' }, /youtube must be an https:\/\/ link/);
    await bad('locations', { name: ' ' }, /name is required/);
    await bad('brand-deals', { brand: 'X', characterId: otherCharacter }, /characterId names a character that is not in this production/);
    const foreignFile = await fileRow(OTHER, users['outsider'] ?? '', 'picture', 'image/png');
    await bad('merch-plan', { imageFileId: foreignFile }, /imageFileId names a file that is not in this studio/);
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from project_team_members where client_id like 'bad-%'`;
    expect(n?.n).toBe(0);
  });

  it("another organisation's production is 404, and a client id cannot be moved to another production", async () => {
    expect((await get('outsider', rec(project, 'team'), OTHER)).statusCode).toBe(404);
    expect((await put('outsider', rec(project, 'team'), { items: [], removed: [] }, OTHER)).statusCode).toBe(404);
    const r = await put('designer', rec(second, 'team'), { items: [{ id: 'm-lead', name: 'Hijack' }], removed: [] });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/belongs to another production/);
    const [lead] = await owner<{ name: string; project_id: string }[]>`select name, project_id from project_team_members where client_id = 'm-lead'`;
    expect(lead).toEqual({ name: 'Ira Menon', project_id: project });
  });

  it('refuses a reporting cycle with a sentence', async () => {
    const r = await put('designer', rec(project, 'team'), {
      items: [
        { id: 'm-lead', name: 'Ira Menon', reportsToId: 'm-asst' },
        { id: 'm-asst', name: 'Kabir Rao', reportsToId: 'm-lead' },
      ],
      removed: [],
    });
    expect(r.statusCode, r.body).toBe(400);
    expect(r.json().error).toBe('a team member cannot report to someone who reports to them');
  });
});

describe('details and the proposal', () => {
  it('details: blank is absent, rupees and dates round-trip, a bad shoot order is refused', async () => {
    const r = await put('designer', rec(project, 'details'), { language: 'Marathi', episodes: '8', shootStart: '2026-12-01', shootEnd: '2027-01-15', movieBudget: '12000000', designerFeeExclGst: true, gstPercent: '18', logline: '' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ language: 'Marathi', episodes: '8', shootStart: '2026-12-01', shootEnd: '2027-01-15', movieBudget: '12000000', designerFeeExclGst: true, gstPercent: '18' });
    const back = await put('designer', rec(project, 'details'), { shootStart: '2027-02-01', shootEnd: '2027-01-15' });
    expect(back.statusCode).toBe(400);
    expect(back.json().error).toBe('shootEnd cannot be before shootStart');
  });

  it('proposal: draft round-trips; marking it sent stores one version; sending again adds none', async () => {
    const draft = { off: ['tailors'], intro: 'A palette of monsoon greys.', refs: [], timeline: [{ id: 'st-1', when: 'Week 1', what: 'Concept', detail: '' }], sentOn: '' };
    const r = await put('designer', rec(project, 'proposal'), draft);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().proposal).toMatchObject({ off: ['tailors'], intro: 'A palette of monsoon greys.', sentOn: '', status: 'draft', timeline: [{ id: 'st-1', when: 'Week 1', what: 'Concept', detail: '' }] });
    const versions = async () => (await owner<{ n: number }[]>`select count(*)::int as n from proposal_versions`)[0]?.n;
    expect(await versions()).toBe(0);
    await put('designer', rec(project, 'proposal'), { ...draft, sentOn: '2026-11-20' });
    await put('designer', rec(project, 'proposal'), { ...draft, intro: 'Edited after sending', sentOn: '2026-11-20' });
    expect(await versions()).toBe(1);
    const got = await get('designer', rec(project, 'proposal'));
    expect(got.json().proposal).toMatchObject({ sentOn: '2026-11-20', status: 'sent', intro: 'Edited after sending' });
  });
});

describe('the teacher\'s new-project brief (0148)', () => {
  it('keeps every answer of his seven steps, the estimate as an estimate, and the mix as five weights', async () => {
    const brief = {
      language: 'Hindi', setting: '1962, a border town', logline: 'A family losing its land.', shootStart: '2027-01-12', movieBudget: '45000000',
      genre: 'Period drama', category: '', contactEmail: 'desk@pravah.example', contactPhone: '+91 98200 00000', contactWhatsapp: '+91 98200 00001',
      costumeLead: 'A. Rao', teamSize: '11', castSize: '4', scriptCount: '2', plannedScenes: '96', shootDays: '40', locationCount: '6',
      firstFitting: '2026-12-18', remarks: 'Period accuracy matters more than budget.', wardrobePercent: '10',
      mixRent: 30, mixBuy: 25, mixMtm: 30, mixInhouse: 10, mixUpcycle: 5,
    };
    const r = await put('designer', rec(second, 'details'), brief);
    expect(r.statusCode, r.body).toBe(200);
    const { category: _blank, ...kept } = brief;
    void _blank;
    expect(r.json()).toEqual({
      ...kept, teamSize: '11', castSize: '4', scriptCount: '2', plannedScenes: '96', shootDays: '40', locationCount: '6',
      wardrobePercent: 10, mixRent: '30', mixBuy: '25', mixMtm: '30', mixInhouse: '10', mixUpcycle: '5',
    });
    // Read back by another request, not only the PUT's answer.
    expect((await get('designer', rec(second, 'details'))).json()).toMatchObject({ plannedScenes: '96', mixUpcycle: '5', remarks: 'Period accuracy matters more than budget.' });
  });

  it('refuses a mix with a weight missing, naming the missing one, and writes nothing', async () => {
    const before = (await get('designer', rec(second, 'details'))).json();
    const r = await put('designer', rec(second, 'details'), { ...before, mixUpcycle: '' });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('the sourcing mix needs all five weights or none: mixUpcycle missing');
    expect((await get('designer', rec(second, 'details'))).json()).toEqual(before);
  });

  it('refuses a share over 100, a negative count and a bad email, each by name', async () => {
    const say = async (body: Record<string, unknown>) => (await put('designer', rec(second, 'details'), body)).json().error as string;
    expect(await say({ wardrobePercent: '120' })).toBe('wardrobePercent must be at least 0 and at most 100');
    expect(await say({ teamSize: '-2' })).toBe('teamSize must be between 0 and 10000');
    expect(await say({ contactEmail: 'desk at pravah' })).toMatch(/^contactEmail /);
  });

  it('the star cast as planned: actor, character and billing round-trip; a billing it does not know is refused', async () => {
    const r = await put('designer', rec(second, 'star-cast'), { items: [
      { id: 'sc-1', actor: 'Rohan Mehta', character: 'ALEXEI', billing: 'Lead' },
      { id: 'sc-2', actor: 'Anika Rao', character: 'VIKTORIA', billing: 'Supporting' },
    ], removed: [] });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().items).toHaveLength(2);
    expect(r.json().items).toMatchObject([
      { id: 'sc-1', actor: 'Rohan Mehta', character: 'ALEXEI', billing: 'Lead' },
      { id: 'sc-2', actor: 'Anika Rao', character: 'VIKTORIA', billing: 'Supporting' },
    ]);
    const bad = await put('designer', rec(second, 'star-cast'), { items: [{ id: 'sc-3', actor: 'X', character: 'Y', billing: 'Extra' }], removed: [] });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe('sc-3: billing must be one of Lead, Supporting, Cameo');
    // A planned star never becomes a parsed character.
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from characters where project_id = ${second}::uuid`;
    expect(n?.n).toBe(0);
  });
});

describe('planned scenes (D10)', () => {
  it('can be listed before a script; new ones are refused once a script is parsed; existing ones can still be removed', async () => {
    const path = rec(second, 'planned-scenes');
    const r = await put('designer', path, { items: [{ id: 'ps-1', number: '1', title: 'Opening on the ghat', characters: ['VESNA'] }], removed: [] });
    expect(r.statusCode, r.body).toBe(200);
    await owner`insert into scripts (org_id, project_id, filename, sha256, storage_key, source_format, parser_version, status)
                values (${ORG}, ${second}, 'draft.pdf', ${'5'.repeat(64)}, ${`orgs/${ORG}/projects/${second}/${'5'.repeat(64)}`}, 'pdf', 'test', 'ready')`;
    const listed = await get('designer', path);
    expect(listed.json()).toMatchObject({ locked: true, items: [{ id: 'ps-1', title: 'Opening on the ghat' }] });
    const refused = await put('designer', path, { items: [{ id: 'ps-1', number: '1', title: 'Opening on the ghat', characters: ['VESNA'] }, { id: 'ps-2', title: 'New' }], removed: [] });
    expect(refused.statusCode).toBe(409);
    const removed = await put('designer', path, { items: [], removed: ['ps-1'] });
    expect(removed.json().items).toEqual([]);
  });
});

describe('KYC documents (D12)', () => {
  it('need consent and a KYC file; a designer cannot open one; an owner can, audited; they go with their member', async () => {
    const path = `/v1/projects/${project}/team/m-asst/documents`;
    const picture = await fileRow(ORG, users['owner'] ?? '', 'picture', 'image/png');
    const kyc = await fileRow(ORG, users['owner'] ?? '', 'kyc', 'application/pdf');
    const noConsent = await app.inject({ method: 'POST', url: path, headers: h('owner'), payload: { kind: 'aadhaar', fileId: kyc } });
    expect(noConsent.statusCode).toBe(400);
    expect(noConsent.json().error).toBe('tick that this person agreed to share this document with the production');
    const notKyc = await app.inject({ method: 'POST', url: path, headers: h('owner'), payload: { kind: 'aadhaar', fileId: picture, consent: true } });
    expect(notKyc.statusCode).toBe(400);
    const ok = await app.inject({ method: 'POST', url: path, headers: h('owner'), payload: { kind: 'aadhaar', fileId: kyc, consent: true } });
    expect(ok.statusCode, ok.body).toBe(201);

    const team = await get('designer', rec(project, 'team'));
    expect((team.json().items as { id: string; kyc: string[] }[]).find((m) => m.id === 'm-asst')?.kyc).toEqual(['aadhaar']);

    expect((await get('designer', `/v1/files/${kyc}/url`)).statusCode).toBe(403);
    expect((await get('owner', `/v1/files/${kyc}/url`)).statusCode).toBe(200);
    const [audited] = await owner<{ n: number }[]>`select count(*)::int as n from audit_events where target_id = ${kyc}`;
    expect(audited?.n).toBe(1);

    // Removing the member removes the document row and its file, in one transaction.
    await put('designer', rec(project, 'team'), { items: [], removed: ['m-asst'] });
    const [docs] = await owner<{ n: number }[]>`select count(*)::int as n from team_member_documents`;
    const [files] = await owner<{ n: number }[]>`select count(*)::int as n from org_files where id = ${kyc}::uuid`;
    expect([docs?.n, files?.n]).toEqual([0, 0]);
  });
});

describe('importing what a browser kept', () => {
  it('imports a kept list once; a second send finds every item already there', async () => {
    const items = [{ id: 'kept-1', word: 'Angarkha', meaning: 'A side-fastened coat' }, { id: 'kept-2', word: 'Dhoti', meaning: '' }];
    const first = await app.inject({ method: 'POST', url: `/v1/imports/glossary?projectId=${project}`, headers: h('designer'), payload: { items } });
    expect(first.json()).toEqual({ imported: 2, alreadyThere: 0, refused: [] });
    const again = await app.inject({ method: 'POST', url: `/v1/imports/glossary?projectId=${project}`, headers: h('designer'), payload: { items } });
    expect(again.json()).toEqual({ imported: 0, alreadyThere: 2, refused: [] });
    const listed = await get('designer', rec(project, 'glossary'));
    expect((listed.json().items as { word: string }[]).map((i) => i.word)).toEqual(['Angarkha', 'Dhoti']);
  });

  it('a kept item that will not convert is refused with its reason, and the rest land', async () => {
    const r = await app.inject({ method: 'POST', url: `/v1/imports/team?projectId=${project}`, headers: h('designer'), payload: { items: [
      { id: 'kt-1', name: 'Meera', from: '2026-12-01' }, { id: 'kt-2', name: 'Raghav', from: 'next week' },
    ] } });
    expect(r.json()).toEqual({ imported: 1, alreadyThere: 0, refused: [{ clientId: 'kt-2', reason: 'from must be a date (YYYY-MM-DD)' }] });
  });
});
