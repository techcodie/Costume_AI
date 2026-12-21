/**
 * NEEDS YOU — what is waiting for this person, computed on every read and
 * never stored (Update 5, Prompt 15d; D55).
 *
 *   GET /v1/needs-me   → { sources: [{ key, count, items }], failed: [key] }
 *
 * ── EACH SOURCE IS ITS OWN QUERY, AND FAILS ALONE ──
 *
 * Each runs in its own savepoint. A failing one is named in `failed`, and the
 * page shows "Could not be read" in its place; "Nothing is waiting for you."
 * is said only when every source answered and none had anything — an empty
 * list from a failed read would be the confident falsehood this repository
 * refuses everywhere.
 *
 * ── THE SOURCES ──
 *
 *   looks         looks with a picture waiting for an approval you may give
 *                 (your role on the production approves — routes/portals.ts
 *                 `projectRole`), and not your own submission or your own last
 *                 round; and notes addressed to your role that you did not write
 *   tailor        open tailor requests where the workshop wrote last, or quoted,
 *                 and your team has not answered since
 *   delivered     costumes a workshop delivered (their request is done) whose
 *                 look is not up for review yet (Appendix J, J.1 step 7)
 *   applications  new applications to your studio's leads, and invitations you
 *                 sent that are still unaccepted after 7 days
 *   unmeasured    characters in your productions with no measurements
 *   mail          mail you sent that failed to send
 *   plan          your plan's trial ending within 7 days, or a limit reached
 *   proposals     proposals sent to a production you are the house of, waiting
 *                 for your decision (Appendix J, J.2)
 *   hires         hire requests to your published profile (Appendix J, J.5)
 *   techpacks     tech packs sent to you and not yet put in review; with nobody
 *                 assigned, to the studio's owners and admins (preview36: "send a
 *                 Tech Pack request to Admin") — never your own send
 *   students      student registrations waiting for you to approve or decline
 *   breakdowns    the newest breakdown version of a production waiting for your
 *                 approval as its director (0233), or, for the costume team, one
 *                 the director asked changes to (routes/breakdown-approvals.ts)
 *
 * Each item says what it is, where (the production) and since when, with the
 * record its chip opens. A look also names its production (`project`): it opens
 * on that production's look reviews, where the approval and the notes are given
 * and which everyone on the production can open. Its costume's printed sheet is
 * the studio's, and a production house or director is refused it (the guest
 * sweep, 12 December 2026).
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { Membership, OrgTx } from '../org-context.js';
import { readPlanNames } from '../billing/catalogue.js';
import { limitsFor, GB, type PlanLimits } from '../billing/plans.js';
import { currentSubscription, readUsage } from '../billing/state.js';
import type { EntityKey } from '../entities.js';
import { recordedSql } from '../body/measurement-columns.js';
import { breakdownNeeds } from './breakdown-approvals.js';

export interface NeedItem {
  key: string;
  what: string;
  label: string;
  kind: EntityKey | null;
  id: string | null;
  parent: string | null;
  where: string | null;
  since: string | null;
  /** The production a look belongs to, so it can open on that production's look reviews; null for every other item. */
  project: string | null;
}
export interface NeedSource { key: string; count: number; items: NeedItem[] }

export const NEED_LIMIT = 6;
const APPROVERS = ['designer', 'director', 'producer', 'production_house'];

type Row = Omit<NeedItem, 'since' | 'project'> & { since: Date | string | null; total: number; project?: string | null };

const iso = (v: Date | string | null): string | null => (v === null ? null : v instanceof Date ? v.toISOString() : String(v));

function toSource(key: string, rows: Row[]): NeedSource {
  return {
    key,
    count: rows[0]?.total ?? 0,
    items: rows.slice(0, NEED_LIMIT).map(({ total: _total, since, project, ...item }) => ({ ...item, since: iso(since), project: project ?? null })),
  };
}

