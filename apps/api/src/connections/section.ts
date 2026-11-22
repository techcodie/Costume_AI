/**
 * ONE SECTION OF A CONNECTED RAIL: one query, at most six items and a count
 * (Update 5, Prompt 15b).
 *
 * ── ONE STATEMENT PER SECTION ──
 *
 * Every section is a single SQL statement returning one row: the count of
 * everything that matches, and the first six by the section's own order. The
 * count and the items come from the same snapshot, so "4 costumes" can never
 * sit above three chips because a row arrived between two queries.
 *
 * ── ORDERED BY ITS OWN RULE ──
 *
 * Newest `updated_at` first, then id — or `created_at` where a row is never
 * edited (a character), or a rule the section states (open requests first,
 * scenes in script order, co-stars by scenes shared). Never by a position in
 * some other list (CLAUDE.md: address rows by identity).
 *
 * ── A SECTION THAT FAILS FAILS ALONE ──
 *
 * Each runs inside its own SAVEPOINT. A failed statement aborts a Postgres
 * transaction; without the savepoint the first failure would turn every later
 * section into "current transaction is aborted" and the whole rail would go
 * blank. With it, the failed section is named in `failed`, rolled back to its
 * savepoint, and the rest still answer. A failed section carries no count: a
 * count from a query that did not run is a number nobody measured.
 */
import type { OrgTx } from '../org-context.js';
import type { EntityKey } from '../entities.js';

/** One record on a rail. `kind`/`id` (with `parent`, `view`) are what its chip links to. */
export interface ConnectionItem {
  /** Unique within the section: the item's own row identity. */
  key: string;
  /** Null for an item that is a fact, not a record (a garment slot, a contact line). */
  kind: EntityKey | null;
  id: string | null;
  label: string;
  parent: string | null;
  /** A named page of the linked record (`palettes`, `fit-card`). */
  view: string | null;
  /** A short fact beside the name: a state, a count, a production. */
  detail: string | null;
}

/** Money per currency, never added across currencies (A.7). */
export interface CurrencyTotal { currency: string; planned: number | null; actual: number | null }

export interface Section {
  key: string;
  count: number;
  items: ConnectionItem[];
  more: boolean;
  /** "x of y": the y, for a section that counts a part of a whole (Measured). */
  of?: number;
  totals?: CurrencyTotal[];
}

export interface Connections { sections: Section[]; failed: string[] }

export interface SectionSpec {
  key: string;
  /** One statement; `$1` is the hub record's id. Must select `count`, `items` (json) and may select `of`, `totals`. */
  sql: string;
}

interface RawItem { key?: string; kind?: string | null; id?: string | null; label?: string | null; parent?: string | null; view?: string | null; detail?: string | null }
interface Row { count: number; items: RawItem[] | null; of?: number | null; totals?: CurrencyTotal[] | null }

export const SECTION_LIMIT = 6;

/**
 * The common shape: `matched` is a CTE selecting `id, label, parent, detail`
 * plus the columns `order` names; the statement returns the count and the
 * first six. `kind` and `view` are fixed per section.
 */
export function listSection(key: string, kind: EntityKey | null, matched: string, order: string, view: string | null = null): SectionSpec {
  return {
    key,
    sql: `with matched as (${matched})
      select (select count(*)::int from matched) as count,
        coalesce((select json_agg(json_build_object(
          'key', x.id, 'kind', ${kind === null ? 'null' : `'${kind}'`}, 'id', x.id, 'label', x.label,
          'parent', x.parent, 'view', ${view === null ? 'null' : `'${view}'`}, 'detail', x.detail))
          from (select * from matched order by ${order} limit ${SECTION_LIMIT}) x), '[]'::json) as items`,
  };
}

function cleanItems(raw: RawItem[] | null): ConnectionItem[] {
  return (raw ?? []).map((r) => ({
    key: String(r.key ?? r.id ?? ''),
    kind: (r.kind ?? null) as EntityKey | null,
    id: r.id ?? null,
    label: r.label ?? '',
    parent: r.parent ?? null,
    view: r.view ?? null,
    detail: r.detail ?? null,
  }));
}

/** Run every section, each in its own savepoint; a failure is named, never a blank rail. */
export async function runSections(
  tx: OrgTx, id: string, specs: readonly SectionSpec[],
  onFail: (key: string, error: unknown) => void = () => {},
): Promise<Connections> {
  const sections: Section[] = [];
  const failed: string[] = [];
  for (const spec of specs) {
    try {
      const rows = await tx.savepoint((sp) => sp.unsafe<Row[]>(spec.sql, [id]));
      const row = rows[0];
      if (row === undefined) throw new Error(`section ${spec.key} returned no row`);
      const items = cleanItems(row.items);
      sections.push({
        key: spec.key,
        count: row.count,
        items,
        more: row.count > items.length,
        ...(row.of === undefined || row.of === null ? {} : { of: row.of }),
        ...(row.totals === undefined || row.totals === null ? {} : { totals: row.totals }),
      });
    } catch (error) {
      // Named on the interface, and logged for whoever reads the server's log.
      failed.push(spec.key);
      onFail(spec.key, error);
    }
  }
  return { sections, failed };
}
