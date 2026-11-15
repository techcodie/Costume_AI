/**
 * THE WORKSHOP'S DESK (Update 3, Prompt 4b, D8 = A) — the boundary first, then
 * what the desk does.
 *
 * The boundary is the whole point of D8 = A: a link a member issues admits a
 * workshop to /v1/tailor/* and to nothing else; a member is never admitted
 * there; one workshop never reads another's request; a revoked link stops on
 * the next request; and every wrong link gets the same reply. Requests are found
 * by id, never by position.
 */
import { createHash } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { LINK_REFUSED } from '../src/routes/tailor-enter.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c4c4';
const FP1 = 'fp0d1';

let app: FastifyInstance;
let owner: postgres.Sql;
let alice = '';
let vera = '';
let projectId = '';
let otherProjectId = '';
let vendorA = '';
let vendorB = '';
let vesna = '';
let requestA = '';
let requestB = '';
let deskA = '';
let deskB = '';

const PNG = Uint8Array.from(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64'));

const member = (sub: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': ORG });
const desk = (token: string) => ({ authorization: `Bearer ${token}` });
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
const as = (headers: Record<string, string>, method: Method, url: string, payload?: unknown) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

/** Issue a link as Alice and open the desk with it; the workshop's token. */
async function openDesk(vendorId: string, label: string): Promise<{ token: string; linkId: string; secret: string }> {
  const issued = await as(member(alice), 'POST', `/v1/vendors/${vendorId}/access-links`, { label });
  expect(issued.statusCode, issued.body).toBe(201);
  const { token: link, link: row } = issued.json() as { token: string; link: { id: string } };
  const entered = await app.inject({ method: 'POST', url: '/v1/tailor/enter', payload: { token: link } });
  expect(entered.statusCode, entered.body).toBe(200);
  return { token: (entered.json() as { token: string }).token, linkId: row.id, secret: link.split('.')[1] ?? '' };
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Desk Co')`;
  const [a] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('alice@desk.test', 'Alice Ferro') returning id`;
  const [v] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('vera@desk.test', 'Vera Lind') returning id`;
  alice = a?.id ?? ''; vera = v?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${alice}::uuid, 'designer'), (${ORG}, ${vera}::uuid, 'viewer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Harbour Lights') returning id`;
  const [q] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'The Quiet Ward') returning id`;
  projectId = p?.id ?? ''; otherProjectId = q?.id ?? '';
  const [s] = await owner<{ id: string }[]>`
    insert into scripts (org_id, project_id, sha256, source_format, parser_version)
    values (${ORG}, ${projectId}, ${'d'.repeat(64)}, 'fountain', 'test') returning id`;
  const [scene] = await owner<{ id: string }[]>`
    insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint,
      slug_occurrence, slug, location_parts, body, boundary_rule_id)
    values (${ORG}, ${projectId}, ${s?.id ?? ''}, 0, '1000', ${FP1}, ${`s-${FP1}`}, 0, 'INT. DOCK OFFICE - DAY',
      ${owner.array(['DOCK'])}, 'Rain on the glass.', 'slug.intext.v1') returning id`;
  const [c] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}, 'VESNA', 'Vesna') returning id`;
  vesna = c?.id ?? '';
  await owner`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
    values (${ORG}, ${scene?.id ?? ''}, ${vesna}, 'VESNA', true, true, 2)`;
  const [va] = await owner<{ id: string }[]>`insert into vendors (org_id, name, city, created_by) values (${ORG}, 'Needle Row', 'Mumbai', ${alice}::uuid) returning id`;
  const [vb] = await owner<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${ORG}, 'Hem and Hollow', ${alice}::uuid) returning id`;
  vendorA = va?.id ?? ''; vendorB = vb?.id ?? '';
  // One request from Alice to each workshop. A's names Vesna and carries a budget line for her.
  for (const [vendorId, subject] of [[vendorA, 'Greatcoat for Vesna'], [vendorB, 'Capes for the chorus']] as const) {
    const [r] = await owner<{ id: string }[]>`
      insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
      values (${ORG}, ${projectId}, ${vendorId}, 'manual', ${subject}, 'new', ${alice}::uuid) returning id`;
    await owner`insert into tailor_request_messages (org_id, request_id, body, author_user_id)
      values (${ORG}, ${r?.id ?? ''}, ${`${subject}, please.`}, ${alice}::uuid)`;
    if (vendorId === vendorA) requestA = r?.id ?? ''; else requestB = r?.id ?? '';
  }
  await owner`insert into tailor_request_items (org_id, request_id, item_kind, character_id, sort_order)
    values (${ORG}, ${requestA}, 'character', ${vesna}, 0)`;
  // 2 garments × ₹1,500 = ₹3,000 for Vesna, sent with request A.
  await owner`insert into tailor_budget_lines (org_id, project_id, vendor_id, scene_key, character_id, garments,
      per_garment_minor, currency, request_id, created_by)
    values (${ORG}, ${projectId}, ${vendorA}, ${`p:${FP1}`}, ${vesna}, 2, 150000, 'INR', ${requestA}, ${alice}::uuid)`;
  await owner`insert into pom_definitions (org_id, name, code, description) values (${ORG}, 'Chest', 'chest', 'Around the fullest part.')`;

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
  deskA = (await openDesk(vendorA, 'Sent to the master tailor')).token;
  deskB = (await openDesk(vendorB, 'Sent to the cutter')).token;
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('issuing a link', () => {
  it('the secret is in the reply to the issue only; the table holds its SHA-256, and the list never shows it', async () => {
    const issued = await as(member(alice), 'POST', `/v1/vendors/${vendorA}/access-links`, { label: 'For the embroiderer' });
    expect(issued.statusCode, issued.body).toBe(201);
    const { token, path, link } = issued.json() as { token: string; path: string; link: { id: string; state: string } };
    expect(token).toMatch(new RegExp(`^${ORG}\\.[A-Za-z0-9_-]{43}$`));
    expect(path).toBe(`/tailor/enter?t=${encodeURIComponent(token)}`);
    expect(link.state).toBe('live');
    const secret = token.split('.')[1] ?? '';
    const [row] = await owner<{ token_sha256: string }[]>`select token_sha256 from vendor_access_links where id = ${link.id}`;
    expect(row?.token_sha256).toBe(createHash('sha256').update(secret).digest('hex'));
    const list = await as(member(alice), 'GET', `/v1/vendors/${vendorA}/access-links`);
    expect(list.statusCode).toBe(200);
    expect(list.body).not.toContain(secret);
  });

  it('a viewer reads the list and can neither issue a link nor revoke one', async () => {
    expect((await as(member(vera), 'GET', `/v1/vendors/${vendorA}/access-links`)).statusCode).toBe(200);
    expect((await as(member(vera), 'POST', `/v1/vendors/${vendorA}/access-links`, { label: 'Mine' })).statusCode).toBe(403);
    const { link } = (await as(member(alice), 'POST', `/v1/vendors/${vendorA}/access-links`, { label: 'Spare' })).json() as { link: { id: string } };
    expect((await as(member(vera), 'DELETE', `/v1/vendor-access-links/${link.id}`)).statusCode).toBe(403);
  });
});

