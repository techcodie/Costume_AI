/**
 * WHAT DOES COLOURING A COSTUME ACTUALLY COST, IN CLICKS?
 *
 * ── WHY THE CORPUS FRACTION WAS THE WRONG NUMBER ──
 *
 * "6.5% of 1045 garments have a colour" counts socks and belts nobody will
 * ever colour, so it measures the corpus rather than the work. Nobody colours
 * a corpus; somebody opens ONE costume and finishes it. The figure that
 * decides whether assignment is a problem is how many clicks that takes, and
 * the distribution of it — because one costume is a sample.
 *
 * ── AND WHETHER THE SCRIPT'S OWN COLOURS ARE FREE REACH ──
 *
 * The second half asks whether a proposal seeded from what the WRITER
 * specified would help garments that are not already helped. If the two sets
 * overlap, it helps the helped and is not worth building.
 *
 * Usage:  POSTGRES_PORT=5433 npx tsx scripts/assignment-effort.mts
 */
import postgres from 'postgres';
import process from 'node:process';

import { aggregationKey } from '@costume/llm';
import { hexForWord } from '../apps/api/src/images/colour-hex.js';
import { specifiedAttributes } from '../apps/api/src/images/attributes.js';

interface ChosenAttribute { kind: string; word: string }
interface Item { item: string; layer?: string }

/** The layers that read on camera. Base, footwear and accessories do not. */
const ON_CAMERA = new Set(['outer', 'mid']);

const sql = postgres(
  `postgres://costume:costume@localhost:${process.env['POSTGRES_PORT'] ?? '5432'}/costume`,
  { max: 1, onnotice: () => {} },
);

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  const a = sorted[lo] ?? 0;
  const b = sorted[hi] ?? 0;
  return lo === hi ? a : a + (b - a) * (at - lo);
}

const scripts = await sql<{ id: string; filename: string; project_id: string }[]>`
  select id::text, filename, project_id::text from scripts order by created_at`;

/** Per costume, across both scripts. */
const perCostumeAll: number[] = [];
const perCostumeOnCamera: number[] = [];

/** Item 2's two sets, counted over every garment. */
let garments = 0;
let scriptSpecifiesColour = 0;
let hasChosenWithHex = 0;
let bothSets = 0;
let specifiedOnly = 0;
let chosenOnly = 0;
let neither = 0;
let specifiedWithAnyChoiceRow = 0;
let specifiedWithChosenColour = 0;
let specifiedResolvable = 0;

for (const s of scripts) {
  const looks = await sql<{ costume_key: string; items: Item[] }[]>`
    select costume_key, items from costume_looks
    where script_id = ${s.id}::uuid and is_current`;
  const choices = await sql<{
    costume_key: string; aggregation_key: string; chosen: ChosenAttribute[];
  }[]>`
    select cl.costume_key, gc.aggregation_key, gc.chosen
      from garment_choices gc
      left join costume_looks cl
        on cl.is_current and cl.script_id = gc.script_id
       and 'c:' || cl."character" || ':' || cl.scene_keys[1] = gc.change_key
     where gc.script_id = ${s.id}::uuid`;
  const palette = await sql<{ word: string; hex: string | null }[]>`
    select pc.word, pc.hex from palette_colours pc
    join palettes p on p.id = pc.palette_id
    where p.project_id = ${s.project_id}::uuid`;

  const storedHex = new Map(palette.map((p) => [p.word.toLowerCase(), p.hex]));
  const chosenBy = new Map<string, ChosenAttribute[]>();
  for (const c of choices) chosenBy.set(`${c.costume_key} ${c.aggregation_key}`, c.chosen ?? []);

  const scriptAll: number[] = [];
  const scriptOnCamera: number[] = [];

  for (const look of looks) {
    const items = look.items ?? [];
    scriptAll.push(items.length);
    let onCamera = 0;
    for (const it of items) {
      garments += 1;
      if (ON_CAMERA.has(it.layer ?? 'unspecified')) onCamera += 1;

      // Does the SCRIPT name a colour for this garment?
      const specifiedColour = specifiedAttributes(it.item)
        .some((a) => a.kind === 'colour');
      // Does it already have a chosen colour that resolves to a hex?
      const chosen = chosenBy.get(`${look.costume_key} ${aggregationKey(it.item)}`) ?? [];
      const chosenColour = chosen.find((a) => a.kind === 'colour');
      const resolved = chosenColour !== undefined
        && ((storedHex.get(chosenColour.word.toLowerCase()) ?? null) !== null
          || hexForWord(chosenColour.word) !== null);

      if (specifiedColour) {
        scriptSpecifiesColour += 1;
        if (chosenBy.has(`${look.costume_key} ${aggregationKey(it.item)}`)) {
          specifiedWithAnyChoiceRow += 1;
        }
        if (chosenColour !== undefined) specifiedWithChosenColour += 1;
        const word = specifiedAttributes(it.item).find((a) => a.kind === 'colour')?.word;
        if (word !== undefined && hexForWord(word) !== null) specifiedResolvable += 1;
      }
      if (resolved) hasChosenWithHex += 1;
      if (specifiedColour && resolved) bothSets += 1;
      else if (specifiedColour) specifiedOnly += 1;
      else if (resolved) chosenOnly += 1;
      else neither += 1;
    }
    scriptOnCamera.push(onCamera);
  }

  perCostumeAll.push(...scriptAll);
  perCostumeOnCamera.push(...scriptOnCamera);

  const a = [...scriptAll].sort((x, y) => x - y);
  const o = [...scriptOnCamera].sort((x, y) => x - y);
  console.log(`\n${s.filename}   ${looks.length} costumes`);
  console.log(`  garments per costume    median ${quantile(a, 0.5).toFixed(1)}  `
    + `p90 ${quantile(a, 0.9).toFixed(1)}  max ${a[a.length - 1] ?? 0}`);
  console.log(`  outer/mid per costume   median ${quantile(o, 0.5).toFixed(1)}  `
    + `p90 ${quantile(o, 0.9).toFixed(1)}  max ${o[o.length - 1] ?? 0}`);
}

