/**
 * "WHAT DID SOMEONE DO?" IN THE CHAT (0245; sir's 22 December call; assistant/people.ts reads the question).
 *
 *   POST /v1/activity-log/ask  { question, personId? }  → PeopleReply
 *
 * Under /v1/activity-log, beside the organisation's feed, and reached exactly as the feed is: a signed-in member of
 * the organisation, through orgRoute, with the activity log's own row security; a guest is refused it as the feed
 * is (auth/guests.ts lists neither). A website's visitor has no session and never reaches it.
 *
 * `{ kind: 'none' }` is "not one of these questions": the chat then asks the library as before. `which`: the name is
 * two members'; the chat shows both and sends the one chosen as `personId`. `person`: the counts by verb and kind
 * and the latest ten, newest first, each with its record's link, all read by code.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { existing, type Row } from '../activity.js';
import { UUID } from '../entities.js';
import { periodOf, readPeopleQuestion, type Member, type Period, type PeopleCount } from '../assistant/people.js';

const LATEST = 10;

const periodOut = (p: Period) => ({ from: p.from.toISOString(), to: p.to.toISOString(), words: p.words, assumed: p.assumed });

export function registerAssistantPeople(app: FastifyInstance, orgRoute: OrgRouteWrapper, options: { now?: () => Date } = {}): void {
  app.post('/v1/activity-log/ask', orgRoute(async ({ tx, request, reply }) => {
    const b = (typeof request.body === 'object' && request.body !== null ? request.body : {}) as Record<string, unknown>;
    const question = typeof b['question'] === 'string' ? b['question'].trim() : '';
    if (question === '' || question.length > 1000) return reply.code(400).send({ error: 'Ask a question of 1 to 1,000 characters.' });
    const personId = b['personId'] === undefined || b['personId'] === null ? null : typeof b['personId'] === 'string' && UUID.test(b['personId']) ? b['personId'].toLowerCase() : 'bad';
    if (personId === 'bad') return reply.code(404).send({ error: 'That person is not in this studio.' });
    const now = options.now?.() ?? new Date();
    const members = await tx<Member[]>`
      select u.id::text as id, coalesce(nullif(btrim(u.display_name), ''), u.email) as name
      from memberships m join users u on u.id = m.user_id order by name, u.id`;
    let person: Member;
    let period: Period;
    if (personId !== null) {
      const chosen = members.find((m) => m.id === personId);
      if (chosen === undefined) return reply.code(404).send({ error: 'That person is not in this studio.' });
      person = chosen;
      period = periodOf(question, now);
    } else {
      const asked = readPeopleQuestion(question, members, now);
      if (asked.kind === 'none') return { kind: 'none' };
      if (asked.kind === 'which') return { kind: 'which', people: asked.people, period: periodOut(asked.period) };
      person = asked.person;
      period = asked.period;
    }
    const counts = await tx<PeopleCount[]>`
      select verb, entity_kind as kind, count(*)::int as n from activity_events
      where actor_user_id = ${person.id}::uuid and created_at >= ${period.from} and created_at < ${period.to}
      group by verb, entity_kind order by n desc, verb, entity_kind`;
    const rows = await tx<Row[]>`
      select a.id, a.project_id, a.actor_user_id, coalesce(u.display_name, u.email) as actor_name, a.verb, a.entity_kind,
        a.entity_identity, a.summary, a.created_at
      from activity_events a left join users u on u.id = a.actor_user_id
      where a.actor_user_id = ${person.id}::uuid and a.created_at >= ${period.from} and a.created_at < ${period.to}
      order by a.created_at desc, a.id desc limit ${LATEST}`;
    const alive = await existing(tx, rows);
    return {
      kind: 'person',
      person,
      period: periodOut(period),
      total: counts.reduce((s, c) => s + c.n, 0),
      counts,
      latest: rows.map((r) => {
        const now2 = alive.get(`${r.entity_kind}:${r.entity_identity}`);
        return {
          id: r.id, verb: r.verb, kind: r.entity_kind, identity: r.entity_identity, summary: r.summary, at: r.created_at.toISOString(),
          removed: r.entity_kind !== 'scene' && now2 === undefined, label: now2?.label ?? null, parent: now2?.parent ?? null,
        };
      }),
    };
  }));
}
