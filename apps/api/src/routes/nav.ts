/**
 * What the chrome needs to read: who is signed in, and how many of each thing
 * the sidebar counts.
 *
 * ── WHY THESE ARE TWO NEW READS AND NOT FIELDS ON EXISTING ONES ──
 *
 * The prototype's sidebar shows a count beside six items and a profile block at
 * the bottom. Its numbers were invented. These are the stored rows instead, read
 * once per page by `PageShell` on the server. Adding them to an existing route's
 * payload would change that route's shape for every other caller; a new route
 * changes nothing that exists.
 *
 * ── A FAILED READ IS NOT ZERO ──
 *
 * Every count here is a `count(*)` the database answered. The page shows no
 * badges when this request fails, never a 0 — a 0 is a claim that there are none.
 *
 * ── NO org_id PREDICATE ──
 *
 * As everywhere else: RLS scopes each table to the caller's org, and the project
 * is checked by reading it through the same policy, so a project in another org
 * is a 404 indistinguishable from one that does not exist.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { leftBehind } from '../cast/in-script.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface NavCounts {
  /** Productions in this organisation. */
  projects: number;
  /** Scripts uploaded to this production. */
  scripts: number;
  /** Characters the parser found in this production: every row, an earlier reading's names included. */
  characters: number;
  /**
   * Of those, every one but a name only an earlier reading printed (LEFT BEHIND, cast/in-script.ts) — the count of
   * people Scene Studio and Sizes & Measurements give. Additive; `characters` is unchanged.
   */
  charactersCurrent: number;
  /** Production houses that are not retired. */
  houses: number;
  /** Workshops and suppliers that are not retired. */
  vendors: number;
  /** Moodboards in this production. */
  moodboards: number;
  /** Members of this organisation. */
  members: number;
  /** Tailor requests in this production that are not done: new, in progress or quoted. */
  tailorRequestsOpen: number;
}

export function registerNav(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/me', orgRoute(async ({ tx, membership }) => {
    const [row] = await tx<{ email: string; display_name: string | null; call_name: string | null; org_name: string | null }[]>`
      select u.email, u.display_name, u.call_name,
             (select name from orgs where id = ${membership.orgId}::uuid) as org_name
      from users u
      where u.id = ${membership.userId}::uuid`;
    // The caller's own row is visible through users_visible_via_membership —
    // they are a member of the org whose context is set. Absent is impossible.
    if (row === undefined) throw new Error('impossible: the signed-in user is not readable');
    // Update 5, Prompt 6: who they are as an account, through the auth functions (0123).
    const [me] = await tx<{ persona: string | null; verified: boolean; is_platform_admin: boolean; answers: Record<string, unknown> }[]>`
      select persona, verified, is_platform_admin, answers from app.auth_me(${membership.userId}::uuid)`;
    const roles = await tx<{ project_id: string; role: string; character_id: string | null }[]>`
      select project_id, role, character_id from app.auth_project_roles(${membership.userId}::uuid, ${membership.orgId}::uuid)`;
    return {
      userId: membership.userId,
      displayName: row.display_name,
      // 0181 · what they asked to be called (Settings › General), for greetings; null uses the name above.
      callName: row.call_name,
      email: row.email,
      role: membership.role,
      orgName: row.org_name,
      persona: me?.persona ?? null,
      verified: me?.verified ?? false,
      isPlatformAdmin: me?.is_platform_admin ?? false,
      answers: me?.answers ?? {},
      projectRoles: roles.map((r) => ({ projectId: r.project_id, role: r.role, characterId: r.character_id })),
    };
  }));

  app.get('/v1/nav-counts', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.query as { projectId?: string }).projectId;
    if (typeof projectId !== 'string' || !UUID.test(projectId)) {
      return reply.code(400).send({ error: 'projectId must be a uuid' });
    }
    const [project] = await tx<{ id: string }[]>`
      select id from projects where id = ${projectId}::uuid`;
    if (project === undefined) return reply.code(404).send({ error: 'project not found' });

    const [row] = await tx<{ [K in keyof NavCounts]: string }[]>`
      select
        (select count(*) from projects where archived_at is null) as projects,
        (select count(*) from scripts where project_id = ${projectId}::uuid) as scripts,
        (select count(*) from characters where project_id = ${projectId}::uuid) as characters,
        (select count(*) from characters c where c.project_id = ${projectId}::uuid and not ${leftBehind(tx)}) as "charactersCurrent",
        (select count(*) from production_houses where retired_at is null) as houses,
        (select count(*) from vendors where retired_at is null) as vendors,
        (select count(*) from moodboards where project_id = ${projectId}::uuid) as moodboards,
        (select count(*) from memberships) as members,
        (select count(*) from tailor_requests where project_id = ${projectId}::uuid
           and status in ('new', 'in_progress', 'quoted')) as "tailorRequestsOpen"`;
    if (row === undefined) throw new Error('impossible: a select of counts returned no row');
    const counts: NavCounts = {
      projects: Number(row.projects),
      scripts: Number(row.scripts),
      characters: Number(row.characters),
      charactersCurrent: Number(row.charactersCurrent),
      houses: Number(row.houses),
      vendors: Number(row.vendors),
      moodboards: Number(row.moodboards),
      members: Number(row.members),
      tailorRequestsOpen: Number(row.tailorRequestsOpen),
    };
    return { counts };
  }));
}
