/**
 * SIR'S 14 DECEMBER SUBSCRIPTIONS (Commerce → Subscriptions; 0208).
 *
 *   GET /v1/admin/cms/subscriptions   the studios on a plan or that ever paid for one, every plan, add-on and
 *                                     credits invoice, and the plans and prices, with each studio's seats
 *
 * The seat limits are the plans' own (billing/plans.ts), so they are added here rather than restated in SQL:
 * a studio's seats are its plan's plus the designer seats it has bought and that are running now, and a studio
 * whose plan has ended has Starter's, as billing/state.ts gives it on its next request.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { PLANS, STARTER_LIMITS, isPaidPlan } from '../billing/plans.js';
import { SEAT_ROLES, seatsUsed } from '../billing/state.js';
import { cmsJson, isReply } from './cms.js';

interface TeamMember { id: string; name: string; email: string; role: string; since: string }
interface Member {
  id: string; plan: string; status: string; team: TeamMember[]; boughtSeats: number; boughtViewers: number;
  [k: string]: unknown;
}
interface Plan { key: string; [k: string]: unknown }
interface Read { members: Member[]; plans: Plan[]; [k: string]: unknown }

/** The team seats a plan gives, before any bought; null when it limits none (Gold, Enterprise). */
export function planSeats(plan: string, status: string): number | null {
  if (status === 'Expired' || plan === 'starter') return STARTER_LIMITS.seats;
  if (plan === 'student') return PLANS.plus.limits.seats;
  if (isPaidPlan(plan)) return PLANS[plan].limits.seats;
  return null;
}

export function registerCmsSubscriptions(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/admin/cms/subscriptions', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<Read>(tx, request, reply, (sp) => sp`select app.cms_subscriptions() as v`);
    if (isReply(v)) return v;
    return {
      ...v,
      members: v.members.map((m) => {
        const base = planSeats(m.plan, m.status);
        const team = m.team.filter((t) => SEAT_ROLES.includes(t.role)).length;
        const viewers = m.team.filter((t) => t.role === 'viewer').length;
        return { ...m, seats: base === null ? null : base + m.boughtSeats, used: seatsUsed(team, viewers, m.boughtViewers) };
      }),
      plans: v.plans.map((p) => ({ ...p, seats: isPaidPlan(p.key) ? PLANS[p.key].limits.seats : null })),
      starterSeats: STARTER_LIMITS.seats,
    };
  }));
}
