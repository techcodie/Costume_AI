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
 *   GET /v1/portal/house/:projectId/proposal                 the proposal as it was sent, with its pictures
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
import type { Storage } from '../storage.js';
import { leftBehind } from '../cast/in-script.js';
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

/**
 * The production's characters, by name, with the actor linked to each (a name only) — as its script reads now: a name
 * only an earlier reading printed is not one of them (cast/in-script.ts).
 */
async function charactersOf(tx: OrgTx, projectId: string): Promise<Character[]> {
  return tx<Character[]>`
    select c.id, c.canonical_name as name, upper(c.normalized) as normalized,
      (select string_agg(pf.name, ', ' order by lower(pf.name)) from character_performers cp join performers pf on pf.id = cp.performer_id
       where cp.character_id = c.id) as actor
    from characters c where c.project_id = ${projectId}::uuid and not ${leftBehind(tx)}
    order by lower(c.canonical_name), c.id`;
}

const lookOut = (l: Look) => ({ costumeId: l.costumeId, name: l.name, garments: l.garments });
const garmentsIn = (looks: readonly Look[]): number => looks.reduce((n, l) => n + l.garments.length, 0);

export function registerPortalHouse(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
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
          key: s.key, label: s.label, heading: s.heading, headingCorrection: s.headingCorrection,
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
      scene: { key: scene.key, label: scene.label, heading: scene.heading, headingCorrection: scene.headingCorrection, body: scene.body, displayNumber: scene.layout.displayNumber, bodyElements: scene.layout.bodyElements },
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
        key: s.key, label: s.label, heading: s.heading, headingCorrection: s.headingCorrection, looks: mine.filter((l) => l.sceneKey === s.key).map(lookOut),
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
        key: s.key, label: s.label, heading: s.heading, headingCorrection: s.headingCorrection, body: s.body,
        // The parser's lines and pages, so the raw script reads as screenplay pages (23 Nov 2026).
        ...s.layout,
        characters: s.cues.map((cue) => ({ id: byCue.get(cue)?.id ?? null, name: byCue.get(cue)?.name ?? cue })),
        garments: garmentsIn(looks.filter((l) => l.sceneKey === s.key)),
      })),
      characters: characters.map((c) => ({ id: c.id, name: c.name, garments: garmentsIn(looks.filter((l) => l.characterId === c.id)) })),
      counts: { scenes: scenes.length, characters: characters.length, looks: looks.length, garments: garmentsIn(looks) },
    };
  }));

  /*
   * THE PROPOSAL AS IT WAS SENT. The mail's "Open the proposal" link opens
   * /projects/:id/proposal/print, and that page reads the studio's own routes —
   * which a house's guest token does not reach, so the house the proposal was
   * sent to read "This production could not be read." This answers the house
   * the version kept at sending (proposal_versions): the document it was sent,
   * not whatever the studio's records say now. A draft is still the designer's
   * own, as above. The signing checks are the designer's and are not sent.
   * Pictures are the production's own board images the pages or references
   * name, signed for this read; one whose file is gone is said, not dropped.
   */
  app.get('/v1/portal/house/:projectId/proposal', orgRoute(async ({ tx, membership, request, reply }) => {
    const p = await linkedProduction(tx, membership, (request.params as { projectId: string }).projectId);
    if (p === null) return reply.code(404).send(NOT_FOUND);
    const [prop] = await tx<{ id: string; status: string; sent_at: Date | null }[]>`
      select id, status, sent_at from proposals where project_id = ${p.id}::uuid and status in ('sent', 'accepted', 'declined')`;
    if (prop === undefined) return reply.code(404).send({ error: 'No proposal has been sent for this production yet.' });
    // A proposal taken back to draft and sent again has two versions; the house holds the one sent last, by its date.
    const [v] = await tx<{ snapshot: unknown; sent_at: Date }[]>`
      select snapshot, sent_at from proposal_versions where proposal_id = ${prop.id}::uuid order by sent_at desc, created_at desc, id desc limit 1`;
    if (v === undefined) return reply.code(404).send({ error: 'The sent proposal was not kept, so it cannot be shown here; ask the studio for a copy.' });
    const snap = (typeof v.snapshot === 'object' && v.snapshot !== null ? v.snapshot : {}) as Record<string, unknown>;
    const text = (x: unknown): string | null => (typeof x === 'string' && x.trim() !== '' ? x : null);
    const body = Array.isArray(snap['body']) ? snap['body'].filter((x): x is string => typeof x === 'string') : [];
    const refs = Array.isArray(snap['refs']) ? snap['refs'].filter((x): x is string => typeof x === 'string' && UUID.test(x)) : [];
    const timeline = (Array.isArray(snap['timeline']) ? snap['timeline'] : [])
      .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
      .map((x) => ({ when: text(x['when']) ?? '', what: text(x['what']) ?? '', detail: text(x['detail']) ?? '' }))
      .filter((x) => x.when !== '' || x.what !== '' || x.detail !== '');
    const named = new Set(refs);
    for (const page of body) for (const m of page.matchAll(/data-image="([0-9a-f-]{36})"/gi)) if (m[1] !== undefined && UUID.test(m[1])) named.add(m[1]);
    const rows = named.size === 0 ? [] : await tx<{ id: string; storage_key: string; note: string | null; board: string }[]>`
      select i.id, i.storage_key, i.note, b.name as board from moodboard_images i join moodboards b on b.id = i.moodboard_id
      where i.id = any(${[...named]}::uuid[]) and b.project_id = ${p.id}::uuid`;
    const images = [];
    for (const r of rows) {
      const head = await storage.head(r.storage_key).catch(() => null);
      images.push({ id: r.id, url: head === null ? null : storage.presignDownload(r.storage_key).url, label: r.note ?? r.board });
    }
    const [org] = await tx<{ name: string | null }[]>`select name from orgs where id = ${membership.orgId}::uuid`;
    return {
      project: { id: p.id, title: p.title, house: p.house },
      studio: org?.name ?? null,
      status: prop.status,
      sentOn: new Date(v.sent_at).toISOString().slice(0, 10),
      title: text(snap['title']),
      body: body.length === 0 ? null : body,
      watermark: text(snap['watermark']),
      intro: text(snap['intro']),
      refs: refs.filter((id) => rows.some((r) => r.id === id)),
      // A reference whose picture has left its board since: counted, so the sheet says so rather than drop it.
      refsGone: refs.filter((id) => !rows.some((r) => r.id === id)).length,
      timeline,
      images,
    };
  }));
}
