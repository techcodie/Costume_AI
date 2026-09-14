/**
 * RE-KEY THE CHOICES THIS TURN'S DERIVATION CHANGE ORPHANED.
 *
 * ── WHY THIS IS NEEDED ──
 *
 * `aggregationKey` stopped matching garment nouns as SUBSTRINGS this turn —
 * `tie` inside `tied`, `rag` inside `fragrance` — which is correct and which
 * moved keys. A `garment_choices` row written under the old derivation is then
 * looked for under the new one, is not found, and the designer's decision
 * silently stops existing. Nothing errors.
 *
 * That is the `costume_key` failure exactly: 110 stored looks, 56 derived
 * costumes, intersection zero, and the rows were gone by the time anybody
 * noticed. The difference here is that the change and the repair are in the
 * same turn, so nothing is lost.
 *
 * ── HOW THE MAPPING IS BUILT ──
 *
 * Not guessed. The OLD derivation is re-implemented below exactly as it was,
 * so every live item yields both its old key and its new one. A row whose key
 * matches an old key is moved to the corresponding new key. A row that matches
 * nothing is left alone and REPORTED — a repair that silently drops what it
 * cannot place is the thing being repaired.
 *
 * Usage:
 *   POSTGRES_PORT=5433 npx tsx scripts/rekey-choices.mts          (dry run)
 *   POSTGRES_PORT=5433 npx tsx scripts/rekey-choices.mts --write
 */
import postgres from 'postgres';
import process from 'node:process';

import { aggregationKey } from '@costume/llm';
import { garmentsOf } from '../apps/api/src/images/garments.js';

const WRITE = process.argv.includes('--write');

/**
 * THE OLD DERIVATION, reproduced verbatim from before this turn's change.
 *
 * Substring matching, and the fallback to the whole entry's last word. Kept
 * here rather than in the library: it exists to build a mapping once, and a
 * second live implementation of a key is how two of them drift.
 */
const GARMENT_NOUNS_OLD = [
  'sweatshirt', 'undershirt', 'nightgown', 'turtleneck', 'waistcoat', 'overcoat',
  'stockings', 'cufflinks', 'jumpsuit', 'raincoat', 'trousers', 'slippers', 'cardigan',
  'pullover', 'sneakers', 'trainers', 'necklace', 'bracelet', 'earrings', 'headscarf',
  'sleepwear', 'footwear', 'overalls', 'leggings', 'sandals', 'blouse', 'blazer',
  'jacket', 'sweater', 'hoodie', 'anorak', 'jersey', 'shorts', 'slacks', 'kameez',
  'salwar', 'apron', 'tunic', 'parka', 'poncho', 'shawl', 'gloves', 'scarf', 'boots',
  'shoes', 'socks', 'jeans', 'shirt', 'dress', 'skirt', 'pants', 'tshirt', 'watch',
  'badge', 'kurta', 'dhoti', 'saree', 'lungi', 'gown', 'robe', 'suit', 'vest', 'coat',
  'belt', 'sari', 'hat', 'cap', 'tie', 'bag', 'tee',
  'neckwear', 'bandana', 'handbag', 'tights', 'purse', 'clutch', 'wig',
].sort((a, b) => b.length - a.length);

const SYNONYM_OLD: Record<string, string> = {
  tshirt: 'tee', pants: 'trousers', slacks: 'trousers', sneakers: 'trainers',
  saree: 'sari', gray: 'grey',
};

/**
 * THE GENERATION BEFORE THAT — before `tights`, `purse`, `clutch`, `bandana`,
 * `neckwear`, `handbag` and `wig` were added to the noun list last turn.
 *
 * Two generations of change have moved this key, and a repair that knows only
 * the most recent one leaves the older orphans stranded while reporting
 * success. Measured: 4 rows, 1 holding a decision, were orphaned by the noun
 * additions rather than by the boundary fix.
 */
const ADDED_LAST_TURN = new Set([
  'neckwear', 'bandana', 'handbag', 'tights', 'purse', 'clutch', 'wig', 'necktie',
]);
const GARMENT_NOUNS_GEN0 = GARMENT_NOUNS_OLD.filter((n) => !ADDED_LAST_TURN.has(n));