describe('the way in', () => {
  it('a live link opens the desk, and the token says it is a workshop\'s', async () => {
    const { token } = await openDesk(vendorA, 'Second phone');
    const claims = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()) as Record<string, unknown>;
    expect(claims).toMatchObject({ kind: 'vendor', orgId: ORG, vendorId: vendorA });
    const me = await as(desk(token), 'GET', '/v1/tailor/me');
    expect(me.statusCode, me.body).toBe(200);
    expect(me.json()).toMatchObject({ workshop: { id: vendorA, name: 'Needle Row', city: 'Mumbai' } });
  });

  it('an unknown link, a malformed one, one naming another organisation and one with an extra field get the same reply', async () => {
    const { secret } = await openDesk(vendorA, 'Third phone');
    const replies = await Promise.all([
      { token: `${ORG}.${'x'.repeat(43)}` },
      { token: 'not-a-link' },
      { token: `b8b8b8b8-b8b8-4b8b-8b8b-b8b8b8b8b8b8.${secret}` },
      { token: `${ORG}.${secret}`, also: 'this' },
    ].map((payload) => app.inject({ method: 'POST', url: '/v1/tailor/enter', payload })));
    for (const r of replies) {
      expect(r.statusCode).toBe(401);
      expect(r.json()).toEqual(LINK_REFUSED);
    }
  });

  it('a revoked link\'s token is refused on its very next request', async () => {
    const { token, linkId } = await openDesk(vendorA, 'Lost phone');
    expect((await as(desk(token), 'GET', '/v1/tailor/me')).statusCode).toBe(200);
    const revoked = await as(member(alice), 'DELETE', `/v1/vendor-access-links/${linkId}`);
    expect(revoked.statusCode, revoked.body).toBe(200);
    expect(revoked.json()).toMatchObject({ link: { state: 'revoked', revokedBy: 'Alice Ferro' } });
    expect((await as(desk(token), 'GET', '/v1/tailor/me')).statusCode).toBe(401);
  });

  it('a retired workshop\'s links stop working', async () => {
    const [c] = await owner<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${ORG}, 'Old Loom', ${alice}::uuid) returning id`;
    const { token } = await openDesk(c?.id ?? '', 'Before retirement');
    await owner`update vendors set retired_at = now(), retired_reason = 'Closed down' where id = ${c?.id ?? ''}`;
    expect((await as(desk(token), 'GET', '/v1/tailor/me')).statusCode).toBe(401);
  });
});

describe('the boundary', () => {
  it('a workshop\'s token on a member route is 403', async () => {
    for (const url of ['/v1/vendors', `/v1/projects/${projectId}/tailor-requests`, `/v1/tailor-requests/${requestA}`]) {
      expect((await as(desk(deskA), 'GET', url)).statusCode, url).toBe(403);
    }
  });

  it('a member\'s token on a desk route is 403', async () => {
    for (const url of ['/v1/tailor/inbox', '/v1/tailor/me', '/v1/tailor/private-clients']) {
      expect((await as(member(alice), 'GET', url)).statusCode, url).toBe(403);
    }
  });

  it('workshop A cannot read, answer, move or cost workshop B\'s request — each a 404, like a request that does not exist', async () => {
    const unknown = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5';
    for (const id of [requestB, unknown]) {
      expect((await as(desk(deskA), 'GET', `/v1/tailor/requests/${id}`)).statusCode).toBe(404);
      expect((await as(desk(deskA), 'POST', `/v1/tailor/requests/${id}/messages`, { body: 'Ours now' })).statusCode).toBe(404);
      expect((await as(desk(deskA), 'PATCH', `/v1/tailor/requests/${id}`, { status: 'done' })).statusCode).toBe(404);
      expect((await as(desk(deskA), 'GET', `/v1/tailor/cost-sheets/${id}`)).statusCode).toBe(404);
    }
    const inbox = (await as(desk(deskA), 'GET', '/v1/tailor/inbox')).json() as { requests: { id: string }[] };
    expect(inbox.requests.map((r) => r.id)).toContain(requestA);
    expect(inbox.requests.map((r) => r.id)).not.toContain(requestB);
  });

  it('one workshop\'s private clients are not another\'s', async () => {
    const made = await as(desk(deskA), 'POST', '/v1/tailor/private-clients', { name: 'A wedding party', city: 'Pune' });
    expect(made.statusCode, made.body).toBe(201);
    const mine = (await as(desk(deskA), 'GET', '/v1/tailor/private-clients')).json() as { items: { name: string }[] };
    expect(mine.items.map((c) => c.name)).toContain('A wedding party');
    const theirs = (await as(desk(deskB), 'GET', '/v1/tailor/private-clients')).json() as { items: { name: string }[] };
    expect(theirs.items).toEqual([]);
  });
});

describe('the desk', () => {
  it('a reply moves a new request to in progress, and the designer reads it as the workshop\'s', async () => {
    const r = await as(desk(deskA), 'POST', `/v1/tailor/requests/${requestA}/messages`, { body: 'Toile cut; fitting Friday.' });
    expect(r.statusCode, r.body).toBe(201);
    const seen = (await as(member(alice), 'GET', `/v1/tailor-requests/${requestA}`)).json() as {
      request: { status: string }; messages: { body: string; author: { kind: string; name: string } }[];
    };
    expect(seen.request.status).toBe('in_progress');
    const reply = seen.messages.find((m) => m.body === 'Toile cut; fitting Friday.');
    expect(reply?.author).toEqual({ kind: 'workshop', name: 'Needle Row' });
  });

  it('a gallery photo goes up through the desk, and a reply can carry it from the gallery', async () => {
    const sha256 = createHash('sha256').update(PNG).digest('hex');
    const presigned = await as(desk(deskA), 'POST', '/v1/tailor/uploads', { sha256 });
    expect(presigned.statusCode, presigned.body).toBe(200);
    const { url, projectId: into } = presigned.json() as { url: string; projectId: string };
    // The only production that has sent workshop A a request.
    expect(into).toBe(projectId);
    expect((await fetch(url, { method: 'PUT', body: PNG })).ok).toBe(true);
    const made = await as(desk(deskA), 'POST', '/v1/tailor/gallery', { title: 'Zardozi cuff', sha256, mediaType: 'image/png', projectId: into });
    expect(made.statusCode, made.body).toBe(201);
    const piece = (made.json() as { products: { id: string; title: string; imageUrl: string | null }[] }).products
      .find((p) => p.title === 'Zardozi cuff');
    expect(piece?.imageUrl ?? null).not.toBeNull();
    const r = await as(desk(deskA), 'POST', `/v1/tailor/requests/${requestA}/messages`, { body: 'Like this cuff?', galleryItemIds: [piece?.id ?? ''] });
    expect(r.statusCode, r.body).toBe(201);
    const sent = (r.json() as { messages: { body: string; files: { fileName: string; mediaType: string }[] }[] }).messages
      .find((m) => m.body === 'Like this cuff?');
    expect(sent?.files).toEqual([expect.objectContaining({ fileName: 'Zardozi cuff.png', mediaType: 'image/png' })]);
    // Another workshop cannot attach it.
    expect((await as(desk(deskB), 'POST', `/v1/tailor/requests/${requestB}/messages`, { body: 'Mine?', galleryItemIds: [piece?.id ?? ''] })).statusCode).toBe(404);
  });

  it('the desk says when its organisation is sample data, as every member screen does', async () => {
    expect((await as(desk(deskA), 'GET', '/v1/tailor/me')).json()).toMatchObject({ demo: false });
    await owner`update orgs set source = 'demo' where id = ${ORG}`;
    try {
      expect((await as(desk(deskA), 'GET', '/v1/tailor/me')).json()).toMatchObject({ demo: true });
    } finally {
      await owner`update orgs set source = 'user' where id = ${ORG}`;
    }
  });

  it('a reply that sets the status keeps the status it set', async () => {
    const r = await as(desk(deskB), 'POST', `/v1/tailor/requests/${requestB}/messages`, { body: '₹42,000 for six.', status: 'quoted' });
    expect(r.statusCode, r.body).toBe(201);
    expect((r.json() as { request: { status: string } }).request.status).toBe('quoted');
  });

  it('a manual job is only for a production that works with the workshop', async () => {
    expect((await as(desk(deskA), 'POST', '/v1/tailor/requests', { projectId: otherProjectId, subject: 'Hem a coat' })).statusCode).toBe(404);
    const made = await as(desk(deskA), 'POST', '/v1/tailor/requests', { projectId, subject: 'Alter two waistcoats', dueOn: '2026-12-02' });
    expect(made.statusCode, made.body).toBe(201);
    const { requestId } = made.json() as { requestId: string };
    const seen = (await as(member(alice), 'GET', `/v1/tailor-requests/${requestId}`)).json() as {
      request: { kind: string; sender: { kind: string } }; messages: { body: string }[];
    };
    expect(seen.request).toMatchObject({ kind: 'manual', sender: { kind: 'workshop' } });
    expect(seen.messages.map((m) => m.body)).toEqual(['Job added manually: Alter two waistcoats']);
  });

  it('a gallery piece the workshop adds is the workshop\'s, and the designer\'s catalogue shows it', async () => {
    const made = await as(desk(deskA), 'POST', '/v1/tailor/gallery', {
      title: 'Officer greatcoat', category: 'Coat', madeFor: 'Movie', costMinor: 1850000, priceMinor: 4100000, currency: 'INR',
    });
    expect(made.statusCode, made.body).toBe(201);
    const [row] = await owner<{ created_by: string | null; created_by_vendor: boolean }[]>`
      select created_by, created_by_vendor from library_items where vendor_id = ${vendorA} and title = 'Officer greatcoat'`;
    expect(row).toEqual({ created_by: null, created_by_vendor: true });
    const catalogue = (await as(member(alice), 'GET', `/v1/vendors/${vendorA}/catalogue`)).json() as { products: { title: string }[] };
    expect(catalogue.products.map((p) => p.title)).toContain('Officer greatcoat');
  });

  it('each piece says who added it — the workshop, or the member by name — on the desk and in the designer\'s catalogue alike', async () => {
    const byShop = await as(desk(deskA), 'POST', '/v1/tailor/gallery', { title: 'Sash, gold fringe (by the workshop)' });
    expect(byShop.statusCode, byShop.body).toBe(201);
    const byMember = await as(member(alice), 'POST', `/v1/vendors/${vendorA}/work`, { title: 'Sash, plain (by a member)' });
    expect(byMember.statusCode, byMember.body).toBe(201);
    type Piece = { title: string; createdBy: string | null; byWorkshop: boolean };
    const catalogue = (await as(member(alice), 'GET', `/v1/vendors/${vendorA}/catalogue`)).json() as { products: Piece[] };
    const gallery = (await as(desk(deskA), 'GET', '/v1/tailor/gallery')).json() as { products: Piece[] };
    for (const products of [catalogue.products, gallery.products]) {
      expect(products.find((p) => p.title === 'Sash, gold fringe (by the workshop)')).toMatchObject({ createdBy: null, byWorkshop: true });
      // Never credited to the workshop, and never to the member who issued its link: the one who added it.
      expect(products.find((p) => p.title === 'Sash, plain (by a member)')).toMatchObject({ createdBy: 'Alice Ferro', byWorkshop: false });
    }
  });

  it('the details the workshop writes on its desk are what the designer reads on its profile, and nothing else of the row is writable', async () => {
    const details = { city: 'Pune', phone: '+91 20 2555 0101', email: 'desk@needle.test', about: 'Three generations of period and ceremonial work.' };
    const saved = await as(desk(deskA), 'PATCH', '/v1/tailor/me', details);
    expect(saved.statusCode, saved.body).toBe(200);
    const list = (await as(member(alice), 'GET', '/v1/vendors')).json() as { vendors: { id: string; city: string | null; phone: string | null; email: string | null; about: string | null }[] };
    expect(list.vendors.find((v) => v.id === vendorA)).toMatchObject(details);
    expect((await as(desk(deskA), 'PATCH', '/v1/tailor/me', { name: 'Renamed by the desk' })).statusCode).toBe(400);
    expect((await as(desk(deskA), 'PATCH', '/v1/tailor/me', { email: 'not an address' })).statusCode).toBe(400);
    const [row] = await owner<{ name: string; email: string | null }[]>`select name, email from vendors where id = ${vendorA}`;
    expect(row?.email).toBe('desk@needle.test');
    expect(row?.name).not.toBe('Renamed by the desk');
  });

  it('the workshop\'s categories and services replace its old ones, and a kept tag keeps who added it', async () => {
    await owner`insert into vendor_tags (org_id, vendor_id, kind, tag, created_by) values (${ORG}, ${vendorA}, 'category', 'Coats', ${alice}::uuid)`;
    const put = await as(desk(deskA), 'PUT', '/v1/tailor/tags', { categories: ['Coats', 'Uniforms'], services: ['Stitching'] });
    expect(put.statusCode, put.body).toBe(200);
    expect(put.json()).toEqual({ categories: ['Coats', 'Uniforms'], services: ['Stitching'] });
    const rows = await owner<{ tag: string; created_by: string | null; created_by_vendor: boolean }[]>`
      select tag, created_by, created_by_vendor from vendor_tags where vendor_id = ${vendorA} order by tag`;
    expect(rows).toEqual([
      { tag: 'Coats', created_by: alice, created_by_vendor: false },
      { tag: 'Stitching', created_by: null, created_by_vendor: true },
      { tag: 'Uniforms', created_by: null, created_by_vendor: true },
    ]);
  });

  it('clientele: a character from a request with its budget-line value, and links only from the workshop\'s own productions', async () => {
    const c = (await as(desk(deskA), 'GET', '/v1/tailor/clientele')).json() as {
      fromCostumeAI: { characterId: string; name: string; requests: number; value: { minor: number; currency: string } | null }[];
    };
    // 2 garments × ₹1,500 = ₹3,000, from the one budget line sent with request A.
    expect(c.fromCostumeAI.find((x) => x.characterId === vesna)).toMatchObject({ name: 'Vesna', requests: 1, value: { minor: 300000, currency: 'INR' } });
    expect((await as(desk(deskA), 'POST', '/v1/tailor/clientele/link', { projectId: otherProjectId, characterId: vesna })).statusCode).toBe(404);
  });

  it('a note locks only with something in it, cannot be changed or deleted while locked, and unlocks', async () => {
    const blank = (await as(desk(deskA), 'POST', '/v1/tailor/notes', {})).json() as { note: { id: string } };
    expect((await as(desk(deskA), 'POST', `/v1/tailor/notes/${blank.note.id}/lock`)).statusCode).toBe(400);
    const made = await as(desk(deskA), 'POST', '/v1/tailor/notes', { title: 'Cutting list', projectId, sceneKey: `p:${FP1}`, characterId: vesna });
    expect(made.statusCode, made.body).toBe(201);
    const id = (made.json() as { note: { id: string } }).note.id;
    expect((await as(desk(deskA), 'POST', `/v1/tailor/notes/${id}/lock`)).json()).toMatchObject({ note: { title: 'Cutting list' } });
    expect((await as(desk(deskA), 'PATCH', `/v1/tailor/notes/${id}`, { body: 'Changed' })).statusCode).toBe(409);
    expect((await as(desk(deskA), 'DELETE', `/v1/tailor/notes/${id}`)).statusCode).toBe(409);
    expect((await as(desk(deskA), 'POST', `/v1/tailor/notes/${id}/unlock`)).json()).toMatchObject({ note: { lockedAt: null } });
    // A scene must be one of the note's production's.
    expect((await as(desk(deskA), 'PATCH', `/v1/tailor/notes/${id}`, { sceneKey: 'p:nowhere' })).statusCode).toBe(404);
  });

  it('a proposal\'s total is its lines\' sum, and sending it lands on the open request a member sent', async () => {
    const made = await as(desk(deskA), 'POST', '/v1/tailor/proposals', {
      title: 'Ball waistcoats', clientName: 'Alice Ferro', projectId, deliveryDays: 12, currency: 'INR',
      lines: [{ style: 'Waistcoat', quantity: 2, rateMinor: 250000 }, { style: 'Cravat', quantity: 2, rateMinor: 40000 }],
    });
    expect(made.statusCode, made.body).toBe(201);
    const proposal = (made.json() as { proposal: { id: string; total: { minor: number } } }).proposal;
    // 2 × ₹2,500 + 2 × ₹400 = ₹5,800.
    expect(proposal.total.minor).toBe(580000);
    const sent = await as(desk(deskA), 'POST', `/v1/tailor/proposals/${proposal.id}/send`);
    expect(sent.statusCode, sent.body).toBe(200);
    // Request A is the only open request a member sent this workshop from that production; the manual job is the workshop's own.
    expect((sent.json() as { requestId: string }).requestId).toBe(requestA);
    const seen = (await as(member(alice), 'GET', `/v1/tailor-requests/${requestA}`)).json() as { messages: { body: string }[] };
    expect(seen.messages.some((m) => m.body.includes('Total: ₹5,800'))).toBe(true);
    expect((await as(desk(deskA), 'POST', `/v1/tailor/proposals/${proposal.id}/send`)).statusCode).toBe(409);
  });

  it('the cost sheet suggests rows, totals what is entered, and sharing sends the summary and never the breakup', async () => {
    const before = (await as(desk(deskA), 'GET', `/v1/tailor/cost-sheets/${requestA}`)).json() as {
      saved: boolean; lines: { label: string; budgetMinor: number | null; totalMinor: number }[];
    };
    expect(before.saved).toBe(false);
    expect(before.lines).toEqual([expect.objectContaining({ label: 'Vesna — 2 garments', budgetMinor: 300000, totalMinor: 0 })]);
    const put = await as(desk(deskA), 'PUT', `/v1/tailor/cost-sheets/${requestA}`, {
      currency: 'INR', lines: [{ label: 'Greatcoat', budgetMinor: 300000, heads: { master: 50000, stitching: 100000, raw_material: 200000 } }],
    });
    expect(put.statusCode, put.body).toBe(200);
    // 500 + 1,000 + 2,000 = ₹3,500 against ₹3,000: over by ₹500.
    expect(put.json()).toMatchObject({
      saved: true,
      lines: [expect.objectContaining({ totalMinor: 350000, overBudget: true })],
      kpis: { designerBudget: { minor: 300000, currency: 'INR' }, yourCostMinor: 350000, marginMinor: -50000, styles: 1 },
    });
    const shared = await as(desk(deskA), 'POST', `/v1/tailor/cost-sheets/${requestA}/share`);
    expect(shared.statusCode, shared.body).toBe(201);
    expect((shared.json() as { body: string }).body).toBe('Costing done for 1 style — total ₹3,500. Detailed breakup available on request.');
    const seen = (await as(member(alice), 'GET', `/v1/tailor-requests/${requestA}`)).json() as { messages: { body: string }[] };
    expect(seen.messages.map((m) => m.body).join('\n')).not.toMatch(/Stitching|Raw material|₹1,000|₹2,000/);
  });

  it('the glossary is read on the desk and written nowhere on it', async () => {
    const g = (await as(desk(deskA), 'GET', '/v1/tailor/glossary')).json() as { measurements: { name: string; description: string | null }[] };
    expect(g.measurements).toEqual([expect.objectContaining({ name: 'Chest', description: 'Around the fullest part.' })]);
    expect((await as(desk(deskA), 'POST', '/v1/tailor/glossary', { name: 'Waist' })).statusCode).toBe(404);
  });
});
