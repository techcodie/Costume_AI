/**
 * THE BUDGET WORKSPACE — the teacher's Budgeting (2 December 2026).
 *
 * Two halves. The arithmetic, as a pure function, against numbers worked by
 * hand below — every figure in the expectations is derived in a comment, not
 * read back from the code under test. Then the routes, against a real parsed
 * script from the corpus, end to end: the lock, the currency rule, the other
 * studio, and that the old plan page is not disturbed by a costume a person
 * added.
 */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { computeWorkspace, groupCut, monthAfter, teamCost, type WsInputs } from '../src/budget/workspace.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');

// ── the arithmetic ──────────────────────────────────────────────────────────

const COAT = { id: 'g-coat', name: 'Greatcoat', kind: 'Outer', currency: 'INR', materialMinor: 1_400_000, tailoringMinor: 900_000,
  sourcingMinor: 300_000, overheadMinor: 100_000, pieces: 1, position: 0 };

const base = (): WsInputs => ({
  currency: 'INR',
  targetMinor: 400_000_000,
  settings: {
    priceTier: 'premium', savingsGoalBps: 800, startMonth: '2027-01', months: 2, phaseBps: [6000, 4000],
    alloc: { costumes: 2000, team: null, misc: null, buffers: null },
    overrun: { status: null, approvedMinor: null, approver: null, reason: null },
  },
  buffers: { wastageBps: 500, contingencyBps: 1000, taxBps: 0 },
  costumes: [
    { id: 'k:A', kind: 'script', changeKey: 'c:VESNA:p:a', budgetCostumeId: null, character: 'VESNA', label: null, startsIn: null,
      sceneKeys: ['p:a'], garmentId: 'g-coat', quantity: 1, lines: [], tierEstimateMinor: 500_000 },
    { id: 'k:B', kind: 'script', changeKey: 'c:VESNA:p:b', budgetCostumeId: null, character: 'VESNA', label: null, startsIn: null,
      sceneKeys: ['p:b'], garmentId: 'g-coat', quantity: 1, tierEstimateMinor: null,
      lines: [
        { id: 'l1', category: 'material', description: 'Wool', supplier: null, quantity: 2, unit: 'm', unitRateMinor: 185_000, totalMinor: 370_000, currency: 'INR', note: null },
        { id: 'l2', category: 'tailoring', description: 'Stitch', supplier: null, quantity: 1, unit: 'pc', unitRateMinor: 550_000, totalMinor: 550_000, currency: 'INR', note: null },
      ] },
    { id: 'b:C', kind: 'added', changeKey: null, budgetCostumeId: 'C', character: 'SOLDIERS', label: 'Soldier kit', startsIn: null,
      sceneKeys: ['p:a', 'p:b'], garmentId: 'g-coat', quantity: 40, lines: [], tierEstimateMinor: null },
    { id: 'k:D', kind: 'script', changeKey: 'c:DRAGUTIN MILOSAVLJEVIC:p:c', budgetCostumeId: null, character: 'DRAGUTIN MILOSAVLJEVIC',
      label: null, startsIn: null, sceneKeys: ['p:c'], garmentId: null, quantity: 1, lines: [], tierEstimateMinor: 500_000 },
    { id: 'k:E', kind: 'script', changeKey: 'c:DRAGUTIN MILOSAVLJEVIC:p:d', budgetCostumeId: null, character: 'DRAGUTIN MILOSAVLJEVIC',
      label: null, startsIn: null, sceneKeys: ['p:d'], garmentId: null, quantity: 1, lines: [], tierEstimateMinor: null },
  ],
  garments: [COAT],
  team: [
    { id: 't1', role: 'Costume designer', headCount: 1, pay: 'month', rateMinor: 8_500_000, days: null, allocationBps: 10000, fromMonth: 1, toMonth: 6, currency: 'INR', position: 0 },
    { id: 't2', role: 'On-set dressers', headCount: 3, pay: 'day', rateMinor: 180_000, days: 36, allocationBps: 10000, fromMonth: 4, toMonth: 6, currency: 'INR', position: 1 },
  ],
  misc: [
    { id: 'm1', month: 1, category: 'permits', description: 'Stock insurance', vendor: null, amountMinor: 1_500_000, currency: 'INR' },
    { id: 'm2', month: 5, category: 'courier', description: 'Swatches', vendor: null, amountMinor: 320_000, currency: 'INR' },
    { id: 'm3', month: 1, category: 'courier', description: 'Overseas buttons', vendor: null, amountMinor: 99_999, currency: 'USD' },
  ],
  levers: [
    { id: 'v1', name: 'Bulk fabric purchase', appliesTo: 'material', savingBps: 800, enabled: true, position: 0 },
    { id: 'v2', name: 'Trim tailor days', appliesTo: 'team', savingBps: 400, enabled: false, position: 1 },
  ],
  characters: [{ name: 'VESNA', standing: 'principal' }, { name: 'DRAGUTIN MILOSAVLJEVIC', standing: 'supporting' }, { name: 'SOLDIERS', standing: 'group' }],
  scenes: [],
  paidMinor: 2_450_000,
});