function keyWith(nouns: readonly string[], item: string): string {
  const bare = item.trim().toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z\s'-]/g, ' ');
  const head = bare.split(/\s+or\s+|\//)[0] ?? bare;
  let found: string | null = null;
  for (const word of head.split(/\s+/)) {
    if (word === '') continue;
    for (const noun of nouns) {
      if (!word.includes(noun)) continue;
      found = SYNONYM_OLD[noun] ?? noun;
      break;
    }
  }
  if (found !== null) return found;
  // Gen 0 fell back to the LAST WORD OF THE WHOLE ENTRY — the inversion.
  const words = bare.trim().split(/\s+/).filter((w) => w !== '');
  return words.at(-1) ?? item.trim().toLowerCase();
}

function gen0Key(item: string): string {
  return keyWith(GARMENT_NOUNS_GEN0, item);
}

function oldKey(item: string): string {
  const bare = item.trim().toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z\s'-]/g, ' ');
  const head = bare.split(/\s+or\s+|\//)[0] ?? bare;
  let found: string | null = null;
  for (const word of head.split(/\s+/)) {
    if (word === '') continue;
    for (const noun of GARMENT_NOUNS_OLD) {
      if (!word.includes(noun)) continue;
      found = SYNONYM_OLD[noun] ?? noun;
      break;
    }
  }
  if (found === null) {
    for (const word of bare.split(/\s+/)) {
      if (word === '') continue;
      for (const noun of GARMENT_NOUNS_OLD) {
        if (!word.includes(noun)) continue;
        found = SYNONYM_OLD[noun] ?? noun;
        break;
      }
    }
  }
  if (found !== null) return found;
  const words = head.trim().split(/\s+/).filter((w) => w !== '');
  return words.at(-1) ?? item.trim().toLowerCase();
}

const sql = postgres(
  `postgres://costume:costume@localhost:${process.env['POSTGRES_PORT'] ?? '5432'}/costume`,
  { max: 1, onnotice: () => {} },
);

const looks = await sql<{
  script_id: string; costume_key: string; items: { item: string }[];
}[]>`
  select script_id::text, costume_key, items from costume_looks where is_current`;

/** (script, costume) -> old key -> new key. */
const mapping = new Map<string, Map<string, string>>();
const liveKeys = new Map<string, Set<string>>();
for (const look of looks) {
  const at = `${look.script_id} ${look.costume_key}`;
  const per = mapping.get(at) ?? new Map<string, string>();
  const keys = liveKeys.get(at) ?? new Set<string>();
  for (const g of garmentsOf(look.items)) {
    // BOTH generations map to the same live key, so a row written under either
    // can be placed. Set in order so the newer wins a tie.
    per.set(gen0Key(g.label), aggregationKey(g.label));
    per.set(oldKey(g.label), aggregationKey(g.label));
    keys.add(aggregationKey(g.label));
  }
  mapping.set(at, per);
  liveKeys.set(at, keys);
}

const choices = await sql<{
  id: string; script_id: string; costume_key: string;
  aggregation_key: string; chosen: unknown[];
}[]>`
  /*
   * 0064 MOVED THIS TABLE OFF THE SPAN HASH. Joined back to the span here so
   * the rest of this script — which groups by `script_id + costume_key` — is
   * unchanged. LEFT JOIN so a choice whose anchor resolves to nothing still
   * appears and is counted `unplaceable`, which is what it already means.
   * The UPDATE below still addresses rows by `id`, so it is unaffected.
   */
  select gc.id::text, gc.script_id::text, cl.costume_key, gc.aggregation_key, gc.chosen
  from garment_choices gc
  left join costume_looks cl
    on cl.is_current and cl.script_id = gc.script_id
   and 'c:' || cl."character" || ':' || cl.scene_keys[1] = gc.change_key`;

let moved = 0;
let unplaceable = 0;
let collided = 0;
for (const c of choices) {
  const at = `${c.script_id} ${c.costume_key}`;
  const keys = liveKeys.get(at);
  if (keys === undefined || keys.has(c.aggregation_key)) continue;

  const target = mapping.get(at)?.get(c.aggregation_key);
  if (target === undefined) {
    unplaceable += 1;
    console.log(`  UNPLACEABLE  ${c.costume_key} "${c.aggregation_key}" `
      + `(${(c.chosen ?? []).length} chosen) — left alone`);
    continue;
  }
  /*
   * A COLLISION IS REFUSED, NOT MERGED. If the target key already has a row,
   * two entries now share a key and merging would silently pick a winner
   * between two designers' decisions.
   */
  const existing = choices.find(
    (o) => o.script_id === c.script_id && o.costume_key === c.costume_key
      && o.aggregation_key === target && o.id !== c.id,
  );
  if (existing !== undefined) {
    collided += 1;
    console.log(`  COLLISION    ${c.costume_key} "${c.aggregation_key}" -> "${target}" `
      + '— target already holds a row, left alone');
    continue;
  }

  moved += 1;
  console.log(`  ${WRITE ? 'MOVED ' : 'would'}       ${c.costume_key} `
    + `"${c.aggregation_key}" -> "${target}" (${(c.chosen ?? []).length} chosen)`);
  if (WRITE) {
    await sql`
      update garment_choices set aggregation_key = ${target}, updated_at = now()
      where id = ${c.id}::uuid`;
  }
}

console.log(`\n${WRITE ? 'moved' : 'would move'}: ${moved}`);
console.log(`unplaceable (left alone): ${unplaceable}`);
console.log(`collisions (left alone): ${collided}`);
if (!WRITE) console.log('\nDry run. Pass --write to apply.');

await sql.end({ timeout: 5 });
