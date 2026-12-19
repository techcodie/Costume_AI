/**
 * ONE ORGANISATION WITH A LOT IN IT, FOR THE NO-BREAK SWEEP (sweep/no-break-sweep.spec.ts; docs/qa-no-break-sweep.md).
 *
 * A fresh organisation (seedOrg), its hub records (hub-seed.ts), a costume made through the API as link-integrity
 * makes one, and a few more rows for the pages the sweep checks the data reaches — each carrying MARKER, an invented
 * word. Then scripts/qa/big-data.sql copies the organisation's rows until each list is long and each name awkward:
 * prose, words with no break in them, Devanagari, emoji and markup that must stay text. Then one account per role,
 * in the same organisation, so every role sees the same big data.
 *
 * Written as the owner, read through the app — fixtures.ts's rule. Never imports scripts/seed-demo.mts (its rule 2:
 * it never runs in the test suite). Every name here is invented; the two characters are the corpus's (hub-seed.ts).
 *
 * A seed that fails is a failed run, not a smaller one: nothing here is skipped when an insert is refused.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, type Browser } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';
import { FP, seedHubs, type Seed } from './hub-seed';
import { guestOf, memberOf } from './journeys/people';
import { ROLES, type Slots } from './no-break-plan';
import { MARKER, WITNESSES, witnessTablesNotGrown } from './big-data-witnesses';

export { MARKER, WITNESSES };

const SQL_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'scripts', 'qa', 'big-data.sql');


/** Long, and with no break in it: the kind of name a person pastes. Under 120 characters, the shortest name CHECK. */
const UNBROKEN = `${MARKER}Extraordinarilylongunbrokenproductionnamewithnospaces`;
const LONG_TITLE = `${MARKER}: The Extraordinarily Long Production Title That Keeps Going Past Any Sensible Width, Season Two`;
/** The hub workshop's name once the seed has lengthened it: the desk's frame draws it (desk-session.ts checks it). */
const DESK_NAME = `Rail Stitch ${MARKER} Couture Workshop and Embroidery House`;


export interface Amplified { table: string; before: number | null; added: number; refused: number; note: string | null }

export interface BigData {
  /** The organisation's owner: a designer's membership and no persona, so the designer's frame. */
  owner: Seeded;
  hubs: Seed;
  slots: Slots;
  /** A session for each signed-in role, by the role's name in no-break-plan.ts ROLES. */
  accounts: Readonly<Record<string, Seeded>>;
  /** The workshop whose desk the desk role opens (desk-session.ts deskFor). */
  workshop: { vendorId: string; vendorName: string };
  amplified: readonly Amplified[];
}

async function one(q: Promise<{ id: string }[]>, what: string): Promise<string> {
  const id = (await q)[0]?.id;
  if (id === undefined) throw new Error(`the ${what} insert returned no row`);
  return id;
}

/** What the base rows add to the plan's record slots (no-break-plan.ts SlotName). */
type BaseSlots = Required<Pick<Slots,
  | 'note' | 'salesBill' | 'house' | 'listing' | 'talent' | 'purchaseOrder' | 'collection' | 'product' | 'bundle'
  | 'shipment' | 'assignment' | 'callSheet' | 'techPack' | 'writtenScene' | 'deskNote' | 'deskProposal'
  | 'designRequest' | 'billingVoucher' | 'studentBoard'>>;

/**
 * The rows that give the witness pages something with MARKER in it, and records for more of the plan's slots. Each
 * insert writes the columns an existing spec or the API already writes for that table (the hub seed, the billing,
 * marketplace, talent, merchandise, courier and students specs; the notes, schedule, tech-pack, written-scene and
 * desk routes), with values inside the table's CHECKs, so a refusal here is a schema change to read, not a guess to
 * adjust.
 */
