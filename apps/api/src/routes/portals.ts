/**
 * THE PORTALS, AND LOOK REVIEWS ON THE SERVER — Update 5, Prompt 8 (0125).
 *
 * Look reviews (a guest reaches these; inside, only on a production they are on):
 *   GET  /v1/look-reviews/projects/:projectId             every look's review, its rounds and markers, your role, whether you may approve
 *   PUT  /v1/look-reviews/costumes/:costumeId/picture      {fileId}
 *   POST /v1/look-reviews/costumes/:costumeId/rounds       {kind: notes|approved, toRoles, note, markers:[{n,x,y,note}]}
 *
 * Portals:
 *   GET  /v1/portal/house                                  houses you are linked to, their productions and counts
 *   POST /v1/portal/house/proposals/:projectId             {decision: accepted|declined}
 *   POST /v1/portal/house/proposals/:projectId/downloaded  the house saved or printed it (0200)
 *   GET  /v1/portal/cast                                   your productions as cast, with counts
 *   GET  /v1/portal/cast/:projectId                        the characters you play, their scenes, co-stars, your size chart
 *   GET  /v1/portal/cast/:projectId/scenes/:sceneKey       the scene, your looks there, co-stars' looks
 *   GET  /v1/portal/reviews                                productions awaiting your notes (directors, crew)
 *   GET/PUT /v1/portal/me/measurements[/:id], POST /v1/portal/me/measurements/:id/share
 *   GET/POST/DELETE /v1/portal/me/gallery[/:id]
 *   GET/POST /v1/portal/me/boards, POST /v1/portal/me/boards/:id/images
 *
 * The team's side of a shared chart:
 *   GET  /v1/characters/:id/shared-charts                  "<Actor>'s own chart, shared <date>", read-only
 *   POST /v1/characters/:id/shared-charts/:setId/copy      into the team's chart, only when somebody presses Copy
 *
 * WHO MAY APPROVE A LOOK: a person whose role on the production is designer,
 * director, producer or production house. A studio member (owner, admin,
 * designer) with no production role is the designer. A round is written AS
 * the person's own role — chosen by nobody. A look's status is its newest
 * round's, never stored.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { EventBus } from '../events.js';
import { notifyUsers } from '../notify.js';
import type { Membership, OrgTx } from '../org-context.js';
import type { HeadingCorrection } from '../breakdown/types.js';
import { loadBreakdown } from '../scene-dto.js';
import { sketchOf } from '../look-sketch.js';
import { recordActivity } from '../activity.js';
import { leftBehind } from '../cast/in-script.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLES = ['designer', 'assistant', 'director', 'producer', 'cast', 'crew', 'production_house'] as const;
const APPROVERS = new Set(['designer', 'director', 'producer', 'production_house']);
export const APPROVE_REFUSED = 'Approving a look is for the designer, director or producer of this production.';
/** The HTML's `MEAS_FIELDS`: what a cast member's size chart holds. */
const MEAS_FIELDS = ['height', 'chest', 'waist', 'hip', 'shoulder', 'sleeve', 'inseam', 'neck', 'shirt', 'trouser', 'shoe', 'notes'] as const;
/** A shared chart copied into the team's: inches to the team's centimetres, field by field. */
const COPY_INTO: Record<string, string> = { chest: 'chest_cm', waist: 'waist_cm', hip: 'hips_cm', shoulder: 'shoulder_width_cm', sleeve: 'sleeve_length_cm', inseam: 'inseam_cm', neck: 'neck_cm' };
const GALLERY_KINDS = ['My role', 'Favourite look', 'My work', 'Inspiration'] as const;

/** Your role on a production, or null when you are not on it. */
export async function projectRole(tx: OrgTx, m: Membership, projectId: string): Promise<string | null> {
  const rows = await tx<{ role: string }[]>`select role from project_members where project_id = ${projectId}::uuid and user_id = ${m.userId}::uuid`;
  const roles = rows.map((r) => r.role);
  const approver = roles.find((r) => APPROVERS.has(r));
  if (approver !== undefined) return approver;
  if (roles[0] !== undefined) return roles[0];
  return m.role === 'guest' || m.role === 'viewer' ? null : 'designer';
}

interface Round { id: string; kind: string; by: string; byName: string; asRole: string; toRoles: string[]; note: string; at: string; markers: { n: number; x: number; y: number; note: string }[] }

export async function reviewsFor(tx: OrgTx, costumeIds: string[]): Promise<Map<string, { pictureFileId: string; highestMarker: number; rounds: Round[] }>> {
  const out = new Map<string, { pictureFileId: string; highestMarker: number; rounds: Round[] }>();
  if (costumeIds.length === 0) return out;
  const reviews = await tx<{ id: string; costume_id: string; picture_file_id: string | null; highest_marker: number }[]>`
    select id, costume_id, picture_file_id, highest_marker from look_reviews where costume_id = any(${costumeIds}::uuid[])`;
  const ids = reviews.map((r) => r.id);
  const rounds = ids.length === 0 ? [] : await tx<{ id: string; review_id: string; kind: string; by_user: string; by_name: string; as_role: string; to_roles: string[]; note: string | null; created_at: Date }[]>`
    select r.id, r.review_id, r.kind, r.by_user, coalesce(u.display_name, u.email) as by_name, r.as_role, r.to_roles, r.note, r.created_at
    from look_review_rounds r join users u on u.id = r.by_user where r.review_id = any(${ids}::uuid[]) order by r.created_at, r.id`;
  const markers = ids.length === 0 ? [] : await tx<{ round_id: string; n: number; x: string; y: string; note: string }[]>`
    select round_id, n, x, y, note from look_review_markers where review_id = any(${ids}::uuid[]) order by n`;
  for (const r of reviews) {
    out.set(r.costume_id, {
      pictureFileId: r.picture_file_id ?? '', highestMarker: r.highest_marker,
      rounds: rounds.filter((x) => x.review_id === r.id).map((x) => ({
        id: x.id, kind: x.kind, by: x.by_user, byName: x.by_name, asRole: x.as_role, toRoles: x.to_roles, note: x.note ?? '', at: new Date(x.created_at).toISOString(),
        markers: markers.filter((mk) => mk.round_id === x.id).map((mk) => ({ n: mk.n, x: Number(mk.x), y: Number(mk.y), note: mk.note })),
      })),
    });
  }
  return out;
}

