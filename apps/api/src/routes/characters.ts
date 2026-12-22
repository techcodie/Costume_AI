/**
 * The cast roster, and the measurements attached to it.
 *
 * THE ROSTER IS NOT ENTERED BY HAND. Every row in `characters` was put there by
 * the parser on upload (persist.ts), deterministically, from character cues at
 * the character margin. Nothing here creates a character — there is no POST —
 * because a cast list typed alongside the script is a second source of truth
 * that will disagree with it, and the parser's is the one with a corpus behind
 * it.
 *
 * What a person adds is what the script cannot say: measurements, and costumes.
 *
 * NOT CURSOR-PAGINATED, unlike scenes. The pagination rule in
 * architecture.md §5.3 is about scene lists at 200–1500 rows; a cast is tens.
 * Paginating it would be machinery with nothing to page through, and a client
 * that has to loop to build a roster it renders as one grid.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import {
  BUILDS, MEASUREMENT_NUMERIC_FIELDS, SHARED_COLUMNS, profileColumns, readFacts, readNumbers, readText, recordedSql,
  sharedFieldsOf, type Build, type SharedRow,
} from '../body/measurement-columns.js';
import { recordActivity } from '../activity.js';
import { breakdownKeyOf } from '../breakdown/keys.js';
import { inScriptsColumns, inScriptsOf } from '../cast/in-script.js';
import type { HeadingCorrection } from '../breakdown/types.js';
import { headingCorrectionsOf } from '../scene-dto.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * EVERY COLUMN OF A CHARACTER'S PROFILE, in one list, used for the SELECT, the
 * INSERT and the response — so a field cannot be added to the table and
 * silently skipped by the writer, which would be a form that saves nine of ten
 * fields and reports success. The shared list lives in
 * `body/measurement-columns.ts` because the performer routes copy every one of
 * these columns too. `measured_on` is read as text: a `date` has no time zone,
 * and a driver turning it into a midnight somewhere is how a day moves.
 */
const MEASUREMENT_SELECT = [
  'character_id',
  ...SHARED_COLUMNS.map((c) => (c === 'measured_on' ? 'measured_on::text as measured_on' : c)),
  'notes', 'updated_at',
].join(', ');

type MeasurementRow = SharedRow & { character_id: string; notes: string | null; updated_at: Date | string };

/**
 * A profile on the wire. Numbers are converted from postgres.js's strings once,
 * in `sharedFieldsOf`, rather than each consumer guessing which it received.
 */
export function toMeasurements(row: MeasurementRow): Record<string, unknown> {
  return {
    characterId: row.character_id,
    ...sharedFieldsOf(row),
    notes: row.notes,
    updatedAt: row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : String(row.updated_at),
  };
}

/** The roster query, shared by the project list and the single-character read. */
function rosterColumns(tx: OrgTx) {
  return tx`
    c.id, c.canonical_name, c.normalized, c.scene_count, c.speaking_scene_count,
    (select coalesce(json_agg(ca.alias order by ca.alias), '[]'::json)
     from character_aliases ca where ca.character_id = c.id) as aliases,
    (select count(*)::int from costumes co where co.character_id = c.id) as costume_count,
    (select count(*)::int from character_measurements m
     where m.character_id = c.id and ${tx.unsafe(recordedSql('m'))}) as has_measurements,
    (select m.build from character_measurements m where m.character_id = c.id) as body_build,
    ${inScriptsColumns(tx)}`;
}

interface RosterRow {
  id: string;
  canonical_name: string;
  normalized: string;
  scene_count: number;
  speaking_scene_count: number;
  aliases: string[];
  costume_count: number;
  has_measurements: number;
  body_build: string | null;
  in_scripts: unknown;
  left_behind: unknown;
}

