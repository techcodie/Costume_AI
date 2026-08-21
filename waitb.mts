import postgres from 'postgres';
const sql = postgres('postgres://costume:costume@localhost:5433/costume', { max: 1, onnotice(){} });
for (;;) {
  const r = await sql`select count(*) filter (where created_at > now() - interval '6 hours')::text n
                      from costume_looks where script_id='b6e79db9-ab49-43de-b261-22bd417b6c8d'::uuid`;
  if (Number(r[0].n) > 0) { console.log('SCRIPT-B looks written:', r[0].n); break; }
  await new Promise((r) => setTimeout(r, 20000));
}
await sql.end();