/** The productions this person works in: a guest's are the ones they were invited to; a member's are the studio's. */
function myProjects(m: Membership): string {
  // Prompt 16a: an archived production waits for nobody — it is read-only until restored.
  return m.role === 'guest' || m.role === 'viewer'
    ? `(select pm.project_id from project_members pm join projects ap on ap.id = pm.project_id where pm.user_id = $1::uuid and ap.archived_at is null)`
    : '(select p.id from projects p where p.archived_at is null)';
}

/** My role on a production, as routes/portals.ts `projectRole` decides it, in SQL. */
function myRoleOn(m: Membership, project: string): string {
  const fallback = m.role === 'guest' || m.role === 'viewer' ? 'null' : "'designer'";
  return `coalesce(
    (select pm.role from project_members pm where pm.project_id = ${project} and pm.user_id = $1::uuid
       order by (pm.role = any(array['${APPROVERS.join("','")}'])) desc, pm.role limit 1),
    ${fallback})`;
}

async function looks(tx: OrgTx, m: Membership): Promise<NeedSource> {
  const role = myRoleOn(m, 'co.project_id');
  const rows = await tx.unsafe<Row[]>(`
    with mine as (${myProjects(m)}),
    reviews as (
      select lr.id as review_id, lr.created_by, lr.updated_at, co.id as costume_id, co.name, co.character_id, co.project_id,
        ${role} as my_role,
        (select r from look_review_rounds r where r.review_id = lr.id order by r.created_at desc, r.id desc limit 1) as last
      from look_reviews lr join costumes co on co.id = lr.costume_id
      where lr.picture_file_id is not null and co.project_id in (select * from mine)),
    waiting as (
      select r.*, case
          when (r.last).kind = 'notes' and (r.last).to_roles @> array[r.my_role] and (r.last).by_user <> $1::uuid then 'Notes on this look are addressed to you'
          when r.my_role = any(array['${APPROVERS.join("','")}'])
            and coalesce((r.last).kind, 'waiting') <> 'approved'
            and coalesce((r.last).by_user, r.created_by) <> $1::uuid then 'A look is waiting for your approval'
        end as what,
        coalesce((r.last).created_at, r.updated_at) as since
      from reviews r)
    select w.review_id::text as key, w.what, w.name as label, 'costume' as kind, w.costume_id::text as id, w.character_id::text as parent,
      (select p.title from projects p where p.id = w.project_id) as "where", w.since, w.project_id::text as project, count(*) over ()::int as total
    from waiting w where w.what is not null
    order by w.since desc, w.review_id desc limit ${NEED_LIMIT}`, [m.userId]);
  return toSource('looks', rows);
}

async function tailor(tx: OrgTx, m: Membership): Promise<NeedSource> {
  if (m.role === 'guest' || m.role === 'viewer') return { key: 'tailor', count: 0, items: [] };
  const rows = await tx<Row[]>`
    with latest as (
      select r.id, r.subject, r.status, r.project_id, r.updated_at,
        (select msg from tailor_request_messages msg where msg.request_id = r.id order by msg.created_at desc, msg.id desc limit 1) as last
      from tailor_requests r where r.status <> 'done'
        and not exists (select 1 from projects ap where ap.id = r.project_id and ap.archived_at is not null))
    select l.id::text as key,
      case when (l.last).author_vendor_id is not null then 'The workshop wrote and is waiting for your answer'
           else 'The workshop sent a quote' end as what,
      l.subject as label, 'tailor-request' as kind, l.id::text as id, null::text as parent,
      (select p.title from projects p where p.id = l.project_id) as "where",
      coalesce((l.last).created_at, l.updated_at) as since, count(*) over ()::int as total
    from latest l
    where (l.last).author_vendor_id is not null
       or (l.status = 'quoted' and ((l.last).id is null or (l.last).author_vendor_id is not null))
    order by since desc, l.id desc limit ${NEED_LIMIT}`;
  return toSource('tailor', rows);
}

/**
 * A costume the workshop has delivered — a request naming its change key is
 * marked done — whose look nobody has put up for review yet (Appendix J, J.1
 * step 7). The `tailor` source stops at a done request, deliberately: there is
 * nothing left to answer the workshop. What is left is the costume, so that is
 * what this lists, and its chip opens the costume, whose next step is "Review
 * the look". Once the look's picture is up it waits for an approver instead
 * (the `looks` source), so the two never list one costume at once.
 */
