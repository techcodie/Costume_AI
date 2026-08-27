import postgres from 'postgres';
import process from 'node:process';
import { type EntryKind } from '@costume/llm';
// THROUGH THE PRODUCT'S OWN LOADER, which injects the attribute vocabulary.
// Calling `atomicEntry` bare measures the noun proxy, not what ships.
import { garmentsOf } from '../apps/api/src/images/garments.js';

const sql = postgres(`postgres://costume:costume@localhost:${process.env['POSTGRES_PORT'] ?? '5432'}/costume`, { max: 1, onnotice: () => {} });
const rows = await sql<{ items: { item: string }[] }[]>`
  select items from costume_looks where is_current`;

const byKind = new Map<EntryKind, string[]>();
let total = 0;
let units = 0;
for (const r of rows) for (const g of garmentsOf(r.items)) {
  total += 1;
  units += g.units.length;
  byKind.set(g.kind, [...(byKind.get(g.kind) ?? []), g.label]);
}
console.log(`entries ${total}   renderable units ${units}\n`);
for (const [kind, list] of [...byKind.entries()].sort((a, b) => b[1].length - a[1].length)) {
  const pct = ((list.length / total) * 100).toFixed(1);
  console.log(`${kind.padEnd(14)} ${String(list.length).padStart(4)}  ${pct.padStart(5)}%`);
  if (kind !== 'single') {
    const uniq = [...new Set(list)].slice(0, 8);
    console.log(`   e.g. ${uniq.join(' | ')}`);
  }
}
await sql.end({ timeout: 5 });
