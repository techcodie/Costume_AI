/**
 * THE COMMUNITY AS THE TEACHER DREW IT (27 November 2026, 0143).
 *
 * Pinned here:
 *   - only a freelancer's own account writes a portfolio; a studio's cannot;
 *   - a portfolio's every refusal is said at once;
 *   - nothing is seen by other studios until it is published, and a change
 *     after publishing reaches them; contact details only when shown;
 *   - works are pictures, at most twelve, reordered only as a whole set;
 *   - saving is per person; a viewer reads and writes nothing;
 *   - a hire names its production, a message says something; neither can be
 *     sent to your own studio; the freelancer is mailed;
 *   - a review only after the freelancer accepted your hire request, and the
 *     rating is the average of stored reviews with its count;
 *   - withdrawing takes the portfolio away from every studio.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const FREE = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const STUDIO = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, { id: string; org: string }> = {};
const ids = { picture: '', pdf: '', work: '', second: '', published: '', request: '' };

const h = (who: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who]?.id ?? '' })}`, 'x-org-id': users[who]?.org ?? '' });
const call = (who: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, headers: h(who), ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }) });
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

type Card = { id: string; name: string; mine: boolean; contact: { phone: string | null; email: string | null } | null; works: { id: string; title: string; url: string | null }[];
  rating: { average: number; count: number } | null; canReview: boolean; emailVerified: boolean; isSample: boolean; skills: { name: string; level: number }[] };
const community = async (who: string): Promise<{ me: { freelancer: boolean; portfolioId: string | null; publishedId: string | null }; saved: string[]; portfolios: Card[] }> =>
  (await call(who, 'GET', '/v1/community')).json();

const PORTFOLIO = {
  name: 'Vesna Petrovic', role: 'Costume Illustrator', category: 'illustration', city: 'Mumbai, IN', caption: 'Period croquis and colour keys.',
  bio: 'Illustrates costume designs for dramas and features.', years: 9, rateText: '₹3,500', ratePer: '/ design', instagram: '@vesna.draws',
  tags: ['Period drama', 'Croquis'], tools: ['Gouache', 'Procreate'], skills: [{ name: 'Gouache', level: 84 }, { name: '', level: 10 }],
  jobs: [{ title: 'A feature', detail: 'Feature · 2025', note: 'Croquis for the principal cast.' }], education: [{ title: 'School of Design', detail: 'Diploma · 2013' }],
  awards: [], testimonials: [{ name: 'Dragutin M.', role: 'Costume designer', quote: 'Twelve croquis, untouched by the workroom.' }],
  services: [{ label: 'Croquis', value: '₹3,500 / design' }], available: true, replyTime: 'about 2 hrs', nextFree: '2026-12-10', languages: 'English, Hindi',
  phone: '+91 98100 00000', email: 'vesna@free.test', showContact: false, showreel: 'https://youtu.be/dQw4w9WgXcQ', behind: '',
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${FREE}, ${FREE}, 'Vesna Studio'), (${STUDIO}, ${STUDIO}, 'Costume House')`;
  for (const [who, org, role, persona] of [['freelancer', FREE, 'owner', 'freelancer'], ['designer', STUDIO, 'owner', 'designer'], ['viewer', STUDIO, 'viewer', 'designer']] as const) {
    const id = await one(owner<{ id: string }[]>`insert into users (email, display_name, persona) values (${`${who}@community.test`}, ${who}, ${persona}) returning id`);
    users[who] = { id, org };
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${id}::uuid, ${role})`;
  }
  const file = (sha: string, type: string) => one(owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${FREE}, 'picture', ${`orgs/${FREE}/org/${sha}`}, ${sha}, 10, ${type}, 'w', ${users['freelancer']?.id ?? ''}::uuid) returning id`);
  ids.picture = await file('a'.repeat(64), 'image/png');
  ids.pdf = await file('b'.repeat(64), 'application/pdf');
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('the Community', () => {
  it('only a freelancer’s own account writes a portfolio, and every refusal is said at once', async () => {
    const studio = await call('designer', 'PUT', '/v1/community/mine', PORTFOLIO);
    expect(studio.statusCode).toBe(403);
    expect(studio.json().error).toContain('freelancers’ own accounts');
    const bad = await call('freelancer', 'PUT', '/v1/community/mine', { ...PORTFOLIO, category: 'juggling', instagram: 'has space', showreel: 'https://vimeo.com/1', years: 90 });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().detail).toEqual(['Choose your craft.', 'Years of experience is a whole number from 0 to 70.', 'An Instagram handle is letters, numbers, dots and underscores.', 'Paste a YouTube link for a video.']);
    const saved = await call('freelancer', 'PUT', '/v1/community/mine', PORTFOLIO);
    expect(saved.statusCode, saved.body).toBe(200);
    const mine = (await call('freelancer', 'GET', '/v1/community/mine')).json();
    expect(mine.portfolio.instagram).toBe('vesna.draws');
    expect(mine.portfolio.showreelId).toBe('dQw4w9WgXcQ');
    expect(mine.portfolio.skills).toEqual([{ name: 'Gouache', level: 84 }]);
    expect(mine.published).toBeNull();
    // Not published: no other studio sees it.
    expect((await community('designer')).portfolios).toEqual([]);
  });

  it('works are pictures, reordered only as a whole set', async () => {
    expect((await call('freelancer', 'POST', '/v1/community/mine/works', { fileId: ids.pdf, title: 'A PDF' })).statusCode).toBe(400);
    expect((await call('designer', 'POST', '/v1/community/mine/works', { fileId: ids.picture, title: 'Ball gown' })).statusCode).toBe(403);
    const a = await call('freelancer', 'POST', '/v1/community/mine/works', { fileId: ids.picture, title: 'Ball gown', tag: 'Croquis' });
    expect(a.statusCode, a.body).toBe(201);
    ids.work = a.json().id as string;
    ids.second = (await call('freelancer', 'POST', '/v1/community/mine/works', { fileId: ids.picture, title: 'Winter coat' })).json().id as string;
    expect((await call('freelancer', 'PUT', '/v1/community/mine/works-order', { ids: [ids.second] })).statusCode).toBe(400);
    expect((await call('freelancer', 'PUT', '/v1/community/mine/works-order', { ids: [ids.second, ids.work] })).statusCode).toBe(204);
    expect((await call('freelancer', 'GET', '/v1/community/mine')).json().works.map((w: { title: string }) => w.title)).toEqual(['Winter coat', 'Ball gown']);
  });

  it('published, every studio sees it, with its works; contact details only once shown; a change reaches them', async () => {
    const pub = await call('freelancer', 'POST', '/v1/community/mine/publish');
    expect(pub.statusCode, pub.body).toBe(200);
    ids.published = pub.json().id as string;
    const seen = (await community('designer')).portfolios;
    expect(seen.map((p) => p.name)).toEqual(['Vesna Petrovic']);
    expect(seen[0]?.mine).toBe(false);
    expect(seen[0]?.works.map((w) => w.title)).toEqual(['Winter coat', 'Ball gown']);
    expect(seen[0]?.works.every((w) => typeof w.url === 'string' && w.url.length > 0)).toBe(true);
    expect(seen[0]?.contact).toBeNull();
    expect(seen[0]?.rating).toBeNull();
    expect(seen[0]?.emailVerified).toBe(false);
    expect((await community('freelancer')).portfolios[0]?.mine).toBe(true);
    await call('freelancer', 'PUT', '/v1/community/mine', { ...PORTFOLIO, showContact: true, name: 'Vesna P.' });
    const again = (await community('designer')).portfolios[0];
    expect(again?.name).toBe('Vesna P.');
    expect(again?.contact).toEqual({ phone: '+91 98100 00000', email: 'vesna@free.test' });
  });

  it('saving is per person; a viewer reads and writes nothing', async () => {
    expect((await call('designer', 'PUT', `/v1/community/saves/${ids.published}`)).statusCode).toBe(204);
    expect((await community('designer')).saved).toEqual([ids.published]);
    expect((await community('viewer')).saved).toEqual([]);
    expect((await call('viewer', 'PUT', `/v1/community/saves/${ids.published}`)).statusCode).toBe(403);
    expect((await call('viewer', 'POST', `/v1/community/portfolios/${ids.published}/requests`, { kind: 'message', message: 'Hello' })).statusCode).toBe(403);
    expect((await community('viewer')).portfolios).toHaveLength(1);
  });

  it('a hire names its production and a message says something; never to your own studio; the freelancer is mailed', async () => {
    const url = `/v1/community/portfolios/${ids.published}/requests`;
    expect((await call('designer', 'POST', url, { kind: 'message', message: ' ' })).json()).toEqual({ error: 'Write a short message first.' });
    expect((await call('designer', 'POST', url, { kind: 'hire' })).json()).toEqual({ error: 'Please add the production name.' });
    expect((await call('designer', 'POST', url, { kind: 'hire', production: 'A feature', neededFrom: '2026-12-20', deadline: '2026-12-01' })).statusCode).toBe(400);
    const hire = await call('designer', 'POST', url, { kind: 'hire', production: 'A feature', scene: 'Act II', neededFrom: '2026-12-01', deadline: '2026-12-20', budget: 'Open to quote', scope: 'One character', message: 'Six croquis.' });
    expect(hire.statusCode, hire.body).toBe(201);
    expect(hire.json().mailed).toBe(true);
    ids.request = hire.json().id as string;
    const [mail] = await owner<{ to_email: string; subject: string }[]>`select to_email, subject from mail_outbox where org_id = ${FREE}`;
    expect(mail?.to_email).toBe('freelancer@community.test');
    expect(mail?.subject).toBe('designer would like to hire you');
    expect((await call('freelancer', 'POST', url, { kind: 'message', message: 'Me?' })).statusCode).toBe(409);
    const received = (await call('freelancer', 'GET', '/v1/community/requests')).json();
    expect(received.received.map((r: { id: string; production: string }) => [r.id, r.production])).toEqual([[ids.request, 'A feature']]);
    expect((await call('designer', 'GET', '/v1/community/requests')).json().sent.map((r: { id: string }) => r.id)).toEqual([ids.request]);
  });

  it('a review only after the freelancer accepts your hire; the rating is the average of stored reviews', async () => {
    const url = `/v1/community/portfolios/${ids.published}/reviews`;
    expect((await call('designer', 'POST', url, { stars: 5 })).statusCode).toBe(403);
    expect((await call('designer', 'POST', `/v1/community/requests/${ids.request}/status`, { status: 'accepted' })).statusCode).toBe(403);
    expect((await call('freelancer', 'POST', `/v1/community/requests/${ids.request}/status`, { status: 'accepted' })).statusCode).toBe(204);
    expect((await community('designer')).portfolios[0]?.canReview).toBe(true);
    expect((await call('designer', 'POST', url, { stars: 6 })).statusCode).toBe(400);
    expect((await call('designer', 'POST', url, { stars: 4, body: 'On time, and the croquis were right.' })).statusCode).toBe(201);
    expect((await call('designer', 'POST', url, { stars: 5 })).statusCode).toBe(201);
    expect((await community('viewer')).portfolios[0]?.rating).toEqual({ average: 5, count: 1 });
  });

  it('withdrawn, it leaves every studio, and so do their saves', async () => {
    expect((await call('freelancer', 'DELETE', '/v1/community/mine/publish')).statusCode).toBe(204);
    const after = await community('designer');
    expect(after.portfolios).toEqual([]);
    expect(after.saved).toEqual([]);
    expect((await call('freelancer', 'GET', '/v1/community/mine')).json().published).toBeNull();
  });
});
