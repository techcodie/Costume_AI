/**
 * NORMALISE THE STORED GARMENT NAMES. Idempotent, reports what it moved.
 *
 *     pnpm normalise-items            report only, writes nothing
 *     pnpm normalise-items --write    apply
 *
 * ── WHY A BACKFILL AND NOT ONLY A FIX AT EXTRACTION ──
 *
 * `aggregateDraws` now normalises on the way in, so anything extracted from
 * here on is clean. That does nothing for rows already stored, and re-running
 * the extraction to clean them costs real money — $0.0639 for the two scripts
 * in this database. The rows are the record; they get fixed in place.
 *
 * ── WHY NOT A MIGRATION ──
 *
 * The rule lives in `normaliseItem`, in TypeScript, next to the extraction
 * that produces these strings. Re-implementing it in SQL would be a second
 * copy of a rule whose whole purpose is that one answer applies everywhere —
 * and the SQL copy would be the one nobody updated.
 *
 * ── WHAT IT DOES, AND WHAT IT REFUSES TO DO ──
 *
 * Drops entries that say nothing. Moves a parenthetical out of the name into
 * `note`. Drops `(optional)` entirely, because `isContingent` already reads it
 * and one fact stored twice is two facts that eventually disagree.
 *
 * It classifies NOTHING. `cigarette (prop)` keeps its note and stays a garment
 * entry: whether a prop belongs in wardrobe at all is a breakdown-convention
 * question with production-specific boundary cases, and this script deciding
 * one of those would be exactly the wrong thing done invisibly.
 */
import postgres from 'postgres';
import { normaliseItem } from '@costume/llm';

const WRITE = process.argv.includes('--write');
const PORT = process.env['POSTGRES_PORT'] ?? '5432';
const URL = process.env['DATABASE_URL'] ?? `postgres://costume:costume@localhost:${PORT}/costume`;

interface Item { item?: string; note?: string; [k: string]: unknown }

const sql = postgres(URL, { max: 1, onnotice: () => {} });

/*
 * CURRENT ROWS ONLY, and only the `items` column.
 *
 * `items` is the AGGREGATED view — already derived from the draws, so
 * normalising it changes a derivation rather than a record. `draw_items` holds
 * what each draw actually returned and is not touched: that is the evidence,
 * and this codebase does not edit evidence. Superseded looks are left alone for
 * the same reason — they are the record of what was returned at the time.
 */
const rows = await sql<{ id: string; items: Item[] }[]>`
  select id::text, items from costume_looks
  where is_current and jsonb_array_length(coalesce(items,'[]'::jsonb)) > 0`;

let dropped = 0;
let noted = 0;
let renamed = 0;
let rowsChanged = 0;
const examples: string[] = [];

for (const row of rows) {
  const before = row.items ?? [];
  const after: Item[] = [];
  let touched = false;

  for (const entry of before) {
    const raw = typeof entry.item === 'string' ? entry.item : '';
    const n = normaliseItem(raw);
    if (n.empty) {
      dropped += 1;
      touched = true;
      if (examples.length < 20) examples.push(`  DROP   ${JSON.stringify(raw)}`);
      continue;
    }
    const next: Item = { ...entry, item: n.item };
    if (n.note !== null && entry.note === undefined) {
      next['note'] = n.note;
      noted += 1;
    }
    if (n.item !== raw.trim()) {
      renamed += 1;
      touched = true;
      if (examples.length < 20) {
        examples.push(`  RENAME ${JSON.stringify(raw)} -> ${JSON.stringify(n.item)}`
          + (n.note === null ? '' : ` + note ${JSON.stringify(n.note)}`));
      }
    }
    after.push(next);
  }

  if (!touched) continue;
  rowsChanged += 1;
  if (WRITE) {
    await sql`update costume_looks set items = ${sql.json(after as never)} where id = ${row.id}::uuid`;
  }
}

process.stdout.write(`looks examined     ${rows.length}\n`);
process.stdout.write(`looks changed      ${rowsChanged}\n`);
process.stdout.write(`entries dropped    ${dropped}   (the extraction declining)\n`);
process.stdout.write(`notes extracted    ${noted}\n`);
process.stdout.write(`names cleaned      ${renamed}\n\n`);
for (const e of examples) process.stdout.write(`${e}\n`);
process.stdout.write(
  WRITE ? '\nWRITTEN.\n' : '\nDRY RUN — nothing written. Re-run with --write.\n',
);

await sql.end();
