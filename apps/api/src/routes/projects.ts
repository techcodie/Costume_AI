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
import { limitRefusal } from '../billing/state.js';
import { recordActivity } from '../activity.js';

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
  /** 0074. The canonical house's name, joined. Null where only legacy text exists. */
  production_house_name?: string | null;
  production_house_id?: string | null;
  content_type?: string | null;
  /** The genres the team typed. Null where none were. */
  genre?: string[] | null;
  /** 0093. The director as the team writes it. */
  director?: string | null;
  created_at?: Date | string;
}

/**
 * ONE SHAPE FOR A PROJECT, used by the list and by the update.
 *
 * `productionHouse` is what a reader should SHOW: the linked house's name where
 * there is one, and the legacy free text otherwise. Resolving it here rather
 * than on each client is the `apps/web/README.md` rule that nothing on screen
 * is inferred by the frontend — two views deciding this independently is how
 * one of them ends up showing the stale spelling.
 *
 * `productionHouseSource` says WHICH it is, because "linked" and "typed" are
 * different facts and a surface that wants to offer a fix needs to tell them
 * apart.
 */
function toProject(row: ProjectRow): {
  id: string;
  title: string;
  productionHouse: string | null;
  productionHouseId: string | null;
  productionHouseSource: 'linked' | 'legacy-text' | 'none';
  contentType: string | null;
  genre: string[];
  director: string | null;
  createdAt?: string;
} {
  const linked = row.production_house_name ?? null;
  const legacy = row.production_house ?? null;
  return {
    id: row.id,
    title: row.title,
    productionHouse: linked ?? legacy,
    productionHouseId: row.production_house_id ?? null,
    productionHouseSource: linked !== null ? 'linked' : legacy !== null ? 'legacy-text' : 'none',
    contentType: row.content_type ?? null,
    genre: row.genre ?? [],
    director: row.director ?? null,
    ...(row.created_at === undefined ? {} : { createdAt: iso(row.created_at) }),
  };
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

    /*
     * ── PARTIAL UPDATE, ADDED BY 0074 ──
     *
     * This used to require `title` and change only that. It now also takes
     * `contentType` and `productionHouseId`, because 0074 gave both a
     * constrained home and the Productions page is where a production says
     * what it is and who it is for. Title alone still behaves exactly as it
     * did; sending none of the three is the new refusal.
     *
     * `production_house` the TEXT column is still not writable here. It is
     * legacy, and a write path into it would re-create the defect 0074 exists
     * to remove — the same house typed two ways being two houses.
     */
    const hasTitle = 'title' in body;
    const hasContentType = 'contentType' in body;
    const hasHouse = 'productionHouseId' in body;
    const hasDirector = 'director' in body;
    if (!hasTitle && !hasContentType && !hasHouse && !hasDirector) {
      return reply.code(400).send({
        error: 'nothing to change',
        detail: 'Send a title, a contentType, a productionHouseId, a director, or any combination.',
      });
    }

    /*
     * 0093. The director as the team writes it. null clears it; a blank string
     * clears it too, so "not recorded" has one spelling (the column refuses '').
     */
    let director: string | null = null;
    if (hasDirector) {
      const raw = body['director'];
      if (raw !== null && typeof raw !== 'string') {
        return reply.code(400).send({ error: 'director must be a string or null' });
      }
      const trimmed = raw === null ? '' : raw.trim();
      if (trimmed.length > 120) {
        return reply.code(400).send({ error: 'director must be 120 characters or fewer' });
      }
      director = trimmed === '' ? null : trimmed;
    }

    /*
     * THE VOCABULARY IS THE DATABASE'S, AND ONLY WHAT IS ENABLED COUNTS.
     *
     * An `enabled = false` row is visible and unselectable — the rule the
     * sidebar and element_categories both follow. Checking only the foreign key
     * would accept a type the picker never offered.
     */
    let contentType: string | null = null;
    if (hasContentType) {
      const raw = body['contentType'];
      if (raw !== null && typeof raw !== 'string') {
        return reply.code(400).send({ error: 'contentType must be a string or null' });
      }
      if (raw !== null) {
        const [known] = await tx<{ key: string }[]>`
          select key from content_types where key = ${raw} and enabled = true`;
        if (known === undefined) {
          const offered = await tx<{ key: string }[]>`
            select key from content_types where enabled = true order by sort asc`;
          return reply.code(400).send({
            error: 'that is not a content type this product offers',
            detail: offered.map((o) => o.key).join(', '),
          });
        }
        contentType = raw;
      }
    }

    /*
     * A RETIRED HOUSE IS NOT OFFERED FOR A NEW LINK. It keeps the productions
     * it already has — see 0074 — so this refuses only the act of attaching it
     * to another one.
     */
    let houseId: string | null = null;
    if (hasHouse) {
      const raw = body['productionHouseId'];
      if (raw !== null && typeof raw !== 'string') {
        return reply.code(400).send({ error: 'productionHouseId must be a uuid or null' });
      }
      if (raw !== null) {
        if (!UUID.test(raw)) {
          return reply.code(400).send({ error: 'productionHouseId must be a uuid' });
        }
        const [house] = await tx<{ id: string; retired_at: string | null }[]>`
          select id, retired_at from production_houses where id = ${raw}::uuid`;
        if (house === undefined) {
          return reply.code(404).send({ error: 'production house not found' });
        }
        if (house.retired_at !== null) {
          return reply.code(409).send({
            error: 'that house is retired',
            detail: 'A retired house keeps the productions it has and is not offered for '
              + 'new ones. Un-retire it on the Production Houses page first.',
          });
        }
        houseId = raw;
      }
    }

    if (!hasTitle) {
      const [onlyMeta] = await tx<{ id: string }[]>`
        update projects set
          content_type = ${hasContentType ? contentType : tx`content_type`},
          production_house_id = ${hasHouse ? houseId : tx`production_house_id`},
          director = ${hasDirector ? director : tx`director`}
        where id = ${projectId}::uuid
        returning id`;
      if (onlyMeta === undefined) return reply.code(404).send({ error: 'project not found' });
      const [row] = await tx<ProjectRow[]>`
        select p.id, p.title, p.production_house, p.content_type,
               p.production_house_id, h.name as production_house_name, p.genre, p.director
        from projects p
        left join production_houses h on h.id = p.production_house_id
        where p.id = ${projectId}::uuid`;
      if (row === undefined) {
        throw new Error('impossible: the project was updated and is not readable');
      }
      return reply.code(200).send({ project: toProject(row) });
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

    const [updated] = await tx<{ id: string }[]>`
      update projects set
        title = ${title},
        content_type = ${hasContentType ? contentType : tx`content_type`},
        production_house_id = ${hasHouse ? houseId : tx`production_house_id`},
        director = ${hasDirector ? director : tx`director`}
      where id = ${projectId}::uuid
      returning id`;
    // Absent because RLS did not show it, or because it does not exist. The two
    // read identically on purpose — see the cross-tenant note in CLAUDE.md.
    if (updated === undefined) return reply.code(404).send({ error: 'project not found' });

    const [row] = await tx<ProjectRow[]>`
      select p.id, p.title, p.production_house, p.content_type,
             p.production_house_id, h.name as production_house_name, p.genre, p.director
      from projects p
      left join production_houses h on h.id = p.production_house_id
      where p.id = ${projectId}::uuid`;
    if (row === undefined) {
      throw new Error('impossible: the project was renamed and is not readable');
    }
    return reply.code(200).send({ project: toProject(row) });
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
    /* A locked budget is priced from this card, and a new version would move it. Locked is what the budget workspace
       reads as locked (routes/budget-workspace.ts draftOf): the production's own lock (0145), or the plan of its
       current draft — the newest script — locked from the per-draft plan page, which reads the current card too. */
    const [lock] = await tx<{ email: string | null }[]>`
      select u.email from budget_settings s left join users u on u.id = s.locked_by
      where s.project_id = ${projectId}::uuid and s.locked_at is not null
      union all
      select u.email from budget_plans p left join users u on u.id = p.locked_by
      where p.locked_at is not null and p.script_id = (
        select id from scripts where project_id = ${projectId}::uuid order by created_at desc, id desc limit 1)
      limit 1`;
    if (lock !== undefined) {
      return reply.code(409).send({ error: 'the budget is locked', detail: `Locked by ${lock.email ?? 'someone'}. Unlock it to change the rate card.` });
    }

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
  /**
   * POST /v1/projects — a SECOND production.
   *
   * PROPOSAL. `docs/reachability.md` item 4: "`GET /v1/projects` exists and no
   * UI calls it. The session pins one project id, so a user cannot create,
   * switch or even see a second production... the product today is
   * single-production, which is not what the sidebar implies."
   *
   * ── NO MIGRATION ──
   *
   * None was needed and that was checked against the live catalogue rather
   * than assumed: `projects` already carries `title`, `production_house`,
   * `production_house_id` (0074), `content_type` (0074), `created_by`,
   * `format`, `genre`, `cast_input` and `songs_count`. Creating a row needs no
   * new column.
   *
   * ── THE HOUSE IS A ROW, NOT A RETYPED NAME ──
   *
   * 0074 made a production house an entity precisely because the same house
   * typed twice is two houses on a printed costume sheet. So this takes
   * `productionHouseId` and refuses a free-text house: a create path that let
   * one be typed would reintroduce the defect 0074 removed, one production at
   * a time.
   *
   * ── WHAT IT DELIBERATELY DOES NOT DO ──
   *
   * It does not switch to the new production. The selection lives in the
   * session cookie and the API does not own cookies — the web layer sets it
   * after a successful create, so the two steps are separable and a failed
   * switch cannot leave a caller pointed at a production that was not made.
   */
  app.post('/v1/projects', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;

    /* Attribution is not an input: a caller may not sign somebody else's name. */
    if ('createdBy' in body) {
      return reply.code(400).send({
        error: 'attribution is not an input',
        detail: 'A production is attributed to the authenticated user, never to a field.',
      });
    }
    /*
     * REFUSED BY NAME rather than ignored. A caller sending a house name
     * believes it recorded one; accepting it would put a second spelling of a
     * real organisation onto every sheet this production prints.
     */
    if ('productionHouse' in body) {
      return reply.code(400).send({
        error: 'a production house is a row, not a name',
        detail:
          'Send productionHouseId, from GET /v1/production-houses. Typing the name '
          + 'here would make the same house entered twice two houses, which is the '
          + 'defect migration 0074 exists to remove.',
      });
    }

    const rawTitle = body['title'];
    if (typeof rawTitle !== 'string') {
      return reply.code(400).send({ error: 'title must be a string' });
    }
    const title = rawTitle.trim();
    /* The projects-rename reasoning: a blank title is a missing heading on a
       printed sheet, which reads as a broken document rather than an unnamed
       production. Refusing is the only outcome that cannot be misread. */
    if (title === '') {
      return reply.code(400).send({
        error: 'title cannot be empty',
        detail: 'This is the heading on the printed breakdown. A blank one reads as a '
          + 'broken document rather than an unnamed production.',
      });
    }
    if (title.length > 200) {
      return reply.code(400).send({ error: 'title must be 200 characters or fewer' });
    }

    let houseId: string | null = null;
    const rawHouse = body['productionHouseId'];
    if (rawHouse !== undefined && rawHouse !== null) {
      if (typeof rawHouse !== 'string' || !UUID.test(rawHouse)) {
        return reply.code(400).send({ error: 'productionHouseId must be a uuid or null' });
      }
      const [house] = await tx<{ id: string; retired_at: string | null }[]>`
        select id, retired_at from production_houses where id = ${rawHouse}::uuid`;
      if (house === undefined) {
        return reply.code(404).send({ error: 'production house not found' });
      }
      /* A retired house keeps what it has and is not offered for new work. */
      if (house.retired_at !== null) {
        return reply.code(409).send({
          error: 'that house is retired',
          detail: 'Un-retire it on the Production Houses page first.',
        });
      }
      houseId = rawHouse;
    }

    let contentType: string | null = null;
    const rawType = body['contentType'];
    if (rawType !== undefined && rawType !== null) {
      if (typeof rawType !== 'string') {
        return reply.code(400).send({ error: 'contentType must be a string or null' });
      }
      /* Only an ENABLED type counts — checking the foreign key alone would
         accept one the picker never offered. */
      const [known] = await tx<{ key: string }[]>`
        select key from content_types where key = ${rawType} and enabled = true`;
      if (known === undefined) {
        const offered = await tx<{ key: string }[]>`
          select key from content_types where enabled = true order by sort asc`;
        return reply.code(400).send({
          error: 'that is not a content type this product offers',
          detail: offered.map((o) => o.key).join(', '),
        });
      }
      contentType = rawType;
    }

    // Update 5, Prompt 11: the plan's productions (D14). The limit itself is allowed; the next is refused.
    const overLimit = await limitRefusal(tx, 'productions', 1);
    if (overLimit !== null) return reply.code(402).send(overLimit);

    const [row] = await tx<{ id: string }[]>`
      insert into projects (org_id, title, production_house_id, content_type, created_by)
      values (${membership.orgId}::uuid, ${title}, ${houseId}, ${contentType},
              ${membership.userId}::uuid)
      returning id`;
    if (row === undefined) {
      throw new Error('impossible: the project insert returned no row and did not throw');
    }

    /* Read back through the same shape the list uses, so a caller cannot see a
       field here that the list would spell differently. */
    const [created] = await tx<ProjectRow[]>`
      select p.id, p.title, p.production_house, p.content_type,
             p.production_house_id, h.name as production_house_name, p.genre, p.director, p.created_at
      from projects p
      left join production_houses h on h.id = p.production_house_id
      where p.id = ${row.id}::uuid`;
    if (created === undefined) {
      throw new Error('impossible: the project was inserted and is not readable');
    }
    // Update 5, Prompt 15e: in this transaction, so the production and its record land together.
    await recordActivity(tx, {
      orgId: membership.orgId, projectId: row.id, actorUserId: membership.userId, verb: 'created',
      entityKind: 'production', entityIdentity: row.id, summary: `Created the production ${title}`,
    }, request);
    return reply.code(201).send({ project: toProject(created) });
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

    // ARCHIVED PRODUCTIONS ARE NOT LISTED (Update 5, Prompt 16): the switcher and
    // every picker read this list, and an archived production appears only under
    // the control room's "Archived" (GET /v1/org/productions). It stays readable
    // by its id.
    //
    // NO org_id PREDICATE ANYWHERE IN THIS QUERY, deliberately. Filtering is the
    // POLICY's job. Writing it here as well would create a second place that has
    // to be right, and a false sense that the first one is optional — and the
    // day RLS is misconfigured, this query must break rather than quietly work.
    //
    // One extra row is fetched to answer "is there a next page" without a second
    // count query, which on a large table is the expensive part.
    const rows = cursor === null
      ? await tx<ProjectRow[]>`
          select p.id, p.title, p.production_house, p.content_type,
                 p.production_house_id, h.name as production_house_name, p.genre, p.director, p.created_at
          from projects p
          left join production_houses h on h.id = p.production_house_id
          where p.archived_at is null
          order by p.created_at asc, p.id asc
          limit ${limit + 1}`
      : await tx<ProjectRow[]>`
          select p.id, p.title, p.production_house, p.content_type,
                 p.production_house_id, h.name as production_house_name, p.genre, p.director, p.created_at
          from projects p
          left join production_houses h on h.id = p.production_house_id
          where (p.created_at, p.id) > (
            select created_at, id from projects where id = ${cursor.id}::uuid
          ) and p.archived_at is null
          order by p.created_at asc, p.id asc
          limit ${limit + 1}`;

    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      role: membership.role,
      projects: page.map(toProject),
      nextCursor: rows.length > limit && last !== undefined ? encodeCursor({ id: last.id }) : null,
    };
  }));
}