describe('the arithmetic, as his file does it, in paise', () => {
  const w = computeWorkspace(base());
  const t = w.totals;

  it('prices each costume in his order: its lines, else its garment at the tier, else the standing figure, else nothing', () => {
    // A: the coat at Premium (×1.4): 1,960,000 + 1,260,000 + 420,000 + 140,000. Its garment beats its standing figure.
    expect(w.prices['k:A']).toEqual({ source: 'garment', totalMinor: 3_780_000, pieces: 1,
      byCategory: { material: 1_960_000, tailoring: 1_260_000, sourcing: 420_000, overhead: 140_000 } });
    // B: its own lines beat its garment: 370,000 + 550,000.
    expect(w.prices['k:B']?.source).toBe('lines');
    expect(w.prices['k:B']?.totalMinor).toBe(920_000);
    // C: forty sets of the coat at Premium.
    expect(w.prices['b:C']?.totalMinor).toBe(151_200_000);
    expect(w.prices['b:C']?.pieces).toBe(40);
    // D: no garment, no lines: the standing figure, which has no split.
    expect(w.prices['k:D']).toEqual({ source: 'tier', byCategory: null, totalMinor: 500_000, pieces: 1 });
    // E: nothing at all. Unpriced and COUNTED, never priced at zero and called planned.
    expect(w.prices['k:E']?.source).toBe('unpriced');
    expect(t.costumesUnpriced).toBe(1);
    expect(t.costumesPlanned).toBe(1);
  });

  it('adds the categories, the unsplit figures, team and misc, and builds the buffers in his order', () => {
    expect(t.byCategory).toEqual({ material: 80_730_000, tailoring: 52_210_000, sourcing: 17_220_000, overhead: 5_740_000 });
    expect(t.unsplitMinor).toBe(500_000);
    expect(t.costumesMinor).toBe(156_400_000);
    // 85,000/month × 6 months; 1,800/day × 36 days × 3 dressers.
    expect(t.teamMinor).toBe(51_000_000 + 19_440_000);
    // The USD courier is not added to rupees: it is counted, and named on the page.
    expect(t.miscMinor).toBe(1_820_000);
    expect(t.otherCurrency.misc).toBe(1);
    expect(t.baseMinor).toBe(228_660_000);
    // Wastage on materials only; contingency on the buffered base (all but D's standing figure, which carries its
    // rate card's own buffer, as the plan page reads it) plus wastage; no tax. D's 500,000 is added after.
    expect(t.wastageMinor).toBe(4_036_500);
    expect(t.contingencyMinor).toBe(23_219_650);
    expect(t.taxMinor).toBe(0);
    expect(t.totalMinor).toBe(228_160_000 + 4_036_500 + 23_219_650 + 500_000);
    // E is unpriced and the total is under the target: a floor, so no headroom is claimed.
    expect(t.projectionComplete).toBe(false);
    expect(t.headroomMinor).toBeNull();
    expect(t.paidMinor).toBe(2_450_000);
  });

  it('the parts are the whole: nothing is added twice and nothing is left out', () => {
    const split = Object.values(t.byCategory).reduce((n, x) => n + x, 0);
    expect(split + t.unsplitMinor).toBe(t.costumesMinor);
    expect(t.costumesMinor + t.teamMinor + t.miscMinor).toBe(t.baseMinor);
    expect(t.baseMinor + t.wastageMinor + t.contingencyMinor + t.taxMinor).toBe(t.totalMinor);
    // The months and what they could not place are the total, to the paisa.
    const last = w.months?.[w.months.length - 1]?.cumulativeMinor ?? Number.NaN;
    expect(last + (w.unplaced?.minor ?? Number.NaN)).toBe(t.totalMinor);
    // What the rule cannot produce: an unpriced costume with a price, a split standing figure.
    for (const [id, p] of Object.entries(w.prices)) {
      if (p.source === 'unpriced' && p.totalMinor !== 0) throw new Error(`impossible: ${id} is unpriced and costs ${p.totalMinor}`);
      if (p.source === 'tier' && p.byCategory !== null) throw new Error(`impossible: ${id}'s standing figure has a split`);
    }
  });

  it('the enabled levers save on their head, grossed up by contingency; the disabled ones are suggestions', () => {
    // 8% of materials (80,730,000) = 6,458,400, × 1.10 contingency.
    expect(t.savingsMinor).toBe(7_104_240);
    const lever = w.suggestions.find((s) => s.key === 'lever:v2');
    // 4% of the team (70,440,000) = 2,817,600, × 1.10.
    expect(lever?.savingMinor).toBe(3_099_360);
    expect(lever?.apply).toEqual({ kind: 'lever', leverId: 'v2' });
    // The coat costumes at Premium could move to Standard: (3,780,000 + 151,200,000) × (1 − 1/1.4), × 1.10.
    const tier = w.suggestions.find((s) => s.key === 'tier');
    expect(tier?.apply).toEqual({ kind: 'tier', to: 'standard' });
    expect(tier?.savingMinor).toBe(Math.round(Math.round(154_980_000 * (1 - 10000 / 14000)) * 1.1));
    // Sorted, largest saving first.
    const savings = w.suggestions.map((s) => s.savingMinor);
    expect(savings).toEqual([...savings].sort((a, b) => b - a));
  });

  it('allocates the target by head and projects each head', () => {
    const costumes = w.heads.find((h) => h.head === 'costumes');
    expect(costumes).toEqual({ head: 'costumes', allocBps: 2000, allocatedMinor: 80_000_000, projectedMinor: 156_400_000 + 4_036_500 });
    // An allocation nobody set is null, not zero.
    expect(w.heads.find((h) => h.head === 'team')?.allocatedMinor).toBeNull();
  });

  it('phases the plan by month as he does: costumes by his percentages, roles by the months they work, misc by its month', () => {
    expect(w.months).not.toBeNull();
    const [m1, m2] = w.months ?? [];
    // Costumes with wastage, 160,436,500: 60% and 40%.
    expect(m1?.costumesMinor).toBe(96_261_900);
    expect(m2?.costumesMinor).toBe(64_174_600);
    // The designer works both months; the dressers start in month 4, outside a two-month plan.
    expect(m1?.teamMinor).toBe(8_500_000);
    expect(m2?.teamMinor).toBe(8_500_000);
    // Month 5's courier is clamped into the last month of the plan.
    expect(m2?.miscMinor).toBe(320_000);
    // Grossed up: costumes 95,961,900 + team 8,500,000 + misc 1,500,000, × 1.10, then D's 300,000 (60% of its standing figure).
    expect(m1?.totalMinor).toBe(116_558_090 + 300_000);
    expect(m2?.month).toBe('2027-02');
    expect(m2?.cumulativeMinor).toBe(116_858_090 + 80_274_060);
    // The dressers work months 4–6, past a two-month plan: their 19,440,000 and the designer's months 3–6
    // (34,000,000) are not in any month — said, never dropped. × 1.10 contingency.
    expect(w.unplaced).toEqual({ minor: 58_784_000, unphasedCostumes: false, teamOutsideMinor: 53_440_000 });
  });

  it('says when costumes are in no month because nothing is phased yet', () => {
    const w2 = computeWorkspace({ ...base(), settings: { ...base().settings, phaseBps: [] } });
    expect(w2.unplaced?.unphasedCostumes).toBe(true);
    expect(w2.months?.every((m) => m.costumesMinor === 0)).toBe(true);
  });

  it('has no months without a start and a length, rather than inventing them', () => {
    const w2 = computeWorkspace({ ...base(), settings: { ...base().settings, months: null } });
    expect(w2.months).toBeNull();
  });

  it('over the target is said even on a floor: an unpriced costume cannot make it less over', () => {
    const w3 = computeWorkspace({ ...base(), targetMinor: 100_000_000 });
    expect(w3.totals.projectionComplete).toBe(false);
    expect(w3.totals.headroomMinor).toBe(100_000_000 - w3.totals.totalMinor);
  });

  it('cuts a group by what Apply will write: a tenth rounded, at least one set, never all', () => {
    const inputs = base();
    const w4 = computeWorkspace(inputs);
    const cut = groupCut(inputs, w4.prices);
    // SOLDIERS: forty sets lose four; each set is 3,780,000 at Premium.
    expect(cut).toEqual([{ id: 'b:C', budgetCostumeId: 'C', from: 40, to: 36, savingMinor: 4 * 3_780_000 }]);
    const two = computeWorkspace({ ...inputs, costumes: inputs.costumes.map((c) => (c.id === 'b:C' ? { ...c, quantity: 2 } : c)) });
    expect(groupCut({ ...inputs, costumes: inputs.costumes.map((c) => (c.id === 'b:C' ? { ...c, quantity: 2 } : c)) }, two.prices)[0]?.to).toBe(1);
    expect(w4.suggestions.find((s) => s.key === 'groups')?.savingMinor).toBe(Math.round(4 * 3_780_000 * 1.1));
  });

  it('month and team helpers', () => {
    expect(monthAfter('2026-11', 3)).toBe('2027-02');
    expect(teamCost({ id: 'x', role: 'Tailors', headCount: 4, pay: 'month', rateMinor: 2_800_000, days: null, allocationBps: 8000,
      fromMonth: 2, toMonth: 5, currency: 'INR', position: 0 })).toBe(2_800_000 * 4 * 0.8 * 4);
  });
});

