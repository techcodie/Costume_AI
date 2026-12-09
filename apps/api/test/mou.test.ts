/**
 * SIR'S 7 DECEMBER MOU (0187; mou/draft.ts, routes/mou.ts).
 *
 * Pinned:
 *   - the drafter is deterministic and fills no gap: the same terms give the same five clauses word for word, in his
 *     order; a term nobody gave is "[to be agreed]", never a likely figure; an advance splits the fee exactly;
 *   - every problem with the terms is named at once, and nothing is stored until there are none;
 *   - a clause a person edits is marked edited with who and when, and a change of terms redrafts only the clauses
 *     nobody edited — the rest stay in order;
 *   - a draft is shared within the team through the studio's notifications; the person shared with reads it and
 *     cannot change it; a teammate it was not shared with, a viewer and another studio cannot reach it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { GAP, draftClauses, readTerms, type MouTerms } from '../src/mou/draft.js';
import type { MouDoc } from '../src/routes/mou.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const STUDIO = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f10187';
const OTHER = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f20187';

let app: FastifyInstance;
let owner: postgres.Sql;
type Who = 'designer' | 'teammate' | 'bystander' | 'viewer' | 'stranger';
const who: Record<Who, { id: string; org: string; role: string }> = {
  designer: { id: '', org: STUDIO, role: 'owner' },
  teammate: { id: '', org: STUDIO, role: 'designer' },
  bystander: { id: '', org: STUDIO, role: 'designer' },
  viewer: { id: '', org: STUDIO, role: 'viewer' },
  stranger: { id: '', org: OTHER, role: 'owner' },
};
type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const as = (k: Who, method: Method, url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k].id })}`, 'x-org-id': who[k].org }, remoteAddress: '203.0.113.9',
  ...(payload === undefined ? {} : { payload }),
});

const TERMS: Partial<MouTerms> = {
  partyA: 'Saffron Lane Studio', partyB: 'Northlight Films', production: 'Monsoon Letters',
  work: 'design forty period costumes for the lead cast and supervise their making', deliverables: 'Forty costumes, fitted, with one spare set each.',
  feeMinor: 45_000_000, currency: 'INR', advancePct: 30, paymentDays: 15, startOn: '2027-01-04', deliverOn: '2027-03-12', deliveryPlace: 'the production office, Mumbai',
  graceDays: 3, latePctPerDay: 1, lateCapPct: 10, confidentialityYears: 2,
};
const terms = (over: Partial<MouTerms> = {}): MouTerms => {
  const r = readTerms({ ...TERMS, ...over });
  if (!r.ok) throw new Error(r.problems.join('; '));
  return r.terms;
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${STUDIO}, ${STUDIO}, 'Saffron Lane Studio'), (${OTHER}, ${OTHER}, 'Northern Lights Studio')`;
  for (const k of Object.keys(who) as Who[]) {
    who[k].id = (await owner<{ id: string }[]>`insert into users (email, display_name, email_verified_at, persona)
      values (${`${k}@mou.test`}, ${`Person ${k}`}, now(), 'designer') returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${who[k].org}, ${who[k].id}::uuid, ${who[k].role})`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the drafter', () => {
  it('drafts his five clauses in his order, and the same terms give the same words', () => {
    const one = draftClauses('designer_house', terms());
    expect(one.map((c) => [c.key, c.position, c.heading])).toEqual([
      ['parties', 0, 'Parties'], ['scope', 1, 'Scope of work'], ['fee', 2, 'Fee and payment'],
      ['timeline', 3, 'Timeline and delivery'], ['confidentiality', 4, 'Confidentiality'],
    ]);
    expect(draftClauses('designer_house', terms())).toEqual(one);
    expect(one.every((c) => !c.body.includes(GAP))).toBe(true);
  });

  it('writes the terms it was given, and splits an advance exactly', () => {
    const [parties, scope, fee, timeline, conf] = draftClauses('designer_house', terms()).map((c) => c.body);
    expect(parties).toContain('Saffron Lane Studio (“Designer”) and Northlight Films (“Production House”), for the production Monsoon Letters.');
    expect(scope).toContain('What the Designer delivers: Forty costumes, fitted, with one spare set each.');
    expect(fee).toContain('The Production House will pay the Designer a fee of ₹4,50,000.');
    expect(fee).toContain('30% of the fee (₹1,35,000) is paid as an advance before work starts, and the balance (₹3,15,000) within 15 days of delivery.');
    expect(timeline).toContain('Work starts on 4 January 2027 and is delivered by 12 March 2027, at the production office, Mumbai.');
    expect(timeline).toContain('after a grace period of 3 days, the fee is reduced by 1% for each day of delay, up to 10% of the fee.');
    expect(conf).toContain('This lasts for 2 years after the work ends.');
  });

  it('names each agreement\'s parties by their role', () => {
    expect(draftClauses('tailor_designer', terms())[0]?.body).toContain('(“Tailor”) and Northlight Films (“Designer”)');
    expect(draftClauses('vendor_supply', terms())[2]?.body).toContain('The Buyer will pay the Vendor a fee of ₹4,50,000.');
  });

  it('fills no gap: a term nobody gave is drafted as "[to be agreed]", never as a figure', () => {
    const empty = readTerms({});
    if (!empty.ok) throw new Error('empty terms are terms');
    const clauses = draftClauses('designer_house', empty.terms);
    const fee = clauses.find((c) => c.key === 'fee')?.body ?? '';
    expect(fee).toContain(`a fee of ${GAP}.`);
    expect(fee).not.toMatch(/₹|\d/);
    const timeline = clauses.find((c) => c.key === 'timeline')?.body ?? '';
    expect(timeline).toContain(`Work starts on ${GAP} and is delivered by ${GAP}.`);
    // Nothing said about a slip: the plain default, with no penalty invented.
    expect(timeline).toContain('the parties agree a new date in writing');
    expect(timeline).not.toMatch(/%/);
    for (const c of clauses) expect(c.body, c.key).not.toMatch(/\d/);
  });

  it('names every problem with the terms at once', () => {
    const r = readTerms({ feeMinor: -1, startOn: '2027-02-30', deliverOn: 'soon', latePctPerDay: 11, advancePct: 30.5, currency: 'rupees', partyA: 'x'.repeat(121) });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems).toHaveLength(7);
    const backwards = readTerms({ startOn: '2027-03-12', deliverOn: '2027-01-04' });
    expect(backwards).toEqual({ ok: false, problems: ['The delivery date comes before the start'] });
  });
});

const ids = { draft: '' };
const clauseRow = async (key: string) => (await owner<{ body: string; edited: boolean; edited_by: string | null; edited_at: Date | null; position: number }[]>`
  select body, edited, edited_by::text, edited_at, position from mou_clauses where draft_id = ${ids.draft}::uuid and key = ${key}`)[0];

describe('a draft', () => {
  it('starts empty: no drafts, his three agreements, the team to share with', async () => {
    const r = await as('designer', 'GET', '/v1/mous');
    expect(r.statusCode, r.body).toBe(200);
    const b = r.json() as { drafts: unknown[]; kinds: { key: string; label: string }[]; team: { id: string }[]; canWrite: boolean; parties: { studio: string } };
    expect(b.drafts).toEqual([]);
    expect(b.kinds.map((k) => k.label)).toEqual(['Designer ↔ Production house', 'Tailor ↔ Designer', 'Vendor supply']);
    expect(b.team.map((t) => t.id).sort()).toEqual([who.bystander.id, who.teammate.id, who.viewer.id].sort());
    expect(b.parties.studio).toBe('Saffron Lane Studio');
    expect(b.canWrite).toBe(true);
  });

  it('refuses bad terms whole, writing nothing; a viewer drafts nothing', async () => {
    const bad = await as('designer', 'POST', '/v1/mous', { kind: 'employment', terms: { feeMinor: -5 } });
    expect(bad.statusCode).toBe(400);
    expect((bad.json() as { problems: string[] }).problems).toHaveLength(2);
    expect((await as('viewer', 'POST', '/v1/mous', { kind: 'designer_house', terms: TERMS })).statusCode).toBe(403);
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from mou_drafts`;
    expect(n?.n).toBe(0);
  });

  it('is drafted from the terms: five clauses stored in his order, none edited', async () => {
    const r = await as('designer', 'POST', '/v1/mous', { kind: 'designer_house', terms: TERMS });
    expect(r.statusCode, r.body).toBe(201);
    const { id, mou } = r.json() as { id: string; mou: MouDoc };
    ids.draft = id;
    expect(mou.title).toBe('Saffron Lane Studio and Northlight Films · MOU');
    expect(mou.gaps).toBe(0);
    const rows = await owner<{ key: string; position: number; body: string; edited: boolean }[]>`
      select key, position, body, edited from mou_clauses where draft_id = ${id}::uuid order by position`;
    expect(rows.map((x) => [x.key, x.position, x.edited])).toEqual([
      ['parties', 0, false], ['scope', 1, false], ['fee', 2, false], ['timeline', 3, false], ['confidentiality', 4, false]]);
    expect(rows.map((x) => x.body)).toEqual(draftClauses('designer_house', terms()).map((c) => c.body));
    expect(mou.clauses.map((c) => c.body)).toEqual(rows.map((x) => x.body));
  });

  it('a clause a person changes is theirs: marked edited, with who and when, and the rest stay in order', async () => {
    const mine = 'The Designer may show the designs in a portfolio once the film is released.';
    const r = await as('designer', 'PATCH', `/v1/mous/${ids.draft}/clauses/confidentiality`, { body: mine });
    expect(r.statusCode, r.body).toBe(200);
    expect(await clauseRow('confidentiality')).toMatchObject({ body: mine, edited: true, edited_by: who.designer.id, position: 4 });
    expect((await clauseRow('confidentiality'))?.edited_at).not.toBeNull();
    const mou = r.json() as MouDoc;
    expect(mou.clauses.map((c) => [c.key, c.edited])).toEqual([['parties', false], ['scope', false], ['fee', false], ['timeline', false], ['confidentiality', true]]);
    expect(mou.clauses[4]?.editedBy).toBe('Person designer');
    expect((await as('designer', 'PATCH', `/v1/mous/${ids.draft}/clauses/termination`, { body: 'x' })).statusCode).toBe(404);
    expect((await as('designer', 'PATCH', `/v1/mous/${ids.draft}/clauses/fee`, { body: '   ' })).statusCode).toBe(400);
  });

  it('new terms redraft only what nobody edited', async () => {
    const before = await clauseRow('confidentiality');
    const r = await as('designer', 'PATCH', `/v1/mous/${ids.draft}`, { terms: { feeMinor: 50_000_000, confidentialityYears: 5 } });
    expect(r.statusCode, r.body).toBe(200);
    expect((await clauseRow('fee'))?.body).toContain('a fee of ₹5,00,000.');
    expect((await clauseRow('fee'))?.body).toContain('30% of the fee (₹1,50,000)');
    expect((await clauseRow('fee'))?.edited).toBe(false);
    // The edited clause keeps the person's words, though the years it would have drafted changed.
    expect(await clauseRow('confidentiality')).toEqual(before);
    const [stored] = await owner<{ fee: string; years: string }[]>`select terms->>'feeMinor' as fee, terms->>'confidentialityYears' as years from mou_drafts where id = ${ids.draft}::uuid`;
    expect(stored).toEqual({ fee: '50000000', years: '5' });
    // Back to the drafted text, for the terms as they are now.
    const back = await as('designer', 'POST', `/v1/mous/${ids.draft}/clauses/confidentiality/redraft`);
    expect(back.statusCode, back.body).toBe(200);
    expect(await clauseRow('confidentiality')).toMatchObject({ edited: false, edited_by: null, edited_at: null });
    expect((await clauseRow('confidentiality'))?.body).toContain('This lasts for 5 years after the work ends.');
  });

  it('is shared within the team through the studio\'s notifications; the reader reads, and cannot change it', async () => {
    expect((await as('teammate', 'GET', `/v1/mous/${ids.draft}`)).statusCode).toBe(404);
    const r = await as('designer', 'POST', `/v1/mous/${ids.draft}/share`, { userIds: [who.teammate.id] });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ sent: 1, already: 0 });
    const [note] = await owner<{ kind: string; title: string; link: string }[]>`
      select kind, title, link from notifications where user_id = ${who.teammate.id}::uuid`;
    expect(note).toEqual({ kind: 'mou-share', title: 'Person designer shared the MOU “Saffron Lane Studio and Northlight Films · MOU” for review',
      link: `/designer/mou?draft=${ids.draft}` });
    // Shared twice: one share, one notice.
    const again = await as('designer', 'POST', `/v1/mous/${ids.draft}/share`, { userIds: [who.teammate.id] });
    expect(again.json()).toMatchObject({ sent: 0, already: 1 });
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from notifications where user_id = ${who.teammate.id}::uuid`;
    expect(n?.n).toBe(1);

    const read = await as('teammate', 'GET', `/v1/mous/${ids.draft}`);
    expect(read.statusCode).toBe(200);
    expect(read.json()).toMatchObject({ mine: false, canWrite: false, shares: [{ userId: who.teammate.id, name: 'Person teammate' }] });
    expect((await as('teammate', 'GET', '/v1/mous')).json()).toMatchObject({ drafts: [{ id: ids.draft, mine: false, author: 'Person designer' }] });
    expect((await as('teammate', 'PATCH', `/v1/mous/${ids.draft}/clauses/fee`, { body: 'The fee is waived.' })).statusCode).toBe(403);
    expect((await clauseRow('fee'))?.edited).toBe(false);
  });

  it('a teammate it was not shared with, another studio and a stranger to the team cannot reach it', async () => {
    expect((await as('bystander', 'GET', `/v1/mous/${ids.draft}`)).statusCode).toBe(404);
    expect((await as('bystander', 'GET', '/v1/mous')).json()).toMatchObject({ drafts: [] });
    expect((await as('stranger', 'GET', `/v1/mous/${ids.draft}`)).statusCode).toBe(404);
    expect((await as('stranger', 'DELETE', `/v1/mous/${ids.draft}`)).statusCode).toBe(404);
    const outside = await as('designer', 'POST', `/v1/mous/${ids.draft}/share`, { userIds: [who.stranger.id] });
    expect(outside.statusCode).toBe(400);
  });

  it('is deleted by its author, with its clauses and shares', async () => {
    expect((await as('teammate', 'DELETE', `/v1/mous/${ids.draft}`)).statusCode).toBe(403);
    expect((await as('designer', 'DELETE', `/v1/mous/${ids.draft}`)).statusCode).toBe(204);
    const [n] = await owner<{ d: number; c: number; s: number }[]>`
      select (select count(*)::int from mou_drafts) as d, (select count(*)::int from mou_clauses) as c, (select count(*)::int from mou_shares) as s`;
    expect(n).toEqual({ d: 0, c: 0, s: 0 });
  });
});
