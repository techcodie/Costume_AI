/**
 * WHAT DEPENDS ON A RECORD, BEFORE IT IS DELETED (Update 5, Prompt 15i).
 *
 *   blocking   rows whose foreign key RESTRICTs the delete — the API answers
 *              409 `{ dependents: [{ kind, noun, count }] }` and deletes nothing
 *   cascading  rows that go with it — the dialog says so, with counts, before
 *              the person confirms
 *   kept       rows that stay and are worth saying so (copied sizes)
 *
 * Each count is read from the table that holds the foreign key, by identity,
 * inside the caller's organisation (RLS). A kind with no entry here has no
 * dependents to report — nothing is guessed.
 */
import type { OrgTx } from './org-context.js';

export interface Dependent { kind: string; noun: [string, string]; count: number }
export interface Dependents { blocking: Dependent[]; cascading: Dependent[]; kept: Dependent[] }

/** The tables whose foreign key to a workshop is ON DELETE RESTRICT (pg_constraint, 0072–0114). */
const VENDOR_RESTRICT: readonly [table: string, kind: string, noun: [string, string]][] = [
  ['costume_vendor_assignments', 'assignment', ['costume assignment', 'costume assignments']],
  ['tailor_requests', 'tailor-request', ['tailor request', 'tailor requests']],
  ['purchase_orders', 'purchase-order', ['purchase order', 'purchase orders']],
  ['style_quotes', 'quote', ['quote', 'quotes']],
  ['material_requests', 'material-request', ['material request', 'material requests']],
  ['measurement_guides', 'measurement-guide', ['measurement guide', 'measurement guides']],
  ['tailor_budget_lines', 'budget-line', ['budget line', 'budget lines']],
  ['raw_material_shares', 'raw-material-share', ['raw material share', 'raw material shares']],
];

async function counted(tx: OrgTx, list: readonly [string, string, [string, string]][], column: string, id: string): Promise<Dependent[]> {
  const out: Dependent[] = [];
  for (const [table, kind, noun] of list) {
    // Table and column names are constants above; the id is a bound parameter.
    const [row] = await tx.unsafe<{ n: number }[]>(`select count(*)::int as n from ${table} where ${column} = $1::uuid`, [id]);
    if ((row?.n ?? 0) > 0) out.push({ kind, noun, count: row?.n ?? 0 });
  }
  return out;
}

/** Null when the record does not exist in this organisation. */
export async function dependentsOf(tx: OrgTx, kind: string, id: string): Promise<Dependents | null> {
  if (kind === 'vendor') {
    const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${id}::uuid`;
    if (v === undefined) return null;
    return { blocking: await counted(tx, VENDOR_RESTRICT, 'vendor_id', id), cascading: [], kept: [] };
  }
  if (kind === 'performer') {
    const [p] = await tx<{ id: string }[]>`select id from performers where id = ${id}::uuid`;
    if (p === undefined) return null;
    return {
      blocking: [],
      cascading: await counted(tx, [
        ['character_performers', 'character', ['character it plays', 'characters it plays']],
        ['performer_group_members', 'family', ['family membership', 'family memberships']],
      ], 'performer_id', id),
      kept: await counted(tx, [['character_measurements', 'character', ['character’s copied sizes', 'characters’ copied sizes']]], 'copied_from_performer_id', id),
    };
  }
  return { blocking: [], cascading: [], kept: [] };
}

/** "4 tailor requests and 2 purchase orders" — the counts as one phrase. */
export function phrase(list: readonly Dependent[]): string {
  const parts = list.map((d) => `${d.count} ${d.count === 1 ? d.noun[0] : d.noun[1]}`);
  return parts.length <= 1 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1] ?? ''}`;
}
