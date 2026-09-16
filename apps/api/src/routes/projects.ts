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
import { currentRateCard } from '../budget/service.js';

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

  /**
   * PATCH /v1/projects/:id -> rename the production.
   *
   * ── WHY THIS EXISTS ──
   *
   * The seeded production is called "Untitled Development Project", and that
   * string is not confined to a settings screen: it is the heading of the
   * MASTER COSTUME BREAKDOWN and of every per-character plot, which are the
   * sheets a costume department prints and works from. A document headed
   * "Untitled Development Project" is not a document anybody can hand to an AD.
   *
   * The Productions page said "Read-only for now", so there was no way to
   * change it from inside the product at all. Seeding a nicer string would have
   * moved the placeholder rather than removed it — the next person to make a
   * real production would be stuck with whatever the seed decided.
   *
   * ── WHAT IT DELIBERATELY IS NOT ──
   *
   * Not a general project update. `production_house` and `created_at` are not
   * writable here, and there is no create and no delete: the session pins one
   * production, so creating a second one from this endpoint would make a row
   * nothing in the product can reach. Title is the field that is wrong on
   * screen, so title is the field this changes.
   *
   * NO org PREDICATE — same reasoning as the list below. RLS scopes the update,
   * so a project in another org is simply not there to be renamed, and this
   * must break rather than quietly work if the policy is ever wrong.
   */
  app.patch('/v1/projects/:id', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });

    const body = request.body as Record<string, unknown> | null;
    if (body === null || typeof body !== 'object') {
      return reply.code(400).send({ error: 'body must be an object' });
    }

    const raw = body['title'];
    if (typeof raw !== 'string') {
      return reply.code(400).send({ error: 'title must be a string' });
    }
    const title = raw.trim();
    /*
     * AN EMPTY TITLE IS REFUSED RATHER THAN STORED.
     *
     * A blank one does not render as "no title" anywhere it is used — it
     * renders as a missing heading on a printed sheet, which reads as a broken
     * document rather than an unnamed one. Refusing is the only outcome that
     * cannot be misread.
     */
    if (title === '') {
      return reply.code(400).send({
        error: 'title cannot be empty',
        detail: 'This is the heading on the printed breakdown. A blank one reads '
          + 'as a broken document rather than an unnamed production.',
      });
    }
    if (title.length > 200) {
      return reply.code(400).send({ error: 'title must be 200 characters or fewer' });
    }

    const [updated] = await tx<{ id: string; title: string; production_house: string | null }[]>`
      update projects set title = ${title}
      where id = ${projectId}::uuid
      returning id, title, production_house`;
    // Absent because RLS did not show it, or because it does not exist. The two
    // read identically on purpose — see the cross-tenant note in CLAUDE.md.
    if (updated === undefined) return reply.code(404).send({ error: 'project not found' });

    return reply.code(200).send({
      project: {
        id: updated.id,
        title: updated.title,
        productionHouse: updated.production_house,
      },
    });
  }));

  /**
   * GET /v1/projects/:id/rate-card -> the current rates, or null.
   *
   * NULL IS THE ANSWER, not an error and not an empty card. A production that
   * has entered no rates cannot be costed, and returning zeros or defaults here
   * would produce entirely plausible figures from numbers nobody supplied.
   */
  app.get('/v1/projects/:id/rate-card', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const [project] = await tx<{ id: string }[]>`
      select id from projects where id = ${projectId}::uuid`;
    if (project === undefined) return reply.code(404).send({ error: 'project not found' });
    const rateCard = await currentRateCard(tx, projectId);
    return {
      projectId,
      rateCard,
      /** Said explicitly so a client cannot read null as "zero rates". */
      canEstimate: rateCard !== null,
    };
  }));

  /**
   * PUT /v1/projects/:id/rate-card -> 201 with the NEW VERSION.
   *
   * Append-only: this never updates a row. A rate that changed must not
   * retroactively rewrite an estimate somebody has already circulated, so a
   * new version supersedes and every estimate names the version it used.
   *
   * Amounts are integer MINOR UNITS — paise, cents. Rejected if fractional: a
   * budget in floating point loses lines that nobody can trace back.
   */
  app.put('/v1/projects/:id/rate-card', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const [project] = await tx<{ id: string }[]>`
      select id from projects where id = ${projectId}::uuid`;
    if (project === undefined) return reply.code(404).send({ error: 'project not found' });

    const body = request.body as Record<string, unknown> | null;
    if (body === null || typeof body !== 'object') {
      return reply.code(400).send({ error: 'body must be an object' });
    }

    const currency = body['currency'];
    if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
      return reply.code(400).send({
        error: 'currency must be a three-letter ISO 4217 code',
        detail: 'Not defaulted deliberately — a guessed currency reads as authoritative.',
      });
    }

    /*
     * PER COSTUME, BY TIER. Not per garment.
     *
     * The garment rates priced the model's itemisation, which covers about half
     * an outfit and so understated the wardrobe by that much on every run. The
     * money now comes from the parser's cast structure times these figures.
     */
    const MONEY = ['costumePrincipal', 'costumeSupporting', 'costumeIncidental'] as const;
    const amounts: Record<string, number> = {};
    for (const field of MONEY) {
      const value = body[field];
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
        return reply.code(400).send({
          error: `${field} must be a non-negative integer in minor units`,
          detail: 'Paise or cents. Zero is legitimate; fractional is not.',
        });
      }
      amounts[field] = value;
    }

    /*
     * HOW MANY LEADS. Entered, because the script cannot say.
     *
     * The measured distribution of scenes per character has one gap — the lead —
     * and a smooth tail below it, so any principal boundary under that is a
     * number somebody chose. Zero is legitimate and means no principals named.
     */
    const principalCount = body['principalCount'];
    if (typeof principalCount !== 'number' || !Number.isInteger(principalCount)
      || principalCount < 0) {
      return reply.code(400).send({
        error: 'principalCount must be a non-negative integer',
        detail:
          'How many characters this production counts as principals. The top N by scenes '
          + 'appeared in. Not defaulted: the script has no natural boundary below the lead.',
      });
    }

    const bufferBps = body['bufferBps'];
    if (typeof bufferBps !== 'number' || !Number.isInteger(bufferBps)
      || bufferBps < 0 || bufferBps > 10000) {
      return reply.code(400).send({ error: 'bufferBps must be an integer 0..10000 (1500 = 15%)' });
    }
    /*
     * SHOOTING PACE, in PAGES per day — what a 1st AD says — stored as eighths.
     *
     * Optional and NULLABLE, unlike every other rate here: no pace means the
     * page renders CANNOT ESTIMATE, and 0 pages a day is a division rather than
     * a slow shoot. Explicit null clears it; omitted leaves it unset.
     */
    const pagesPerDay = body['pagesPerDay'];
    let shootEighthsPerDay: number | null = null;
    if (pagesPerDay !== null && pagesPerDay !== undefined) {
      if (typeof pagesPerDay !== 'number' || !Number.isFinite(pagesPerDay) || pagesPerDay <= 0) {
        return reply.code(400).send({
          error: 'pagesPerDay must be a positive number, or null',
          detail:
            'How many script pages this production expects to shoot in a day — a 1st AD\'s '
            + 'own unit. Stored in eighths, so 4 becomes 32. Zero is not a slow shoot, it is '
            + 'a division by zero, and nothing is defaulted.',
        });
      }
      const eighths = Math.round(pagesPerDay * 8);
      if (eighths < 1) {
        return reply.code(400).send({
          error: 'pagesPerDay is below the smallest measurable amount',
          detail: 'An eighth of a page is the finest unit a breakdown carries.',
        });
      }
      shootEighthsPerDay = eighths;
    }

    const totalBudget = body['totalBudget'];
    if (totalBudget !== null && totalBudget !== undefined
      && (typeof totalBudget !== 'number' || !Number.isInteger(totalBudget) || totalBudget < 0)) {
      return reply.code(400).send({ error: 'totalBudget must be a non-negative integer or null' });
    }

    // Version allocated inside the statement, so two submissions collide on the
    // unique constraint rather than both reading the same max.
    const [row] = await tx<{ version: number }[]>`
      insert into rate_cards (
        org_id, project_id, version, currency,
        costume_principal, costume_supporting, costume_incidental, principal_count,
        buffer_bps, total_budget, shoot_eighths_per_day, created_by
      )
      select ${membership.orgId}::uuid, ${projectId}::uuid,
             coalesce(max(version), 0) + 1, ${currency},
             ${amounts['costumePrincipal'] ?? 0}, ${amounts['costumeSupporting'] ?? 0},
             ${amounts['costumeIncidental'] ?? 0}, ${principalCount},
             ${bufferBps}, ${(totalBudget as number | null | undefined) ?? null},
             ${shootEighthsPerDay}, ${membership.userId}::uuid
      from rate_cards where project_id = ${projectId}::uuid
      returning version`;
    if (row === undefined) throw new Error('rate card insert returned no row');

    return reply.code(201).send({
      projectId,
      version: row.version,
      rateCard: await currentRateCard(tx, projectId),
    });
  }));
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
