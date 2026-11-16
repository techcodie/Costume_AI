/**
 * PREVIEW25'S TAILOR NETWORK: EVERY SEND IS A REQUEST (Update 3, Prompt 3b).
 *
 * Each tab's send is exercised once and checked for the same three things: one
 * request of the right kind, the right items, and a first message. A request
 * with no message is asserted impossible, including when the write fails part
 * way. Arithmetic is written out beside each figure.
 *
 * The production has a hand-written breakdown (one script, two scenes, two
 * speaking characters) so scene labels and costume keys come from the same
 * derivation the product uses, not from fixtures that name them.
 */
import { createHash } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type { OrgTx } from '../src/org-context.js';
import { patternCode, writeRequest } from '../src/tailor/requests.js';
import { inUnit, volumetricKg } from '../src/routes/tailor-sends.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7';
const OTHER = 'b8b8b8b8-b8b8-4b8b-8b8b-b8b8b8b8b8b8';

let app: FastifyInstance;
let owner: postgres.Sql;
let alice = '';
let bea = '';
let outsider = '';
let projectId = '';
let vendorId = '';
let vesna = '';
let dragutin = '';
let courierId = '';
const FP1 = 'fp0a1';
const FP2 = 'fp0b2';

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown, headers = as(alice)) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

async function upload(bytes: Uint8Array): Promise<string> {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const p = await app.inject({ method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: as(alice), payload: { sha256 } });
  expect(p.statusCode, p.body).toBe(200);
  const put = await fetch((p.json() as { url: string }).url, { method: 'PUT', body: bytes });
  expect(put.ok).toBe(true);
  return sha256;
}

