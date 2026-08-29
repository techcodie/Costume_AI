/**
 * THE REVISION HISTORY. Two stores, one list, and it REPLAYS rather than
 * snapshots.
 *
 * ── WHAT THIS IS NOT ──
 *
 * There is no snapshot of the breakdown at any point in time and there is not
 * going to be one. A breakdown is `parse + operations`, computed on read. What
 * is stored is the parse and the list of edits; a state is what you get by
 * replaying the list up to a point, never a thing that was saved.
 *
 * That distinction is not pedantry, it is the reason the numbers can be
 * trusted. A snapshot taken at edit 4 and a replay of edits 1–4 can disagree,
 * and when they do nothing says which is right. With no snapshot there is only
 * one answer to compute and it is computed the same way every time.
 *
 * The page has to SAY this, because "revision history" everywhere else in
 * software means stored versions, and a user who assumes that will assume a
 * revert restores a saved copy. It does not — see below.
 *
 * ── REVERT IS AN ENTRY, NOT A DELETION ──
 *
 * Undoing operation 7 appends `{kind: 'undo', undoes: 7}` as operation 12. The
 * log never shrinks and nothing is ever removed from it, which is enforced by
 * the GRANT: `costume_app` holds SELECT and INSERT on both tables and no
 * UPDATE or DELETE. So the history of a breakdown includes the mistakes and
 * the corrections, in the order they happened, and "who undid this and when"
 * is answerable — which it would not be if an undo erased its target.
 *
 * An entry that has been undone is marked, not hidden. Hiding it would make
 * the list disagree with the seq numbers it displays.
 *
 * ── AND WHY A RE-PARSE IS IN THE SAME LIST BUT NOT THE SAME TABLE ──
 *
 * `breakdown_operations` is edits replayed ONTO a parse; every entry must mean
 * something to `apply()`. A re-parse is the thing they are replayed onto. It
 * belongs in the same NARRATIVE — it is by far the most destructive thing that
 * happens to a breakdown — and not in the same table. See migration 0023.
 */
import type { OrgTx } from '../org-context.js';

export interface HistoryAuthor {
  id: string | null;
  /** Null when the row has no user behind it — the dev login shim. Never faked. */
  email: string | null;
}

export interface HistoryEntry {
  at: string;
  author: HistoryAuthor;
  /** `operation` replays onto the parse; `parse` is the parse itself. */
  source: 'operation' | 'parse';
  kind: string;
  /** Log position. Present only on operations — parse events are not replayed. */
  seq: number | null;
  /** The operation body, or the parse outcome. Rendered, never interpreted here. */
  detail: Record<string, unknown>;
  /** For an undo: the seq it cancels. */
  undoes: number | null;
  /** For an operation: the seq of the undo that cancelled it, if any. */
  undoneBy: number | null;
  /** Parser version either side. Both null on an operation. */
  parserVersionBefore: string | null;
  parserVersionAfter: string | null;
  sceneCountBefore: number | null;
  sceneCountAfter: number | null;
}

export interface ScriptHistory {
  scriptId: string;
  entries: HistoryEntry[];
  /**
   * WHETHER THE PARSE HISTORY IS COMPLETE.
   *
   * `script_parse_events` was not backfilled — a re-parsed script no longer
   * knows which version first parsed it, so a synthesised row would name the
   * wrong one confidently. False means parses before recording began are
   * missing and the page must say so, rather than showing a list that reads as
   * "this script has never been re-parsed".
   */
  parseHistoryComplete: boolean;
  /** Stated on the response so a renderer cannot present this as snapshots. */
  model: 'replayed';
}

interface OperationRow {
  seq: number;
  kind: string;
  body: Record<string, unknown>;
  created_at: string;
  created_by: string | null;
  author_email: string | null;
}

interface ParseEventRow {
  kind: string;
  parser_version_before: string | null;
  parser_version_after: string;
  scene_count_before: number | null;
  scene_count_after: number;
  outcome: Record<string, unknown>;
  created_at: string;
  created_by: string | null;
  author_email: string | null;
}

export async function historyFor(
  tx: OrgTx, scriptId: string,
): Promise<ScriptHistory | null> {
  const [script] = await tx<{ id: string }[]>`
    select id from scripts where id = ${scriptId}::uuid`;
  if (script === undefined) return null;

  /*
   * The author's email is joined rather than looked up per row. `users` is not
   * org-scoped — its RLS policy goes through `memberships` — so this join is
   * the one place where the identity of an editor becomes visible, and it is
   * restricted by that policy exactly like any other read.
   */
  const operations = await tx<OperationRow[]>`
    select o.seq, o.kind, o.body, o.created_at, o.created_by, u.email as author_email
    from breakdown_operations o
    left join users u on u.id = o.created_by
    where o.script_id = ${scriptId}::uuid
    order by o.seq asc`;

  const parses = await tx<ParseEventRow[]>`
    select p.kind, p.parser_version_before, p.parser_version_after,
           p.scene_count_before, p.scene_count_after, p.outcome,
           p.created_at, p.created_by, u.email as author_email
    from script_parse_events p
    left join users u on u.id = p.created_by
    where p.script_id = ${scriptId}::uuid
    order by p.created_at asc`;

  /*
   * WHICH OPERATIONS HAVE BEEN UNDONE, from the log itself.
   *
   * Same derivation `apply()` uses, and deliberately not a stored flag: a
   * column saying "undone" would be a second answer to a question the log
   * already answers, and the two would eventually disagree.
   */
  const undoneBy = new Map<number, number>();
  for (const op of operations) {
    if (op.kind !== 'undo') continue;
    const target = op.body['undoes'];
    if (typeof target === 'number') undoneBy.set(target, op.seq);
  }

  const entries: HistoryEntry[] = [];

  for (const op of operations) {
    const undoes = op.kind === 'undo' && typeof op.body['undoes'] === 'number'
      ? op.body['undoes'] : null;
    entries.push({
      at: new Date(op.created_at).toISOString(),
      author: { id: op.created_by, email: op.author_email },
      source: 'operation',
      kind: op.kind,
      seq: op.seq,
      detail: op.body,
      undoes,
      undoneBy: undoneBy.get(op.seq) ?? null,
      parserVersionBefore: null,
      parserVersionAfter: null,
      sceneCountBefore: null,
      sceneCountAfter: null,
    });
  }

  for (const parse of parses) {
    entries.push({
      at: new Date(parse.created_at).toISOString(),
      author: { id: parse.created_by, email: parse.author_email },
      source: 'parse',
      kind: parse.kind,
      seq: null,
      detail: parse.outcome,
      undoes: null,
      undoneBy: null,
      parserVersionBefore: parse.parser_version_before,
      parserVersionAfter: parse.parser_version_after,
      sceneCountBefore: parse.scene_count_before,
      sceneCountAfter: parse.scene_count_after,
    });
  }

  /*
   * ONE LIST, NEWEST FIRST, ordered by time.
   *
   * Ties break with the parse FIRST, because an operation recorded in the same
   * millisecond as a parse necessarily replays onto it — sorting newest-first
   * puts the parse below its operations, which is where it belongs.
   */
  entries.sort((a, b) => {
    const byTime = b.at.localeCompare(a.at);
    if (byTime !== 0) return byTime;
    if (a.source !== b.source) return a.source === 'parse' ? 1 : -1;
    return (b.seq ?? 0) - (a.seq ?? 0);
  });

  return {
    scriptId,
    entries,
    // A script with no parse row at all predates recording. It cannot have
    // been parsed zero times, so the absence is a gap and never a count.
    parseHistoryComplete: parses.length > 0,
    model: 'replayed',
  };
}
