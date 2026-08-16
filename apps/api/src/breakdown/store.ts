/**
 * Reading and appending the operation log. The only place that touches the
 * `breakdown_operations` table.
 *
 * Append-only is enforced by the grant (SELECT, INSERT — no UPDATE, no DELETE),
 * so nothing here can violate it even by mistake. An undo is an INSERT.
 */
import type { OrgTx } from '../org-context.js';
import type { Operation, OperationBody } from './types.js';

interface OperationRow {
  seq: number;
  kind: string;
  body: OperationBody;
  created_by: string | null;
  created_at: string;
}

/** The whole log for a script, in application order. */
export async function readLog(tx: OrgTx, scriptId: string): Promise<Operation[]> {
  const rows = await tx<OperationRow[]>`
    select seq, kind, body, created_by, to_json(created_at)#>>'{}' as created_at
    from breakdown_operations
    where script_id = ${scriptId}::uuid
    order by seq asc`;
  return rows.map((r) => ({
    seq: r.seq,
    body: r.body,
    createdBy: r.created_by,
    createdAt: r.created_at,
  }));
}

/**
 * Append one entry.
 *
 * `seq` is allocated inside the statement rather than read-then-written: two
 * merges submitted at once would otherwise both read the same max and collide
 * on the unique constraint — or worse, one would win silently. The unique
 * constraint on (script_id, seq) is the backstop, and this makes hitting it
 * require genuine concurrency rather than ordinary double-clicking.
 */
export async function appendOperation(
  tx: OrgTx,
  input: { orgId: string; projectId: string; scriptId: string; userId: string | null },
  body: OperationBody,
): Promise<Operation> {
  const [row] = await tx<OperationRow[]>`
    insert into breakdown_operations (org_id, project_id, script_id, seq, kind, body, created_by)
    select ${input.orgId}::uuid, ${input.projectId}::uuid, ${input.scriptId}::uuid,
           coalesce(max(seq), 0) + 1, ${body.kind}, ${tx.json(body as never)},
           ${input.userId}::uuid
    from breakdown_operations where script_id = ${input.scriptId}::uuid
    returning seq, kind, body, created_by, to_json(created_at)#>>'{}' as created_at`;
  if (row === undefined) throw new Error('operation insert returned no row');
  return {
    seq: row.seq,
    body: row.body,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}
