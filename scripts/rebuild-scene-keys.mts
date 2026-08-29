/**
 * REBUILD `costume_looks.scene_keys` AS DERIVED KEYS.
 *
 *     pnpm rebuild-scene-keys            report only, writes nothing
 *     pnpm rebuild-scene-keys --write    apply
 *
 * ── WHAT IT RECOVERS, AND FROM WHAT ──
 *
 * The column held scene ROW UUIDS. A re-parse replaces every scene row, so
 * after one, 0 of 304 stored keys resolved to a scene. Migration 0032 marked
 * every such entry `u:<old value>` — honest, and the pessimistic direction.
 *
 * Most of them are recoverable, and `costume_key` is why. It is hashed over the
 * DERIVED keys of the span, so it names the same costume before and after a
 * re-parse. Re-deriving costumes from today's breakdown and matching on that
 * key gives back the span this look was actually extracted from.
 *
 * ── WHAT IT REFUSES TO DO ──
 *
 * A look whose costume no longer derives keeps its `u:` entries. That is a look
 * for a span the current breakdown does not produce — a real fact about the
 * script having changed — and guessing at a replacement would put a derived
 * key on a row that was never extracted from it. `u:` says "not resolvable",
 * which is what is true.
 *
 * It never touches a superseded row. Those are the record of what was written
 * at the time.
 *
 * IDEMPOTENT. A second run finds nothing to do, which is the property that
 * makes it safe to run at all.
 */
import postgres from 'postgres';

import { withOrgContext } from '../apps/api/src/org-context.js';
import { breakdownKeyOf, loadBreakdown } from '../apps/api/src/scene-dto.js';
import { deriveCostumes } from '../apps/api/src/budget/costumes.js';
import { userBoundaries } from '../apps/api/src/budget/service.js';

const WRITE = process.argv.includes('--write');
const PORT = process.env['POSTGRES_PORT'] ?? '5432';
const URL = process.env['DATABASE_URL'] ?? `postgres://costume:costume@localhost:${PORT}/costume`;

const sql = postgres(URL, { max: 2, onnotice: () => {} });
const w = (s: string) => process.stdout.write(`${s}\n`);

/*
 * The org context comes from a membership row rather than an argument. This is
 * a maintenance script against one database; asking for an org id would invite
 * the wrong one to be typed.
 */
const [who] = await sql<{ org_id: string; user_id: string }[]>`
  select org_id::text, user_id::text from memberships limit 1`;
if (who === undefined) throw new Error('no membership row — cannot open an org context');

const scripts = await sql<{ script_id: string }[]>`
  select distinct script_id::text from costume_looks where is_current`;

let examined = 0;
let rebuilt = 0;
let alreadyDerived = 0;
let unresolvable = 0;
let entriesFixed = 0;
let entriesLeft = 0;

for (const { script_id } of scripts) {
  /** costume_key -> the span's derived keys, from today's breakdown. */
  const spans = await withOrgContext(sql, who.user_id, who.org_id, async (tx) => {
    const { scenes, log } = await loadBreakdown(tx, script_id);
    const byId = new Map(scenes.map((s) => [s.id, s]));
    const boundaries = await userBoundaries(tx, script_id, scenes, log);
    const out = new Map<string, string[]>();
    for (const c of deriveCostumes(scenes, boundaries)) {
      out.set(c.id, c.sceneKeys.map((k) => {
        const scene = byId.get(k);
        return scene === undefined ? `u:${k}` : breakdownKeyOf(scene);
      }));
    }
    return out;
  });

  const looks = await sql<{ id: string; costume_key: string; scene_keys: string[] }[]>`
    select id::text, costume_key, scene_keys from costume_looks
    where is_current and script_id = ${script_id}::uuid`;

  for (const look of looks) {
    examined += 1;
    const stale = look.scene_keys.filter((k) => k.startsWith('u:')).length;
    if (stale === 0) { alreadyDerived += 1; continue; }

    const derived = spans.get(look.costume_key);
    if (derived === undefined) {
      unresolvable += 1;
      entriesLeft += stale;
      continue;
    }
    /*
     * THE COUNT MUST MATCH. `costume_key` is a hash of the span, so a differing
     * length means the key collided or the derivation changed shape — either
     * way this is not the same span and writing it would attach a look to
     * scenes it was never extracted from. Loud, not skipped.
     */
    if (derived.length !== look.scene_keys.length) {
      throw new Error(
        `costume_key matches but the span changed length: `
        + `${look.scene_keys.length} stored, ${derived.length} derived`,
      );
    }
    rebuilt += 1;
    entriesFixed += stale;
    if (WRITE) {
      await sql`
        update costume_looks set scene_keys = ${sql.array(derived)}
        where id = ${look.id}::uuid`;
    }
  }
}

w(`current looks examined     ${examined}`);
w(`already derived            ${alreadyDerived}`);
w(`rebuilt from costume_key   ${rebuilt}   (${entriesFixed} entries)`);
w(`left unresolvable          ${unresolvable}   (${entriesLeft} entries)`);
w('');
w(WRITE ? 'WRITTEN.' : 'DRY RUN — nothing written. Re-run with --write.');
await sql.end();