async function delivered(tx: OrgTx, m: Membership): Promise<NeedSource> {
  if (m.role === 'guest' || m.role === 'viewer') return { key: 'delivered', count: 0, items: [] };
  const rows = await tx<Row[]>`
    with keyed as (
      select co.id, co.name, co.character_id, co.project_id, 'c:' || ch.normalized || ':' || co.scene_key as change_key
      from costumes co join characters ch on ch.id = co.character_id join projects p on p.id = co.project_id
      where co.scene_key is not null and p.archived_at is null),
    waiting as (
      select k.id, k.name, k.character_id, k.project_id, max(t.updated_at) as since
      from keyed k
      join tailor_request_items i on i.item_kind = 'costume' and i.change_key = k.change_key
      join tailor_requests t on t.id = i.request_id and t.status = 'done' and t.project_id = k.project_id
      where not exists (select 1 from look_reviews lr where lr.costume_id = k.id and lr.picture_file_id is not null)
      group by k.id, k.name, k.character_id, k.project_id)
    select w.id::text as key, 'Delivered by the workshop — review the look' as what, w.name as label, 'costume' as kind,
      w.id::text as id, w.character_id::text as parent, (select p.title from projects p where p.id = w.project_id) as "where",
      w.since, count(*) over ()::int as total
    from waiting w
    order by w.since desc, w.id desc limit ${NEED_LIMIT}`;
  return toSource('delivered', rows);
}

/* The studio's applications are the studio's: a guest (a production house, a director) was shown applicant names on
   leads it never posted, each opening a lead page closed to it (the UI sweep, 9 December 2026). A guest keeps only its
   own unaccepted invitations. */
const studioWide = (m: Membership): boolean => m.role !== 'guest' && m.role !== 'viewer';

async function applications(tx: OrgTx, m: Membership): Promise<NeedSource> {
  const rows = await tx<Row[]>`
    with waiting as (
      select a.id::text as key, a.applicant_name || ' applied' as what, a.lead_title as label,
        'lead' as kind, l.id::text as id, null::text as parent, null::text as "where", a.created_at as since
      from lead_applications a join public_leads l on l.id = a.public_lead_id
      where ${studioWide(m)}::boolean and a.poster_org_id = app.current_org() and a.status = 'new'
        -- Prompt 16b: a disabled person's application waits for nobody.
        and not app.user_disabled(a.applicant_user_id)
      union all
      select i.id::text, 'Your invitation is still unaccepted after 7 days', i.email,
        case when i.project_id is null then null else 'production' end, i.project_id::text, null::text,
        (select p.title from projects p where p.id = i.project_id), i.created_at
      from invitations i
      where i.invited_by = ${m.userId}::uuid and i.accepted_at is null and i.created_at < now() - interval '7 days'
        and not exists (select 1 from projects ap where ap.id = i.project_id and ap.archived_at is not null))
    select w.*, count(*) over ()::int as total from waiting w order by w.since desc, w.key desc limit ${NEED_LIMIT}`;
  return toSource('applications', rows);
}

async function unmeasured(tx: OrgTx, m: Membership): Promise<NeedSource> {
  if (m.role === 'guest' || m.role === 'viewer') return { key: 'unmeasured', count: 0, items: [] };
  const rows = await tx<Row[]>`
    select c.id::text as key, 'Not measured yet' as what, c.canonical_name as label, 'character' as kind, c.id::text as id,
      null::text as parent, p.title as "where", c.created_at as since, count(*) over ()::int as total
    from characters c join projects p on p.id = c.project_id
    where not exists (select 1 from character_measurements cm where cm.character_id = c.id and ${tx.unsafe(recordedSql('cm'))})
      and p.archived_at is null
    order by c.created_at desc, c.id desc limit ${NEED_LIMIT}`;
  return toSource('unmeasured', rows);
}

