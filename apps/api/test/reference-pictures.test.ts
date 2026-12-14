/**
 * Sir's reference-only pictures (14 December 2026; 0227): the consent form, Pinterest shown by Pinterest, and the
 * portal refusing a picture that has been on a mood board or in the Image workspace — on every public route, in this
 * studio or another, and through whatever the AI made from one.
 */
import { createHash } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { NOT_PINTEREST, pinterestLink, resolveShortLink, SHORT_LINK, shortLinkCode } from '../src/moodboards/pinterest-url.js';
import { defaultNetDeps } from '../src/moodboards/link-import/net.js';
import { startFake, type FakeServer } from './fake-pinterest.js';
import { REFERENCE_CONSENT_VERSION } from '../src/routes/reference-pictures.js';
import { createS3Storage, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const STUDIO = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7';
const FREE = 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b7b7';
const HOME = 'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c7c7';
const REFUSAL = 'This picture has been on a mood board or in the Image workspace. Those pictures are for reference only and cannot be published on the portal.';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, { id: string; org: string }> = {};
let project = '';
let board = '';

const h = (who: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who]?.id ?? '' })}`, 'x-org-id': users[who]?.org ?? '' });
const call = (who: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, headers: h(who), ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }) });
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

/** A tiny PNG whose last byte makes it a different picture. */
const png = (seed: number): Buffer => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('0000000d49484452000000010000000108060000001f15c489', 'hex'), Buffer.from([seed])]);
const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
/** A picture file in an org, as the studio's file store keeps one. */
const file = (org: string, who: string, digest: string) => one(owner<{ id: string }[]>`
  insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
  values (${org}, 'picture', ${`orgs/${org}/projects/org/${digest}`}, ${digest}, 10, 'image/png', 'p.png', ${users[who]?.id ?? ''}::uuid) returning id`);
/** Put a picture on the studio's mood board, as an upload does (the trigger, not this test, marks it). */
const onMoodboard = (digest: string) => owner`
  insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
  values (${STUDIO}, ${board}::uuid, ${`orgs/${STUDIO}/projects/${project}/${digest}`}, ${digest}, 10, 'image/png', ${users['designer']?.id ?? ''}::uuid)`;

/** pin.it codes as these tests play them: where each one leads, as Pinterest's shortener answers. */
const SHORT: Record<string, string> = {
  P4242: 'https://www.pinterest.com/pin/4242/sent/?invite_code=x&sender=y',
  P5151: 'https://www.pinterest.com/pin/5151/',
  Brd1: 'https://in.pinterest.com/costume_maker/long-capes/?invite_code=abc',
  '3xAbCd': 'https://www.pinterest.com/',
};
const asked: string[] = [];
async function follow(code: string): Promise<string | null> {
  asked.push(code);
  if (code === 'Boom') throw new Error('Pinterest did not answer');
  return SHORT[code] ?? null;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${STUDIO}, ${STUDIO}, 'Costume House'), (${FREE}, ${FREE}, 'Vesna Studio'), (${HOME}, ${HOME}, 'Platform Home')`;
  for (const [who, org, role, persona, admin] of [
    ['designer', STUDIO, 'owner', 'designer', false], ['colleague', STUDIO, 'designer', 'designer', false], ['viewer', STUDIO, 'viewer', 'designer', false],
    ['freelancer', FREE, 'owner', 'freelancer', false], ['boss', HOME, 'owner', 'designer', true],
  ] as const) {
    const id = await one(owner<{ id: string }[]>`insert into users (email, display_name, persona, is_platform_admin, email_verified_at)
      values (${`${who}@reference.test`}, ${who}, ${persona}, ${admin}, now()) returning id`);
    users[who] = { id, org };
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${id}::uuid, ${role})`;
  }
  await owner`select set_config('app.current_org', ${STUDIO}, false)`;
  project = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${STUDIO}, 'A feature') returning id`);
  const character = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
    values (${STUDIO}, ${project}, 'VESNA', 'Vesna') returning id`);
  board = await one(owner<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${STUDIO}, ${project}, 'character', ${character}::uuid, 'Vesna', ${users['designer']?.id ?? ''}::uuid) returning id`);
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example', pinterestShortLinks: follow });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the consent form', () => {
  it('is asked once per person: not accepted, then accepted with its time, and a colleague is still asked', async () => {
    const before = await call('designer', 'GET', '/v1/reference-consent');
    expect(before.json()).toEqual({ version: REFERENCE_CONSENT_VERSION, accepted: false, acceptedAt: null, name: 'designer' });
    const yes = await call('designer', 'POST', '/v1/reference-consent', { version: REFERENCE_CONSENT_VERSION });
    expect(yes.statusCode, yes.body).toBe(201);
    const acceptedAt = (yes.json() as { acceptedAt: string }).acceptedAt;
    expect(Date.parse(acceptedAt)).not.toBeNaN();
    expect((await call('designer', 'GET', '/v1/reference-consent')).json()).toEqual({ version: REFERENCE_CONSENT_VERSION, accepted: true, acceptedAt, name: 'designer' });
    // Accepting again keeps the first time: it is a record of when they agreed.
    expect((await call('designer', 'POST', '/v1/reference-consent', { version: REFERENCE_CONSENT_VERSION })).json()).toMatchObject({ acceptedAt });
    expect((await call('colleague', 'GET', '/v1/reference-consent')).json()).toMatchObject({ accepted: false });
  });

  it('refuses words the person was not shown', async () => {
    const r = await call('colleague', 'POST', '/v1/reference-consent', { version: '2020-01-01' });
    expect(r.statusCode).toBe(409);
    expect((await call('colleague', 'GET', '/v1/reference-consent')).json()).toMatchObject({ accepted: false });
  });

  it('cannot be edited or taken back by the application role', async () => {
    const app_ = postgres(APP_URL, { max: 1, onnotice: () => {} });
    try {
      for (const write of ['delete from reference_consents', `update reference_consents set version = '2026-12-15'`]) {
        await expect(app_.begin(async (tx) => {
          await tx`select set_config('app.current_org', ${STUDIO}, true)`;
          await tx.unsafe(write);
        })).rejects.toMatchObject({ code: '42501' });
      }
    } finally {
      await app_.end({ timeout: 5 });
    }
  });
});

