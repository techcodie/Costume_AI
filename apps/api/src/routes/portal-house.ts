/**
 * ONE PRODUCTION, AS ITS PRODUCTION HOUSE READS IT (preview36 `renderPH` →
 * `renderPW`, design 15832–15843 and 15632–15740) — preview36 completion,
 * 23 November 2026.
 *
 *   GET /v1/portal/house/:projectId                          the production, its proposal, and the tabs' counts
 *   GET /v1/portal/house/:projectId/team                     the team and who reports to whom
 *   GET /v1/portal/house/:projectId/breakdown                scenes and characters, counted
 *   GET /v1/portal/house/:projectId/scenes/:sceneKey         one scene: its text, who speaks, their looks for it
 *   GET /v1/portal/house/:projectId/characters/:characterId  one character: their scenes and looks
 *   GET /v1/portal/house/:projectId/script                   the script, every scene, in order
 *
 * WHO READS THIS: the production house the production LINKED (D36,
 * `project_members.role = 'production_house'`). Nobody else — not a cast
 * member or a director of the same production, not a house of another
 * production, not a studio member — and every one of them gets the same 404 a
 * production that does not exist gets, so the answer never confirms an id. RLS
 * keeps it inside the organisation the token names. Under `/v1/portal/`, so a
 * guest's token reaches it (auth/guests.ts); test/guest-allowlist.test.ts
 * names each route.
 *
 * The design matches a house to its productions by NAME (`h.name ===
 * SESSION.name`). A name is not an identity — anybody can type one — so the
 * link the production made is the only thing that admits a house.
 *
 * READ-ONLY, AND ONLY WHAT THE DESIGN SHOWS A HOUSE — with one write: the first
 * open of a production whose proposal waits for the house dates `viewed_at`
 * (0168), which sir's Proposals page reads as Viewed. A team member is a name,
 * a designation and a department: no phone, email, city, dates or identity
 * documents, which the design's team cards do not show. No money: the design's
 * per-scene costume cost is Parked (a costume is made once and worn across
 * scenes), and what a house may read of a production's budget is not this
 * route's decision. A look is its name and the garments its own list names.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { Membership, OrgTx } from '../org-context.js';
import { sketchOf } from '../look-sketch.js';
import { awaitingNotes, reviewsFor, scenesOf } from './portals.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** One answer for every production a house may not read, existing or not. */
const NOT_FOUND = { error: 'production not found' } as const;

interface HouseProduction { id: string; title: string; content_type: string | null; content_label: string | null; house: string | null }

/** The production, when the caller is the house it linked and it is not archived; null otherwise. */
async function linkedProduction(tx: OrgTx, m: Membership, projectId: string): Promise<HouseProduction | null> {
  if (!UUID.test(projectId)) return null;
  const [p] = await tx<HouseProduction[]>`
    select p.id, p.title, p.content_type, ct.label as content_label, coalesce(h.name, p.production_house) as house
    from projects p
    left join content_types ct on ct.key = p.content_type
    left join production_houses h on h.id = p.production_house_id
    where p.id = ${projectId}::uuid and p.archived_at is null
      and exists (select 1 from project_members pm
                  where pm.project_id = p.id and pm.user_id = ${m.userId}::uuid and pm.role = 'production_house')`;
  return p ?? null;
}

interface Look { costumeId: string; characterId: string; name: string; sceneKey: string | null; garments: string[] }

/** Every look of the production, oldest first, with the garments its own list names. */
async function looksOf(tx: OrgTx, projectId: string): Promise<Look[]> {
  const rows = await tx<{ id: string; character_id: string; name: string; scene_key: string | null; config: unknown }[]>`
    select id, character_id, name, scene_key, config from costumes where project_id = ${projectId}::uuid order by created_at, id`;
  return rows.map((r) => ({ costumeId: r.id, characterId: r.character_id, name: r.name, sceneKey: r.scene_key, garments: sketchOf(r.config).items }));
}

interface Character { id: string; name: string; normalized: string; actor: string | null }

