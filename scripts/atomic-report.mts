import postgres from 'postgres';
import process from 'node:process';
import { atomicEntry, aggregationKey, type EntryKind } from '@costume/llm';

const sql = postgres(`postgres://costume:costume@localhost:${process.env['POSTGRES_PORT'] ?? '5432'}/costume`, { max: 1, onnotice: () => {} });
const rows = await sql<{ items: { item: string }[] }[]>`
  select items from costume_looks where is_current`;

const byKind = new Map<EntryKind, string[]>();
let total = 0;
let units = 0;
for (const r of rows) for (const it of r.items ?? []) {
  total += 1;
  const a = atomicEntry(it.item);
  units += a.units.length;
  byKind.set(a.kind, [...(byKind.get(a.kind) ?? []), it.item]);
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