// ── the routes ──────────────────────────────────────────────────────────────

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
const OTHER_ORG = 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let otherUserId = '';
let projectId = '';
let scriptId = '';

const auth = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: userId })}`, 'x-org-id': ORG });
const otherAuth = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: otherUserId })}`, 'x-org-id': OTHER_ORG });

interface Ws {
  currency: string | null;
  target: { minor: number | null; rateCardVersion: number | null };
  lock: { lockedAt: string } | null;
  settings: { priceTier: string | null; overrun: { status: string | null; reason: string | null } };
  characters: { name: string; standing: string }[];
  scenes: { key: string }[];
  costumes: { id: string; kind: string; changeKey: string | null; budgetCostumeId: string | null; character: string; garmentId: string | null;
    quantity: number; sceneKeys: string[]; lines: { id: string }[]; price: { source: string; totalMinor: number } }[];
  garments: { id: string; name: string }[];
  team: { id: string }[];
  misc: { id: string }[];
  levers: { id: string; enabled: boolean }[];
  computed: { totals: { totalMinor: number; teamMinor: number; miscMinor: number; costumesUnpriced: number }; suggestions: { key: string }[] };
}

const ws = async (): Promise<Ws> => {
  const r = await app.inject({ method: 'GET', url: `/v1/projects/${projectId}/budget-workspace`, headers: auth() });
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Ws;
};
const send = async (method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: Record<string, unknown>) =>
  app.inject({ method, url, headers: auth(), ...(payload === undefined ? {} : { payload }) });

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG, 'Workspace Co'], [OTHER_ORG, 'Elsewhere Co']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  const [user] = await owner<{ id: string }[]>`insert into users (email) values ('workspace@test') returning id`;
  userId = user?.id ?? '';
  const [other] = await owner<{ id: string }[]>`insert into users (email) values ('elsewhere-workspace@test') returning id`;
  otherUserId = other?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER_ORG}, ${otherUserId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Workspace') returning id`;
  projectId = project?.id ?? '';

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();

  const bytes = new Uint8Array(await readFile(path.join(CORPUS, 'pdf-standard.pdf')));
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({ method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(), payload: { sha256: digest } });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const put = await fetch((presigned.json() as { url: string }).url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);
  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'workspace-1' }, payload: { sha256: digest, filename: 'SCRIPT-A.pdf' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the workspace routes', () => {
  it('reads the script\'s own costumes, by change key, with their scenes as derived keys', async () => {
    const w = await ws();
    const script = w.costumes.filter((c) => c.kind === 'script');
    expect(script.length, 'the fixture derives costumes').toBeGreaterThanOrEqual(3);
    for (const c of script) {
      expect(c.id).toBe(`k:${c.changeKey ?? ''}`);
      expect(c.sceneKeys.length, c.id).toBeGreaterThan(0);
      for (const k of c.sceneKeys) expect(k, c.id).toMatch(/^[pma]:/);
    }
    expect(w.characters.length).toBeGreaterThan(0);
    // No currency and no target until a person sets them: nothing is defaulted.
    expect(w.currency).toBeNull();
    expect(w.target.minor).toBeNull();
  });

  it('refuses money before the production has a currency, and saying which one fixes it', async () => {
    const r = await send('POST', `/v1/projects/${projectId}/budget-team`, { role: 'Tailors', pay: 'month', rateMinor: 2_800_000, fromMonth: 1, toMonth: 2 });
    expect(r.statusCode, r.body).toBe(409);
    expect(r.json().error).toBe('this production has no currency yet');
  });

  it('sets the first target with its currency as the production\'s own — no rate card is made to hold it', async () => {
    const first = await send('PUT', `/v1/projects/${projectId}/budget-target`, { targetMinor: 400_000_000, currency: 'INR' });
    expect(first.statusCode, first.body).toBe(200);
    expect((first.json() as Ws).target).toEqual({ minor: 400_000_000, rateCardVersion: null });
    expect((first.json() as Ws).currency).toBe('INR');
    const second = await send('PUT', `/v1/projects/${projectId}/budget-target`, { targetMinor: 380_000_000 });
    expect((second.json() as Ws).target).toEqual({ minor: 380_000_000, rateCardVersion: null });
    const usd = await send('PUT', `/v1/projects/${projectId}/budget-target`, { targetMinor: 1, currency: 'USD' });
    expect(usd.statusCode).toBe(409);
    // A zero-rate card would have priced every costume at nothing on the plan page; none exists.
    const cards = await owner<{ n: number }[]>`select count(*)::int as n from rate_cards where project_id = ${projectId}::uuid`;
    expect(cards[0]?.n).toBe(0);
    const plan = await app.inject({ method: 'GET', url: `/v1/scripts/${scriptId}/budget-plan?projectId=${projectId}`, headers: auth() });
    expect((plan.json() as { totals: { costumesUnpriced: number; projectedMinor: number | null } }).totals.projectedMinor).toBeNull();
    const w = await ws();
    expect(w.costumes.every((c) => c.price.source === 'unpriced')).toBe(true);
  });

  let coatId = '';
  it('a garment on the rate card prices a costume from the script', async () => {
    const r = await send('POST', `/v1/budget-garments?projectId=${projectId}`, {
      name: 'Greatcoat', kind: 'Outer', materialMinor: 1_400_000, tailoringMinor: 900_000, sourcingMinor: 300_000, overheadMinor: 100_000,
    });
    expect(r.statusCode, r.body).toBe(201);
    coatId = (r.json() as Ws).garments.find((g) => g.name === 'Greatcoat')?.id ?? '';
    expect(coatId).not.toBe('');
    const dupe = await send('POST', `/v1/budget-garments?projectId=${projectId}`, {
      name: ' greatcoat ', kind: 'Outer', materialMinor: 1, tailoringMinor: 1, sourcingMinor: 1, overheadMinor: 1,
    });
    expect(dupe.statusCode).toBe(409);
    const target = (await ws()).costumes.find((c) => c.kind === 'script');
    if (target === undefined) throw new Error('the fixture derived no costume');
    const set = await send('PATCH', `/v1/projects/${projectId}/budget-costumes/${encodeURIComponent(target.id)}`, { garmentId: coatId, quantity: 2 });
    expect(set.statusCode, set.body).toBe(200);
    const after = (set.json() as Ws).costumes.find((c) => c.id === target.id);
    expect(after?.price).toEqual(expect.objectContaining({ source: 'garment', totalMinor: 2 * 2_700_000 }));
    // A script costume's character and scenes are the script's: refused.
    const scenes = await send('PATCH', `/v1/projects/${projectId}/budget-costumes/${encodeURIComponent(target.id)}`, { sceneKeys: ['p:abc'] });
    expect(scenes.statusCode).toBe(400);
  });

  it('a group a person adds is its own costume, with its scenes by key, and its lines its own', async () => {
    const w = await ws();
    const keys = w.scenes.slice(0, 2).map((s) => s.key);
    const r = await send('POST', `/v1/projects/${projectId}/budget-costumes`, {
      character: 'SOLDIERS', label: 'Soldier kit (sets)', garmentId: coatId, quantity: 40, sceneKeys: keys,
    });
    expect(r.statusCode, r.body).toBe(201);
    const added = (r.json() as Ws).costumes.find((c) => c.kind === 'added');
    expect(added?.sceneKeys).toEqual(keys);
    expect((r.json() as Ws).characters.find((c) => c.name === 'SOLDIERS')?.standing).toBe('group');
    // A scene the draft does not have is refused by name, and nothing is written: a key nobody can resolve
    // would be stored as a scene the costume is in and then drawn as no scene at all.
    const before = (await ws()).costumes.length;
    const stray = await send('POST', `/v1/projects/${projectId}/budget-costumes`, {
      character: 'SOLDIERS', label: 'Stray kit', quantity: 1, sceneKeys: [...keys.slice(0, 1), 'p:0000000000000000000000000000dead'],
    });
    expect(stray.statusCode, stray.body).toBe(400);
    expect((stray.json() as { error: string }).error).toContain('1 scene this draft does not have: p:0000000000000000000000000000dead');
    expect((await ws()).costumes.length).toBe(before);
    const fill = await send('POST', `/v1/projects/${projectId}/budget-lines/fill`, { costume: added?.id });
    expect(fill.statusCode, fill.body).toBe(200);
    const filled = (fill.json() as Ws).costumes.find((c) => c.id === added?.id);
    expect(filled?.lines.length).toBe(4);
    expect(filled?.price).toEqual(expect.objectContaining({ source: 'lines', totalMinor: 40 * 2_700_000 }));
    // The old plan page is not disturbed: a line on an added costume is not an orphan there.
    const plan = await app.inject({ method: 'GET', url: `/v1/scripts/${scriptId}/budget-plan?projectId=${projectId}`, headers: auth() });
    expect(plan.statusCode, plan.body).toBe(200);
    expect((plan.json() as { orphanLines: unknown[] }).orphanLines).toEqual([]);
    const reset = await send('POST', `/v1/projects/${projectId}/budget-lines/reset`, { costume: added?.id });
    expect((reset.json() as Ws).costumes.find((c) => c.id === added?.id)?.lines).toEqual([]);
  });

  it('team, misc and levers add into the total, and a day rate needs its days', async () => {
    const noDays = await send('POST', `/v1/projects/${projectId}/budget-team`, { role: 'Dressers', pay: 'day', rateMinor: 180_000, fromMonth: 1, toMonth: 2 });
    expect(noDays.statusCode).toBe(400);
    expect(noDays.json().error).toBe('a day rate needs its number of days');
    const team = await send('POST', `/v1/projects/${projectId}/budget-team`, { role: 'Tailors', pay: 'month', rateMinor: 2_800_000, headCount: 2, fromMonth: 1, toMonth: 3 });
    expect(team.statusCode, team.body).toBe(201);
    expect((team.json() as Ws).computed.totals.teamMinor).toBe(2_800_000 * 2 * 3);
    const misc = await send('POST', `/v1/projects/${projectId}/budget-misc`, { month: 1, category: 'courier', description: 'Swatches by courier', amountMinor: 320_000 });
    expect((misc.json() as Ws).computed.totals.miscMinor).toBe(320_000);
    const bad = await send('POST', `/v1/projects/${projectId}/budget-misc`, { month: 0, category: 'catering', description: '', amountMinor: -1 });
    expect(bad.statusCode).toBe(400);
    expect((bad.json() as { errors: string[] }).errors.length, 'every problem named in one round trip').toBe(4);
    const lever = await send('POST', `/v1/projects/${projectId}/budget-levers`, { name: 'Consolidate couriers', appliesTo: 'misc', savingBps: 1500 });
    const leverId = (lever.json() as Ws).levers[0]?.id ?? '';
    expect((lever.json() as Ws).levers[0]?.enabled).toBe(false);
    const applied = await send('POST', `/v1/projects/${projectId}/budget-apply`, { key: `lever:${leverId}` });
    expect(applied.statusCode, applied.body).toBe(200);
    expect((applied.json() as Ws).levers.find((l) => l.id === leverId)?.enabled).toBe(true);
    // Applied once; a second Apply finds nothing to apply.
    const again = await send('POST', `/v1/projects/${projectId}/budget-apply`, { key: `lever:${leverId}` });
    expect(again.statusCode).toBe(409);
  });

  it('a garment in use cannot be deleted from under its costumes', async () => {
    const r = await send('DELETE', `/v1/budget-garments/${coatId}?projectId=${projectId}`);
    expect(r.statusCode).toBe(409);
    expect((r.json() as { used: number }).used).toBeGreaterThanOrEqual(2);
  });

  it('the lock freezes the plan and leaves the overrun record open', async () => {
    const locked = await send('POST', `/v1/projects/${projectId}/budget-lock`, { locked: true });
    expect(locked.statusCode, locked.body).toBe(200);
    expect((locked.json() as Ws).lock).not.toBeNull();
    for (const [method, url, payload] of [
      ['PUT', `/v1/projects/${projectId}/budget-target`, { targetMinor: 1 }],
      ['PUT', `/v1/projects/${projectId}/budget-buffers`, { wastageBps: 100 }],
      ['PUT', `/v1/projects/${projectId}/budget-settings`, { priceTier: 'economy' }],
      ['POST', `/v1/projects/${projectId}/budget-misc`, { month: 1, category: 'other', description: 'x', amountMinor: 1 }],
    ] as const) {
      const r = await send(method, url, payload);
      expect(r.statusCode, `${method} ${url}`).toBe(409);
      expect(r.json().error).toBe('the budget is locked');
    }
    // The studio's rate card cannot move a locked total: a price is refused, a rename is not.
    const price = await send('PATCH', `/v1/budget-garments/${coatId}?projectId=${projectId}`, { materialMinor: 1 });
    expect(price.statusCode).toBe(409);
    expect(price.json().error).toBe('a locked budget is priced from this garment');
    const rename = await send('PATCH', `/v1/budget-garments/${coatId}?projectId=${projectId}`, { name: 'Greatcoat (wool)' });
    expect(rename.statusCode, rename.body).toBe(200);
    // The lock is the production's: it is held on budget_settings, not only on the draft.
    const held = await owner<{ locked: boolean }[]>`select locked_at is not null as locked from budget_settings where project_id = ${projectId}::uuid`;
    expect(held[0]?.locked).toBe(true);
    const overrun = await send('PUT', `/v1/projects/${projectId}/budget-settings`, { overrun: { status: 'review', reason: 'Two more coats in the second act' } });
    expect(overrun.statusCode, overrun.body).toBe(200);
    expect((overrun.json() as Ws).settings.overrun).toEqual(expect.objectContaining({ status: 'review', reason: 'Two more coats in the second act' }));
    const unlocked = await send('POST', `/v1/projects/${projectId}/budget-lock`, { locked: false });
    expect((unlocked.json() as Ws).lock).toBeNull();
  });

  it('the directory\'s summary is the workspace\'s own figures', async () => {
    const w = await ws();
    const r = await app.inject({ method: 'GET', url: '/v1/budget/workspaces', headers: auth() });
    expect(r.statusCode, r.body).toBe(200);
    const row = (r.json() as { productions: { projectId: string; totalMinor: number; costumes: number }[] }).productions.find((p) => p.projectId === projectId);
    expect(row?.totalMinor).toBe(w.computed.totals.totalMinor);
    expect(row?.costumes).toBe(w.costumes.length);
    // Each character's planned money is its priced costumes, summed; the unpriced are counted, never priced at 0.
    const by = (r.json() as { productions: { projectId: string; byCharacter: { name: string; plannedMinor: number; costumes: number; unpriced: number }[] }[] })
      .productions.find((p) => p.projectId === projectId)?.byCharacter ?? [];
    expect(by.length).toBeGreaterThan(0);
    for (const ch of by) {
      const mine = w.costumes.filter((c) => c.character === ch.name);
      expect(ch.costumes).toBe(mine.length);
      expect(ch.unpriced).toBe(mine.filter((c) => c.price.source === 'unpriced').length);
      expect(ch.plannedMinor).toBe(mine.filter((c) => c.price.source !== 'unpriced').reduce((a, c) => a + c.price.totalMinor, 0));
    }
    expect(by.reduce((a, c) => a + c.costumes, 0)).toBe(w.costumes.length);
  });

  it('an archived production is read-only here too, in the one sentence the app uses for it', async () => {
    await owner`update projects set archived_at = now() where id = ${projectId}::uuid`;
    try {
      for (const [method, url, payload] of [
        ['PUT', `/v1/projects/${projectId}/budget-buffers`, { wastageBps: 100 }],
        ['POST', `/v1/projects/${projectId}/budget-lock`, { locked: true }],
        ['PUT', `/v1/projects/${projectId}/budget-settings`, { savingsGoalBps: 500 }],
      ] as const) {
        const r = await send(method, url, payload);
        expect(r.statusCode, `${method} ${url}`).toBe(409);
        expect(r.json().error).toBe('This production is archived — restore it to change it.');
      }
    } finally {
      await owner`update projects set archived_at = null where id = ${projectId}::uuid`;
    }
  });

  it('another studio cannot read it, or write to it', async () => {
    const read = await app.inject({ method: 'GET', url: `/v1/projects/${projectId}/budget-workspace`, headers: otherAuth() });
    expect(read.statusCode).toBe(404);
    const write = await app.inject({ method: 'PUT', url: `/v1/projects/${projectId}/budget-settings`, headers: otherAuth(), payload: { priceTier: 'economy' } });
    expect(write.statusCode).toBe(404);
  });
});