/** The production's characters, by name, with the actor linked to each (a name only). */
async function charactersOf(tx: OrgTx, projectId: string): Promise<Character[]> {
  return tx<Character[]>`
    select c.id, c.canonical_name as name, upper(c.normalized) as normalized,
      (select string_agg(pf.name, ', ' order by lower(pf.name)) from character_performers cp join performers pf on pf.id = cp.performer_id
       where cp.character_id = c.id) as actor
    from characters c where c.project_id = ${projectId}::uuid order by lower(c.canonical_name), c.id`;
}

const lookOut = (l: Look) => ({ costumeId: l.costumeId, name: l.name, garments: l.garments });
const garmentsIn = (looks: readonly Look[]): number => looks.reduce((n, l) => n + l.garments.length, 0);

export function registerPortalHouse(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/portal/house/:projectId', orgRoute(async ({ tx, membership, request, reply }) => {
    const p = await linkedProduction(tx, membership, (request.params as { projectId: string }).projectId);
    if (p === null) return reply.code(404).send(NOT_FOUND);
    const [team] = await tx<{ n: number }[]>`select count(*)::int as n from project_team_members where project_id = ${p.id}::uuid`;
    const [script] = await tx<{ id: string }[]>`select id from scripts where project_id = ${p.id}::uuid and status = 'ready' limit 1`;
    const scenes = script === undefined ? null : (await scenesOf(tx, p.id)).length;
    const costumes = await tx<{ id: string }[]>`select id from costumes where project_id = ${p.id}::uuid`;
    const reviews = await reviewsFor(tx, costumes.map((c) => c.id));
    // A draft is the designer's own until it is sent: the house learns of a proposal when it is sent, and what it decided.
    const [proposal] = await tx<{ status: string }[]>`select status from proposals where project_id = ${p.id}::uuid and status in ('sent', 'accepted', 'declined')`;
    // 0168 · sir's Proposals "Viewed": the first time the house opens the production while its proposal waits for an answer.
    if (proposal?.status === 'sent') await tx`update proposals set viewed_at = now() where project_id = ${p.id}::uuid and status = 'sent' and viewed_at is null`;
    return {
      project: { id: p.id, title: p.title, contentType: p.content_type, contentLabel: p.content_label, house: p.house },
      proposal: proposal?.status ?? null,
      counts: { team: team?.n ?? 0, scenes, looks: costumes.length, awaitingNotes: costumes.filter((c) => awaitingNotes(reviews.get(c.id))).length },
    };
  }));

  app.get('/v1/portal/house/:projectId/team', orgRoute(async ({ tx, membership, request, reply }) => {
    const p = await linkedProduction(tx, membership, (request.params as { projectId: string }).projectId);
    if (p === null) return reply.code(404).send(NOT_FOUND);
    // The kept team's own ids (client_id), so `reportsToId` names a member of this same list.
    const rows = await tx<{ id: string; name: string; role: string | null; department: string | null; reports_to: string | null }[]>`
      select m.client_id as id, m.name, m.role, m.department, boss.client_id as reports_to
      from project_team_members m left join project_team_members boss on boss.id = m.reports_to
      where m.project_id = ${p.id}::uuid order by m.position, m.created_at, m.id`;
    return { members: rows.map((r) => ({ id: r.id, name: r.name, role: r.role, department: r.department, reportsToId: r.reports_to })) };
  }));

  app.get('/v1/portal/house/:projectId/breakdown', orgRoute(async ({ tx, membership, request, reply }) => {
    const p = await linkedProduction(tx, membership, (request.params as { projectId: string }).projectId);
    if (p === null) return reply.code(404).send(NOT_FOUND);
    const [scenes, characters, looks] = [await scenesOf(tx, p.id), await charactersOf(tx, p.id), await looksOf(tx, p.id)];
    const byCue = new Map(characters.map((c) => [c.normalized, c]));
    return {
      scenes: scenes.map((s) => {
        const here = looks.filter((l) => l.sceneKey === s.key);
        return {
          key: s.key, label: s.label, heading: s.heading,
          characters: s.cues.map((cue) => ({ id: byCue.get(cue)?.id ?? null, name: byCue.get(cue)?.name ?? cue })),
          looks: here.length, garments: garmentsIn(here),
        };
      }),
      characters: characters.map((c) => {
        const mine = looks.filter((l) => l.characterId === c.id);
        return { id: c.id, name: c.name, actor: c.actor, scenes: scenes.filter((s) => s.cues.includes(c.normalized)).length, looks: mine.length, garments: garmentsIn(mine) };
      }),
    };
  }));

  app.get('/v1/portal/house/:projectId/scenes/:sceneKey', orgRoute(async ({ tx, membership, request, reply }) => {
    const { projectId, sceneKey } = request.params as { projectId: string; sceneKey: string };
    const p = await linkedProduction(tx, membership, projectId);
    if (p === null) return reply.code(404).send(NOT_FOUND);
    const scene = (await scenesOf(tx, p.id)).find((s) => s.key === sceneKey);
    if (scene === undefined) return reply.code(404).send({ error: 'scene not found' });
    const [characters, looks] = [await charactersOf(tx, p.id), await looksOf(tx, p.id)];
    const byCue = new Map(characters.map((c) => [c.normalized, c]));
    return {
      // The text as the parser classified it, so the house reads it set as a screenplay (23 Nov 2026).
      scene: { key: scene.key, label: scene.label, heading: scene.heading, body: scene.body, displayNumber: scene.layout.displayNumber, bodyElements: scene.layout.bodyElements },
      characters: scene.cues.map((cue) => {
        const c = byCue.get(cue);
        return {
          id: c?.id ?? null, name: c?.name ?? cue, actor: c?.actor ?? null,
          looks: c === undefined ? [] : looks.filter((l) => l.characterId === c.id && l.sceneKey === scene.key).map(lookOut),
        };
      }),
    };
  }));

  app.get('/v1/portal/house/:projectId/characters/:characterId', orgRoute(async ({ tx, membership, request, reply }) => {
    const { projectId, characterId } = request.params as { projectId: string; characterId: string };
    const p = await linkedProduction(tx, membership, projectId);
    if (p === null) return reply.code(404).send(NOT_FOUND);
    const character = UUID.test(characterId) ? (await charactersOf(tx, p.id)).find((c) => c.id === characterId) : undefined;
    if (character === undefined) return reply.code(404).send({ error: 'character not found' });
    const scenes = await scenesOf(tx, p.id);
    const mine = (await looksOf(tx, p.id)).filter((l) => l.characterId === character.id);
    const labelOf = new Map(scenes.map((s) => [s.key, s.label]));
    return {
      character: { id: character.id, name: character.name, actor: character.actor },
      scenes: scenes.filter((s) => s.cues.includes(character.normalized)).map((s) => ({
        key: s.key, label: s.label, heading: s.heading, looks: mine.filter((l) => l.sceneKey === s.key).map(lookOut),
      })),
      // A look's scene, when it is tied to one. A key that no longer names a scene is marked, not dropped.
      looks: mine.map((l) => ({
        ...lookOut(l), sceneKey: l.sceneKey, sceneLabel: l.sceneKey === null ? null : (labelOf.get(l.sceneKey) ?? null),
        sceneMissing: l.sceneKey !== null && !labelOf.has(l.sceneKey),
      })),
    };
  }));

  app.get('/v1/portal/house/:projectId/script', orgRoute(async ({ tx, membership, request, reply }) => {
    const p = await linkedProduction(tx, membership, (request.params as { projectId: string }).projectId);
    if (p === null) return reply.code(404).send(NOT_FOUND);
    const [scenes, characters, looks] = [await scenesOf(tx, p.id), await charactersOf(tx, p.id), await looksOf(tx, p.id)];
    const byCue = new Map(characters.map((c) => [c.normalized, c]));
    // Every scene, in the breakdown's order — never a first page standing in for the whole script.
    return {
      scenes: scenes.map((s) => ({
        key: s.key, label: s.label, heading: s.heading, body: s.body,
        // The parser's lines and pages, so the raw script reads as screenplay pages (23 Nov 2026).
        ...s.layout,
        characters: s.cues.map((cue) => ({ id: byCue.get(cue)?.id ?? null, name: byCue.get(cue)?.name ?? cue })),
        garments: garmentsIn(looks.filter((l) => l.sceneKey === s.key)),
      })),
      characters: characters.map((c) => ({ id: c.id, name: c.name, garments: garmentsIn(looks.filter((l) => l.characterId === c.id)) })),
      counts: { scenes: scenes.length, characters: characters.length, looks: looks.length, garments: garmentsIn(looks) },
    };
  }));
}
