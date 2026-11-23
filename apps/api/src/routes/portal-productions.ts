/**
 * GET /v1/portal/productions — the productions you are on, with your role on
 * each (preview36 completion, 23 November 2026).
 *
 * A guest's pages — the Discussion room first — name the production they are
 * in without reading the studio's list of productions, which a guest's token
 * cannot reach. This reads only the caller's own `project_members` rows and
 * the titles of those productions, so it says nothing about any production the
 * caller is not on; RLS keeps it inside the organisation the token names.
 * Under `/v1/portal/`, so a guest reaches it (auth/guests.ts).
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';

export function registerPortalProductions(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/portal/productions', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<{ id: string; title: string; roles: string[] }[]>`
      select p.id, p.title, array_agg(distinct pm.role order by pm.role) as roles
      from project_members pm join projects p on p.id = pm.project_id
      where pm.user_id = ${membership.userId}::uuid
      group by p.id, p.title
      order by p.title, p.id`;
    return { productions: rows.map((r) => ({ id: r.id, title: r.title, roles: r.roles })) };
  }));
}
