/**
 * PRODUCTION HOUSES — the list a production keeps of who it works for.
 *
 * PROPOSAL. This is `apps/api/**`, which is Ritik's area; it is on
 * `web/finish-the-nav` to be read, not merged today. Table in migration 0074.
 *
 * ── WHY THIS IS A TABLE AND NOT A TEXT COLUMN ──
 *
 * `projects.production_house` is bare `text`. The same house entered two ways
 * is two houses, and that is not cosmetic: `productionHouseOf`
 * (apps/web/lib/production-house.ts) feeds the header of BOTH print surfaces —
 * the costume sheet and the measurement-specification print page. One
 * organisation under two names, on a document handed to a tailor.
 *
 * ── THE ONE THING THIS MODULE REFUSES TO DO: MERGE ──
 *
 * `GET /v1/production-houses` returns `suspectedDuplicates`. It applies none of
 * them, and there is no endpoint that applies one in bulk. The reasoning is
 * `/summary`'s, for locations, and CLAUDE.md states it generally: A WRONG MERGE
 * LOOKS EXACTLY LIKE AN INTENDED ONE. Afterwards there is nothing in the data
 * that distinguishes "these were always one house" from "something joined two
 * houses that were not the same", and no way back.
 *
 * So the lexical rule runs, shows its reason (`sharedTokens`), ranks by how
 * rare the shared token is, and stops. `suspectedAliases` is imported from
 * `../summary/aliases.js` rather than reimplemented — a second lexical rule
 * drifting from the first is how two surfaces start disagreeing about the same
 * question.
 *
 * Case and whitespace are a different question and are settled in the schema: a
 * unique index on `(org_id, lower(btrim(name)))`. That normalisation is TOTAL —
 * it cannot be wrong about a pair it collapses — which is exactly what the
 * lexical rule is not.
 *
 * ── DELETE: REFUSED WHILE ANYTHING POINTS AT IT, OTHERWISE RETIRED ──
 *
 * Decided here rather than left to the FK. `projects.production_house_id` is
 * `ON DELETE SET NULL`, so a plain delete would silently empty the link on
 * every production that named this house — which is precisely the defect 0075
 * exists to fix on another table, reintroduced by hand.
 *
 * A house with productions attached therefore CANNOT be deleted: the request is
 * refused, naming how many productions hold it, and offering retirement. A
 * house nothing points at is deleted outright, because an unused row somebody
 * created by mistake should be removable.
 *
 * Retiring keeps every production it has and removes it from what is offered
 * for new ones. The costume sheets already printed stay true.
 *
 * ── COUNT, THROW, OR SKIP ──
 *
 * CLAUDE.md: throw when continuing produces a confident falsehood, count when
 * it produces a true but partial answer, and a skip that is neither is the
 * worst of the three.
 *
 *   The backfill in 0074 could not attribute a house to a project whose
 *   `created_by` is null. Those projects still carry their free text and no
 *   link. That is a TRUE BUT PARTIAL answer — the house exists, we just cannot
 *   say who asserted it — so it is COUNTED, as `unattributedLegacy`, and the
 *   count is ON THE INTERFACE where the caller decides what it means. Not a
 *   log line.
 *
 *   A house that is inserted and then not readable back is a confident
 *   falsehood — a 201 for a row that is not there — so it THROWS.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { suspectedAliases, type SuspectedAlias } from '../summary/aliases.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Matches `production_houses_name_usable`. The database is the authority. */
const NAME_MAX = 200;

interface HouseRow {
  id: string;
  name: string;
  retired_at: string | null;
  created_by: string;
  created_at: string;
  project_count: string;
}

export interface ProductionHouse {
  id: string;
  name: string;
  retired: boolean;
  retiredAt: string | null;
  /** How many productions name this house. Always shipped — never inferred. */
  projectCount: number;
  createdBy: string;
  createdAt: string;
}