function toRosterEntry(row: RosterRow) {
  return {
    id: row.id,
    canonicalName: row.canonical_name,
    normalized: row.normalized,
    sceneCount: row.scene_count,
    speakingSceneCount: row.speaking_scene_count,
    aliases: row.aliases ?? [],
    costumeCount: row.costume_count,
    /**
     * A boolean, not the measurements themselves. The roster grid only needs
     * to say whether anyone has been measured; sending eleven numbers per
     * character to answer a yes/no would be most of the payload.
     */
    hasMeasurements: row.has_measurements > 0,
    /**
     * The body this character is shown on — man, woman or child — when a
     * person chose one (0131 `build`), else null. Sent apart from
     * `hasMeasurements` because it is not a measurement: a character nobody
     * has measured can still have been given a stand-in.
     */
    bodyBuild: (BUILDS as readonly string[]).includes(row.body_build ?? '') ? row.body_build as Build : null,
    /**
     * Where the script, as it reads now, names this character, and whether it is LEFT BEHIND — a name only an
     * earlier reading put in the cast (cast/in-script.ts). Such a row is kept, with whatever a person recorded
     * on it, and the count of people leaves it out.
     */
    ...inScriptsOf(row.in_scripts, row.left_behind),
  };
}

/**
 * PROJECT-SCOPED (Phase 21), NOT ONLY ORG-SCOPED. Before this phase,
 * `GET /v1/characters/:id`, `GET /v1/characters/:id/measurements` and
 * `PUT /v1/characters/:id/measurements` all resolved a character by id
 * alone, trusting RLS's org boundary only — the identical gap Phase
 * 10/18/19/20 already closed on sibling files. The register (Phase 20)
 * described this as read-only exposure; auditing each route individually
 * this phase found `PUT .../measurements` is a genuine cross-project
 * WRITE too — it already reads `found.project_id` off the unscoped
 * character row to populate the insert, but never checks the CALLER is
 * actually in that project, so it can overwrite another project's
 * character's measurement profile outright.
 */
function requireProjectId(request: FastifyRequest): string | null {
  const query = request.query as { projectId?: string };
  if (typeof query.projectId !== 'string' || !UUID.test(query.projectId)) return null;
  return query.projectId;
}

/** A character, scoped to the project the caller named. */
async function resolveCharacterInProject(
  tx: OrgTx, characterId: string, projectId: string,
): Promise<{ id: string; project_id: string } | null> {
  const rows = await tx<{ id: string; project_id: string }[]>`
    select id, project_id from characters where id = ${characterId}::uuid and project_id = ${projectId}::uuid`;
  return rows[0] ?? null;
}