async function mail(tx: OrgTx, m: Membership): Promise<NeedSource> {
  const rows = await tx<Row[]>`
    select o.id::text as key, 'Mail that failed to send' as what, o.subject as label, null::text as kind, null::text as id,
      null::text as parent, o.to_email as "where", o.created_at as since, count(*) over ()::int as total
    from mail_outbox o where o.created_by = ${m.userId}::uuid and o.status = 'failed'
    order by o.created_at desc, o.id desc limit ${NEED_LIMIT}`;
  return toSource('mail', rows);
}

async function plan(tx: OrgTx, m: Membership, now: Date): Promise<NeedSource> {
  if (m.role === 'guest' || m.role === 'viewer') return { key: 'plan', count: 0, items: [] };
  const { sub } = await currentSubscription(tx, now);
  const names = await readPlanNames(tx);
  const items: NeedItem[] = [];
  if (sub.status === 'trialing' && sub.trialEndsAt !== null) {
    const days = Math.ceil((sub.trialEndsAt.getTime() - now.getTime()) / 86_400_000);
    if (days >= 0 && days <= 7) {
      // Appendix D: "Your Plus trial ends in <n> days."
      items.push({ key: 'trial', what: `Your ${names[sub.plan]} trial ends in ${days} ${days === 1 ? 'day' : 'days'}.`, label: 'Plans & pricing', kind: null, id: null, parent: null, where: null, since: sub.trialEndsAt.toISOString(), project: null });
    }
  }
  const usage = await readUsage(tx);
  const limits: PlanLimits = limitsFor(sub.plan, sub.customLimits);
  // A limit the plan does not set (null) is never reached. The month's images are its image credits.
  const reached: [string, keyof PlanLimits, number, number | null][] = [
    ['productions', 'productions', usage.productions, limits.productions],
    ['scripts', 'scripts', usage.scripts, limits.scripts],
    ['image credits', 'generations', usage.generations, limits.generations],
    ['storage', 'storageGb', usage.storageBytes / GB, limits.storageGb],
  ];
  for (const [words, key, have, limit] of reached) {
    if (limit !== null && have >= limit) {
      items.push({ key: `limit:${key}`, what: `Your plan, ${names[sub.plan]}, has reached its ${words} limit`, label: 'Plans & pricing', kind: null, id: null, parent: null, where: null, since: null, project: null });
    }
  }
  return { key: 'plan', count: items.length, items };
}

async function proposals(tx: OrgTx, m: Membership): Promise<NeedSource> {
  const rows = await tx<Row[]>`
    select pr.id::text as key, 'A proposal is waiting for your decision' as what, p.title as label, 'production' as kind,
      p.id::text as id, null::text as parent, p.title as "where", coalesce(pr.sent_at, pr.updated_at) as since, count(*) over ()::int as total
    from proposals pr join projects p on p.id = pr.project_id
    where pr.status = 'sent' and p.archived_at is null
      and exists (select 1 from project_members pm where pm.project_id = pr.project_id and pm.user_id = ${m.userId}::uuid and pm.role = 'production_house')
    order by since desc, pr.id desc limit ${NEED_LIMIT}`;
  return toSource('proposals', rows);
}

/**
 * A tech pack that was sent and not yet picked up. Putting it "in review" is
 * picking it up, so it stops waiting; a pack sent back from review waits
 * again. It waits for the person it is assigned to, or — with nobody assigned
 * — for the studio's owners and admins, the same people the send told
 * (routes/designer-create.ts `tellSent`). Never for the sender.
 */
async function techPacks(tx: OrgTx, m: Membership): Promise<NeedSource> {
  const admin = m.role === 'owner' || m.role === 'admin';
  const rows = await tx.unsafe<Row[]>(`
    with mine as (${myProjects(m)})
    select t.id::text as key,
      case when t.assigned_to is null then 'A tech pack was sent to the studio' else 'A tech pack was sent to you' end as what,
      t.title as label, 'tech-pack' as kind, t.id::text as id, null::text as parent,
      p.title as "where", coalesce(t.sent_at, t.updated_at) as since, count(*) over ()::int as total
    from tech_packs t join projects p on p.id = t.project_id
    where t.status = 'sent' and t.project_id in (select * from mine) and t.created_by <> $1::uuid
      and (t.assigned_to = $1::uuid or (t.assigned_to is null and $2::boolean))
    order by since desc, t.id desc limit ${NEED_LIMIT}`, [m.userId, admin]);
  return toSource('techpacks', rows);
}

