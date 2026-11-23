/**
 * DESIGNER HOME'S CREATE SECTION (prototype parity, Prompt 7) — reference
 * images for actors and clients, styling saves, the measurement sheet and
 * sharing it with a workshop, and tech packs with their status flow.
 *
 * A second org shows the scope on every surface that names an id.
 */
import { createHash } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createS3Storage, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { png } from './fake-pinterest.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const OTHER = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';
const storage = createS3Storage(TEST_STORAGE);

let app: FastifyInstance;
let owner: postgres.Sql;
let ana = '';
let ben = '';
/** The studio's owner, an admin, and an admin who was disabled: who an unassigned tech pack reaches. */
let olu = '';
let ada = '';
let dee = '';
let outsider = '';
let projectId = '';
let otherProjectId = '';
let characterId = '';
let performerId = '';
let clientId = '';
let vendorId = '';
let imageId = '';
let imageSha = '';
let n = 0;

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown, headers = as(ana)) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });
const q = `?projectId=${'$P'}`;

/** Put an image in this production's storage, as an upload would. */
async function stored(): Promise<string> {
  n += 1;
  const bytes = png(6, 6, [(n * 37) % 255, 90, 60]);
  const sha = createHash('sha256').update(bytes).digest('hex');
  await storage.put(storageKeyFor(ORG, projectId, sha), new Uint8Array(bytes), 'image/png');
  return sha;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Atelier Nine')`;
  const [a] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('ana@c.test', 'Ana Brook') returning id`;
  const [b] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('ben@c.test', 'Ben Hale') returning id`;
  ana = a?.id ?? ''; ben = b?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ana}::uuid, 'designer'), (${ORG}, ${ben}::uuid, 'designer')`;
  const [o1] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('olu@c.test', 'Olu Reyes') returning id`;
  const [a1] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('ada@c.test', 'Ada Lin') returning id`;
  const [d1] = await owner<{ id: string }[]>`insert into users (email, display_name, disabled_at, disabled_reason) values ('dee@c.test', 'Dee Gone', now(), 'Left the studio') returning id`;
  olu = o1?.id ?? ''; ada = a1?.id ?? ''; dee = d1?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${olu}::uuid, 'owner'), (${ORG}, ${ada}::uuid, 'admin'), (${ORG}, ${dee}::uuid, 'admin')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Harbour Lights') returning id`;
  projectId = p?.id ?? '';
  const [p2] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Second Feature') returning id`;
  otherProjectId = p2?.id ?? '';
  const [c] = await owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}, 'VESNA', 'Vesna') returning id`;
  characterId = c?.id ?? '';
  await owner`insert into character_measurements (character_id, org_id, project_id, chest_cm, waist_cm, preferred_unit) values (${characterId}, ${ORG}, ${projectId}, 92, 74, 'cm')`;
  const [pf] = await owner<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${ORG}, 'Mara Quill', ${ana}::uuid) returning id`;
  performerId = pf?.id ?? '';
  const [cl] = await owner<{ id: string }[]>`insert into personal_clients (org_id, name, created_by) values (${ORG}, 'B. Asante', ${ana}::uuid) returning id`;
  clientId = cl?.id ?? '';
  const [v] = await owner<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${ORG}, 'Needle Row', ${ana}::uuid) returning id`;
  vendorId = v?.id ?? '';
  const [board] = await owner<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORG}, ${projectId}, 'character', ${characterId}, 'Lead palette', ${ana}::uuid) returning id`;
  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('o@x.test') returning id`;
  outsider = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  imageSha = await stored();
  const [img] = await owner<{ id: string }[]>`
    insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
    values (${ORG}, ${board?.id ?? ''}, ${storageKeyFor(ORG, projectId, imageSha)}, ${imageSha}, 100, 'image/png', ${ana}::uuid) returning id`;
  imageId = img?.id ?? '';
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

const withProject = (url: string): string => url.replace('$P', projectId);

describe('reference images (m2m)', () => {
  it('an actor and a client each keep their own; an image is required', async () => {
    expect((await call('POST', withProject(`/v1/performers/${performerId}/references${q}`), { title: 'Front' })).statusCode).toBe(400);
    const sha = await stored();
    const r = await call('POST', withProject(`/v1/performers/${performerId}/references${q}`), { title: 'Front', sha256: sha, mediaType: 'image/png' });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json().item.imageUrl).toBeTruthy();
    const c = await call('POST', withProject(`/v1/personal-clients/${clientId}/references${q}`), { title: 'Fitting', sha256: sha, mediaType: 'image/png' });
    expect(c.statusCode, c.body).toBe(201);
    expect((await call('GET', `/v1/performers/${performerId}/references`)).json().count).toBe(1);
    expect((await call('GET', `/v1/personal-clients/${clientId}/references`)).json().count).toBe(1);
  });

  it('another org sees neither list', async () => {
    expect((await call('GET', `/v1/performers/${performerId}/references`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
  });
});

describe('styling saves', () => {
  it('a try-on needs colour and opacity; a print refuses them; the image is required', async () => {
    const sha = await stored();
    const base = { title: 'Hoodie try-on', stylingMode: 'tryon', garment: 'hoodie', sha256: sha, mediaType: 'image/png' };
    expect((await call('POST', withProject(`/v1/styling${q}`), { ...base, colourHex: '#6B2D2A' })).statusCode).toBe(400);
    expect((await call('POST', withProject(`/v1/styling${q}`), { ...base, sha256: undefined, mediaType: undefined, colourHex: '#6b2d2a', opacityPct: 80 })).statusCode).toBe(400);
    expect((await call('POST', withProject(`/v1/styling${q}`), { ...base, stylingMode: 'print', colourHex: '#6b2d2a' })).statusCode).toBe(400);
    expect((await call('POST', withProject(`/v1/styling${q}`), { ...base, garment: 'cape', colourHex: '#6b2d2a', opacityPct: 80 })).statusCode).toBe(400);
    const ok = await call('POST', withProject(`/v1/styling${q}`), { ...base, colourHex: '#6B2D2A', opacityPct: 80 });
    expect(ok.statusCode, ok.body).toBe(201);
    expect(ok.json().item).toMatchObject({ colourHex: '#6b2d2a', opacityPct: 80, garment: 'hoodie', stylingMode: 'tryon' });
    // A moodboard image of this production is picked by its content hash.
    const print = await call('POST', withProject(`/v1/styling${q}`), { title: 'Block print', stylingMode: 'print', garment: 'tshirt', sha256: imageSha, mediaType: 'image/png' });
    expect(print.statusCode, print.body).toBe(201);
    expect((await call('GET', '/v1/styling')).json().count).toBe(2);
    expect((await call('GET', '/v1/styling', undefined, as(outsider, OTHER))).json().count).toBe(0);
  });
});

describe('the production palette', () => {
  it('is null until one is set, and another org cannot read it', async () => {
    expect((await call('GET', `/v1/projects/${projectId}/palette`)).json()).toEqual({ palette: null });
    expect((await call('GET', `/v1/projects/${projectId}/palette`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
  });
});

describe('the measurement sheet', () => {
  it('reads a character from any production, and an actor', async () => {
    const r = await call('GET', `/v1/measurement-sheet?character=${characterId}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().sheet).toMatchObject({ kind: 'character', name: 'Vesna', context: 'Harbour Lights', measurements: { chestCm: 92, waistCm: 74 } });
    const a = await call('GET', `/v1/measurement-sheet?performer=${performerId}`);
    expect(a.json().sheet).toMatchObject({ kind: 'performer', name: 'Mara Quill', measurements: null });
    expect((await call('GET', `/v1/measurement-sheet?character=${characterId}&performer=${performerId}`)).statusCode).toBe(400);
    expect((await call('GET', `/v1/measurement-sheet?character=${characterId}`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
  });

  it('share with tailor: a link on the workshop derived from the person, once; a client-sent path is refused', async () => {
    expect((await call('POST', `/v1/vendors/${vendorId}/documents/measurement-sheet`, { character: characterId, appPath: '/settings' })).statusCode).toBe(400);
    const r = await call('POST', `/v1/vendors/${vendorId}/documents/measurement-sheet`, { character: characterId });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json().document.appPath).toBe(`/designer/measurements/sheet?character=${characterId}`);
    const again = await call('POST', `/v1/vendors/${vendorId}/documents/measurement-sheet`, { character: characterId });
    expect(again.json().alreadyShared).toBe(true);
    const docs = (await call('GET', `/v1/vendors/${vendorId}/documents`)).json().documents as { title: string; appPath: string | null }[];
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ title: 'Measurements — Vesna', appPath: `/designer/measurements/sheet?character=${characterId}` });
    expect((await call('POST', `/v1/vendors/${vendorId}/documents/measurement-sheet`, { character: characterId }, as(outsider, OTHER))).statusCode).toBe(404);
  });
});