async function baseRows(sql: postgres.Sql, owner: Seeded, hubs: Seed): Promise<BaseSlots> {
  const { orgId, userId, projectId } = owner;
  await sql`update orgs set name = ${`${MARKER} and Associates, Costume Design for Very Long-Running Productions`} where id = ${orgId}::uuid`;
  await sql`update projects set title = ${LONG_TITLE} where id = ${projectId}::uuid`;
  await sql`update users set display_name = ${UNBROKEN} where id = ${userId}::uuid`;
  await sql`update vendors set name = ${DESK_NAME} where id = ${hubs.vendor}::uuid`;
  await sql`insert into characters (org_id, project_id, normalized, canonical_name, scene_count)
    values (${orgId}::uuid, ${projectId}::uuid, 'QUILLFEATHER', ${`${MARKER} Okonkwo-Ramaswamy-Vasquez the Younger`}, 0)`;
  await sql`insert into vendors (org_id, name, created_by) values (${orgId}::uuid, ${`${MARKER} Fabric Mills`}, ${userId}::uuid)`;
  await sql`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
    values (${orgId}::uuid, ${projectId}::uuid, ${hubs.vendor}::uuid, 'manual', ${`${MARKER} wedding lehenga, hand embroidered`}, 'new', ${userId}::uuid)`;
  await sql`insert into measurement_specifications (org_id, project_id, character_id, name, size_labels, base_size_label)
    values (${orgId}::uuid, ${projectId}::uuid, ${hubs.vesna}::uuid, ${`${MARKER} blouse, fitted`}, ${sql.array(['M'])}, 'M')`;
  await sql`insert into personal_clients (org_id, name, created_by) values (${orgId}::uuid, ${`${MARKER} Private Client`}, ${userId}::uuid)`;
  const note = await one(sql<{ id: string }[]>`insert into notepad_notes (org_id, user_id, project_id, title, body)
    values (${orgId}::uuid, ${userId}::uuid, ${projectId}::uuid, ${`${MARKER} fitting notes`}, ${`${UNBROKEN} ${UNBROKEN}`}) returning id`, 'note');
  const house = await one(sql<{ id: string }[]>`insert into production_houses (org_id, name, created_by)
    values (${orgId}::uuid, ${`${MARKER} Pictures International`}, ${userId}::uuid) returning id`, 'production house');
  const salesBill = await one(sql<{ id: string }[]>`insert into sales_bills (org_id, production_house_id, issued_on, currency, created_by)
    values (${orgId}::uuid, ${house}::uuid, current_date, 'INR', ${userId}::uuid) returning id`, 'sales bill');
  await sql`insert into sales_bill_lines (org_id, sales_bill_id, description, quantity, rate_minor, created_by)
    values (${orgId}::uuid, ${salesBill}::uuid, ${`${MARKER} costume design, ten days`}, 10, 150000, ${userId}::uuid)`;
  const purchaseOrder = await one(sql<{ id: string }[]>`insert into purchase_orders (org_id, project_id, vendor_id, title, status, ordered_on, currency, created_by)
    values (${orgId}::uuid, ${projectId}::uuid, ${hubs.vendor}::uuid, ${`${MARKER} waistcoats, six`}, 'sent', current_date, 'INR', ${userId}::uuid) returning id`, 'purchase order');
  await sql`insert into purchase_order_lines (org_id, purchase_order_id, description, quantity, unit, rate_minor, created_by)
    values (${orgId}::uuid, ${purchaseOrder}::uuid, ${`${MARKER} waistcoat`}, 6, 'pc', 250000, ${userId}::uuid)`;
  const listing = await one(sql<{ id: string }[]>`insert into market_listings (org_id, title, price_minor, currency, category, status, offer, city, created_by)
    values (${orgId}::uuid, ${`${MARKER} colonial officer coat`}, 250000, 'INR', 'period', 'listed', 'rent', 'Mumbai', ${userId}::uuid) returning id`, 'market listing');
  const talent = await one(sql<{ id: string }[]>`insert into talent_profiles (org_id, name, role, created_by)
    values (${orgId}::uuid, ${`${MARKER} Surface Designer`}, 'surface_design', ${userId}::uuid) returning id`, 'talent profile');
  const collection = await one(sql<{ id: string }[]>`insert into merchandise_collections (org_id, project_id, name, created_by)
    values (${orgId}::uuid, ${projectId}::uuid, ${`${MARKER} launch collection`}, ${userId}::uuid) returning id`, 'merchandise collection');
  const product = await one(sql<{ id: string }[]>`insert into merchandise_products (org_id, collection_id, product_type, name, created_by)
    values (${orgId}::uuid, ${collection}::uuid, 'tshirt', ${`${MARKER} crew tee`}, ${userId}::uuid) returning id`, 'merchandise product');
  const bundle = await one(sql<{ id: string }[]>`insert into merchandise_bundles (org_id, collection_id, name, description, created_by)
    values (${orgId}::uuid, ${collection}::uuid, ${`${MARKER} premiere bundle`}, ${`${UNBROKEN} ${UNBROKEN}`}, ${userId}::uuid) returning id`, 'merchandise bundle');
  // The label page lists the production's shipments from one workshop (vendorId), so this one names the hub's.
  const shipment = await one(sql<{ id: string }[]>`insert into shipments (org_id, project_id, title, from_label, to_label, vendor_id, created_by)
    values (${orgId}::uuid, ${projectId}::uuid, ${`${MARKER} capes and waistcoats to set`}, 'Workshop', 'Stage 4', ${hubs.vendor}::uuid, ${userId}::uuid) returning id`, 'shipment');
  const assignment = await one(sql<{ id: string }[]>`insert into assignments (org_id, title, subject, marks, due_on, published_at, instructions, created_by)
    values (${orgId}::uuid, ${`${MARKER} character sheet, every costume change by hand`}, ${`${MARKER} costume history`}, 30, current_date + 12, now(),
      ${`${UNBROKEN} ${UNBROKEN}`}, ${userId}::uuid) returning id`, 'assignment');
  // A call sheet is a shoot day's (schedules.ts deriveSheet): its page takes the day's event id.
  const callSheet = await one(sql<{ id: string }[]>`insert into schedule_events (org_id, project_id, kind, title, on_date, starts_at, place, notes, created_by)
    values (${orgId}::uuid, ${projectId}::uuid, 'shoot', ${`${MARKER} day one, the long market sequence`}, current_date + 7, '07:00',
      ${`${MARKER} Film City, Stage 4, behind the old textile mill`}, ${`${UNBROKEN} ${UNBROKEN}`}, ${userId}::uuid) returning id`, 'shoot day');
  const techPack = await one(sql<{ id: string }[]>`insert into tech_packs (org_id, project_id, title, category, quantity, fabric_spec, notes, created_by)
    values (${orgId}::uuid, ${projectId}::uuid, ${`${MARKER} greatcoat, double breasted`}, 'Outerwear', 6, 'Wool melton, 600 gsm',
      ${`${UNBROKEN} ${UNBROKEN}`}, ${userId}::uuid) returning id`, 'tech pack');
  // A heading the compiled file can carry: one line, no " - " of its own (written_scenes_location_usable).
  const writtenScene = await one(sql<{ id: string }[]>`insert into written_scenes (org_id, project_id, order_key, int_ext, location, time_of_day, created_by)
    values (${orgId}::uuid, ${projectId}::uuid, 0, 'INT', ${`${MARKER.toUpperCase()} ATELIER, BACK ROOM`}, 'NIGHT', ${userId}::uuid) returning id`, 'written scene');
  // The desk's own records, in the hub workshop whose desk the desk role opens. A draft proposal has no sent_at.
  const deskNote = await one(sql<{ id: string }[]>`insert into vendor_notes (org_id, vendor_id, title, body)
    values (${orgId}::uuid, ${hubs.vendor}::uuid, ${`${MARKER} cutting notes`}, ${`${UNBROKEN} ${UNBROKEN}`}) returning id`, 'desk note');
  const deskProposal = await one(sql<{ id: string }[]>`insert into vendor_proposals (org_id, vendor_id, title, client_name, delivery_days, terms, status)
    values (${orgId}::uuid, ${hubs.vendor}::uuid, ${`${MARKER} wedding wardrobe, twelve looks`}, ${`${MARKER} Pictures International`}, 21,
      ${`${UNBROKEN} ${UNBROKEN}`}, 'draft') returning id`, 'desk proposal');
  await sql`insert into vendor_proposal_lines (org_id, vendor_id, proposal_id, style, quantity, rate_minor, currency, sort_order)
    values (${orgId}::uuid, ${hubs.vendor}::uuid, ${deskProposal}::uuid, ${`${MARKER} sherwani, hand embroidered`}, 2, 4500000, 'INR', 0)`;
  // No picture yet (moodboard_image_id is SET NULL by design), aimed at the seeded product: the merchandise arm.
  const designRequest = await one(sql<{ id: string }[]>`insert into design_requests (org_id, project_id, requested_changes, target_kind, target_merchandise_product_id, created_by)
    values (${orgId}::uuid, ${projectId}::uuid, ${`${MARKER}: ${UNBROKEN} ${UNBROKEN}`}, 'merchandise', ${product}::uuid, ${userId}::uuid) returning id`, 'design request');
  const billingVoucher = await one(sql<{ id: string }[]>`insert into cash_vouchers (org_id, paid_on, paid_to, amount_minor, currency, pay_mode, purpose, approved_by, project_id, created_by)
    values (${orgId}::uuid, current_date, ${`${MARKER} Embroidery Karigar Collective`}, 1250000, 'INR', 'UPI', ${`${MARKER} hand embroidery advance, ${UNBROKEN}`},
      ${`${MARKER} line producer`}, ${projectId}::uuid, ${userId}::uuid) returning id`, 'cash voucher');
  // The billing preview's two lists (`.bpv__list`, BillingPreview.tsx) draw only when something is kept in them: a
  // paper bill (/designer/billing/upload) and a bank statement (/designer/billing/statements), each without a file.
  await sql`insert into paper_bills (org_id, client_id, kind, party, reference, category, pay_mode, note, project_id, created_by)
    values (${orgId}::uuid, 'no-break-paper-bill', 'purchase', ${`${MARKER} Embroidery Karigar Collective`}, 'QF-0001', 'Tailoring', 'UPI',
      ${`${UNBROKEN} ${UNBROKEN}`}, ${projectId}::uuid, ${userId}::uuid)`;
  await sql`insert into bank_statements (org_id, client_id, bank, last4, created_by)
    values (${orgId}::uuid, 'no-break-bank-statement', ${`${MARKER} Cooperative Bank of Unusually Long Names`}, '4321', ${userId}::uuid)`;
  // A study board is a mood board of kind 'study', with no production subject (moodboards_subject_matches_kind).
  const studentBoard = await one(sql<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, name, brief, created_by)
    values (${orgId}::uuid, ${projectId}::uuid, 'study', ${`${MARKER} study, court silhouettes`}, ${`${UNBROKEN} ${UNBROKEN}`}, ${userId}::uuid) returning id`, 'study board');
  return {
    note, salesBill, house, purchaseOrder, listing, talent, collection, product, bundle,
    shipment, assignment, callSheet, techPack, writtenScene, deskNote, deskProposal, designRequest, billingVoucher, studentBoard,
  };
}

/** Run scripts/qa/big-data.sql on one connection: it defines a session-temporary function, then this calls it. */
async function amplify(sql: postgres.Sql, orgId: string): Promise<Amplified[]> {
  await sql.unsafe(readFileSync(SQL_FILE, 'utf8'));
  const rows = await sql<{ t_name: string; t_before: number | null; t_added: number; t_refused: number; t_note: string | null }[]>`
    select * from pg_temp.qa_big_data(${orgId}::uuid)`;
  return rows.map((r) => ({ table: r.t_name, before: r.t_before, added: r.t_added, refused: r.t_refused, note: r.t_note }));
}

/** An account for each signed-in role, in the big organisation. Names are long on purpose. */
async function accountsFor(owner: Seeded, hubs: Seed): Promise<Record<string, Seeded>> {
  const out: Record<string, Seeded> = { designer: owner };
  for (const role of ROLES) {
    if (role.kind === 'member') {
      out[role.name] = await memberOf(owner, { name: `${MARKER} ${role.name} with a long display name`, persona: role.persona ?? 'designer', role: 'designer' });
    } else if (role.kind === 'guest') {
      out[role.name] = await guestOf(owner, {
        name: `${MARKER} ${role.name} guest with a long display name`, persona: role.persona ?? 'crew', role: role.guestAs ?? 'crew',
        // A cast member is cast as a character (project_members_cast_has_character): the corpus's VESNA.
        characterId: role.guestAs === 'cast' ? hubs.vesna : null,
      });
    } else if (role.kind === 'admin') {
      const admin = await memberOf(owner, { name: `${MARKER} platform administrator`, persona: 'designer', role: 'designer' });
      const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
      try { await sql`update users set is_platform_admin = true where id = ${admin.userId}::uuid`; } finally { await sql.end({ timeout: 5 }); }
      out[role.name] = admin;
    }
  }
  return out;
}

/**
 * THE SEED. Prints what it grew and what the database refused, so a run says how big its data was.
 * `browser` makes the costume through the API, with the owner's session, as link-integrity.spec.ts does.
 */
export async function seedBigData(browser: Browser): Promise<BigData> {
  const owner = await seedOrg('no-break');
  const hubs = await seedHubs(owner.orgId, owner.userId, owner.projectId);

  const context = await browser.newContext();
  let costume = '';
  try {
    await useSession(context, owner);
    const made = await context.request.post(`/api/characters/${hubs.vesna}/costumes`, { data: { name: 'Wedding', sceneId: hubs.scenes[1] } });
    expect(made.status(), await made.text()).toBe(201);
    costume = (await made.json() as { id: string }).id;
  } finally {
    await context.close();
  }

  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let base: BaseSlots;
  let amplified: Amplified[];
  try {
    base = await baseRows(sql, owner, hubs);
    amplified = await amplify(sql, owner.orgId);
  } finally {
    await sql.end({ timeout: 5 });
  }

  const grown = amplified.filter((a) => a.added > 0);
  const refused = amplified.filter((a) => a.refused > 0);
  const leftAlone = amplified.filter((a) => a.added === 0 && a.refused === 0 && a.before !== 0);
  // Said before anything is asserted, so a failed run still says how big its data was and what was not copied.
  process.stdout.write(`\n  big data: ${grown.length} tables grown, ${grown.reduce((n, a) => n + a.added, 0)} rows added; `
    + `${refused.length} tables refused some copies:\n${refused.map((a) => `    ${a.table}: ${a.refused} refused — ${a.note ?? ''}`).join('\n')}\n`
    + `  ${leftAlone.length} tables left alone or not copied:\n${leftAlone.map((a) => `    ${a.table}: ${a.note ?? 'nothing added'}`).join('\n')}\n`);
  // Non-vacuity: an amplifier that copied nothing would leave a small organisation calling itself big. A fresh
  // organisation has rows in about a dozen tables the amplifier may copy, so fewer than five grown is a broken run.
  expect(grown.length, `the amplifier grew almost nothing:\n${amplified.map((a) => `${a.table}: ${a.note ?? ''}`).join('\n')}`).toBeGreaterThanOrEqual(5);
  // And every table a witness page lists must have grown, or that page is checked on its one or two seeded rows.
  expect(witnessTablesNotGrown(amplified), 'witness tables the amplifier did not grow').toEqual([]);

  const accounts = await accountsFor(owner, hubs);
  const slots: Slots = {
    project: owner.projectId, character: hubs.vesna, performer: hubs.performer, vendor: hubs.vendor, request: hubs.request,
    spec: hubs.spec, script: hubs.script, costume, sceneKey: `p:${FP(0)}`, ...base,
  };
  return {
    owner, hubs, slots, accounts,
    workshop: { vendorId: hubs.vendor, vendorName: DESK_NAME },
    amplified,
  };
}
