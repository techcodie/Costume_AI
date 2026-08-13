/**
 * GET /v1/projects — cursor-paginated.
 *
 * Exists to exercise the whole chain end to end: token -> user -> org ->
 * membership -> role -> org-scoped transaction -> RLS-filtered read. It has no
 * feature value of its own in this unit, and the isolation tests go through it
 * rather than through the database layer, because over the wire is where the
 * property has to hold.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';

/**
 * CURSOR, never OFFSET (architecture.md §5.3). An OFFSET scan re-reads every
 * skipped row and shifts under concurrent inserts, which on a 12-episode series
 * means a designer paging through 1,500 scenes sees duplicates and gaps.
 *
 * ── THE CURSOR IS AN ID, AND NOTHING ELSE ──
 *
 * The ordering key is `(created_at, id)` — created_at alone is not unique,
 * since a parse inserts many rows in one transaction and they share a
 * timestamp. The obvious cursor is therefore that pair, carried to the client
 * and back.
 *
 * It does not survive the round trip. Two separate truncations, both silent,
 * both found by the pagination test walking every page:
 *
 *   1. `timestamptz` holds microseconds; a JavaScript `Date` holds
 *      milliseconds. Building the cursor from the driver's Date turned
 *      `.268297` into `.268`.
 *   2. Rendering the timestamp losslessly in SQL does not help, because
 *      postgres.js parses a date-shaped STRING parameter back into a Date
 *      before sending it. The value arriving at the server was `.268` again:
 *
 *          param_text  2026-08-13 21:36:21.268+00
 *          row_text    2026-08-13 21:36:21.268297+00
 *
 * Either way the cursor lands just BEHIND the row it was built from, `>` stays
 * true for that row, and every page returns the same first row forever — no
 * error, no warning, a paging client that never terminates.
 *
 * So the timestamp never leaves the database. The cursor carries the last row's
 * id, and the comparison reads that row's own `created_at` in a subquery:
 *
 *     where (created_at, id) > (select created_at, id from projects where id = $1)
 *
 * Nothing is parsed, formatted, or re-parsed, so there is no precision to lose.
 * It is also SAFER: that subquery is subject to the same RLS policy, so a
 * cursor built from another organisation's row resolves to no row, the
 * comparison is NULL, and the page comes back empty rather than revealing a
 * position in someone else's list.
 *
 * A cursor whose row has since been deleted behaves the same way — an empty
 * final page. That is a deliberate trade: correct and boring beats clever.
 */
export interface Cursor {
  id: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Base64url, so clients treat it as opaque rather than constructing their own. */
export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(cursor.id, 'utf8').toString('base64url');
}

export function decodeCursor(raw: string): Cursor | null {
  try {
    const id = Buffer.from(raw, 'base64url').toString('utf8');
    // Shape-checked here rather than left to Postgres: a 500 on a malformed
    // cursor is a client error wearing a server error's clothes.
    if (!UUID.test(id)) return null;
    return { id };
  } catch {
    return null;
  }
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

interface ProjectRow {
  id: string;
  title: string;
  production_house: string | null;
  created_at: Date | string;
}

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

export function registerProjects(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/projects', orgRoute(async ({ tx, membership, request, reply }) => {
    const query = request.query as { cursor?: string; limit?: string };

    const limit = Math.min(
      MAX_LIMIT,
      Math.max(1, Number.parseInt(query.limit ?? `${DEFAULT_LIMIT}`, 10) || DEFAULT_LIMIT),
    );

    let cursor: Cursor | null = null;
    if (query.cursor !== undefined && query.cursor !== '') {
      cursor = decodeCursor(query.cursor);
      // A cursor we cannot read is a client error, not an excuse to silently
      // return page one — that would loop a paging client forever.
      if (cursor === null) return reply.code(400).send({ error: 'malformed cursor' });
    }

    // NO org_id PREDICATE ANYWHERE IN THIS QUERY, deliberately. Filtering is the
    // POLICY's job. Writing it here as well would create a second place that has
    // to be right, and a false sense that the first one is optional — and the
    // day RLS is misconfigured, this query must break rather than quietly work.
    //
    // One extra row is fetched to answer "is there a next page" without a second
    // count query, which on a large table is the expensive part.
    const rows = cursor === null
      ? await tx<ProjectRow[]>`
          select id, title, production_house, created_at
          from projects
          order by created_at asc, id asc
          limit ${limit + 1}`
      : await tx<ProjectRow[]>`
          select id, title, production_house, created_at
          from projects
          where (created_at, id) > (
            select created_at, id from projects where id = ${cursor.id}::uuid
          )
          order by created_at asc, id asc
          limit ${limit + 1}`;

    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      role: membership.role,
      projects: page.map((r) => ({
        id: r.id,
        title: r.title,
        productionHouse: r.production_house,
        createdAt: iso(r.created_at),
      })),
      nextCursor: rows.length > limit && last !== undefined ? encodeCursor({ id: last.id }) : null,
    };
  }));
}