describe('a Pinterest link, as the embed draws it', () => {
  it.each([
    ['https://www.pinterest.com/pin/99360735500167749/', 'pin', 'https://www.pinterest.com/pin/99360735500167749/'],
    ['pinterest.com/pin/99360735500167749', 'pin', 'https://www.pinterest.com/pin/99360735500167749/'],
    ['https://in.pinterest.com/pin/red-wool-coat--99360735500167749/?utm=x#y', 'pin', 'https://www.pinterest.com/pin/99360735500167749/'],
    ['https://www.pinterest.co.uk/costumelab/period-coats/', 'board', 'https://www.pinterest.com/costumelab/period-coats/'],
    ['https://www.pinterest.com/costumelab/period-coats/collars/', 'board', 'https://www.pinterest.com/costumelab/period-coats/'],
    ['https://www.pinterest.com/costumelab/', 'profile', 'https://www.pinterest.com/costumelab/'],
    ['https://www.pinterest.com/costumelab/_saved/', 'profile', 'https://www.pinterest.com/costumelab/'],
    ['Check out this Pin on Pinterest https://in.pinterest.com/pin/red-coat--99360735500167749/sent/?invite_code=abc.', 'pin', 'https://www.pinterest.com/pin/99360735500167749/'],
    ['See (www.pinterest.com/costumelab/period-coats/), please', 'board', 'https://www.pinterest.com/costumelab/period-coats/'],
  ])('%s is a %s at %s', (raw, kind, url) => {
    expect(pinterestLink(raw)).toEqual({ ok: true, kind, url });
  });

  it.each([
    ['https://pin.it/3xAbCd', SHORT_LINK],
    ['Check out this Pin on Pinterest https://pin.it/3xAbCd', SHORT_LINK],
    ['https://www.pinterest.com/pin/123/sent/more/', NOT_PINTEREST],
    ['a coat I like', NOT_PINTEREST],
    ['https://pinterest.example.com/pin/1/', NOT_PINTEREST],
    ['https://www.pinterest.com.evil.test/pin/1/', NOT_PINTEREST],
    ['https://www.pinterest.com/search/pins/?q=coat', NOT_PINTEREST],
    ['https://www.pinterest.com/ideas/coats/123/', NOT_PINTEREST],
    ['https://www.pinterest.com/pin/not-a-number/', NOT_PINTEREST],
    ['javascript:alert(1)', NOT_PINTEREST],
    ['', NOT_PINTEREST],
  ])('%s is refused', (raw, error) => {
    expect(pinterestLink(raw)).toEqual({ ok: false, error });
  });
});