describe('tech packs', () => {
  let packId = '';
  it('created with a chosen design, assigned to a member and a character of this production', async () => {
    expect((await call('POST', `/v1/projects/${projectId}/tech-packs`, { title: 'Lead coat', quantity: 0 })).statusCode).toBe(400);
    expect((await call('POST', `/v1/projects/${projectId}/tech-packs`, { title: 'Lead coat', assignedTo: outsider })).statusCode).toBe(404);
    const r = await call('POST', `/v1/projects/${projectId}/tech-packs`, {
      title: 'Lead coat', category: 'Outerwear', quantity: 2, fabricSpec: 'Wool melton, 600gsm', targetOn: '2026-12-20',
      priority: 'urgent', assignedTo: ben, characterId, items: [{ moodboardImageId: imageId }],
    });
    expect(r.statusCode, r.body).toBe(201);
    packId = r.json().pack.id as string;
    expect(r.json().pack).toMatchObject({ status: 'draft', assignedName: 'Ben Hale', characterName: 'Vesna', priority: 'urgent', sentAt: null });
    expect(r.json().pack.items).toHaveLength(1);
    expect(r.json().pack.items[0].imageUrl).toBeTruthy();
  });

  it('a moodboard image from another production is refused', async () => {
    const r = await call('POST', `/v1/projects/${otherProjectId}/tech-packs`, { title: 'Wrong board', items: [{ moodboardImageId: imageId }] });
    expect(r.statusCode).toBe(404);
  });

  it('the status flow: draft → sent (dated) → in review → done; skipping is refused; a sent pack is not deleted', async () => {
    expect((await call('PATCH', `/v1/tech-packs/${packId}`, { status: 'done' })).statusCode).toBe(409);
    const sent = await call('PATCH', `/v1/tech-packs/${packId}`, { status: 'sent' });
    expect(sent.json().pack.status).toBe('sent');
    expect(sent.json().pack.sentAt).not.toBeNull();
    expect((await call('DELETE', `/v1/tech-packs/${packId}`)).statusCode).toBe(409);
    expect((await call('POST', `/v1/tech-packs/${packId}/items`, { moodboardImageId: imageId })).statusCode).toBe(409);
    expect((await call('PATCH', `/v1/tech-packs/${packId}`, { status: 'in_review' })).json().pack.status).toBe('in_review');
    expect((await call('PATCH', `/v1/tech-packs/${packId}`, { status: 'done' })).json().pack.status).toBe('done');
    expect((await call('PATCH', `/v1/tech-packs/${packId}`, { status: 'sent' })).statusCode).toBe(409);
  });

  it('the print read carries the character sheet; another org sees nothing', async () => {
    const r = await call('GET', `/v1/tech-packs/${packId}`);
    expect(r.json().sheet).toMatchObject({ name: 'Vesna', measurements: { chestCm: 92 } });
    expect((await call('GET', `/v1/tech-packs/${packId}`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
    expect((await call('GET', `/v1/projects/${projectId}/tech-packs`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
  });

  it('a draft is deleted, and its items with it', async () => {
    const d = await call('POST', `/v1/projects/${projectId}/tech-packs`, { title: 'Spare', items: [{ moodboardImageId: imageId }] });
    const id = d.json().pack.id as string;
    const item = d.json().pack.items[0].id as string;
    expect((await call('DELETE', `/v1/tech-packs/${id}/items/${item}`)).statusCode).toBe(204);
    expect((await call('DELETE', `/v1/tech-packs/${id}`)).statusCode).toBe(204);
    expect((await call('GET', `/v1/projects/${projectId}/tech-packs`)).json().count).toBe(1);
  });
});

/*
 * preview36 (8711–8775): "send a Tech Pack request to Admin". Sending writes a
 * bell notification for the person the pack is assigned to, or — with nobody
 * assigned — for the studio's owners and admins; `told` names exactly the
 * people a row was written for; and "Needs you" lists the pack for them until
 * it is put in review. Matched on ids throughout, never on position.
 */
describe('sending a tech pack tells somebody', () => {
  const noticesFor = async (packId: string): Promise<string[]> => (await owner<{ user_id: string }[]>`
    select user_id from notifications where kind = 'tech-pack' and link = ${`/designer/tech-packs/${packId}/print`}`).map((r) => r.user_id).sort();
  const waiting = async (who: string): Promise<string[]> => {
    const r = await call('GET', '/v1/needs-me', undefined, as(who));
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { sources: { key: string; items: { id: string | null }[] }[]; failed: string[] };
    expect(body.failed).toEqual([]);
    return (body.sources.find((s) => s.key === 'techpacks')?.items ?? []).map((i) => i.id ?? '').sort();
  };

  it('sent on create to an assignee: only they get the bell notification, and it waits for them until it is in review', async () => {
    const r = await call('POST', `/v1/projects/${projectId}/tech-packs`, { title: 'Cape for the finale', assignedTo: ben, priority: 'urgent', send: true });
    expect(r.statusCode, r.body).toBe(201);
    const id = r.json().pack.id as string;
    expect(r.json().told).toEqual({ audience: 'assignee', people: [{ id: ben, name: 'Ben Hale' }] });
    expect(await noticesFor(id)).toEqual([ben]);
    const [notice] = await owner<{ title: string; body: string }[]>`select title, body from notifications where user_id = ${ben}::uuid and kind = 'tech-pack' and link = ${`/designer/tech-packs/${id}/print`}`;
    expect(notice).toMatchObject({ title: 'Tech pack for you: Cape for the finale', body: 'Ana Brook sent it (urgent).' });
    expect(await waiting(ben)).toContain(id);
    for (const other of [ana, olu, ada]) expect(await waiting(other)).not.toContain(id);
    expect((await call('PATCH', `/v1/tech-packs/${id}`, { status: 'in_review' }, as(ben))).statusCode).toBe(200);
    expect(await waiting(ben)).not.toContain(id);
  });

  it('a draft saved is nobody’s business; its own Send then tells the assignee', async () => {
    const d = await call('POST', `/v1/projects/${projectId}/tech-packs`, { title: 'Waistcoat, second fitting', assignedTo: ben });
    const id = d.json().pack.id as string;
    expect(d.json().told).toBeUndefined();
    expect(await noticesFor(id)).toEqual([]);
    expect(await waiting(ben)).not.toContain(id);
    const sent = await call('PATCH', `/v1/tech-packs/${id}`, { status: 'sent' });
    expect(sent.statusCode, sent.body).toBe(200);
    expect(sent.json().told).toEqual({ audience: 'assignee', people: [{ id: ben, name: 'Ben Hale' }] });
    expect(await noticesFor(id)).toEqual([ben]);
    expect(await waiting(ben)).toContain(id);
    // Moving it on again is not another send: nobody is told twice.
    const review = await call('PATCH', `/v1/tech-packs/${id}`, { status: 'in_review' }, as(ben));
    expect(review.json().told).toBeUndefined();
    expect(await noticesFor(id)).toEqual([ben]);
  });

  it('with nobody assigned it reaches the studio’s owner and admins — not the sender, not a disabled admin, not other designers', async () => {
    const r = await call('POST', `/v1/projects/${projectId}/tech-packs`, { title: 'Crown, repaired', send: true }, as(ada));
    expect(r.statusCode, r.body).toBe(201);
    const id = r.json().pack.id as string;
    expect(r.json().told).toEqual({ audience: 'admins', people: [{ id: olu, name: 'Olu Reyes' }] });
    expect(await noticesFor(id)).toEqual([olu]);
    expect(await waiting(olu)).toContain(id);
    for (const other of [ada, ana, ben]) expect(await waiting(other)).not.toContain(id);
    // A designer's unassigned send reaches both the owner and the admin.
    const s = await call('POST', `/v1/projects/${projectId}/tech-packs`, { title: 'Sash, dyed', send: true }, as(ana));
    const sid = s.json().pack.id as string;
    expect(s.json().told.audience).toBe('admins');
    expect((s.json().told.people as { id: string }[]).map((p) => p.id).sort()).toEqual([ada, olu].sort());
    expect(await noticesFor(sid)).toEqual([ada, olu].sort());
    expect(await waiting(ada)).toContain(sid);
    expect(await noticesFor(sid)).not.toContain(dee);
  });

  it('assigned to its own sender, it is sent and nobody is told — and the answer says so', async () => {
    const r = await call('POST', `/v1/projects/${projectId}/tech-packs`, { title: 'Gloves', assignedTo: ana, send: true });
    expect(r.statusCode, r.body).toBe(201);
    const id = r.json().pack.id as string;
    expect(r.json().pack.status).toBe('sent');
    expect(r.json().told).toEqual({ audience: 'assignee', people: [] });
    expect(await noticesFor(id)).toEqual([]);
    expect(await waiting(ana)).not.toContain(id);
  });

  it('another org’s members are never told and never see it waiting', async () => {
    const r = await call('POST', `/v1/projects/${projectId}/tech-packs`, { title: 'Belt', send: true });
    const id = r.json().pack.id as string;
    const leaked = await owner<{ n: number }[]>`
      select count(*)::int as n from notifications where kind = 'tech-pack' and org_id <> ${ORG}::uuid`;
    expect(leaked[0]?.n).toBe(0);
    const theirs = await call('GET', '/v1/needs-me', undefined, as(outsider, OTHER));
    expect(theirs.statusCode).toBe(200);
    expect(((theirs.json() as { sources: { key: string; items: { id: string | null }[] }[] }).sources.find((s) => s.key === 'techpacks')?.items ?? []).map((i) => i.id)).not.toContain(id);
  });
});
