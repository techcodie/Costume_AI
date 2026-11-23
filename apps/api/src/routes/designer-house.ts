/**
 * DESIGNER HOUSE'S TEAM HIERARCHY — preview36 completion (23 November 2026).
 *
 *   GET /v1/designer-house/hierarchy    every production's looks, how many wait for review,
 *                                       and how many are approved
 *
 * preview36's hierarchy cards (design 16709–16711) count, per production, the
 * looks "In review" or "Changes requested". Here that is the look reviews the
 * team has already saved, by the reviewer portal's own rule (`awaitingNotes`,
 * routes/portals.ts): a look with a picture to look at whose newest round is
 * not an approval. One rule, so a card's "To review", a director's "Awaiting
 * your notes" and the workspace's Review tab cannot disagree.
 *
 * `approved` (the designer's pages as preview36, 24 November 2026) is the
 * other figure preview36's project cards draw, "Looks approved 2/13": the
 * looks whose newest round is an approval — the portal's own `statusOf`, the
 * same function the look-review read reports each look's status with. An
 * optional field added beside the old two; nothing that read them changes.
 *
 * Every production of the organisation is listed, a production with no looks
 * as zeros — a count of nothing is still a count read from the table, and the
 * card says "0" only beside the looks it was counted from.
 *
 * Studio members only. A guest's token is refused before this runs: no
 * allowlisted prefix covers it (auth/guests.ts), and the guest walk
 * (test/guest-allowlist.test.ts) holds it to that.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { awaitingNotes, reviewsFor, statusOf } from './portals.js';

export function registerDesignerHouse(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/designer-house/hierarchy', orgRoute(async ({ tx }) => {
    const projects = await tx<{ id: string }[]>`select id from projects order by created_at, id`;
    const costumes = await tx<{ id: string; project_id: string }[]>`select id, project_id from costumes`;
    const reviews = await reviewsFor(tx, costumes.map((c) => c.id));
    const counts = new Map<string, { looks: number; toReview: number; approved: number }>();
    for (const c of costumes) {
      const n = counts.get(c.project_id) ?? { looks: 0, toReview: 0, approved: 0 };
      n.looks += 1;
      const review = reviews.get(c.id);
      if (awaitingNotes(review)) n.toReview += 1;
      if (review !== undefined && review.rounds.length > 0 && statusOf(review.rounds) === 'approved') n.approved += 1;
      counts.set(c.project_id, n);
    }
    return {
      productions: projects.map((p) => ({
        projectId: p.id, looks: counts.get(p.id)?.looks ?? 0, toReview: counts.get(p.id)?.toReview ?? 0, approved: counts.get(p.id)?.approved ?? 0,
      })),
    };
  }));
}
