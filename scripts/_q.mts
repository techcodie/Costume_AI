import postgres from 'postgres';
const sql = postgres(`postgres://costume:costume@localhost:${process.env['POSTGRES_PORT'] ?? '5432'}/costume`, { max: 1, onnotice: () => {} });
const rows = await sql`select aggregation_key, chosen, chosen_source from garment_choices where jsonb_array_length(chosen) > 0 limit 4`;
for (const r of rows) console.log(r['aggregation_key'], '->', JSON.stringify(r['chosen']), r['chosen_source']);
console.log('--- palette colours ---');
const p = await sql`select word, hex, role, sort from palette_colours order by sort limit 12`;
console.table(p);
await sql.end({ timeout: 5 });
