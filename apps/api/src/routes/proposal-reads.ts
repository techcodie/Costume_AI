/**
 * PROPOSAL READS — Update 5, Prompt 13 (read-only aggregates, Appendix A).
 *
 *   GET /v1/proposals/picker   every production, with its type, its house and
 *                              where its proposal stands, for "Prepare a proposal"
 *
 * ── EVERY PRODUCTION, IN ONE READ ──
 *
 * preview36's `openProposalPicker` lists every project with its type badge and
 * its proposal's status. The picker used to read each production's proposal
 * separately — one request per card, two hundred and five requests for two
 * hundred and five productions. This answers all of them at once, unpaged:
 * a picker that stopped at a page would drop a production without saying so
 * (C.4 (1)), and the rows are small.
 *
 * A production with no proposal row has not started one: `proposal: null`,
 * which the screen says as "Not started". Nothing here writes.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';

const iso = (v: Date | string | null): string | null => (v === null ? null : new Date(v).toISOString());

export function registerProposalReads(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/proposals/picker', orgRoute(async ({ tx }) => {
    // No org predicate: the policy scopes every table read here (as GET /v1/projects says).
    const rows = await tx<{
      id: string; title: string; type_label: string | null; house_name: string | null;
      status: string | null; sent_at: Date | null; decided_at: Date | null;
    }[]>`
      select p.id, p.title, ct.label as type_label, h.name as house_name,
             pr.status, pr.sent_at, pr.decided_at
      from projects p
      left join content_types ct on ct.key = p.content_type
      left join production_houses h on h.id = p.production_house_id
      left join proposals pr on pr.project_id = p.id
      order by p.created_at asc, p.id asc`;
    return {
      productions: rows.map((r) => ({
        id: r.id,
        title: r.title,
        typeLabel: r.type_label,
        houseName: r.house_name,
        proposal: r.status === null ? null : { status: r.status, sentAt: iso(r.sent_at), decidedAt: iso(r.decided_at) },
      })),
    };
  }));
}