function toHouse(row: HouseRow): ProductionHouse {
  return {
    id: row.id,
    name: row.name,
    retired: row.retired_at !== null,
    retiredAt: row.retired_at,
    projectCount: Number(row.project_count),
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

/**
 * Ordered by name, not by creation. A directory is read alphabetically, and
 * "most recent first" would make the list reorder under somebody mid-read.
 */
async function readHouses(tx: OrgTx): Promise<HouseRow[]> {
  return tx<HouseRow[]>`
    select h.id, h.name, h.retired_at, h.created_by, h.created_at,
           (select count(*) from projects p where p.production_house_id = h.id and p.archived_at is null)::text
             as project_count
    from production_houses h
    order by lower(btrim(h.name)) asc, h.id asc`;
}

function optionalText(body: Record<string, unknown>, key: string): string | null | 'bad' {
  const v = body[key];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') return 'bad';
  const t = v.trim();
  return t === '' ? null : t;
}

export function registerProductionHouses(
  app: FastifyInstance, orgRoute: OrgRouteWrapper,
): void {
  /**
   * GET /v1/production-houses
   *
   * The directory, the suggestions, and the count of legacy rows this list
   * cannot yet account for.
   */
  app.get('/v1/production-houses', orgRoute(async ({ tx }) => {
    const rows = await readHouses(tx);
    const houses = rows.map(toHouse);

    /*
     * SUGGESTIONS OVER LIVE HOUSES ONLY. A retired house is already out of the
     * way, and proposing a merge INTO one would be proposing to resurrect it.
     */
    const live = houses.filter((h) => !h.retired);
    const byName = new Map(live.map((h) => [h.name, h]));
    const suspectedDuplicates = suspectedAliases(live.map((h) => h.name))
      .map((group: SuspectedAlias) => ({
        /* Identity, not names, so the client never has to match on a string. */
        houses: group.premises
          .map((n) => byName.get(n))
          .filter((h): h is ProductionHouse => h !== undefined)
          .map((h) => ({ id: h.id, name: h.name, projectCount: h.projectCount })),
        /** The reason, shown rather than asserted. */
        sharedTokens: group.sharedTokens,
        /** 2 means the token appears only in these two names — likely a proper noun. */
        rarity: group.rarity,
      }))
      .filter((g) => g.houses.length > 1);

    /*
     * PRODUCTIONS 0074 COULD NOT ATTRIBUTE. A project with free-text house and
     * a null `created_by` cannot become an attributed row, so it was left. This
     * is the COUNT on the interface: the caller is what decides whether the
     * directory is complete, and a log line would not reach it.
     */
    const [legacy] = await tx<{ n: string }[]>`
      select count(*)::text as n from projects
      where production_house_id is null
        and production_house is not null
        and btrim(production_house) <> ''`;

    return {
      houses,
      suspectedDuplicates,
      /** Productions still carrying only a free-text house. */
      unattributedLegacy: Number(legacy?.n ?? '0'),
    };
  }));

  /** POST /v1/production-houses — add one to this production's list. */
  app.post('/v1/production-houses', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;

    /* Attribution is not an input: a caller may not sign somebody else's name. */
    if ('createdBy' in body) {
      return reply.code(400).send({
        error: 'attribution is not an input',
        detail: 'A house is attributed to the authenticated user, never to a field.',
      });
    }
    /*
     * REFUSED BY NAME rather than ignored. A caller sending these believes it
     * recorded a judgement about a real business. Nothing here holds one.
     */
    if ('verified' in body || 'rating' in body || 'preferred' in body) {
      return reply.code(400).send({
        error: 'there is no standing on a production house',
        detail:
          'This list records who a production works for, not an opinion about them. '
          + 'There is no verification, rating or preference here and nothing would back one.',
      });
    }

    const name = optionalText(body, 'name');
    if (name === 'bad' || name === null) {
      return reply.code(400).send({
        error: 'name is required',
        detail: 'A production house is named by the person adding it.',
      });
    }
    if (name.length > NAME_MAX) {
      return reply.code(400).send({
        error: `name must be ${NAME_MAX} characters or fewer`,
      });
    }

    /*
     * THE DUPLICATE CHECK IS THE DATABASE'S, NOT THIS HANDLER'S — but it is
     * asked as `ON CONFLICT DO NOTHING` rather than as a caught error.
     *
     * A read-then-write would race another request between the two statements;
     * the unique index cannot. Letting the index RAISE, though, aborts the
     * surrounding transaction — every later statement on `tx` then fails with
     * `current transaction is aborted`, so the handler cannot read back the
     * house it wants to name in the refusal. The first version of this did
     * exactly that and turned a 409 into a 500.
     *
     * `ON CONFLICT DO NOTHING` keeps the race closed and the transaction
     * usable: no row back means the fold already exists.
     */
    const [row] = await tx<{ id: string }[]>`
      insert into production_houses (org_id, name, created_by)
      values (${membership.orgId}::uuid, ${name}, ${membership.userId}::uuid)
      on conflict do nothing
      returning id`;

    if (row === undefined) {
      const existing = (await readHouses(tx))
        .find((r) => r.name.trim().toLowerCase() === name.toLowerCase());
      return reply.code(409).send({
        error: 'that house is already on this list',
        detail:
          existing === undefined
            ? 'A house with the same name already exists in this production.'
            : `“${existing.name}” is already on the list. Case and spacing do not make `
              + 'a second house; a genuinely different spelling does, and will be offered '
              + 'as a suspected duplicate rather than merged.',
        ...(existing === undefined ? {} : { house: toHouse(existing) }),
      });
    }
    const id = row.id;

    const created = (await readHouses(tx)).find((r) => r.id === id);
    /* A 201 for a row that is not readable is a confident falsehood. */
    if (created === undefined) {
      throw new Error('impossible: the house was inserted and is not readable');
    }
    return reply.code(201).send({ house: toHouse(created) });
  }));

  /** PATCH /v1/production-houses/:id — rename, retire, or un-retire. */
  app.patch('/v1/production-houses/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) {
      return reply.code(400).send({ error: 'house id must be a uuid' });
    }
    const [existing] = await tx<{ id: string }[]>`
      select id from production_houses where id = ${id}::uuid`;
    if (existing === undefined) {
      return reply.code(404).send({ error: 'production house not found' });
    }

    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = optionalText(body, 'name');
    if (name === 'bad') {
      return reply.code(400).send({ error: 'name must be a string' });
    }
    if (name !== null && name.length > NAME_MAX) {
      return reply.code(400).send({ error: `name must be ${NAME_MAX} characters or fewer` });
    }

    const retiredRaw = body['retired'];
    if (retiredRaw !== undefined && typeof retiredRaw !== 'boolean') {
      return reply.code(400).send({ error: 'retired must be true or false' });
    }
    if (name === null && retiredRaw === undefined) {
      return reply.code(400).send({
        error: 'nothing to change',
        detail: 'Send a name, a retired flag, or both.',
      });
    }

    /*
     * The rename is pre-checked rather than caught, for the reason the create
     * path explains: a raised unique violation aborts the transaction and the
     * handler cannot then read anything back. A SELECT here can race, and the
     * unique index is still the thing that makes a double rename impossible —
     * the loser of that race gets a 500 rather than a 409, which is honest
     * about having failed and does not record anything wrong.
     */
    if (name !== null) {
      const clash = (await readHouses(tx)).find(
        (r) => r.id !== id && r.name.trim().toLowerCase() === name.toLowerCase(),
      );
      if (clash !== undefined) {
        return reply.code(409).send({
          error: 'another house on this list already has that name',
          detail: 'Case and spacing do not make a second house.',
          house: toHouse(clash),
        });
      }
      await tx`update production_houses
               set name = ${name}, updated_at = now() where id = ${id}::uuid`;
    }
    if (retiredRaw !== undefined) {
      await tx`update production_houses
               set retired_at = ${retiredRaw ? tx`now()` : null}, updated_at = now()
               where id = ${id}::uuid`;
    }

    const updated = (await readHouses(tx)).find((r) => r.id === id);
    if (updated === undefined) {
      throw new Error('impossible: the house was updated and is not readable');
    }
    return { house: toHouse(updated) };
  }));

  /**
   * DELETE /v1/production-houses/:id
   *
   * Refused while any production names it. See the header: the FK is
   * `ON DELETE SET NULL`, so allowing this would silently empty the link on
   * every one of them, and a silently emptied link is indistinguishable from
   * one nobody ever set.
   */
  app.delete('/v1/production-houses/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) {
      return reply.code(400).send({ error: 'house id must be a uuid' });
    }
    const existing = (await readHouses(tx)).find((r) => r.id === id);
    if (existing === undefined) {
      return reply.code(404).send({ error: 'production house not found' });
    }

    const attached = Number(existing.project_count);
    if (attached > 0) {
      return reply.code(409).send({
        error: 'that house has productions on it',
        detail:
          `${String(attached)} production${attached === 1 ? ' names' : 's name'} this house, `
          + 'and deleting it would empty that link on every one of them without saying so. '
          + 'Retire it instead: it keeps the productions it has and is not offered for new ones.',
        projectCount: attached,
        remedy: 'retire',
      });
    }

    await tx`delete from production_houses where id = ${id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  /**
   * GET /v1/content-types — the vocabulary.
   *
   * Read-only on purpose. A sixth type arrives by migration, which is the right
   * amount of friction for changing everyone's terms; `0020_element_tags` makes
   * the same argument for element categories and the table carries no write
   * grant at all.
   */
  app.get('/v1/content-types', orgRoute(async ({ tx }) => {
    const rows = await tx<{ key: string; label: string; description: string; enabled: boolean }[]>`
      select key, label, description, enabled from content_types order by sort asc`;
    return { contentTypes: rows };
  }));
}