const all = [...perCostumeAll].sort((x, y) => x - y);
const cam = [...perCostumeOnCamera].sort((x, y) => x - y);

console.log('\n── BOTH SCRIPTS ──');
console.log(`costumes                 ${all.length}`);
console.log(`garments per costume     median ${quantile(all, 0.5).toFixed(1)}  `
  + `p90 ${quantile(all, 0.9).toFixed(1)}  max ${all[all.length - 1] ?? 0}`);
console.log(`outer/mid per costume    median ${quantile(cam, 0.5).toFixed(1)}  `
  + `p90 ${quantile(cam, 0.9).toFixed(1)}  max ${cam[cam.length - 1] ?? 0}`);

/*
 * CLICKS, COUNTED OFF THE ACTUAL CONTROL.
 *
 * From an OPEN costume: one click on `assign colours`, then one click per
 * garment on a palette swatch. The panel stays open, so there is no reopening
 * cost per garment — that was the change, and this is the number it bought.
 */
const clicks = (n: number): number => 1 + n;
console.log('\nCLICKS FROM AN OPEN COSTUME TO EVERY OUTER/MID GARMENT COLOURED');
console.log('  = 1 (assign colours) + 1 per garment; the panel stays open');
console.log(`  median ${clicks(quantile(cam, 0.5)).toFixed(1)}  `
  + `p90 ${clicks(quantile(cam, 0.9)).toFixed(1)}  `
  + `worst ${clicks(cam[cam.length - 1] ?? 0)}`);
const overTen = cam.filter((n) => clicks(n) > 10).length;
console.log(`  costumes needing more than 10 clicks: ${overTen}/${cam.length}  `
  + `${((overTen / (cam.length || 1)) * 100).toFixed(1)}%`);

console.log('\n── DOES THE SCRIPT\'S OWN COLOUR ADD REACH? ──');
const pct = (n: number): string => `${n}/${garments}  ${((n / garments) * 100).toFixed(1)}%`;
console.log(`garments                          ${garments}`);
console.log(`script specifies a colour         ${pct(scriptSpecifiesColour)}`);
console.log(`already has a chosen colour+hex   ${pct(hasChosenWithHex)}`);
console.log(`  BOTH (already helped)           ${pct(bothSets)}`);
console.log(`  script only (the free reach)    ${pct(specifiedOnly)}`);
console.log(`  chosen only                     ${pct(chosenOnly)}`);
console.log(`  neither                         ${pct(neither)}`);
/*
 * WHY THE OVERLAP IS WHAT IT IS. A zero is either a finding or a bug in the
 * question, and the difference is whether the script-specified garments have
 * a choice row at all. If they do not, the proposer is skipping them by
 * design — `chosen` is for what the script does NOT say — and the disjointness
 * is structural rather than coincidental.
 */
console.log(`\nof the ${scriptSpecifiesColour} script-specified-colour garments:`);
console.log(`  have a choice row at all      ${specifiedWithAnyChoiceRow}`);
console.log(`  have a chosen colour          ${specifiedWithChosenColour}`);
console.log(`  their specified word resolves ${specifiedResolvable}`);

const overlap = hasChosenWithHex === 0 ? 0 : (bothSets / hasChosenWithHex) * 100;
console.log(`\noverlap: ${overlap.toFixed(1)}% of already-coloured garments are ones `
  + 'the script also specifies');

await sql.end({ timeout: 5 });
