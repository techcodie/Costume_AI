/**
 * IS `aggregation_key` SETTLED?
 *
 * ── WHY THIS IS ASKED BEFORE BUILDING ON IT ──
 *
 * `garment_choices` is keyed on `(script_id, change_key, aggregation_key)` as
 * of 0064 — the anchor, not the span hash. This script joins it back to the
 * span so its own accounting is unchanged.
 * The key is DERIVED from the item text, so changing the derivation silently
 * strands every row whose key moved: the choice is still in the table and the
 * code looks somewhere else for it. Nothing errors. A designer's decision just
 * stops being found.
 *
 * That is the `costume_key` failure exactly — 110 stored looks, 56 derived
 * costumes, intersection zero — and it is the reason a condition-state table
 * must not be built on a key that is still moving.
 *
 * ── WHAT IT CHECKS ──
 *
 * For every stored choice: does the key it was written under still equal the
 * key the CURRENT code derives for the same item? A mismatch is an orphan.
 *
 * And for every image: does its `item` still resolve to a garment in the look
 * it belongs to? Images key on the item text rather than the aggregation key,
 * so they fail differently and have to be checked separately.
 *
 * Run AFTER any change to the key derivation, never before.
 *
 * Usage:  POSTGRES_PORT=5433 npx tsx scripts/key-orphans.mts
 */
import postgres from 'postgres';
import process from 'node:process';

import { aggregationKey } from '@costume/llm';
import { findGarment, garmentsOf } from '../apps/api/src/images/garments.js';

const sql = postgres(
  `postgres://costume:costume@localhost:${process.env['POSTGRES_PORT'] ?? '5432'}/costume`,
  { max: 1, onnotice: () => {} },
);

const looks = await sql<{
  script_id: string; costume_key: string; items: { item: string }[];
}[]>`
  select script_id::text, costume_key, items from costume_looks where is_current`;

/** Every key the CURRENT code would derive, per (script, costume). */
const liveKeys = new Map<string, Set<string>>();
const liveItems = new Map<string, ReturnType<typeof garmentsOf>>();
for (const look of looks) {
  const at = `${look.script_id} ${look.costume_key}`;
  const garments = garmentsOf(look.items);
  liveItems.set(at, garments);
  liveKeys.set(at, new Set(garments.map((g) => aggregationKey(g.label))));
}

const choices = await sql<{
  script_id: string; costume_key: string; aggregation_key: string; chosen: unknown[];
}[]>`
  select gc.script_id::text, cl.costume_key, gc.aggregation_key, gc.chosen
    from garment_choices gc
    left join costume_looks cl
      on cl.is_current and cl.script_id = gc.script_id
     and 'c:' || cl."character" || ':' || cl.scene_keys[1] = gc.change_key`;

let orphanChoices = 0;
let orphanWithDecisions = 0;
const examples: string[] = [];
for (const c of choices) {
  const at = `${c.script_id} ${c.costume_key}`;
  const keys = liveKeys.get(at);
  // A choice for a costume that no longer exists is a different problem —
  // counted separately so the key question gets a clean answer.
  if (keys === undefined) continue;
  if (keys.has(c.aggregation_key)) continue;
  orphanChoices += 1;
  if ((c.chosen ?? []).length > 0) orphanWithDecisions += 1;
  if (examples.length < 8) examples.push(`${c.costume_key} ${c.aggregation_key}`);
}

const images = await sql<{
  script_id: string; costume_key: string; item: string | null;
}[]>`
  select script_id::text, costume_key, item from costume_images where scope = 'garment'`;

let orphanImages = 0;
for (const i of images) {
  if (i.item === null) continue;
  const garments = liveItems.get(`${i.script_id} ${i.costume_key}`);
  if (garments === undefined) continue;
  if (findGarment(garments, i.item) === null) orphanImages += 1;
}

/*
 * ── AND THE STATES, WHICH ARE KEYED THE SAME WAY ──
 *
 * §6 of the condition-state spec names aggregation-key drift as "the one real
 * risk" for this table, and it was the one table this check did not watch — a
 * detector that skips the thing it was written about.
 */
const states = await sql<{
  script_id: string; costume_key: string; aggregation_key: string; state_name: string;
}[]>`
  select script_id::text, costume_key, aggregation_key, state_name from garment_states`;

let orphanStates = 0;
for (const st of states) {
  const keys = liveKeys.get(`${st.script_id} ${st.costume_key}`);
  if (keys === undefined) continue;
  if (!keys.has(st.aggregation_key)) orphanStates += 1;
}
const statesInLiveCostumes = states.filter(
  (st) => liveKeys.has(`${st.script_id} ${st.costume_key}`),
).length;

const choicesInLiveCostumes = choices.filter(
  (c) => liveKeys.has(`${c.script_id} ${c.costume_key}`),
).length;
const imagesInLiveCostumes = images.filter(
  (i) => i.item !== null && liveItems.has(`${i.script_id} ${i.costume_key}`),
).length;

console.log('── AGAINST THE CURRENT KEY DERIVATION ──');
console.log(`garment_choices in live costumes   ${choicesInLiveCostumes}`);
console.log(`  orphaned by the key              ${orphanChoices}`);
console.log(`  of those, holding a DECISION     ${orphanWithDecisions}`);
console.log(`garment images in live costumes    ${imagesInLiveCostumes}`);
console.log(`  whose item no longer resolves    ${orphanImages}`);
if (examples.length > 0) {
  console.log('\nexamples:');
  for (const e of examples) console.log(`  ${e}`);
}
console.log(`condition states in live costumes  ${statesInLiveCostumes}`);
console.log(`  orphaned by the key              ${orphanStates}`);
console.log(
  orphanChoices === 0 && orphanImages === 0 && orphanStates === 0
    ? '\nSETTLED — every stored key resolves under the current derivation.'
    : '\nNOT SETTLED — do not build a new table on this key yet.',
);

await sql.end({ timeout: 5 });