/** A look's status, from its newest round by time (Update 4's rule, kept). */
export const statusOf = (rounds: readonly { kind: string }[]): 'waiting' | 'changes' | 'approved' => {
  const latest = rounds.at(-1);
  return latest === undefined ? 'waiting' : latest.kind === 'approved' ? 'approved' : 'changes';
};

/**
 * A LOOK AWAITING NOTES: it has a picture to look at, and its newest round is
 * not an approval. The one rule behind the reviewer's "awaiting your notes",
 * each look's `awaitingNotes`, and Designer House's "To review" (preview36's
 * hierarchy cards count looks "In review" or "Changes requested"), so the
 * three cannot disagree.
 */
export function awaitingNotes(r: { pictureFileId: string; rounds: readonly { kind: string }[] } | undefined): boolean {
  return r !== undefined && r.pictureFileId !== '' && statusOf(r.rounds) !== 'approved';
}

async function latestScript(tx: OrgTx, projectId: string): Promise<string | null> {
  const [s] = await tx<{ id: string }[]>`select id from scripts where project_id = ${projectId}::uuid and status = 'ready' order by created_at desc limit 1`;
  return s?.id ?? null;
}

/**
 * What a reader needs to set a scene as a screenplay page: the number the
 * script PRINTS (null on a spec script — never our position), the parser's own
 * classified lines with their pages, and the scene's page range as the parser
 * and the script each number it. Returned only by a route that shows the text.
 */
export interface SceneLayout {
  displayNumber: string | null;
  bodyElements: { type: string; text: string; page?: number; blankBefore?: number; column?: string; dual?: string }[];
  pageStart: number | null;
  pageEnd: number | null;
  printedPageStart: string | null;
  printedPageEnd: string | null;
}

/** The breakdown's scenes for a production, keyed by their derived identity, with the characters in each (by cue). */
export async function scenesOf(tx: OrgTx, projectId: string): Promise<({
  key: string; label: string; heading: string;
  /** A person's correction to the heading, beside `heading` (the script's) and never over it (✎ Edit scene). */
  headingCorrection: HeadingCorrection | null;
  body: string; cues: string[];
} & { layout: SceneLayout })[]> {
  const scriptId = await latestScript(tx, projectId);
  if (scriptId === null) return [];
  const breakdown = await loadBreakdown(tx, scriptId);
  // The WHOLE breakdown's fact, never one scene's: does this script print any scene number?
  const numbered = breakdown.scenes.some((s) => s.displayNumber !== null && s.displayNumber !== '');
  return breakdown.scenes.map((s, i) => ({
    key: s.id.startsWith('m:') || s.id.startsWith('a:') ? s.id : `p:${s.fingerprint}`,
    // The frame's scheme (web lib/scene-frame.ts frameLabel, lib/format.ts OUR_COUNT_MARK): the production's own
    // number when printed; "no number" for a scene left unnumbered in a script that numbers the rest, where our
    // count would read as a printed number; our count, with the one mark "(our count)", in a script that prints none.
    label: s.displayNumber !== null && s.displayNumber !== '' ? s.displayNumber : numbered ? 'no number' : `#${i + 1} (our count)`,
    heading: s.slug ?? '',
    headingCorrection: s.headingCorrection,
    body: typeof s.body === 'string' ? s.body : '',
    cues: (s.characters as { cue: string }[]).map((c) => c.cue.toUpperCase()),
    layout: {
      displayNumber: s.displayNumber,
      bodyElements: Array.isArray(s.bodyElements) ? s.bodyElements : [],
      pageStart: s.pageStart, pageEnd: s.pageEnd,
      printedPageStart: s.printedPageStart, printedPageEnd: s.printedPageEnd,
    },
  }));
}

const titled = async (tx: OrgTx, projectIds: string[]): Promise<{ id: string; title: string }[]> =>
  projectIds.length === 0 ? [] : tx<{ id: string; title: string }[]>`select id, title from projects where id = any(${projectIds}::uuid[]) order by title`;