export function registerCharacters(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /**
   * GET /v1/projects/:id/characters — the whole cast.
   *
   * Ordered by scene count descending: the leads are what a costume director
   * opens this screen to find, and alphabetical would bury them among walk-ons.
   */
  app.get('/v1/projects/:id/characters', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });

    // 404 before listing: a project in another org does not exist to this
    // caller, and an empty roster would be the wrong answer to that question.
    const project = await tx<{ id: string; title: string }[]>`
      select id, title from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const rows = await tx<RosterRow[]>`
      select ${rosterColumns(tx)}
      from characters c
      where c.project_id = ${projectId}::uuid
      order by c.scene_count desc, c.canonical_name asc`;

    return {
      projectId,
      projectTitle: project[0].title,
      characters: rows.map(toRosterEntry),
    };
  }));

  /**
   * GET /v1/characters/:id — one character, with everything the editor needs.
   *
   * Measurements, costumes and scene appearances come back in this one
   * response rather than as three round trips: the costume editor needs the
   * scene list to offer a scene picker, and a separate endpoint for it would
   * be a request the client always makes immediately after this one.
   */
  app.get('/v1/characters/:id', orgRoute(async ({ tx, request, reply }) => {
    const characterId = (request.params as { id: string }).id;
    if (!UUID.test(characterId)) {
      return reply.code(400).send({ error: 'character id must be a uuid' });
    }
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    const rows = await tx<(RosterRow & { project_id: string; project_title: string })[]>`
      select ${rosterColumns(tx)}, c.project_id, p.title as project_title
      from characters c
      join projects p on p.id = c.project_id
      where c.id = ${characterId}::uuid and c.project_id = ${projectId}::uuid`;
    const character = rows[0];
    if (character === undefined) return reply.code(404).send({ error: 'character not found' });

    const [measurements, costumes, appearances] = await Promise.all([
      tx<MeasurementRow[]>`
        select ${tx.unsafe(MEASUREMENT_SELECT)}
        from character_measurements where character_id = ${characterId}::uuid`,
      tx<CostumeListRow[]>`
        select ${tx.unsafe(SELECT_COLUMNS)}
        from costumes where character_id = ${characterId}::uuid
        order by created_at asc, id asc`,
      /**
       * Where this character appears, with the presence flag from the join
       * row. A (V.O.) appearance needs no costume, and the editor has to be
       * able to say so when a scene is picked.
       *
       * The fingerprint rides along so each appearance can carry the SAME
       * derived key a costume stores (`sceneKey` below). Without it the editor
       * could only offer row uuids, and a saved costume, whose `sceneId` is
       * that key, matched none of them.
       */
      /*
       * `script_numbers_scenes`: does the appearance's SCRIPT print a number
       * for any scene — over every scene of that script, because these rows
       * are a subset of it and can all be unnumbered in a numbered script
       * (the web's sceneLabel then says "no number" rather than our count).
       */
      tx<AppearanceRow[]>`
        select s.id, s.fingerprint, s.display_number, s.slug, s.script_id, s.scene_index,
               sc.speaking, sc.physically_present,
               exists (select 1 from scenes n
                        where n.script_id = s.script_id
                          and n.display_number is not null and n.display_number <> '') as script_numbers_scenes
        from scene_characters sc
        join scenes s on s.id = sc.scene_id
        where sc.character_id = ${characterId}::uuid
        order by s.order_key asc, s.id asc`,
    ]);

    /* A heading a person corrected (✎ Edit scene), by the key each row derives: the replay's own answer, read per
       script the appearances come from. A row whose key the breakdown no longer has gets none. */
    const corrections = new Map<string, Map<string, HeadingCorrection>>();
    for (const scriptId of new Set(appearances.map((a) => a.script_id))) {
      corrections.set(scriptId, await headingCorrectionsOf(tx, scriptId));
    }

    const measurementRow = measurements[0];
    return {
      ...toRosterEntry(character),
      projectId: character.project_id,
      projectTitle: character.project_title,
      measurements: measurementRow === undefined ? null : toMeasurements(measurementRow),
      costumes: costumes.map(toCostumeSummary),
      appearances: appearances.map((a) => {
        /* The scene's identity as a costume stores it (0075): `p:<fingerprint>`,
           from the one function that spells it. Added beside `sceneId`, which
           is unchanged, so every existing reader keeps working. */
        const sceneKey = breakdownKeyOf({ id: a.id, fingerprint: a.fingerprint });
        return {
          sceneId: a.id,
          sceneKey,
          scriptId: a.script_id,
          index: a.scene_index,
          displayNumber: a.display_number,
          // The script's heading, always; a correction rides beside it and never over it.
          slug: a.slug,
          headingCorrection: corrections.get(a.script_id)?.get(sceneKey) ?? null,
          speaking: a.speaking,
          physicallyPresent: a.physically_present,
          scriptNumbersScenes: a.script_numbers_scenes,
        };
      }),
    };
  }));

  /** GET /v1/characters/:id/measurements — null when nobody has been measured. */
  app.get('/v1/characters/:id/measurements', orgRoute(async ({ tx, request, reply }) => {
    const characterId = (request.params as { id: string }).id;
    if (!UUID.test(characterId)) {
      return reply.code(400).send({ error: 'character id must be a uuid' });
    }
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    const character = await resolveCharacterInProject(tx, characterId, projectId);
    if (character === null) return reply.code(404).send({ error: 'character not found' });

    const rows = await tx<MeasurementRow[]>`
      select ${tx.unsafe(MEASUREMENT_SELECT)}
      from character_measurements where character_id = ${characterId}::uuid`;
    const row = rows[0];
    /**
     * `null`, not 404 and not an object of nulls. "This character has never
     * been measured" is a normal state with its own UI, and it is a different
     * fact from "this character does not exist" — which is the 404 above.
     */
    return { characterId, measurements: row === undefined ? null : toMeasurements(row) };
  }));

  /**
   * PUT /v1/characters/:id/measurements — upsert the whole profile.
   *
   * PUT rather than PATCH, and the whole object every time: the form holds
   * every field and submits all of them, so a partial merge would be
   * machinery for a request the client never sends. Clearing a field is then
   * simply sending it empty, which a merge semantics could not express at all.
   */
  app.put('/v1/characters/:id/measurements', orgRoute(async ({ tx, membership, request, reply }) => {
    const characterId = (request.params as { id: string }).id;
    if (!UUID.test(characterId)) {
      return reply.code(400).send({ error: 'character id must be a uuid' });
    }
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }

    const found = await resolveCharacterInProject(tx, characterId, projectId);
    if (found === null) return reply.code(404).send({ error: 'character not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;

    // EVERY field is validated before ANY is written. Reporting the first
    // error and stopping would make a form with two bad fields take two
    // round trips to fix.
    const numbers = readNumbers(body);
    const facts = readFacts(body);
    const errors = [...(numbers.ok ? [] : numbers.errors), ...(facts.ok ? [] : facts.errors)];
    if (!numbers.ok || !facts.ok || errors.length > 0) {
      return reply.code(400).send({ error: 'invalid measurements', detail: errors });
    }

    const preferredUnit = body['preferredUnit'] === 'in' ? 'in' : 'cm';

    /* One row of (column, value) pairs, built from the shared column list so
       the writer cannot skip a column the table has, and naming only the 0131
       fields the request mentioned — an absent one keeps its stored value
       (`mentions` in body/measurement-columns.ts says why). Column names are
       constants from that list; every value is a parameter. */
    const written: [string, unknown][] = [
      ...profileColumns(numbers, facts, body, preferredUnit),
      ['notes', readText(body['notes'])],
      ['updated_by', membership.userId],
    ];
    const columns = ['org_id', 'project_id', 'character_id', ...written.map(([c]) => c)];
    const values = [membership.orgId, found.project_id, characterId, ...written.map(([, v]) => v)];
    const [row] = await tx.unsafe<MeasurementRow[]>(
      `insert into character_measurements (${columns.join(', ')})
       values (${values.map((_, i) => `$${i + 1}`).join(', ')})
       on conflict (character_id) do update set
         ${written.map(([c]) => `${c} = excluded.${c}`).join(', ')}, updated_at = now()
       returning ${MEASUREMENT_SELECT}`,
      values as never[],
    );
    if (row === undefined) throw new Error('measurement upsert returned no row');

    // Update 5, Prompt 15e: what was measured, written now, in this transaction.
    const saved = toMeasurements(row);
    const [named] = await tx<{ canonical_name: string }[]>`select canonical_name from characters where id = ${characterId}::uuid`;
    const shown = ([['chest', 'chestCm'], ['waist', 'waistCm'], ['hips', 'hipsCm']] as const)
      .flatMap(([label, key]) => (typeof saved[key] === 'number' ? [`${label} ${String(saved[key])} cm`] : []));
    /* "Measured" only when a number was saved: a profile of notes, sizes or a
       chosen build alone is an update, and the feed says so. */
    const anyNumber = MEASUREMENT_NUMERIC_FIELDS.some((f) => typeof saved[f] === 'number');
    await recordActivity(tx, {
      orgId: membership.orgId, projectId: found.project_id, actorUserId: membership.userId, verb: anyNumber ? 'measured' : 'updated',
      entityKind: 'character', entityIdentity: characterId,
      summary: anyNumber
        ? `Measured ${named?.canonical_name ?? 'a character'}${shown.length === 0 ? '' : `: ${shown.join(', ')}`}`
        : `Updated ${named?.canonical_name ?? 'a character'}’s measurement profile`,
    }, request);

    return reply.code(200).send({ characterId, measurements: saved });
  }));

  /**
   * PUT /v1/characters/:id/build — the body this character is shown on, and
   * nothing else: `{ build: 'woman' | 'man' | 'child' | null }`.
   *
   * The stand-in photograph needs a woman or a man chosen by a person (a sex
   * we guessed is never shown), and the choice has to outlive the visit and
   * reach a teammate. It is the same fact as the Body view's build (0131), so
   * it is stored in the same column — one body per character, never two
   * fields that could disagree. It has its own route because the profile PUT
   * replaces the eleven base numbers on every call: a client that knew only
   * the build would erase them.
   *
   * Choosing a body is not measuring, so a row created here records nothing
   * else and is not counted as measured (`recordedSql`).
   */
  app.put('/v1/characters/:id/build', orgRoute(async ({ tx, membership, request, reply }) => {
    const characterId = (request.params as { id: string }).id;
    if (!UUID.test(characterId)) {
      return reply.code(400).send({ error: 'character id must be a uuid' });
    }
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const found = await resolveCharacterInProject(tx, characterId, projectId);
    if (found === null) return reply.code(404).send({ error: 'character not found' });

    const raw = ((request.body ?? {}) as Record<string, unknown>)['build'];
    if (raw !== null && !(typeof raw === 'string' && (BUILDS as readonly string[]).includes(raw))) {
      return reply.code(400).send({ error: 'build must be man, woman, child or null' });
    }
    const build = raw as Build | null;

    const [row] = await tx.unsafe<MeasurementRow[]>(
      `insert into character_measurements (org_id, project_id, character_id, build, updated_by)
       values ($1, $2, $3, $4, $5)
       on conflict (character_id) do update set build = excluded.build, updated_by = excluded.updated_by, updated_at = now()
       returning ${MEASUREMENT_SELECT}`,
      [membership.orgId, found.project_id, characterId, build, membership.userId] as never[],
    );
    if (row === undefined) throw new Error('build upsert returned no row');

    const [named] = await tx<{ canonical_name: string }[]>`select canonical_name from characters where id = ${characterId}::uuid`;
    const said: Record<Build, string> = { woman: 'a woman’s build', man: 'a man’s build', child: 'a child’s build' };
    await recordActivity(tx, {
      orgId: membership.orgId, projectId: found.project_id, actorUserId: membership.userId, verb: 'updated',
      entityKind: 'character', entityIdentity: characterId,
      summary: build === null
        ? `Cleared the body chosen for ${named?.canonical_name ?? 'a character'}`
        : `Showed ${named?.canonical_name ?? 'a character'} on ${said[build]}`,
    }, request);

    return reply.code(200).send({ characterId, measurements: toMeasurements(row) });
  }));
}

/*
 * `scene_key as scene_id` — 0075. The WIRE SHAPE IS UNTOUCHED: clients still
 * receive `sceneId`, and it now carries a derived key rather than a row uuid
 * that a re-parse empties. Same decision 0070 made for measurement
 * specifications, aliased the same way so the two cannot drift.
 *
 * AND `updated_at` RIDES ALONG AS `version`, which is the whole concurrency
 * mechanism.
 *
 * `config` is replaced wholesale on PATCH — deliberately, because clearing a
 * key has to be expressible and a merging write cannot express a deletion by
 * omission. The cost is a read-modify-write over a shared blob, and two
 * surfaces already do it: the embroidery studio reads the costume back before
 * writing, and the costume editor rebuilds its payload from the copy it
 * loaded. Both transmit every key.
 *
 * So a writer has to be able to say WHAT IT READ. The row already carries
 * `updated_at`; naming it `version` on the wire says what it is for, because a
 * timestamp invites arithmetic and this is an opaque token to be handed back.
 */
export const SELECT_COLUMNS = "id, name, variation_label, status, scene_key as scene_id, config, "
  + "to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.USZ') as version";

export interface CostumeListRow {
  id: string;
  name: string;
  variation_label: string | null;
  status: string;
  scene_id: string | null;
  config: unknown;
  version: string;
}

interface AppearanceRow {
  id: string;
  fingerprint: string;
  script_id: string;
  scene_index: number;
  display_number: string | null;
  slug: string;
  speaking: boolean;
  physically_present: boolean;
  script_numbers_scenes: boolean;
}

export function toCostumeSummary(row: CostumeListRow) {
  return {
    id: row.id,
    name: row.name,
    variationLabel: row.variation_label,
    status: row.status,
    sceneId: row.scene_id,
    config: row.config ?? {},
    version: row.version,
  };
}
