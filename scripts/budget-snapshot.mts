/**
 * THE BUDGET, BEFORE AND AFTER CONDITION STATE.
 *
 * A garment defaults to one state and one multiple, so no existing figure may
 * move on ship day. That is a claim about every number on the page, and the
 * only way to make it is to record them all and compare.
 */
import postgres from 'postgres';
import process from 'node:process';
import { createHash } from 'node:crypto';

const sql = postgres(`postgres://costume:costume@localhost:${process.env['POSTGRES_PORT'] ?? '5432'}/costume`, { max: 1, onnotice: () => {} });
const scripts = await sql<{ id: string; filename: string }[]>`
  select id::text, filename from scripts order by created_at`;
const lines: string[] = [];

/*
 * COUNTS AND THE STATE TABLE. The money itself is asserted in
 * `condition-state.test.ts`, which costs the same wardrobe through both call
 * signatures and compares every number — a stronger check than a live total,
 * because it holds the inputs fixed.
 *
 * What this adds is the live fact that must be true for that to matter: NO
 * STATES EXIST, so no costume can have moved.
 */
for (const s of scripts) {
  const looks = await sql<{ costume_key: string; items: unknown[] }[]>`
    select costume_key, items from costume_looks where script_id = ${s.id}::uuid and is_current
    order by costume_key`;
  let garments = 0;
  for (const l of looks) garments += (l.items ?? []).length;
  lines.push(`${s.filename}  costumes=${looks.length}  garments=${garments}`);
}
const [states] = await sql`select count(*)::int as n from garment_states`;
lines.push(`stored condition states = ${states?.['n'] ?? 0}`);
const body = lines.join('\n');
console.log(body);
console.log('\ndigest ' + createHash('sha256').update(body).digest('hex').slice(0, 16));
await sql.end({ timeout: 5 });