export function registerPortals(app: FastifyInstance, orgRoute: OrgRouteWrapper, events: EventBus | null, publicUrl: string): void {
  /* ── look reviews ── */
  app.get('/v1/look-reviews/projects/:projectId', orgRoute(async ({ tx, membership, request, reply }) => {
    const { projectId } = request.params as { projectId: string };
    if (!UUID.test(projectId)) return reply.code(404).send({ error: 'production not found' });
    const role = await projectRole(tx, membership, projectId);
    const [p] = await tx`select id from projects where id = ${projectId}::uuid`;
    if (p === undefined || role === null) return reply.code(404).send({ error: 'production not found' });
    const costumes = await tx<{ id: string; character_id: string; character: string; name: string; config: unknown }[]>`
      select c.id, c.character_id, ch.canonical_name as character, c.name, c.config from costumes c join characters ch on ch.id = c.character_id
      where c.project_id = ${projectId}::uuid order by ch.canonical_name, c.created_at, c.id`;
    const reviews = await reviewsFor(tx, costumes.map((c) => c.id));
    const [proj] = await tx<{ title: string; director: string | null }[]>`select title, director from projects where id = ${projectId}::uuid`;
    return {
      myRole: role, canApprove: APPROVERS.has(role), title: proj?.title ?? '', director: proj?.director ?? null,
      reviews: costumes.map((c) => {
        const r = reviews.get(c.id) ?? { pictureFileId: '', highestMarker: 0, rounds: [] };
        // `sketch` (Update 5, Prompt 13h): what a look with no picture is drawn from — its colours and its garments.
        return { costumeId: c.id, characterId: c.character_id, characterName: c.character, name: c.name, ...r, status: statusOf(r.rounds), awaitingNotes: awaitingNotes(r), sketch: sketchOf(c.config) };
      }),
    };
  }));

  const costumeFor = async (tx: OrgTx, m: Membership, id: string) => {
    if (!UUID.test(id)) return null;
    const [c] = await tx<{ id: string; project_id: string; character_id: string; name: string }[]>`select id, project_id, character_id, name from costumes where id = ${id}::uuid`;
    if (c === undefined) return null;
    const role = await projectRole(tx, m, c.project_id);
    return role === null ? null : { c, role };
  };
  const reviewRow = async (tx: OrgTx, m: Membership, costumeId: string): Promise<{ id: string; highest_marker: number }> => {
    const [r] = await tx<{ id: string; highest_marker: number }[]>`
      insert into look_reviews (org_id, costume_id, created_by) values (${m.orgId}, ${costumeId}::uuid, ${m.userId})
      on conflict (costume_id) do update set updated_at = look_reviews.updated_at returning id, highest_marker`;
    return r ?? { id: '', highest_marker: 0 };
  };

  app.put('/v1/look-reviews/costumes/:costumeId/picture', orgRoute(async ({ tx, membership, request, reply }) => {
    const found = await costumeFor(tx, membership, (request.params as { costumeId: string }).costumeId);
    if (found === null) return reply.code(404).send({ error: 'look not found' });
    if (membership.role === 'guest') return reply.code(403).send({ error: 'The costume team sets the picture a look is reviewed on.' });
    const fileId = (request.body as { fileId?: unknown } | null)?.fileId;
    if (typeof fileId !== 'string' || !UUID.test(fileId)) return reply.code(400).send({ error: 'fileId must be an uploaded picture' });
    const [f] = await tx<{ kind: string }[]>`select kind from org_files where id = ${fileId}::uuid`;
    if (f?.kind !== 'picture') return reply.code(400).send({ error: 'Review a look on a picture.' });
    const r = await reviewRow(tx, membership, found.c.id);
    await tx`update look_reviews set picture_file_id = ${fileId}::uuid, updated_at = now() where id = ${r.id}::uuid`;
    return { pictureFileId: fileId };
  }));

  app.post('/v1/look-reviews/costumes/:costumeId/rounds', orgRoute(async ({ tx, membership, request, reply }) => {
    const found = await costumeFor(tx, membership, (request.params as { costumeId: string }).costumeId);
    if (found === null) return reply.code(404).send({ error: 'look not found' });
    const b = (request.body ?? {}) as { kind?: unknown; toRoles?: unknown; note?: unknown; markers?: unknown };
    if (b.kind !== 'notes' && b.kind !== 'approved') return reply.code(400).send({ error: 'kind is notes or approved' });
    if (b.kind === 'approved' && !APPROVERS.has(found.role)) return reply.code(403).send({ error: APPROVE_REFUSED });
    const toRoles = Array.isArray(b.toRoles) ? [...new Set(b.toRoles.filter((r): r is string => typeof r === 'string' && (ROLES as readonly string[]).includes(r)))] : [];
    const note = typeof b.note === 'string' && b.note.trim() !== '' ? b.note.trim() : null;
    if (note !== null && note.length > 2000) return reply.code(400).send({ error: 'A note holds up to 2,000 characters.' });
    const markers = Array.isArray(b.markers) ? b.markers as { n?: unknown; x?: unknown; y?: unknown; note?: unknown }[] : [];
    if (b.kind === 'approved' && markers.length > 0) return reply.code(400).send({ error: 'An approval carries no changes: keep the markers as notes first.' });
    if (b.kind === 'notes' && markers.length === 0 && note === null) return reply.code(400).send({ error: 'Drop a marker on the picture, or write a note.' });
    if (b.kind === 'notes' && toRoles.length === 0) return reply.code(400).send({ error: 'Choose who these notes are for.' });
    const review = await reviewRow(tx, membership, found.c.id);
    const clean: { n: number; x: number; y: number; note: string }[] = [];
    for (const mk of markers) {
      const n = Number(mk.n); const x = Number(mk.x); const y = Number(mk.y);
      const text = typeof mk.note === 'string' ? mk.note.trim() : '';
      if (!Number.isInteger(n) || n <= 0 || !(x >= 0 && x <= 100) || !(y >= 0 && y <= 100)) return reply.code(400).send({ error: 'A marker needs a number and a place on the picture.' });
      // One count per look (D29): a number is never given twice, even after its marker went.
      if (n <= review.highest_marker) return reply.code(409).send({ error: `Marker ${n} was already given on this look; the next is ${review.highest_marker + 1}.` });
      if (text === '' || text.length > 1000) return reply.code(400).send({ error: `Write a note for marker ${n}.` });
      clean.push({ n, x, y, note: text });
    }
    const [round] = await tx<{ id: string }[]>`insert into look_review_rounds (org_id, review_id, kind, by_user, as_role, to_roles, note)
      values (${membership.orgId}, ${review.id}::uuid, ${b.kind}, ${membership.userId}, ${found.role}, ${toRoles}::text[], ${note}) returning id`;
    for (const mk of clean) {
      await tx`insert into look_review_markers (org_id, round_id, review_id, n, x, y, note) values (${membership.orgId}, ${round?.id ?? ''}::uuid, ${review.id}::uuid, ${mk.n}, ${mk.x}, ${mk.y}, ${mk.note})`;
    }
    if (clean.length > 0) await tx`update look_reviews set highest_marker = ${Math.max(...clean.map((m) => m.n))}, updated_at = now() where id = ${review.id}::uuid`;
    const [ch] = await tx<{ name: string }[]>`select canonical_name as name from characters where id = ${found.c.character_id}::uuid`;
    const link = `/projects/${found.c.project_id}/looks?character=${found.c.character_id}&look=${found.c.id}`;
    // Notes reach the roles they are for; an approval reaches the cast who wear it.
    const people = b.kind === 'approved'
      ? await tx<{ user_id: string }[]>`select user_id from project_members where project_id = ${found.c.project_id}::uuid and role = 'cast' and character_id = ${found.c.character_id}::uuid`
      : await tx<{ user_id: string }[]>`select distinct user_id from project_members where project_id = ${found.c.project_id}::uuid and role = any(${toRoles}::text[])`;
    await notifyUsers(tx, membership, events, publicUrl, people.map((p) => p.user_id), {
      kind: 'look-note',
      title: b.kind === 'approved' ? `Approved: ${found.c.name} for ${ch?.name ?? 'your character'}` : `Notes on ${found.c.name} for ${ch?.name ?? 'a character'}`,
      body: [note ?? '', ...clean.map((m) => `${m.n}. ${m.note}`)].filter((x) => x !== '').join('\n') || null,
      link,
    });
    await events?.publish({ org: membership.orgId }, 'look-review', { costumeId: found.c.id });
    // Update 5, Prompt 15e: an approval (and notes, as a comment) on the costume, in this transaction.
    await recordActivity(tx, {
      orgId: membership.orgId, projectId: found.c.project_id, actorUserId: membership.userId,
      verb: b.kind === 'approved' ? 'approved' : 'commented', entityKind: 'costume', entityIdentity: found.c.id,
      summary: b.kind === 'approved'
        ? `Approved ${found.c.name} for ${ch?.name ?? 'a character'}`
        : `Left notes on ${found.c.name} for ${ch?.name ?? 'a character'}`,
    }, request);
    return reply.code(201).send({ id: round?.id, asRole: found.role });
  }));

  /* ── the production house's portal ── */
  app.get('/v1/portal/house', orgRoute(async ({ tx, membership }) => {
    // The content type is `content_type` and its label (0074), as routes/portal-house.ts reads it — never the
    // legacy free-text `format`, which nothing writes for a production made in the app.
    const projects = await tx<{ id: string; title: string; content_type: string | null; content_label: string | null; house: string | null }[]>`
      select p.id, p.title, p.content_type, ct.label as content_label, p.production_house as house from projects p
      left join content_types ct on ct.key = p.content_type
      where p.id in (select project_id from project_members where user_id = ${membership.userId}::uuid and role = 'production_house')
        and p.archived_at is null
      order by p.created_at, p.id`;
    const ids = projects.map((p) => p.id);
    const costumes = ids.length === 0 ? [] : await tx<{ id: string; project_id: string }[]>`select id, project_id from costumes where project_id = any(${ids}::uuid[])`;
    const reviews = await reviewsFor(tx, costumes.map((c) => c.id));
    const [chars] = ids.length === 0 ? [{ n: 0 }] : await tx<{ n: number }[]>`select count(*)::int as n from characters c where c.project_id = any(${ids}::uuid[]) and not ${leftBehind(tx)}`;
    const statuses = costumes.map((c) => statusOf(reviews.get(c.id)?.rounds ?? []));
    // A draft is the designer's own until it is sent (as routes/portal-house.ts): the house reads a sent or decided proposal only.
    const proposals = ids.length === 0 ? [] : await tx<{ project_id: string; status: string }[]>`
      select project_id, status from proposals where project_id = any(${ids}::uuid[]) and status in ('sent', 'accepted', 'declined')`;
    return {
      kpis: { productions: projects.length, characters: chars?.n ?? 0, looksApproved: statuses.filter((s) => s === 'approved').length, looks: statuses.length, openNotes: statuses.filter((s) => s === 'changes').length },
      productions: projects.map((p) => ({ id: p.id, title: p.title, contentType: p.content_type, contentLabel: p.content_label, house: p.house, proposal: proposals.find((x) => x.project_id === p.id)?.status ?? null })),
    };
  }));

  app.post('/v1/portal/house/proposals/:projectId', orgRoute(async ({ tx, membership, request, reply }) => {
    const { projectId } = request.params as { projectId: string };
    if (!UUID.test(projectId)) return reply.code(404).send({ error: 'production not found' });
    const [link] = await tx`select 1 from project_members where project_id = ${projectId}::uuid and user_id = ${membership.userId}::uuid and role = 'production_house'`;
    if (link === undefined) return reply.code(404).send({ error: 'production not found' });
    const decision = (request.body as { decision?: unknown } | null)?.decision;
    if (decision !== 'accepted' && decision !== 'declined') return reply.code(400).send({ error: 'decision is accepted or declined' });
    const done = await tx`update proposals set status = ${decision}, decided_at = now(), decided_by = ${membership.userId}::uuid, updated_at = now()
      where project_id = ${projectId}::uuid and status = 'sent' returning id`;
    if (done.length === 0) return reply.code(409).send({ error: 'There is no sent proposal waiting for a decision.' });
    // Update 5, Prompt 15e: "proposal decided", in this transaction.
    await recordActivity(tx, {
      orgId: membership.orgId, projectId, actorUserId: membership.userId, verb: decision === 'accepted' ? 'approved' : 'updated',
      entityKind: 'production', entityIdentity: projectId,
      summary: decision === 'accepted' ? 'The production house accepted the proposal' : 'The production house declined the proposal',
    }, request);
    return { status: decision };
  }));

  /*
   * 0200: the house pressed "Print or save as PDF" on the sent proposal (sir's "downloaded"). Counted only
   * for the production's house and only for a proposal that was sent; anybody else's print is answered
   * `counted: false` and changes nothing, so the studio printing its own proposal never reads as the house.
   */
  app.post('/v1/portal/house/proposals/:projectId/downloaded', orgRoute(async ({ tx, membership, request }) => {
    const { projectId } = request.params as { projectId: string };
    if (!UUID.test(projectId)) return { counted: false };
    const [link] = await tx`select 1 from project_members where project_id = ${projectId}::uuid and user_id = ${membership.userId}::uuid and role = 'production_house'`;
    if (link === undefined) return { counted: false };
    const done = await tx<{ n: number }[]>`update proposals set download_count = download_count + 1, last_downloaded_at = now()
      where project_id = ${projectId}::uuid and status in ('sent', 'accepted', 'declined') returning download_count as n`;
    return done.length === 0 ? { counted: false } : { counted: true, downloads: done[0]?.n ?? 0 };
  }));

  /* ── the cast's portal ── */
  const castRoles = async (tx: OrgTx, m: Membership, projectId?: string) => tx<{ project_id: string; character_id: string; name: string; normalized: string }[]>`
    select pm.project_id, pm.character_id, c.canonical_name as name, c.normalized from project_members pm join characters c on c.id = pm.character_id
    where pm.user_id = ${m.userId}::uuid and pm.role = 'cast' ${projectId === undefined ? tx`` : tx`and pm.project_id = ${projectId}::uuid`} order by c.canonical_name`;

  app.get('/v1/portal/cast', orgRoute(async ({ tx, membership }) => {
    const roles = await castRoles(tx, membership);
    const projectIds = [...new Set(roles.map((r) => r.project_id))];
    const productions = [];
    let scenesTotal = 0; let changesTotal = 0; let approvedTotal = 0;
    for (const id of projectIds) {
      const [p] = await tx<{ title: string; content_type: string | null; content_label: string | null }[]>`
        select p.title, p.content_type, ct.label as content_label from projects p left join content_types ct on ct.key = p.content_type where p.id = ${id}::uuid`;
      const mine = roles.filter((r) => r.project_id === id);
      const cues = new Set(mine.map((r) => r.normalized.toUpperCase()));
      const scenes = (await scenesOf(tx, id)).filter((s) => s.cues.some((c) => cues.has(c)));
      const costumes = await tx<{ id: string }[]>`select id from costumes where project_id = ${id}::uuid and character_id = any(${mine.map((r) => r.character_id)}::uuid[])`;
      const reviews = await reviewsFor(tx, costumes.map((c) => c.id));
      const approved = costumes.filter((c) => statusOf(reviews.get(c.id)?.rounds ?? []) === 'approved').length;
      const [lead] = await tx<{ name: string }[]>`select coalesce(u.display_name, u.email) as name from project_members pm join users u on u.id = pm.user_id
        where pm.project_id = ${id}::uuid and pm.role = 'designer' order by pm.created_at limit 1`;
      scenesTotal += scenes.length; changesTotal += costumes.length; approvedTotal += approved;
      productions.push({ id, title: p?.title ?? '', contentType: p?.content_type ?? null, contentLabel: p?.content_label ?? null, plays: mine.map((r) => ({ id: r.character_id, name: r.name })),
        scenes: scenes.length, costumeChanges: costumes.length, approved, designer: lead?.name ?? null });
    }
    return { kpis: { productions: productions.length, scenes: scenesTotal, costumeChanges: changesTotal, approved: approvedTotal }, productions };
  }));

  app.get('/v1/portal/cast/:projectId', orgRoute(async ({ tx, membership, request, reply }) => {
    const { projectId } = request.params as { projectId: string };
    if (!UUID.test(projectId)) return reply.code(404).send({ error: 'production not found' });
    const mine = await castRoles(tx, membership, projectId);
    if (mine.length === 0) return reply.code(404).send({ error: 'production not found' });
    const [p] = await tx<{ title: string }[]>`select title from projects where id = ${projectId}::uuid`;
    const cues = new Set(mine.map((r) => r.normalized.toUpperCase()));
    const scenes = (await scenesOf(tx, projectId)).filter((s) => s.cues.some((c) => cues.has(c)));
    const coCues = new Set(scenes.flatMap((s) => s.cues).filter((c) => !cues.has(c)));
    const coStars = coCues.size === 0 ? [] : await tx<{ id: string; name: string }[]>`select id, canonical_name as name from characters where project_id = ${projectId}::uuid and upper(normalized) = any(${[...coCues]}::text[]) order by canonical_name`;
    const [chart] = await tx<{ id: string; values: Record<string, string>; shared_at: Date | null }[]>`
      select id, values, shared_at from cast_measurement_sets where user_id = ${membership.userId}::uuid and kind = 'project' and project_id = ${projectId}::uuid`;
    return {
      title: p?.title ?? '', plays: mine.map((r) => ({ id: r.character_id, name: r.name })),
      scenes: scenes.map((s) => ({ key: s.key, label: s.label, heading: s.heading, headingCorrection: s.headingCorrection })),
      coStars, sizeChart: chart === undefined ? null : { id: chart.id, values: chart.values, sharedAt: chart.shared_at },
    };
  }));

  app.get('/v1/portal/cast/:projectId/scenes/:sceneKey', orgRoute(async ({ tx, membership, request, reply }) => {
    const { projectId, sceneKey } = request.params as { projectId: string; sceneKey: string };
    if (!UUID.test(projectId)) return reply.code(404).send({ error: 'production not found' });
    const mine = await castRoles(tx, membership, projectId);
    if (mine.length === 0) return reply.code(404).send({ error: 'production not found' });
    const cues = new Set(mine.map((r) => r.normalized.toUpperCase()));
    // Only a scene their character is in: another scene reads absent, not forbidden.
    const scene = (await scenesOf(tx, projectId)).find((s) => s.key === sceneKey && s.cues.some((c) => cues.has(c)));
    if (scene === undefined) return reply.code(404).send({ error: 'scene not found' });
    const inScene = await tx<{ id: string; name: string; normalized: string }[]>`select id, canonical_name as name, normalized from characters
      where project_id = ${projectId}::uuid and upper(normalized) = any(${scene.cues}::text[])`;
    const costumes = inScene.length === 0 ? [] : await tx<{ id: string; character_id: string; name: string; scene_key: string | null; config: unknown }[]>`
      select id, character_id, name, scene_key, config from costumes where project_id = ${projectId}::uuid and character_id = any(${inScene.map((c) => c.id)}::uuid[]) order by created_at, id`;
    const reviews = await reviewsFor(tx, costumes.map((c) => c.id));
    const mineIds = new Set(mine.map((r) => r.character_id));
    const look = (c: { id: string; character_id: string; name: string; config: unknown }) => {
      const r = reviews.get(c.id);
      return { costumeId: c.id, characterId: c.character_id, name: c.name, pictureFileId: r?.pictureFileId ?? '', status: statusOf(r?.rounds ?? []), sketch: sketchOf(c.config) };
    };
    return {
      // The text as the parser classified it, so the scene reads set as a screenplay (23 Nov 2026).
      scene: { key: scene.key, label: scene.label, heading: scene.heading, headingCorrection: scene.headingCorrection, body: scene.body, displayNumber: scene.layout.displayNumber, bodyElements: scene.layout.bodyElements },
      mine: costumes.filter((c) => mineIds.has(c.character_id)).map(look),
      coStars: costumes.filter((c) => !mineIds.has(c.character_id)).map((c) => ({ ...look(c), character: inScene.find((x) => x.id === c.character_id)?.name ?? '' })),
    };
  }));

  app.get('/v1/portal/reviews', orgRoute(async ({ tx, membership }) => {
    const projects = await tx<{ id: string; title: string; role: string }[]>`
      select p.id, p.title, min(pm.role) as role from project_members pm join projects p on p.id = pm.project_id
      where pm.user_id = ${membership.userId}::uuid and pm.role in ('director','crew','producer') group by p.id, p.title order by p.title`;
    const out = [];
    for (const p of projects) {
      const costumes = await tx<{ id: string }[]>`select id from costumes where project_id = ${p.id}::uuid`;
      const reviews = await reviewsFor(tx, costumes.map((c) => c.id));
      const awaiting = costumes.filter((c) => awaitingNotes(reviews.get(c.id))).length;
      out.push({ id: p.id, title: p.title, role: p.role, awaiting, looks: costumes.length });
    }
    return { productions: out };
  }));

  /* ── the cast member's own space ── */
  const checkValues = (raw: unknown): Record<string, string> | null => {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (!(MEAS_FIELDS as readonly string[]).includes(k) || typeof v !== 'string' || v.length > (k === 'notes' ? 1000 : 20)) return null;
      if (v.trim() !== '') out[k] = v.trim();
    }
    return out;
  };

  app.get('/v1/portal/me/measurements', orgRoute(async ({ tx, membership }) => {
    const sets = await tx<{ id: string; kind: string; project_id: string | null; name: string; values: Record<string, string>; shared_at: Date | null }[]>`
      select id, kind, project_id, name, values, shared_at from cast_measurement_sets where user_id = ${membership.userId}::uuid order by (kind = 'master') desc, created_at, id`;
    const productions = await castRoles(tx, membership);
    return {
      fields: MEAS_FIELDS,
      sets: sets.map((s) => ({ id: s.id, kind: s.kind, projectId: s.project_id, name: s.name, values: s.values, sharedAt: s.shared_at })),
      productions: await titled(tx, [...new Set(productions.map((r) => r.project_id))]),
    };
  }));

  app.put('/v1/portal/me/measurements', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as { id?: unknown; kind?: unknown; projectId?: unknown; name?: unknown; values?: unknown };
    const values = checkValues(b.values ?? {});
    if (values === null) return reply.code(400).send({ error: `values hold only ${MEAS_FIELDS.join(', ')}, each as text` });
    const name = typeof b.name === 'string' && b.name.trim() !== '' ? b.name.trim().slice(0, 80) : null;
    if (typeof b.id === 'string' && UUID.test(b.id)) {
      const done = await tx`update cast_measurement_sets set values = ${JSON.stringify(values)}::text::jsonb, name = coalesce(${name}, name), updated_at = now()
        where id = ${b.id}::uuid and user_id = ${membership.userId}::uuid returning id`;
      return done.length === 0 ? reply.code(404).send({ error: 'chart not found' }) : { id: b.id };
    }
    const kind = b.kind === 'master' || b.kind === 'project' || b.kind === 'custom' ? b.kind : null;
    if (kind === null) return reply.code(400).send({ error: 'kind is master, project or custom' });
    const projectId = kind === 'project' && typeof b.projectId === 'string' && UUID.test(b.projectId) ? b.projectId : null;
    if (kind === 'project') {
      const on = await castRoles(tx, membership, projectId ?? '00000000-0000-0000-0000-000000000000');
      if (on.length === 0) return reply.code(400).send({ error: 'A production chart is for a production you are cast in.' });
    }
    const [row] = await tx<{ id: string }[]>`insert into cast_measurement_sets (org_id, user_id, kind, project_id, name, values)
      values (${membership.orgId}, ${membership.userId}::uuid, ${kind}, ${projectId}, ${name ?? (kind === 'master' ? 'Master chart' : 'My chart')}, ${JSON.stringify(values)}::text::jsonb) returning id`;
    return reply.code(201).send({ id: row?.id });
  }));

  app.post('/v1/portal/me/measurements/:id/share', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'chart not found' });
    const done = await tx<{ shared_at: Date }[]>`update cast_measurement_sets set shared_at = now() where id = ${id}::uuid and user_id = ${membership.userId}::uuid and kind = 'project' returning shared_at`;
    if (done.length === 0) return reply.code(404).send({ error: 'Only a production’s chart is shared with its costume team.' });
    return { sharedAt: done[0]?.shared_at };
  }));

  app.get('/v1/portal/me/gallery', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<{ id: string; file_id: string; kind: string; movie: string | null; scene: string | null; role: string | null; tags: string[]; note: string | null; created_at: Date }[]>`
      select id, file_id, kind, movie, scene, role, tags, note, created_at from cast_gallery_items where user_id = ${membership.userId}::uuid order by created_at desc, id`;
    return { items: rows.map((r) => ({ id: r.id, fileId: r.file_id, kind: r.kind, movie: r.movie ?? '', scene: r.scene ?? '', role: r.role ?? '', tags: r.tags, note: r.note ?? '', at: r.created_at })) };
  }));

  app.post('/v1/portal/me/gallery', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    const t = (v: unknown, max: number) => (typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : null);
    if (typeof b['fileId'] !== 'string' || !UUID.test(b['fileId'])) return reply.code(400).send({ error: 'Add a picture.' });
    const [f] = await tx<{ kind: string }[]>`select kind from org_files where id = ${b['fileId']}::uuid`;
    if (f?.kind !== 'picture') return reply.code(400).send({ error: 'Add a picture.' });
    const kind = typeof b['kind'] === 'string' && (GALLERY_KINDS as readonly string[]).includes(b['kind']) ? b['kind'] : null;
    if (kind === null) return reply.code(400).send({ error: `kind is one of ${GALLERY_KINDS.join(', ')}` });
    const tags = Array.isArray(b['tags']) ? (b['tags'] as unknown[]).filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim().slice(0, 40)).slice(0, 20) : [];
    const [row] = await tx<{ id: string }[]>`insert into cast_gallery_items (org_id, user_id, file_id, kind, movie, scene, role, tags, note)
      values (${membership.orgId}, ${membership.userId}::uuid, ${b['fileId']}::uuid, ${kind}, ${t(b['movie'], 120)}, ${t(b['scene'], 120)}, ${t(b['role'], 120)}, ${tags}::text[], ${t(b['note'], 1000)}) returning id`;
    return reply.code(201).send({ id: row?.id });
  }));

  app.delete('/v1/portal/me/gallery/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    const gone = UUID.test(id) ? await tx<{ file_id: string }[]>`delete from cast_gallery_items where id = ${id}::uuid and user_id = ${membership.userId}::uuid returning file_id` : [];
    return gone.length === 0 ? reply.code(404).send({ error: 'picture not found' }) : reply.code(204).send(undefined);
  }));

  app.get('/v1/portal/me/boards', orgRoute(async ({ tx, membership }) => {
    const boards = await tx<{ id: string; name: string }[]>`select id, name from personal_boards where user_id = ${membership.userId}::uuid order by created_at, id`;
    const images = boards.length === 0 ? [] : await tx<{ id: string; board_id: string; file_id: string; caption: string | null }[]>`
      select id, board_id, file_id, caption from personal_board_images where board_id = any(${boards.map((x) => x.id)}::uuid[]) order by position_key, id`;
    return { boards: boards.map((x) => ({ id: x.id, name: x.name, images: images.filter((i) => i.board_id === x.id).map((i) => ({ id: i.id, fileId: i.file_id, caption: i.caption ?? '' })) })) };
  }));

  app.post('/v1/portal/me/boards', orgRoute(async ({ tx, membership, request, reply }) => {
    const name = (request.body as { name?: unknown } | null)?.name;
    if (typeof name !== 'string' || name.trim() === '' || name.trim().length > 80) return reply.code(400).send({ error: 'Name the board (80 characters or fewer).' });
    const [row] = await tx<{ id: string }[]>`insert into personal_boards (org_id, user_id, name) values (${membership.orgId}, ${membership.userId}::uuid, ${name.trim()}) returning id`;
    return reply.code(201).send({ id: row?.id });
  }));

  app.post('/v1/portal/me/boards/:id/images', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    const [board] = UUID.test(id) ? await tx`select id from personal_boards where id = ${id}::uuid and user_id = ${membership.userId}::uuid` : [];
    if (board === undefined) return reply.code(404).send({ error: 'board not found' });
    const b = (request.body ?? {}) as { fileId?: unknown; caption?: unknown };
    if (typeof b.fileId !== 'string' || !UUID.test(b.fileId)) return reply.code(400).send({ error: 'Add a picture.' });
    const [f] = await tx<{ kind: string }[]>`select kind from org_files where id = ${b.fileId}::uuid`;
    if (f?.kind !== 'picture') return reply.code(400).send({ error: 'Add a picture.' });
    const [{ n } = { n: 0 }] = await tx<{ n: number }[]>`select count(*)::int as n from personal_board_images where board_id = ${id}::uuid`;
    const caption = typeof b.caption === 'string' && b.caption.trim() !== '' ? b.caption.trim().slice(0, 200) : null;
    const [row] = await tx<{ id: string }[]>`insert into personal_board_images (org_id, board_id, file_id, caption, position_key)
      values (${membership.orgId}, ${id}::uuid, ${b.fileId}::uuid, ${caption}, ${`p${String(n).padStart(6, '0')}`}) returning id`;
    return reply.code(201).send({ id: row?.id });
  }));

  /* ── the team's side of a shared chart ── */
  const sharedFor = async (tx: OrgTx, characterId: string) => tx<{ id: string; values: Record<string, string>; shared_at: Date; actor: string }[]>`
    select s.id, s.values, s.shared_at, coalesce(u.display_name, u.email) as actor
    from cast_measurement_sets s join users u on u.id = s.user_id
    join project_members pm on pm.user_id = s.user_id and pm.project_id = s.project_id and pm.role = 'cast' and pm.character_id = ${characterId}::uuid
    where s.kind = 'project' and s.shared_at is not null order by s.shared_at desc`;

  app.get('/v1/characters/:id/shared-charts', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'character not found' });
    const [c] = await tx`select id from characters where id = ${id}::uuid`;
    if (c === undefined) return reply.code(404).send({ error: 'character not found' });
    return { charts: (await sharedFor(tx, id)).map((s) => ({ id: s.id, actor: s.actor, sharedAt: s.shared_at, values: s.values })) };
  }));

  app.post('/v1/characters/:id/shared-charts/:setId/copy', orgRoute(async ({ tx, membership, request, reply }) => {
    if (membership.role === 'guest' || membership.role === 'viewer') return reply.code(403).send({ error: 'The costume team copies a shared chart into its own.' });
    const { id, setId } = request.params as { id: string; setId: string };
    if (!UUID.test(id) || !UUID.test(setId)) return reply.code(404).send({ error: 'chart not found' });
    const chart = (await sharedFor(tx, id)).find((s) => s.id === setId);
    if (chart === undefined) return reply.code(404).send({ error: 'chart not found' });
    const [ch] = await tx<{ project_id: string }[]>`select project_id from characters where id = ${id}::uuid`;
    const cols: Record<string, number> = {};
    for (const [field, column] of Object.entries(COPY_INTO)) {
      const n = Number.parseFloat(chart.values[field] ?? '');
      if (Number.isFinite(n) && n > 0) cols[column] = Math.round(n * 2.54 * 10) / 10;
    }
    if (Object.keys(cols).length === 0) return reply.code(400).send({ error: 'This chart has no measurements in inches to copy.' });
    const names = Object.keys(cols);
    await tx.unsafe(
      `insert into character_measurements (org_id, project_id, character_id, ${names.map((c) => `"${c}"`).join(', ')})
       values ($1, $2, $3, ${names.map((_, i) => `$${i + 4}`).join(', ')})
       on conflict (character_id) do update set ${names.map((c) => `"${c}" = excluded."${c}"`).join(', ')}, updated_at = now()`,
      [membership.orgId, ch?.project_id ?? '', id, ...names.map((c) => cols[c])] as never[]);
    return { copied: names };
  }));
}
