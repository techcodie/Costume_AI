/**
 * A SAMPLE FITTING IN EVERY DEMO STUDIO — so a demo sign-in sees measurements
 * on a stand-in photograph without setting anything up.
 *
 *     DATABASE_URL=… pnpm demo:sample-fitting
 *
 * The stand-in photographs (apps/web/lib/stand-ins.ts) show only on a body a
 * person chose as a woman or a man. A fresh demo studio has none chosen, so
 * its fitting page opened on a drawn outline and nobody saw a photograph.
 * This adds, to each studio marked as sample data (`orgs.source = 'demo'`,
 * 0077), one specification:
 *
 *   "Sample fitting" — a woman's body, four measurements typed (chest, waist,
 *   hip, shoulder width), in the studio's first production that is not
 *   archived. The closest stand-in is picked from those four, so Actor Fitting
 *   & Measurement opens on her photograph with a tape at each.
 *
 * ── IDEMPOTENT ──
 *
 * The specification's id is derived from the studio's id, so a second run
 * finds it and adds nothing (`on conflict (id) do nothing`). Its measurements
 * are written only in the run that made it: what people using the demo then
 * change is left as they left it. A studio with no production is skipped and
 * said so.
 *
 * ── WHAT IT REFUSES ──
 *
 * A studio that is not sample data is never touched: the only studios read are
 * `source = 'demo'`. Nothing is printed but what was made.
 */
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

import postgres from 'postgres';

import { SAMPLE_FITTING, sampleFittingId } from './sample-fitting.ts';

async function main(): Promise<void> {
  const url = process.env['DATABASE_URL'];
  if (url === undefined || url === '') throw new Error('DATABASE_URL is required');
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const studios = await sql<{ id: string; name: string }[]>`
      select id::text, name from orgs where source = 'demo' order by created_at, id`;
    if (studios.length === 0) {
      process.stdout.write('no studio is marked as sample data: nothing to do (run `pnpm demo:login` first)\n');
      return;
    }
    for (const studio of studios) {
      const line = await sql.begin(async (tx) => {
        await tx`select set_config('app.current_org', ${studio.id}, true)`;
        const [project] = await tx<{ id: string; title: string }[]>`
          select id::text, title from projects
          where org_id = ${studio.id}::uuid and archived_at is null
          order by created_at, id limit 1`;
        if (project === undefined) return `${studio.name}: no open production, skipped`;

        const id = sampleFittingId(studio.id);
        const made = await tx<{ id: string }[]>`
          insert into measurement_specifications (
            id, org_id, project_id, name, size_labels, base_size_label, preferred_unit, status,
            simulation_body_kind
          ) values (
            ${id}::uuid, ${studio.id}::uuid, ${project.id}::uuid, ${SAMPLE_FITTING.name},
            ${tx.array([SAMPLE_FITTING.sizeLabel])}::text[], ${SAMPLE_FITTING.sizeLabel}, 'cm', 'draft',
            ${SAMPLE_FITTING.bodyKind}
          )
          on conflict (id) do nothing
          returning id::text`;
        if (made.length === 0) return `${studio.name}: "${SAMPLE_FITTING.name}" already there, left as it is`;

        let order = 0;
        for (const p of SAMPLE_FITTING.poms) {
          const [definition] = await tx<{ id: string }[]>`
            insert into pom_definitions (org_id, name, code)
            values (${studio.id}::uuid, ${p.name}, ${p.code})
            on conflict (org_id, code) do update set name = pom_definitions.name
            returning id::text`;
          if (definition === undefined) throw new Error('impossible: the measurement definition upsert returned no row');
          const [pom] = await tx<{ id: string }[]>`
            insert into specification_poms (
              org_id, specification_id, pom_definition_id, base_value_cm, sort_order, view,
              measurement_type, body_region, value_source
            ) values (
              ${studio.id}::uuid, ${id}::uuid, ${definition.id}::uuid, ${p.cm}, ${order}, 'front',
              ${p.type}, ${p.region}, 'typed'
            )
            on conflict (specification_id, pom_definition_id) do nothing
            returning id::text`;
          if (pom === undefined) throw new Error(`impossible: the new specification already had a ${p.name} measurement`);
          await tx`
            insert into specification_pom_values (org_id, specification_pom_id, size_label, value_cm, source)
            values (${studio.id}::uuid, ${pom.id}::uuid, ${SAMPLE_FITTING.sizeLabel}, ${p.cm}, 'calculated')
            on conflict (specification_pom_id, size_label) do nothing`;
          order += 1;
        }
        return `${studio.name}: "${SAMPLE_FITTING.name}" made in ${project.title}, ${String(order)} measurements`;
      });
      process.stdout.write(`sample fitting: ${line}\n`);
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/* Run when invoked, not when imported (a test reads the constants). */
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    process.stderr.write(`The sample fitting failed: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