/**
 * A hire request has no entity kind of its own, so `kind` stays null; its `id` is the request's, which the
 * page opens it by (before the deploy, 23 November 2026: it was null, and the item had nothing to open).
 */
async function hires(tx: OrgTx, m: Membership): Promise<NeedSource> {
  // The studio's published profile is the studio's: a guest is not who is wanted.
  if (!studioWide(m)) return { key: 'hires', count: 0, items: [] };
  const rows = await tx<Row[]>`
    select h.id::text as key, h.requester_name || ' wants to hire you' as what, h.profile_name as label, null::text as kind,
      h.id::text as id, null::text as parent, null::text as "where", h.created_at as since, count(*) over ()::int as total
    from hire_requests h where h.poster_org_id = app.current_org() and h.status = 'new'
      and not app.user_disabled(h.requester_user_id)
    order by h.created_at desc, h.id desc limit ${NEED_LIMIT}`;
  return toSource('hires', rows);
}

/**
 * A student's registration waiting for a decision (0191). It waits for the teacher the student named, or — with
 * nobody named — for the studio's owners: the same people its submission mailed (routes/student-registrations.ts
 * `deciders`). Never the person's own. The table's policy already narrows the rows to what this person may read.
 */
async function students(tx: OrgTx, m: Membership): Promise<NeedSource> {
  if (m.role === 'guest') return { key: 'students', count: 0, items: [] };
  const rows = await tx<Row[]>`
    select r.id::text as key, 'A student asks to join your studio' as what,
      coalesce(nullif(btrim(s.display_name), ''), s.email) as label, null::text as kind, r.id::text as id, null::text as parent,
      r.course || ' · ' || r.institute as "where", r.submitted_at as since, count(*) over ()::int as total
    from student_registrations r join users s on s.id = r.student_id
    where r.status = 'pending' and r.student_id <> ${m.userId}::uuid
      and (r.mentor_id = ${m.userId}::uuid or (r.mentor_id is null and ${m.role === 'owner'}))
    order by r.submitted_at desc, r.id desc limit ${NEED_LIMIT}`;
  return toSource('students', rows);
}

export function registerNeedsMe(app: FastifyInstance, orgRoute: OrgRouteWrapper, now: () => Date = () => new Date()): void {
  app.get('/v1/needs-me', orgRoute(async ({ tx, membership, request, reply }) => {
    const runs: [string, (sp: OrgTx) => Promise<NeedSource>][] = [
      ['looks', (sp) => looks(sp, membership)],
      ['tailor', (sp) => tailor(sp, membership)],
      ['delivered', (sp) => delivered(sp, membership)],
      ['applications', (sp) => applications(sp, membership)],
      ['unmeasured', (sp) => unmeasured(sp, membership)],
      ['mail', (sp) => mail(sp, membership)],
      ['plan', (sp) => plan(sp, membership, now())],
      ['proposals', (sp) => proposals(sp, membership)],
      ['hires', (sp) => hires(sp, membership)],
      ['techpacks', (sp) => techPacks(sp, membership)],
      ['students', (sp) => students(sp, membership)],
      ['breakdowns', (sp) => breakdownNeeds(sp, membership)],
    ];
    const sources: NeedSource[] = [];
    const failed: string[] = [];
    for (const [key, run] of runs) {
      try {
        sources.push(await tx.savepoint((sp) => run(sp as unknown as OrgTx)));
      } catch (error) {
        failed.push(key);
        request.log.warn({ source: key, error: error instanceof Error ? error.message : String(error) }, 'needs-me source failed');
      }
    }
    return reply.send({ sources, failed });
  }));
}