describe('Pinterest links kept by a person and on a board', () => {
  it('a person keeps pins, boards and profiles on their own tab, once each, and sees only their own', async () => {
    const pin = await call('designer', 'POST', '/v1/pinterest-links', { url: 'https://in.pinterest.com/pin/99360735500167749/' });
    expect(pin.statusCode, pin.body).toBe(201);
    expect(pin.json()).toMatchObject({ kind: 'pin', url: 'https://www.pinterest.com/pin/99360735500167749/', mine: true });
    expect((await call('designer', 'POST', '/v1/pinterest-links', { url: 'https://www.pinterest.com/costumelab/period-coats/' })).statusCode).toBe(201);
    const again = await call('designer', 'POST', '/v1/pinterest-links', { url: 'pinterest.com/pin/99360735500167749' });
    expect(again.statusCode).toBe(409);
    // A pin.it link that leads to Pinterest's home page names nothing, and is refused with the way round it.
    const short = await call('designer', 'POST', '/v1/pinterest-links', { url: 'https://pin.it/3xAbCd' });
    expect(short.statusCode).toBe(400);
    expect(short.json()).toEqual({ error: SHORT_LINK });
    const mine = (await call('designer', 'GET', '/v1/pinterest-links')).json() as { links: { url: string }[] };
    expect(mine.links.map((l) => l.url)).toEqual(['https://www.pinterest.com/pin/99360735500167749/', 'https://www.pinterest.com/costumelab/period-coats/']);
    expect((await call('colleague', 'GET', '/v1/pinterest-links')).json()).toEqual({ links: [] });
  });

  it('only its person removes a link from their own tab', async () => {
    const r = await call('designer', 'POST', '/v1/pinterest-links', { url: 'https://www.pinterest.com/costumelab/' });
    const id = (r.json() as { id: string }).id;
    expect((await call('colleague', 'DELETE', `/v1/pinterest-links/${id}`)).statusCode).toBe(403);
    expect((await call('designer', 'DELETE', `/v1/pinterest-links/${id}`)).statusCode).toBe(204);
  });

  it('a board shows its Pinterest board to the whole team; a viewer cannot add one', async () => {
    const b = await call('designer', 'POST', '/v1/reference-boards', { name: 'Coats' });
    expect(b.statusCode, b.body).toBe(201);
    const boardId = (b.json() as { id: string }).id;
    expect((await call('viewer', 'POST', '/v1/pinterest-links', { url: 'https://www.pinterest.com/costumelab/period-coats/', board: boardId })).statusCode).toBe(403);
    const added = await call('designer', 'POST', '/v1/pinterest-links', { url: 'https://www.pinterest.com/costumelab/period-coats/', board: boardId });
    expect(added.statusCode, added.body).toBe(201);
    const seen = (await call('viewer', 'GET', `/v1/pinterest-links?board=${boardId}`)).json() as { links: { kind: string; mine: boolean }[] };
    expect(seen.links).toHaveLength(1);
    expect(seen.links[0]).toMatchObject({ kind: 'board', mine: false });
    // A link kept on a board is not on anybody's own tab: the designer's tab still holds the pin and the board kept there.
    expect(((await call('designer', 'GET', '/v1/pinterest-links')).json() as { links: unknown[] }).links).toHaveLength(2);
  });

  it('a pin.it link, as the phone app copies it, is kept as the pin or board it leads to', async () => {
    asked.length = 0;
    const pin = await call('designer', 'POST', '/v1/pinterest-links', { url: 'Check out this Pin on Pinterest https://pin.it/P4242' });
    expect(pin.statusCode, pin.body).toBe(201);
    expect(pin.json()).toMatchObject({ kind: 'pin', url: 'https://www.pinterest.com/pin/4242/' });
    const board = await call('designer', 'POST', '/v1/pinterest-links', { url: 'pin.it/Brd1' });
    expect(board.statusCode, board.body).toBe(201);
    expect(board.json()).toMatchObject({ kind: 'board', url: 'https://www.pinterest.com/costume_maker/long-capes/' });
    // The same pin by its short link and by its address is one link.
    const again = await call('designer', 'POST', '/v1/pinterest-links', { url: 'https://www.pinterest.com/pin/4242/' });
    expect(again.statusCode).toBe(409);
    // Pinterest not answering, or a code it does not know, is the way round it — never a 500, never a stored pin.it.
    for (const url of ['https://pin.it/Boom', 'https://pin.it/Unknown9']) {
      const r = await call('designer', 'POST', '/v1/pinterest-links', { url });
      expect(r.statusCode, url).toBe(400);
      expect(r.json()).toEqual({ error: SHORT_LINK });
    }
    // Only a pin.it code is ever followed: a pasted pinterest.com address asks nobody.
    expect(asked).toEqual(['P4242', 'Brd1', 'Boom', 'Unknown9']);
    const stored = await owner<{ url: string }[]>`select url from pinterest_links where url like '%pin.it%'`;
    expect(stored).toEqual([]);
  });

  it('a pin kept on a board before 0227 says where its embed is, or null for a pin.it link', async () => {
    const b = await call('designer', 'POST', '/v1/reference-boards', { name: 'Pins' });
    const boardId = (b.json() as { id: string }).id;
    // The third is a pin.it link that leads to a pin: kept as that pin, so the embed draws it.
    for (const pinUrl of ['https://in.pinterest.com/pin/123456789/', 'https://pin.it/3xAbCd', 'https://pin.it/P5151']) {
      const r = await call('designer', 'POST', `/v1/reference-boards/${boardId}/items`, { kind: 'pin', pinUrl, consent: true, category: 'costume' });
      expect(r.statusCode, r.body).toBe(201);
    }
    const boards = (await call('designer', 'GET', '/v1/reference-boards')).json() as { boards: { id: string; items: { pinUrl: string; pinEmbed: string | null }[] }[] };
    const items = boards.boards.find((x) => x.id === boardId)?.items ?? [];
    expect(items).toHaveLength(3);
    const byUrl = new Map(items.map((i) => [i.pinUrl, i.pinEmbed]));
    expect(byUrl.get('https://in.pinterest.com/pin/123456789/')).toBe('https://www.pinterest.com/pin/123456789/');
    // One that leads nowhere is kept as pasted, and said in words.
    expect(byUrl.get('https://pin.it/3xAbCd')).toBeNull();
    expect(byUrl.get('https://www.pinterest.com/pin/5151/')).toBe('https://www.pinterest.com/pin/5151/');
  });
});