const PNG = Uint8Array.from(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64'));
const PDF = new TextEncoder().encode('%PDF-1.4\n% guide\n%%EOF\n');

/** The one request of a kind, found by its kind and this workshop — never by position. */
async function onlyRequestOfKind(kind: string): Promise<Record<string, unknown> & { id: string }> {
  const list = await call('GET', `/v1/projects/${projectId}/tailor-requests?vendorId=${vendorId}&kind=${kind}`);
  expect(list.statusCode, list.body).toBe(200);
  const requests = list.json().requests as (Record<string, unknown> & { id: string })[];
  expect(requests, `requests of kind ${kind}`).toHaveLength(1);
  return requests[0] as Record<string, unknown> & { id: string };
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Hem Co')`;
  const [a] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('alice@hem.test', 'Alice Ferro') returning id`;
  const [b] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('bea@hem.test', 'Bea Lund') returning id`;
  alice = a?.id ?? ''; bea = b?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${alice}::uuid, 'designer'), (${ORG}, ${bea}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Harbour Lights') returning id`;
  projectId = p?.id ?? '';
  const [v] = await owner<{ id: string }[]>`
    insert into vendors (org_id, name, address, created_by) values (${ORG}, 'Needle Row', '4 Dock Lane', ${alice}::uuid) returning id`;
  vendorId = v?.id ?? '';
  const [s] = await owner<{ id: string }[]>`
    insert into scripts (org_id, project_id, sha256, source_format, parser_version)
    values (${ORG}, ${projectId}, ${'c'.repeat(64)}, 'fountain', 'test') returning id`;
  const scriptId = s?.id ?? '';
  const scenes: string[] = [];
  for (const [i, fp, slug] of [[0, FP1, 'INT. DOCK OFFICE - DAY'], [1, FP2, 'EXT. PIER - NIGHT']] as const) {
    const [row] = await owner<{ id: string }[]>`
      insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint,
        slug_occurrence, slug, location_parts, body, boundary_rule_id)
      values (${ORG}, ${projectId}, ${scriptId}, ${i}, ${String(1000 + i * 1000)}, ${fp}, ${`s-${fp}`}, 0, ${slug},
        ${owner.array(['DOCK'])}, 'Rain on the glass.', 'slug.intext.v1') returning id`;
    scenes.push(row?.id ?? '');
  }
  for (const [normalized, name] of [['VESNA', 'Vesna'], ['DRAGUTIN', 'Dragutin']] as const) {
    const [c] = await owner<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}, ${normalized}, ${name}) returning id`;
    if (normalized === 'VESNA') vesna = c?.id ?? ''; else dragutin = c?.id ?? '';
    for (const sceneId of scenes) {
      await owner`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
        values (${ORG}, ${sceneId}, ${c?.id ?? ''}, ${normalized}, true, true, 2)`;
    }
  }
  // Vesna's performer keeps sizes in inches; the chart stores centimetres.
  const [pf] = await owner<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${ORG}, 'Ana Petrova', ${alice}::uuid) returning id`;
  await owner`insert into performer_measurements (performer_id, org_id, chest_cm, waist_cm, preferred_unit, updated_by)
    values (${pf?.id ?? ''}, ${ORG}, 91.4, 71.1, 'in', ${alice}::uuid)`;
  await owner`insert into character_performers (character_id, performer_id, org_id, linked_by) values (${vesna}, ${pf?.id ?? ''}, ${ORG}, ${alice}::uuid)`;
  const [cr] = await owner<{ id: string }[]>`insert into couriers (org_id, name, service, usual_days, created_by)
    values (${ORG}, 'Swift Parcel', 'Surface', '3–5 days', ${alice}::uuid) returning id`;
  courierId = cr?.id ?? '';
  await owner`insert into pom_definitions (org_id, name, code, description) values
    (${ORG}, 'Chest', 'chest', 'Around the fullest part of the chest.'),
    (${ORG}, 'Waist', 'waist', null)`;
  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('out@x.test') returning id`;
  outsider = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the arithmetic, written out', () => {
  it('a performer whose unit is inches: 91.4 cm is 36.0 in (91.4 / 2.54 = 35.98...)', () => {
    expect(inUnit(91.4, 'in')).toBe('36.0');
    expect(inUnit(91.4, 'cm')).toBe('91.4');
  });

  it('volumetric weight: 60 × 40 × 30 / 5000 = 14.4 kg', () => {
    expect(volumetricKg(60, 40, 30)).toBe(14.4);
  });

  it('a pattern code is PT- and the first eight hex characters of its id, upper-cased', () => {
    expect(patternCode('3f2a9c1e-0000-4000-8000-000000000001')).toBe('PT-3F2A9C1E');
  });
});

describe('the breakdown the tabs read', () => {
  it('names each scene by its derived key, numbers it by position when the script prints none, and lists who is in it', async () => {
    const r = await call('GET', `/v1/projects/${projectId}/tailor-breakdown`);
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { scenes: { key: string; number: string; numberIsPrinted: boolean; characterIds: string[] }[];
      costumes: { changeKey: string; characterId: string | null }[]; scriptCount: number };
    expect(body.scriptCount).toBe(1);
    expect(body.scenes.map((s) => s.key)).toEqual([`p:${FP1}`, `p:${FP2}`]);
    expect(body.scenes.map((s) => s.number)).toEqual(['#1', '#2']);
    expect(body.scenes.every((s) => !s.numberIsPrinted)).toBe(true);
    expect([...(body.scenes.find((s) => s.key === `p:${FP1}`)?.characterIds ?? [])].sort()).toEqual([dragutin, vesna].sort());
    // One costume per character across both scenes, keyed where the change begins.
    expect(body.costumes.map((c) => c.changeKey).sort()).toEqual([`c:DRAGUTIN:p:${FP1}`, `c:VESNA:p:${FP1}`]);
  });
});

describe('a request is never without its first message', () => {
  it('a failing item write leaves no request behind', async () => {
    const before = await owner<{ n: number }[]>`select count(*)::int as n from tailor_requests`;
    await expect(owner.begin(async (tx) => {
      await tx`select set_config('app.current_org', ${ORG}, true)`;
      await writeRequest(tx as unknown as OrgTx, {
        orgId: ORG, projectId, vendorId, kind: 'manual', subject: 'Doomed', author: { kind: 'member', userId: alice },
        // A row id where a derived key belongs: refused by tailor_request_items_scene_key_is_derived.
        items: [{ kind: 'character', characterId: vesna, sceneKey: '3f2a9c1e-0000-4000-8000-000000000000' }],
        message: 'This should not survive.',
      });
    })).rejects.toMatchObject({ code: '23514', constraint_name: 'tailor_request_items_scene_key_is_derived' });
    const after = await owner<{ n: number }[]>`select count(*)::int as n from tailor_requests`;
    expect(after[0]?.n).toBe(before[0]?.n);
  });
});

describe('each tab sends one request', () => {
  it('Measurement Guide: prefilled values say where they came from; the request names both characters', async () => {
    const pre = await call('GET', `/v1/projects/${projectId}/measurement-prefill?characterIds=${vesna},${dragutin}`);
    expect(pre.statusCode, pre.body).toBe(200);
    const chars = pre.json().characters as { characterId: string; unit: string | null; values: Record<string, string> }[];
    expect(chars.find((c) => c.characterId === vesna)).toMatchObject({ unit: 'in', values: { Chest: '36.0', Waist: '28.0', 'Trouser waist': '28.0' } });
    // 71.1 / 2.54 = 27.99... → 28.0. Dragutin has no performer: nothing is prefilled, and nothing is estimated.
    expect(chars.find((c) => c.characterId === dragutin)).toMatchObject({ unit: null, values: {} });

    const bad = await call('POST', `/v1/vendors/${vendorId}/measurement-guides?projectId=${projectId}`,
      { sceneKey: '3f2a9c1e-0000-4000-8000-000000000000', characters: [{ characterId: vesna, values: [] }] });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toContain('derived scene key');

    const sha256 = await upload(PNG);
    const made = await call('POST', `/v1/vendors/${vendorId}/measurement-guides?projectId=${projectId}`, {
      sceneKey: `p:${FP2}`, shot: 'Shot 12A — wide',
      characters: [
        { characterId: vesna, values: [
          { garment: 'Trouser', point: 'Waist', value: '28.0 in', source: 'size_chart' },
          { garment: 'Trouser', point: 'Inseam', value: '31 in', source: 'typed' },
        ], image: { sha256, mediaType: 'image/png' } },
        { characterId: dragutin, values: [{ garment: 'Shirt', point: 'Neck', value: '16 in', source: 'typed' }] },
      ],
    });
    expect(made.statusCode, made.body).toBe(201);
    const sent = await call('POST', `/v1/measurement-guides/${made.json().guideId as string}/send?projectId=${projectId}`);
    expect(sent.statusCode, sent.body).toBe(201);
    const again = await call('POST', `/v1/measurement-guides/${made.json().guideId as string}/send?projectId=${projectId}`);
    expect(again.statusCode).toBe(409);

    const card = await onlyRequestOfKind('measurement_guide');
    expect(card['subject']).toBe('Measurement guide — 2 characters · Harbour Lights');
    expect(card['characters']).toBe(2);
    const detail = (await call('GET', `/v1/tailor-requests/${card.id}`)).json();
    expect(detail.items.map((i: { kind: string }) => i.kind)).toEqual(['measurement_guide', 'character', 'character']);
    expect(detail.messages).toHaveLength(1);
    expect(detail.messages[0].body).toContain('Scene #2 · Shot 12A — wide');
    expect(detail.messages[0].body).toContain('Waist 28.0 in (size chart)');
    expect(detail.messages[0].files).toHaveLength(1);
    const listed = (await call('GET', `/v1/vendors/${vendorId}/measurement-guides?projectId=${projectId}`)).json().guides;
    expect(listed).toHaveLength(1);
  });

  it('Measurement Guide: points arrive in their garment\'s order and garments in the type list\'s, however they were stored', async () => {
    // Given backwards: Shirt before Jacket, and Jacket's eight points last to first.
    const jacket = ['Chest', 'Waist', 'Shoulder', 'Sleeve', 'Bicep', 'Cuff', 'Back length', 'Across back'];
    const made = await call('POST', `/v1/vendors/${vendorId}/measurement-guides?projectId=${projectId}`, {
      sceneKey: null, shot: null,
      characters: [{ characterId: vesna, values: [
        { garment: 'Shirt', point: 'Chest', value: '2 in', source: 'typed' },
        { garment: 'Shirt', point: 'Neck', value: '1 in', source: 'typed' },
        ...jacket.map((point, i) => ({ garment: 'Jacket', point, value: `${i + 1} in`, source: 'typed' })).reverse(),
      ] }],
    });
    expect(made.statusCode, made.body).toBe(201);
    const sent = await call('POST', `/v1/measurement-guides/${made.json().guideId as string}/send?projectId=${projectId}`);
    expect(sent.statusCode, sent.body).toBe(201);
    const detail = (await call('GET', `/v1/tailor-requests/${sent.json().requestId as string}`)).json();
    expect(detail.messages).toHaveLength(1);
    // Ordered by row id this came out shuffled: the ids are random uuids.
    expect(detail.messages[0].body).toBe([
      'All scenes',
      'Vesna:',
      `  Jacket — ${jacket.map((p, i) => `${p} ${i + 1} in`).join(', ')}`,
      '  Shirt — Neck 1 in, Chest 2 in',
    ].join('\n'));
  });

  it('Measurement Glossary: the rows as they stand, numbered, and a description nobody wrote is not invented', async () => {
    const r = await call('POST', `/v1/vendors/${vendorId}/glossary-sends?projectId=${projectId}`);
    expect(r.statusCode, r.body).toBe(201);
    const card = await onlyRequestOfKind('glossary');
    const detail = (await call('GET', `/v1/tailor-requests/${card.id}`)).json();
    expect(detail.messages[0].body).toBe('1. Chest: Around the fullest part of the chest.\n2. Waist: no description recorded');
  });

  it('Moodboard: each pick is its image row with its scene, character and caption; a row id for a scene is refused', async () => {
    const [board] = await owner<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG}, ${projectId}, 'character', ${vesna}, 'Vesna board', ${alice}::uuid) returning id`;
    const hash = 'd'.repeat(64);
    const [img] = await owner<{ id: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, note, created_by)
      values (${ORG}, ${board?.id ?? ''}, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 100, 'image/png', 'Oilskin coat', ${alice}::uuid)
      returning id`;
    const picks = await call('GET', `/v1/projects/${projectId}/mood-picks`);
    expect(picks.json().moodboard.map((m: { id: string }) => m.id)).toEqual([img?.id]);
    const bad = await call('POST', `/v1/vendors/${vendorId}/moodboard-sends?projectId=${projectId}`,
      { picks: [{ source: 'moodboard', id: img?.id, sceneKey: '3f2a9c1e-0000-4000-8000-000000000000' }] });
    expect(bad.statusCode).toBe(400);
    const r = await call('POST', `/v1/vendors/${vendorId}/moodboard-sends?projectId=${projectId}`,
      { picks: [{ source: 'moodboard', id: img?.id, sceneKey: `p:${FP1}`, characterId: vesna, caption: 'Weathered, not new' }] });
    expect(r.statusCode, r.body).toBe(201);
    const card = await onlyRequestOfKind('moodboard');
    expect(card['subject']).toBe('Moodboard — 1 style');
    const detail = (await call('GET', `/v1/tailor-requests/${card.id}`)).json();
    expect(detail.items[0]).toMatchObject({ kind: 'moodboard_image', caption: 'Weathered, not new', scene: '#1 · INT. DOCK OFFICE - DAY', characterName: 'Vesna' });
    expect(detail.messages[0].body).toBe('Oilskin coat → Harbour Lights · Scene #1 · Vesna — Weathered, not new');
  });

  it('Patterns: attaching for a workshop sends it with its code, and the code is the same on every read', async () => {
    const sha256 = await upload(PDF);
    const r = await call('POST', `/v1/patterns?projectId=${projectId}`,
      { name: 'Greatcoat', garment: 'coat', fileName: 'greatcoat.pdf', sha256, vendorId, characterId: vesna, sizes: '38–42' });
    expect(r.statusCode, r.body).toBe(201);
    const pattern = r.json().pattern as { id: string; code: string; sizes: string; projectTitle: string; requestId: string };
    expect(pattern.code).toBe(patternCode(pattern.id));
    expect(pattern).toMatchObject({ sizes: '38–42', projectTitle: 'Harbour Lights' });
    const reread = (await call('GET', `/v1/patterns?vendorId=${vendorId}`)).json().patterns.find((x: { id: string }) => x.id === pattern.id);
    expect(reread.code).toBe(pattern.code);
    const card = await onlyRequestOfKind('pattern');
    expect(card['subject']).toBe(`Pattern ${pattern.code} — Greatcoat`);
    expect(reread.requestId).toBe(card.id);
    const detail = (await call('GET', `/v1/tailor-requests/${card.id}`)).json();
    expect(detail.messages[0].body).toBe(`Pattern ${pattern.code} attached for Harbour Lights · Vesna. Please quote ${pattern.code} in every message about it.`);
  });

  it('Raw Material: the two lists go to the workshop as a request, and to admin or chosen members as a team note', async () => {
    for (const [title, direction, unit] of [['Charcoal wool', 'send', 'm'], ['Brass buttons', 'arrange', 'pcs']] as const) {
      const r = await call('POST', `/v1/projects/${projectId}/material-requests`,
        { vendorId, title, quantity: '12', unit, direction, supplierName: direction === 'send' ? 'Mill Road Fabrics' : undefined });
      expect(r.statusCode, r.body).toBe(201);
    }
    const toTailor = await call('POST', `/v1/vendors/${vendorId}/raw-material-sends?projectId=${projectId}`, { to: 'tailor' });
    expect(toTailor.statusCode, toTailor.body).toBe(201);
    const card = await onlyRequestOfKind('raw_material');
    const detail = (await call('GET', `/v1/tailor-requests/${card.id}`)).json();
    expect(detail.messages[0].body).toBe('We are sending: Charcoal wool 12 m (Mill Road Fabrics)\nPlease arrange: Brass buttons 12 pcs');
    expect(detail.items.map((i: { kind: string }) => i.kind)).toEqual(['material_request', 'material_request']);

    const toAdmin = await call('POST', `/v1/vendors/${vendorId}/raw-material-sends?projectId=${projectId}`, { to: 'admin' });
    expect(toAdmin.statusCode, toAdmin.body).toBe(201);
    const noOne = await call('POST', `/v1/vendors/${vendorId}/raw-material-sends?projectId=${projectId}`, { to: 'team', memberIds: [] });
    expect(noOne.statusCode).toBe(400);
    const toTeam = await call('POST', `/v1/vendors/${vendorId}/raw-material-sends?projectId=${projectId}`, { to: 'team', memberIds: [bea] });
    expect(toTeam.statusCode, toTeam.body).toBe(201);
    const shares = (await call('GET', `/v1/vendors/${vendorId}/raw-material-shares?projectId=${projectId}`)).json().shares as
      { audience: string; members: string[] }[];
    expect(shares.map((s) => s.audience).sort()).toEqual(['admin', 'tailor', 'team']);
    expect(shares.find((s) => s.audience === 'team')?.members).toEqual(['Bea Lund']);
    const thread = (await call('GET', `/v1/vendors/${vendorId}/thread`)).json().messages as { body: string }[];
    expect(thread.map((m) => m.body.split('\n')[0])).toEqual(['Raw material list — for records', 'Raw material list — shared with Bea Lund']);
  });

  it('Inventory: what is earmarked is sent once; the item is then held at the workshop', async () => {
    const add = await call('POST', `/v1/inventory?projectId=${projectId}`,
      { name: 'Brass buttons 24 mm', category: 'button', unit: 'pc', onHand: 120, dispatchVendorId: vendorId });
    expect(add.statusCode, add.body).toBe(201);
    const itemId = add.json().item.id as string;
    const r = await call('POST', `/v1/vendors/${vendorId}/inventory-sends?projectId=${projectId}`);
    expect(r.statusCode, r.body).toBe(201);
    const nothing = await call('POST', `/v1/vendors/${vendorId}/inventory-sends?projectId=${projectId}`);
    expect(nothing.statusCode).toBe(400);
    const card = await onlyRequestOfKind('inventory');
    expect(card['subject']).toBe('Inventory dispatch — 1 item');
    const held = (await call('GET', `/v1/inventory?vendorId=${vendorId}`)).json().items as { id: string; dispatchedAt: string | null }[];
    expect(held.find((i) => i.id === itemId)?.dispatchedAt).not.toBeNull();
  });

  it('Budgeting: an incomplete budget is refused; a complete one is sent with its arithmetic and kept as sent', async () => {
    const empty = await call('POST', `/v1/vendors/${vendorId}/budget-sends?projectId=${projectId}`);
    expect(empty.statusCode).toBe(400);
    expect(empty.json().error).toBe('Complete at least one row (scene, character, garments, budget)');
    const rowId = await call('PUT', `/v1/vendors/${vendorId}/budget-lines?projectId=${projectId}`,
      { currency: 'INR', lines: [{ sceneKey: '3f2a9c1e-0000-4000-8000-000000000000', characterId: vesna, garments: 2, perGarmentMinor: 150000 }] });
    expect(rowId.statusCode).toBe(400);
    const put = await call('PUT', `/v1/vendors/${vendorId}/budget-lines?projectId=${projectId}`, {
      currency: 'INR', lines: [
        { sceneKey: `p:${FP1}`, characterId: vesna, changeKey: `c:VESNA:p:${FP1}`, garments: 2, perGarmentMinor: 150000 },
        { sceneKey: `p:${FP2}`, characterId: dragutin, garments: 3, perGarmentMinor: 80000 },
      ],
    });
    expect(put.statusCode, put.body).toBe(200);
    const r = await call('POST', `/v1/vendors/${vendorId}/budget-sends?projectId=${projectId}`);
    expect(r.statusCode, r.body).toBe(201);
    // 2 × ₹1,500 = ₹3,000; 3 × ₹800 = ₹2,400; total ₹5,400 = 540000 minor, over 5 garments.
    expect(r.json()).toMatchObject({ totalMinor: 540000, currency: 'INR', garments: 5 });
    const card = await onlyRequestOfKind('budget');
    expect(card).toMatchObject({ budget: { minor: 540000, currency: 'INR' }, garments: 5, characters: 2 });
    const detail = (await call('GET', `/v1/tailor-requests/${card.id}`)).json();
    expect(detail.messages[0].body).toBe([
      'Harbour Lights · Scene #1 · Vesna: 2 garments × ₹1,500 = ₹3,000',
      'Harbour Lights · Scene #2 · Dragutin: 3 garments × ₹800 = ₹2,400',
      'Total: ₹5,400',
    ].join('\n'));
    // The draft stays editable; what was sent is a copy that the next save cannot reach.
    const lines = (await call('GET', `/v1/vendors/${vendorId}/budget-lines?projectId=${projectId}`)).json();
    expect(lines.lines).toHaveLength(2);
    expect(lines.sent).toHaveLength(1);
    await call('PUT', `/v1/vendors/${vendorId}/budget-lines?projectId=${projectId}`, { currency: 'INR', lines: [] });
    const after = (await call('GET', `/v1/tailor-requests/${card.id}`)).json();
    expect(after.items.filter((i: { missing: boolean }) => !i.missing)).toHaveLength(2);
  });

  it('Budgeting: lines come back and go out scene by scene, then character by character, however they were saved', async () => {
    // A save re-inserts every line in one transaction: their timestamps tie and their ids are new each
    // time, so neither can order them. Six lines saved out of order; the old reading had 1 chance in 720.
    const url = `/v1/vendors/${vendorId}/budget-lines?projectId=${projectId}`;
    const line = (fp: string, characterId: string, garments: number) => ({ sceneKey: `p:${fp}`, characterId, garments, perGarmentMinor: 100000 });
    const put = await call('PUT', url, { currency: 'INR', lines: [
      line(FP2, dragutin, 3), line(FP2, vesna, 2), line(FP1, vesna, 5), line(FP1, dragutin, 1), line(FP1, vesna, 2), line(FP2, dragutin, 1),
    ] });
    expect(put.statusCode, put.body).toBe(200);
    const read = (await call('GET', url)).json() as { lines: { sceneKey: string; characterName: string; garments: number }[] };
    expect(read.lines.map((l) => `${l.sceneKey === `p:${FP1}` ? 1 : 2} ${l.characterName} ${l.garments}`))
      .toEqual(['1 Dragutin 1', '1 Vesna 2', '1 Vesna 5', '2 Dragutin 1', '2 Dragutin 3', '2 Vesna 2']);
    const r = await call('POST', `/v1/vendors/${vendorId}/budget-sends?projectId=${projectId}`);
    expect(r.statusCode, r.body).toBe(201);
    const detail = (await call('GET', `/v1/tailor-requests/${r.json().requestId}`)).json();
    // 1 + 2 + 5 + 1 + 3 + 2 = 14 garments × ₹1,000 = ₹14,000.
    expect(detail.messages[0].body).toBe([
      'Harbour Lights · Scene #1 · Dragutin: 1 garment × ₹1,000 = ₹1,000',
      'Harbour Lights · Scene #1 · Vesna: 2 garments × ₹1,000 = ₹2,000',
      'Harbour Lights · Scene #1 · Vesna: 5 garments × ₹1,000 = ₹5,000',
      'Harbour Lights · Scene #2 · Dragutin: 1 garment × ₹1,000 = ₹1,000',
      'Harbour Lights · Scene #2 · Dragutin: 3 garments × ₹1,000 = ₹3,000',
      'Harbour Lights · Scene #2 · Vesna: 2 garments × ₹1,000 = ₹2,000',
      'Total: ₹14,000',
    ].join('\n'));
    await call('PUT', url, { currency: 'INR', lines: [] });
  });

  it('Budgeting: saves that overlap leave the page\'s one line once, never twice', async () => {
    // A save deletes the draft and inserts the page's rows. Two at once under READ COMMITTED each delete
    // only what was committed before they began, then both insert — unless they take turns. This file's
    // server has ONE connection, so its requests can never overlap; this server has eight.
    const wide = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 8, storage: TEST_STORAGE });
    try {
      const url = `/v1/vendors/${vendorId}/budget-lines?projectId=${projectId}`;
      const payload = { currency: 'INR', lines: [{ sceneKey: `p:${FP1}`, characterId: vesna, garments: 1, perGarmentMinor: 100 }] };
      const puts = await Promise.all(Array.from({ length: 8 }, () => wide.inject({ method: 'PUT', url, headers: as(alice), payload })));
      expect(puts.map((p) => p.statusCode)).toEqual([200, 200, 200, 200, 200, 200, 200, 200]);
      expect((await call('GET', url)).json().lines).toHaveLength(1);
      await call('PUT', url, { currency: 'INR', lines: [] });
    } finally {
      await wide.close();
    }
  });

  it('Shipping: the box and the pickup are recorded; no AWB is invented and the courier assigns it', async () => {
    const r = await call('POST', `/v1/vendors/${vendorId}/shipments?projectId=${projectId}`, {
      deliverAddress: 'Wardrobe truck, Gate 2', lengthCm: 60, widthCm: 40, heightCm: 30, weightKg: 6,
      courierId, pickupOn: '2026-11-20', pickupSlot: '10:00–13:00',
    });
    expect(r.statusCode, r.body).toBe(201);
    const card = await onlyRequestOfKind('shipment');
    expect(card['subject']).toBe('Pickup scheduled — Swift Parcel');
    const detail = (await call('GET', `/v1/tailor-requests/${card.id}`)).json();
    expect(detail.items[0].shipment).toMatchObject({ trackingRef: null, lengthCm: 60, weightKg: 6, pickupSlot: '10:00–13:00' });
    expect(detail.messages[0].body).toContain('The AWB is assigned by Swift Parcel.');
    const ship = (await call('GET', `/v1/projects/${projectId}/shipments?vendorId=${vendorId}`)).json().shipments as
      { id: string; pickupAddress: string | null }[];
    expect(ship.find((s) => s.id === r.json().shipmentId)?.pickupAddress).toBe('4 Dock Lane');
  });

  it('every request written by the sends above has its first message', async () => {
    const [orphans] = await owner<{ n: number }[]>`
      select count(*)::int as n from tailor_requests r
      where not exists (select 1 from tailor_request_messages m where m.request_id = r.id)`;
    expect(orphans?.n).toBe(0);
    const [all] = await owner<{ n: number }[]>`select count(*)::int as n from tailor_requests`;
    expect(all?.n).toBeGreaterThanOrEqual(8);
  });
});

describe('the inbox', () => {
  let requestId = '';

  it('a new request names costumes by change key from the breakdown, and refuses one that is not there', async () => {
    const missing = await call('POST', `/v1/projects/${projectId}/tailor-requests`,
      { vendorId, subject: 'Pier coats', changeKeys: ['c:NOBODY:p:zzz'] });
    expect(missing.statusCode).toBe(404);
    const r = await call('POST', `/v1/projects/${projectId}/tailor-requests`, {
      vendorId, subject: 'Pier coats', note: 'Both coats, quote with fabric.', dueOn: '2026-12-05',
      changeKeys: [`c:VESNA:p:${FP1}`, `c:DRAGUTIN:p:${FP1}`], quantity: 2, budgetMinor: 8200000, currency: 'INR',
    });
    expect(r.statusCode, r.body).toBe(201);
    requestId = r.json().request.id as string;
    expect(r.json().request).toMatchObject({ kind: 'looks', status: 'new', characters: 2, quantity: 2, dueOn: '2026-12-05' });
    expect(r.json().items.map((i: { costume: { label: string } }) => i.costume.label).sort()).toEqual(['Dragutin · from #1', 'Vesna · from #1']);
    expect(r.json().messages[0].body).toBe('Both coats, quote with fabric.');
  });

  it('status moves, the counts follow, and the nav count says how many are open', async () => {
    const before = (await call('GET', `/v1/projects/${projectId}/tailor-requests`)).json();
    const r = await call('PATCH', `/v1/tailor-requests/${requestId}`, { status: 'quoted' });
    expect(r.statusCode, r.body).toBe(200);
    const after = (await call('GET', `/v1/projects/${projectId}/tailor-requests`)).json();
    expect(after.statusCounts.quoted).toBe(before.statusCounts.quoted + 1);
    expect(after.statusCounts.new).toBe(before.statusCounts.new - 1);
    const counts = (await call('GET', `/v1/vendors/${vendorId}/request-counts?project=${projectId}`)).json();
    expect(counts.open).toBe(after.statusCounts.new + after.statusCounts.in_progress + after.statusCounts.quoted);
    const nav = (await call('GET', `/v1/nav-counts?projectId=${projectId}`)).json();
    expect(nav.counts.tailorRequestsOpen).toBe(counts.open);
    expect(counts.latestOpenId).toBe(requestId);
  });

  it('a reply carries a PDF, which only ever downloads', async () => {
    const sha256 = await upload(PDF);
    const r = await call('POST', `/v1/tailor-requests/${requestId}/messages`,
      { body: 'Swatches attached.', files: [{ sha256, mediaType: 'application/pdf', fileName: 'swatches.pdf' }] });
    expect(r.statusCode, r.body).toBe(201);
    const last = (r.json().messages as { body: string; files: { id: string; url: string | null }[] }[])
      .find((m) => m.body === 'Swatches attached.');
    expect(last?.files).toHaveLength(1);
    expect(last?.files[0]?.url).toBeNull();
    const file = await call('GET', `/v1/tailor-request-files/${last?.files[0]?.id ?? ''}`);
    expect(file.statusCode).toBe(200);
    expect(file.headers['content-disposition']).toBe('attachment; filename="swatches.pdf"');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    const fake = await upload(new TextEncoder().encode('<html>not a pdf</html>'));
    const refused = await call('POST', `/v1/tailor-requests/${requestId}/messages`,
      { body: 'x', files: [{ sha256: fake, mediaType: 'application/pdf', fileName: 'x.pdf' }] });
    expect(refused.statusCode).toBe(400);
  });

  it('another organisation cannot read a request, its list or its files', async () => {
    expect((await call('GET', `/v1/tailor-requests/${requestId}`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
    expect((await call('GET', '/v1/tailor-requests', undefined, as(outsider, OTHER))).json().count).toBe(0);
  });
});

describe('the catalogue, garment types and the glossary', () => {
  it('a catalogue piece carries its five facts; money needs its currency; a reference carries none', async () => {
    await call('POST', `/v1/vendors/${vendorId}/tags`, { kind: 'category', tag: 'Period wear' });
    await call('POST', `/v1/vendors/${vendorId}/tags`, { kind: 'service', tag: 'Stitching' });
    const piece = await call('POST', `/v1/vendors/${vendorId}/work`, {
      title: 'Naval greatcoat', category: 'Period wear', year: 2025, madeFor: 'Film', madeForName: 'SCRIPT-A',
      consumption: '3.5 m wool', costMinor: 800000, priceMinor: 1200000, currency: 'INR',
    });
    expect(piece.statusCode, piece.body).toBe(201);
    const noCurrency = await call('POST', `/v1/vendors/${vendorId}/work`, { title: 'Cape', costMinor: 1000 });
    expect(noCurrency.statusCode).toBe(400);
    const patched = await call('PATCH', `/v1/library-items/${piece.json().item.id as string}`, { currency: null });
    expect(patched.statusCode).toBe(400);
    expect(patched.json().error).toContain('needs its currency');
    const ref = await call('POST', `/v1/vendors/${vendorId}/capabilities`, { title: 'Buttons' });
    const refFacts = await call('PATCH', `/v1/library-items/${ref.json().item.id as string}`, { madeFor: 'Film' });
    expect(refFacts.statusCode).toBe(400);
    const cat = (await call('GET', `/v1/vendors/${vendorId}/catalogue`)).json();
    expect(cat.productCount).toBe(1);
    expect(cat.categories).toEqual([{ tag: 'Period wear', count: 1 }]);
    expect(cat.services).toEqual(['Stitching']);
    expect(cat.products.find((x: { id: string }) => x.id === piece.json().item.id))
      .toMatchObject({ madeFor: 'Film', consumption: '3.5 m wool', costMinor: 800000, priceMinor: 1200000 });
  });

  it('an org adds its own garment type; a built-in name is refused', async () => {
    const r = await call('POST', '/v1/garment-measure-types', { name: 'Sherwani', points: ['Chest', 'Waist', 'Length'] });
    expect(r.statusCode, r.body).toBe(201);
    const types = r.json().types as { name: string; builtin: boolean }[];
    expect(types.filter((t) => t.builtin)).toHaveLength(9);
    expect(types.find((t) => t.name === 'Sherwani')?.builtin).toBe(false);
    expect((await call('POST', '/v1/garment-measure-types', { name: 'trouser', points: ['Waist'] })).statusCode).toBe(409);
  });

  it('a glossary row is edited in place; the chart in use is the newest upload until removed', async () => {
    const poms = (await call('GET', '/v1/pom-definitions')).json().poms as { id: string; name: string }[];
    const waist = poms.find((p) => p.name === 'Waist');
    const r = await call('PATCH', `/v1/pom-definitions/${waist?.id ?? ''}`, { description: 'At the natural waist.' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().pom.description).toBe('At the natural waist.');
    // Where it is taken: the library's own regions, set and cleared; anything else refused.
    const placed = await call('PATCH', `/v1/pom-definitions/${waist?.id ?? ''}`, { bodyRegion: 'waist' });
    expect(placed.statusCode, placed.body).toBe(200);
    expect(placed.json().pom).toMatchObject({ bodyRegion: 'waist', description: 'At the natural waist.' });
    expect((await call('PATCH', `/v1/pom-definitions/${waist?.id ?? ''}`, { bodyRegion: 'elbow' })).statusCode).toBe(400);
    const cleared = await call('PATCH', `/v1/pom-definitions/${waist?.id ?? ''}`, { bodyRegion: null });
    expect(cleared.json().pom.bodyRegion).toBeNull();
    expect((await call('GET', '/v1/measurement-charts/latest')).json().chart).toBeNull();
    const sha256 = await upload(PNG);
    expect((await call('PUT', `/v1/measurement-charts/latest?projectId=${projectId}`, { sha256, mediaType: 'image/png' })).statusCode).toBe(201);
    expect((await call('GET', '/v1/measurement-charts/latest')).json().chart).not.toBeNull();
    expect((await call('DELETE', '/v1/measurement-charts/latest')).statusCode).toBe(204);
    expect((await call('GET', '/v1/measurement-charts/latest')).json().chart).toBeNull();
  });
});