describe('the portal refuses a picture that has been on a mood board or in the Image workspace', () => {
  const portfolio = { name: 'Vesna Petrovic', role: 'Costume Illustrator', category: 'illustration', city: 'Mumbai, IN', caption: 'Period croquis.',
    bio: 'Illustrates costume designs.', years: 9, rateText: '₹3,500', ratePer: '/ design', tags: [], tools: [], skills: [], jobs: [], education: [],
    awards: [], testimonials: [], services: [], available: true, showContact: false };

  beforeAll(async () => {
    const saved = await call('freelancer', 'PUT', '/v1/community/mine', portfolio);
    expect(saved.statusCode, saved.body).toBeLessThan(300);
  });

  it('a Community work whose bytes were on ANOTHER studio\'s mood board is refused with its sentence; another picture is kept', async () => {
    const used = sha(png(1));
    await onMoodboard(used);
    const refused = await call('freelancer', 'POST', '/v1/community/mine/works', { fileId: await file(FREE, 'freelancer', used), title: 'A croquis' });
    expect(refused.statusCode, refused.body).toBe(409);
    expect(refused.json()).toEqual({ error: REFUSAL, code: 'reference_only' });
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from portfolio_works`;
    expect(n?.n).toBe(0);
    const kept = await call('freelancer', 'POST', '/v1/community/mine/works', { fileId: await file(FREE, 'freelancer', sha(png(2))), title: 'My own croquis' });
    expect(kept.statusCode, kept.body).toBe(201);
  });

  it('a picture taken off the mood board is still refused', async () => {
    const used = sha(png(3));
    await onMoodboard(used);
    await owner`delete from moodboard_images where content_hash = ${used}`;
    const r = await call('freelancer', 'POST', '/v1/community/mine/works', { fileId: await file(FREE, 'freelancer', used), title: 'Taken off' });
    expect(r.statusCode).toBe(409);
  });

  it('a picture the Image workspace drew from a brief is refused as a portrait', async () => {
    const reference = await file(STUDIO, 'designer', sha(png(4)));
    const drawnSha = sha(png(5));
    const drawn = await file(STUDIO, 'designer', drawnSha);
    const brief = await one(owner<{ id: string }[]>`insert into image_briefs (org_id, client_id, reference_file_id, created_by)
      values (${STUDIO}, 'brief-1', ${reference}::uuid, ${users['designer']?.id ?? ''}::uuid) returning id`);
    await owner`insert into image_generations (org_id, brief_id, file_id, model, size, prompt, created_by)
      values (${STUDIO}, ${brief}::uuid, ${drawn}::uuid, 'fake-image', '1024', 'A coat', ${users['designer']?.id ?? ''}::uuid)`;
    // The brief going away does not un-mark what was drawn from it.
    await owner`delete from image_generations where brief_id = ${brief}::uuid`;
    await owner`delete from image_briefs where id = ${brief}::uuid`;
    const r = await call('freelancer', 'PUT', '/v1/community/mine/portrait', { fileId: await file(FREE, 'freelancer', drawnSha) });
    expect(r.statusCode, r.body).toBe(409);
    expect((await call('freelancer', 'PUT', '/v1/community/mine/portrait', { fileId: await file(FREE, 'freelancer', sha(png(6))) })).statusCode).toBe(204);
  });

  it('a gig with a picture from a Pinterest mood board board is refused, and no gig is published', async () => {
    const b = await call('designer', 'POST', '/v1/reference-boards', { name: 'Gig refs' });
    const pic = await file(STUDIO, 'designer', sha(png(7)));
    const item = await call('designer', 'POST', `/v1/reference-boards/${(b.json() as { id: string }).id}/items`, { kind: 'image', fileId: pic, category: 'costume' });
    expect(item.statusCode, item.body).toBe(201);
    const [before] = await owner<{ n: number }[]>`select count(*)::int as n from public_leads`;
    const r = await call('designer', 'POST', '/v1/gigs', { title: 'Dressers for a shoot', role: 'Dresser', pictureFileIds: [pic] });
    expect(r.statusCode, r.body).toBe(409);
    expect(r.json()).toEqual({ error: REFUSAL, code: 'reference_only' });
    const [after] = await owner<{ n: number }[]>`select count(*)::int as n from public_leads`;
    expect(after?.n).toBe(before?.n);
  });

  it('a Marketplace listing picture that was on a mood board is refused', async () => {
    const listing = await call('designer', 'POST', '/v1/market/listings', { title: 'A coat', priceMinor: 500000, currency: 'INR', category: 'period', status: 'draft', sizes: ['M'] });
    expect(listing.statusCode, listing.body).toBe(201);
    const bytes = png(8);
    const digest = sha(bytes);
    await createS3Storage(TEST_STORAGE).put(storageKeyFor(STUDIO, project, digest), bytes, 'image/png');
    const url = `/v1/market/listings/${(listing.json() as { listing: { id: string } }).listing.id}/images?projectId=${project}`;
    await onMoodboard(digest);
    const r = await call('designer', 'POST', url, { title: 'Front', sha256: digest, mediaType: 'image/png' });
    expect(r.statusCode, r.body).toBe(409);
    expect(r.json()).toEqual({ error: REFUSAL, code: 'reference_only' });
    const other = png(9);
    await createS3Storage(TEST_STORAGE).put(storageKeyFor(STUDIO, project, sha(other)), other, 'image/png');
    expect((await call('designer', 'POST', url, { title: 'Back', sha256: sha(other), mediaType: 'image/png' })).statusCode).toBe(201);
  });

  it('the CMS refuses a mood board picture uploaded as an image for the site', async () => {
    const bytes = png(10);
    await onMoodboard(sha(bytes));
    const dataUrl = (b: Buffer): string => `data:image/png;base64,${b.toString('base64')}`;
    const r = await call('boss', 'POST', '/v1/admin/cms/images', { dataUrl: dataUrl(bytes), purpose: 'design' });
    expect(r.statusCode, r.body).toBe(409);
    expect(r.json()).toEqual({ error: REFUSAL, code: 'reference_only' });
    expect((await call('boss', 'POST', '/v1/admin/cms/images', { dataUrl: dataUrl(png(11)), purpose: 'design' })).statusCode).toBe(201);
  });
});

describe('following a pin.it short link (the guarded GET, through a stand-in Pinterest)', () => {
  let fake: FakeServer | null = null;
  afterAll(async () => { await fake?.close(); });
  const shortener = (to: string) => (host: string, path: string) => {
    if (host === 'pin.it' && path === '/AbC12xYz') return { status: 308, headers: { location: 'https://api.pinterest.com/url_shortener/AbC12xYz/redirect/' } };
    if (host === 'api.pinterest.com' && path === '/url_shortener/AbC12xYz/redirect/') return { status: 302, headers: { location: to } };
    return undefined;
  };

  it('reads the code out of share text, and nothing else is a code', () => {
    expect(shortLinkCode('Check out this Pin on Pinterest https://pin.it/AbC12xYz')).toBe('AbC12xYz');
    expect(shortLinkCode('pin.it/AbC12xYz/')).toBe('AbC12xYz');
    expect(shortLinkCode('http://pin.it/AbC12xYz')).toBe('AbC12xYz');
    for (const raw of ['https://www.pinterest.com/pin/1/', 'https://pin.it/', 'https://pin.it/a/b', 'https://pin.it.evil.test/AbC12xYz', 'a coat', 7]) {
      expect(shortLinkCode(raw), String(raw)).toBeNull();
    }
  });

  it('takes the two hops Pinterest answers with (308, then 302) and stops at the address, never fetching it', async () => {
    await fake?.close();
    fake = await startFake(shortener('https://www.pinterest.com/pin/777/sent/?invite_code=x'));
    expect(await resolveShortLink('AbC12xYz', defaultNetDeps(fake.origin))).toBe('https://www.pinterest.com/pin/777/sent/?invite_code=x');
    expect(fake.hits).toEqual(['pin.it /AbC12xYz', 'api.pinterest.com /url_shortener/AbC12xYz/redirect/']);
    expect(pinterestLink('https://www.pinterest.com/pin/777/sent/?invite_code=x')).toEqual({ ok: true, kind: 'pin', url: 'https://www.pinterest.com/pin/777/' });
  });

  it('gives back whatever the last hop names; the home page is then refused by the parser like a pasted one', async () => {
    await fake?.close();
    fake = await startFake(shortener('https://www.pinterest.com/'));
    const home = await resolveShortLink('AbC12xYz', defaultNetDeps(fake.origin));
    expect(home).toBe('https://www.pinterest.com/');
    expect(pinterestLink(home)).toEqual({ ok: false, error: NOT_PINTEREST });
  });

  it('a short link that does not redirect, or redirects round in circles, names nothing', async () => {
    await fake?.close();
    fake = await startFake((host) => (host === 'pin.it' ? { status: 200, body: 'hello' } : undefined));
    expect(await resolveShortLink('AbC12xYz', defaultNetDeps(fake.origin))).toBeNull();
    await fake.close();
    fake = await startFake((host, path) => (host === 'pin.it' ? { status: 308, headers: { location: `https://pin.it${path}` } } : undefined));
    expect(await resolveShortLink('AbC12xYz', defaultNetDeps(fake.origin))).toBeNull();
    expect(fake.hits).toHaveLength(3);
  });
});
