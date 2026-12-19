/**
 * THE BREAKDOWN, SENT TO THE DIRECTOR FOR APPROVAL (0233).
 *
 * Sir, 18 December 2026: the analysis of a script must come out as a document,
 * be saved where it can be found again, and go to the director for approval.
 *
 * The studio's side (not reachable with a guest's token):
 *   GET  /v1/breakdown-approvals?projectId=      the production's versions, its directors, whether you may send
 *   GET  /v1/breakdown-approvals/preview?projectId=&script=   what a send would change since the last version, saving nothing
 *   POST /v1/breakdown-approvals?projectId=      {scriptId, to: [userId], message, link?: {name, email}} → 201 {id, version, link}
 *   POST /v1/breakdown-approvals/:id/links?projectId=   {name, email} → 201 {path, expiresAt}: a director's link
 *   POST /v1/breakdown-approvals/:id/links/:linkId/withdraw?projectId=   the link opens nothing from now on
 *   POST /v1/breakdown-approvals/:id/remind?projectId=   the bell and a mail again, at most once a day a person
 *
 * A director without an account (no session; the link is the whole credential, `<org id>.<secret>`):
 *   GET  /v1/breakdown-links/:token              the ONE version the link names, as the director's page reads it
 *   POST /v1/breakdown-links/:token/decisions    {kind: approved|changes, comment}, as the director named on the link
 *   POST /v1/breakdown-links/:token/opened       the page, running in a browser, says the link was opened
 *
 * The director's side (guest-reachable by the /v1/portal/ prefix; inside, only
 * a version the person may read):
 *   GET  /v1/portal/breakdown-approvals          the versions waiting on, or decided by, you
 *   GET  /v1/portal/breakdown-approvals/:id      one version: the frozen document, its provenance, what changed since the last
 *   POST /v1/portal/breakdown-approvals/:id/decisions   {kind: approved|changes, comment}
 *
 * ── WHO READS ONE VERSION ──
 *
 * A member of the studio (owner, admin, designer, viewer), or a guest who is the
 * production's director or producer, or a person it was sent to. Everybody else
 * — a cast member on the same production, another studio — reads "not found",
 * exactly as for an id that does not exist, so an id is not a way of learning
 * that a version exists.
 *
 * ── WHO DECIDES ──
 *
 * The production's director (`APPROVERS`), as their own role, chosen by nobody;
 * never the person who sent the version, and never on a version a newer one has
 * replaced. A version's state is its newest decision's, never stored.
 *
 * ── A DIRECTOR WITHOUT AN ACCOUNT ──
 *
 * The costume team may send the newest version as a link, to a named director at
 * an address. The link names ONE version: its holder reads that version and
 * nothing else — no other version, production or person's page — and decides on
 * it as the director named on the link, until it expires. Only the secret's
 * SHA-256 is stored (the workshop link's pattern, tailor/desk-context.ts), and an
 * unknown, malformed or foreign token gets exactly the reply a missing one does.
 *
 * ── THE DOCUMENT IS FROZEN WHEN IT IS SENT ──
 *
 * Built by the same `breakdownExport` the Master Costume Breakdown prints, then
 * frozen by `freezeBreakdown`: scenes by derived key, no row ids. A re-parse,
 * an edited brief or a deleted script changes nothing in a sent version.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type postgres from 'postgres';

import { ARCHIVED_SENTENCE, isArchivedRefusal, type OrgRouteWrapper } from '../app.js';
import type { EventBus } from '../events.js';
import { mailNotice, notifyUsers, type Notice } from '../notify.js';
import { recordActivity } from '../activity.js';
import { holdSentence, studioHold } from '../billing/state.js';
import { ORG_SETTING, type Membership, type OrgTx } from '../org-context.js';
import { linkToken, newLinkSecret, parseLinkToken, sha256Hex } from '../tailor/desk-context.js';
import { breakdownExport } from '../breakdown/export-view.js';
import { linkHolderSummary, linkPersonName } from '../breakdown/approval-link-view.js';
import {
  DOCUMENT_SCHEMA, LINK_DAYS, NothingToSend, changesBetween, checkDecision, checkLink, checkSend, decisionState, documentProvenance, freezeBreakdown,
  numbersAnyScene, sendRefusal, type ApprovalState, type BreakdownChanges, type DocumentProvenance, type FrozenBreakdown,
} from '../breakdown/approval-document.js';
import type { NeedSource } from './needs-me.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Who may decide on a version, by their role on the production. The database also admits a producer; sir decides (questions). */
export const APPROVERS: readonly string[] = ['director'];
/** Who may send one: the studio's own members who change things. */
const SENDERS = new Set(['owner', 'admin', 'designer']);
/** The largest document one version holds (the CHECK in 0233 says the same). */
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
export const NOT_HERE = 'No breakdown version here, or not one you can open.';
export const DECIDE_REFUSED = "Approving the breakdown is for the production's director.";
export const NOTIFY_KIND = 'breakdown-approval';

export interface ApprovalPerson { userId: string; name: string }
/**
 * Who decided. `userId` is null for a decision made through a director's link (`viaLink`), and for a person whose
 * account is no longer in the studio: the decision is kept and printed either way, never dropped from the list.
 */
export interface ApprovalDecision {
  id: string; kind: 'approved' | 'changes'; by: { userId: string | null; name: string }; viaLink: boolean; asRole: string; comment: string | null; at: string;
}
/** A director's link to a version: for whom, until when, whether it has been opened or withdrawn. Never its secret. */
export interface ApprovalLink { id: string; name: string; expiresAt: string; firstOpenedAt: string | null; revokedAt: string | null }
export interface ApprovalSummary {
  id: string;
  projectId: string;
  projectTitle: string;
  version: number;
  /** Null once the script was deleted; the version stays. */
  scriptId: string | null;
  scriptDeleted: boolean;
  scriptFilename: string | null;
  sceneCount: number;
  sentAt: string;
  sentBy: ApprovalPerson;
  message: string | null;
  to: (ApprovalPerson & { firstOpenedAt: string | null })[];
  /** The director's links made for this version, oldest first. */
  links: ApprovalLink[];
  decisions: ApprovalDecision[];
  state: ApprovalState;
  /** The newest version of this production, when it is not this one. */
  newer: { id: string; version: number } | null;
}

const name = (display: string | null, email: string): string => (display !== null && display.trim() !== '' ? display.trim() : email);
/**
 * A person this studio can no longer read (the users policy shows only its members): named as that, never dropped.
 * A version whose sender has left, or a recipient who has, is still a version sent to someone.
 */
export const GONE = 'a person no longer in this studio';
const nameOrGone = (display: string | null, email: string | null): string => (email === null ? GONE : name(display, email));

interface VersionRow {
  id: string; project_id: string; project_title: string; version: number; script_id: string | null; script_exists: boolean;
  script_filename: string | null; scene_count: number; sent_at: Date; sent_by: string; sent_by_display: string | null;
  sent_by_email: string | null; message: string | null;
}

/**
 * Summaries of the versions asked for, in the order given, each with its recipients, decisions, state and newer version.
 * For a director's link (`audience: 'link'`) a person with no display name is named by their part in the version, never
 * by address: the link can be forwarded. The studio's own pages keep the address, which is how its members know them.
 */
async function summaries(tx: OrgTx, rows: readonly VersionRow[], audience: 'studio' | 'link' = 'studio'): Promise<ApprovalSummary[]> {
  if (rows.length === 0) return [];
  const named = (display: string | null, email: string | null, part: string): string =>
    (audience === 'link' && email !== null ? linkPersonName(display, part) : nameOrGone(display, email));
  const ids = rows.map((r) => r.id);
  const projects = [...new Set(rows.map((r) => r.project_id))];
  const to = await tx<{ approval_id: string; user_id: string; display_name: string | null; email: string | null; first_opened_at: Date | null }[]>`
    select r.approval_id, r.user_id, u.display_name, u.email, r.first_opened_at
    from breakdown_approval_recipients r left join users u on u.id = r.user_id
    where r.approval_id = any(${ids}::uuid[]) order by coalesce(nullif(btrim(u.display_name), ''), u.email), r.user_id`;
  // LEFT joins: a decision made through a link has no person, and a person who has left the studio is not readable
  // here (the users policy); either way the decision stays on the list, named as well as it can be.
  const decisions = await tx<{
    id: string; approval_id: string; kind: 'approved' | 'changes'; by_user: string | null; by_link: string | null;
    display_name: string | null; email: string | null; link_name: string | null; as_role: string; comment: string | null; created_at: Date;
  }[]>`
    select d.id, d.approval_id, d.kind, d.by_user, d.by_link, u.display_name, u.email, l.name as link_name, d.as_role, d.comment, d.created_at
    from breakdown_approval_decisions d
      left join users u on u.id = d.by_user
      left join breakdown_approval_links l on l.id = d.by_link
    where d.approval_id = any(${ids}::uuid[]) order by d.created_at, d.id`;
  const links = await tx<{ id: string; approval_id: string; name: string; expires_at: Date; first_opened_at: Date | null; revoked_at: Date | null }[]>`
    select id, approval_id, name, expires_at, first_opened_at, revoked_at from breakdown_approval_links
    where approval_id = any(${ids}::uuid[]) order by created_at, id`;
  const newest = await tx<{ project_id: string; id: string; version: number }[]>`
    select distinct on (project_id) project_id, id, version from breakdown_approvals
    where project_id = any(${projects}::uuid[]) order by project_id, version desc`;
  return rows.map((r) => {
    const mine = decisions.filter((d) => d.approval_id === r.id).map((d): ApprovalDecision => ({
      id: d.id, kind: d.kind,
      by: d.by_link !== null
        ? { userId: null, name: d.link_name ?? 'the holder of a director’s link' }
        : { userId: d.by_user, name: named(d.display_name, d.email, `the ${d.as_role}`) },
      viaLink: d.by_link !== null,
      asRole: d.as_role, comment: d.comment, at: new Date(d.created_at).toISOString(),
    }));
    const top = newest.find((n) => n.project_id === r.project_id);
    return {
      id: r.id, projectId: r.project_id, projectTitle: r.project_title, version: r.version,
      scriptId: r.script_id, scriptDeleted: !r.script_exists, scriptFilename: r.script_filename, sceneCount: r.scene_count,
      sentAt: new Date(r.sent_at).toISOString(), sentBy: { userId: r.sent_by, name: named(r.sent_by_display, r.sent_by_email, 'the costume team') },
      message: r.message,
      to: to.filter((t) => t.approval_id === r.id).map((t) => ({
        userId: t.user_id, name: named(t.display_name, t.email, 'a person it was sent to'), firstOpenedAt: t.first_opened_at === null ? null : new Date(t.first_opened_at).toISOString(),
      })),
      links: links.filter((l) => l.approval_id === r.id).map((l) => ({
        id: l.id, name: l.name, expiresAt: new Date(l.expires_at).toISOString(),
        firstOpenedAt: l.first_opened_at === null ? null : new Date(l.first_opened_at).toISOString(),
        revokedAt: l.revoked_at === null ? null : new Date(l.revoked_at).toISOString(),
      })),
      decisions: mine,
      state: decisionState(mine),
      newer: top !== undefined && top.id !== r.id ? { id: top.id, version: top.version } : null,
    };
  });
}

/** The versions matching a condition, newest first. `where` is a fragment over `a` (breakdown_approvals). */
async function versionRows(tx: OrgTx, where: postgres.Fragment): Promise<VersionRow[]> {
  return tx<VersionRow[]>`
    select a.id, a.project_id, p.title as project_title, a.version, a.script_id, (s.id is not null) as script_exists,
      a.document ->> 'scriptFilename' as script_filename, jsonb_array_length(a.document -> 'scenes')::int as scene_count,
      a.sent_at, a.sent_by, u.display_name as sent_by_display, u.email as sent_by_email, a.message
    from breakdown_approvals a
      join projects p on p.id = a.project_id
      -- LEFT: a sender who has since left the studio is not readable here, and the version must not vanish with them.
      left join users u on u.id = a.sent_by
      left join scripts s on s.id = a.script_id
    where ${where}
    order by p.title, a.project_id, a.version desc`;
}

/** Every role this person holds on a production. */
async function rolesOn(tx: OrgTx, userId: string, projectId: string): Promise<Set<string>> {
  const rows = await tx<{ role: string }[]>`select role from project_members where project_id = ${projectId}::uuid and user_id = ${userId}::uuid`;
  return new Set(rows.map((r) => r.role));
}

interface Readable { row: VersionRow; document: unknown; roles: Set<string>; recipient: boolean }

/** One version, if this person may read it; null reads exactly like an id that does not exist. */
async function readable(tx: OrgTx, m: Membership, id: string): Promise<Readable | null> {
  if (!UUID.test(id)) return null;
  const [row] = await versionRows(tx, tx`a.id = ${id}::uuid`);
  if (row === undefined) return null;
  const roles = await rolesOn(tx, m.userId, row.project_id);
  const [sent] = await tx`select 1 from breakdown_approval_recipients where approval_id = ${id}::uuid and user_id = ${m.userId}::uuid`;
  const recipient = sent !== undefined;
  const member = m.role !== 'guest';
  if (!member && !recipient && !roles.has('director') && !roles.has('producer')) return null;
  const [doc] = await tx<{ document: unknown }[]>`select document from breakdown_approvals where id = ${id}::uuid`;
  return { row, document: doc?.document ?? null, roles, recipient };
}

/** One version as its page reads it: the summary, the frozen document, its provenance, and what changed since the version before. */
interface VersionView {
  summary: ApprovalSummary;
  document: unknown;
  provenance: DocumentProvenance | null;
  changesSincePrevious: BreakdownChanges | null;
  previous: { id: string; version: number } | null;
  archived: boolean;
}

async function versionView(tx: OrgTx, row: VersionRow, document: unknown, audience: 'studio' | 'link' = 'studio'): Promise<VersionView> {
  const [summary] = await summaries(tx, [row], audience);
  if (summary === undefined) throw new Error('impossible: a version read has no summary');
  const doc = frozen(document);
  const [previous] = await tx<{ id: string; version: number; document: unknown }[]>`
    select id, version, document from breakdown_approvals
    where project_id = ${row.project_id}::uuid and version < ${row.version} order by version desc limit 1`;
  const before = previous === undefined ? null : frozen(previous.document);
  const [project] = await tx<{ archived: boolean }[]>`select archived_at is not null as archived from projects where id = ${row.project_id}::uuid`;
  return {
    summary,
    document,
    provenance: doc === null ? null : documentProvenance(doc),
    changesSincePrevious: doc !== null && before !== null ? changesBetween(before, doc) : null,
    previous: previous === undefined ? null : { id: previous.id, version: previous.version },
    archived: project?.archived === true,
  };
}

/** The newest decision of a version, or null: by time, then id, as `decisionState` orders them. */
const newestOf = (decisions: readonly ApprovalDecision[]): ApprovalDecision | null =>
  decisions.reduce<ApprovalDecision | null>((a, d) => (a === null || d.at > a.at || (d.at === a.at && d.id > a.id) ? d : a), null);

/** The frozen document, when it is one this code reads; null for a format it does not know. */
function frozen(value: unknown): FrozenBreakdown | null {
  if (typeof value !== 'object' || value === null) return null;
  const doc = value as { schema?: unknown; scenes?: unknown };
  if (doc.schema !== DOCUMENT_SCHEMA || !Array.isArray(doc.scenes)) return null;
  return value as FrozenBreakdown;
}

function projectIdOf(request: FastifyRequest): string | null {
  const q = request.query as { projectId?: unknown };
  return typeof q.projectId === 'string' && UUID.test(q.projectId) ? q.projectId.toLowerCase() : null;
}

const isUniqueViolation = (e: unknown): boolean => (e as { code?: string } | null)?.code === '23505';

/**
 * NEEDS YOU · "breakdowns". The newest version of each production, when it waits
 * on this person: a director it is waiting for (no decision yet, and not their
 * own send), or the costume team when the director asked for changes (the
 * sender, and the production's designers and assistants). Archived productions
 * wait for nobody.
 */
export async function breakdownNeeds(tx: OrgTx, m: Membership): Promise<NeedSource> {
  const rows = await tx<{ id: string; version: number; title: string; what: string; since: Date; total: number }[]>`
    with newest as (
      select distinct on (a.project_id) a.id, a.project_id, a.version, a.sent_by, a.sent_at
      from breakdown_approvals a join projects p on p.id = a.project_id
      where p.archived_at is null
      order by a.project_id, a.version desc),
    judged as (
      select n.*, (select d.kind from breakdown_approval_decisions d where d.approval_id = n.id order by d.created_at desc, d.id desc limit 1) as last_kind,
        (select d.created_at from breakdown_approval_decisions d where d.approval_id = n.id order by d.created_at desc, d.id desc limit 1) as last_at
      from newest n),
    waiting as (
      select j.id, j.version, j.project_id,
        case
          when j.last_kind is null and j.sent_by <> ${m.userId}::uuid
            and (exists (select 1 from breakdown_approval_recipients r where r.approval_id = j.id and r.user_id = ${m.userId}::uuid)
              or exists (select 1 from project_members pm where pm.project_id = j.project_id and pm.user_id = ${m.userId}::uuid and pm.role = any(${APPROVERS as string[]}::text[])))
            then 'A breakdown is waiting for your approval'
          when j.last_kind = 'changes' and ${m.role !== 'guest'}
            and (j.sent_by = ${m.userId}::uuid
              or exists (select 1 from project_members pm where pm.project_id = j.project_id and pm.user_id = ${m.userId}::uuid and pm.role in ('designer', 'assistant')))
            then 'The director asked for changes to the breakdown'
        end as what,
        coalesce(j.last_at, j.sent_at) as since
      from judged j)
    select w.id, w.version, p.title, w.what, w.since, count(*) over ()::int as total
    from waiting w join projects p on p.id = w.project_id
    where w.what is not null
    order by w.since desc, w.id desc limit 6`;
  return {
    key: 'breakdowns',
    count: rows[0]?.total ?? 0,
    items: rows.map((r) => ({
      key: r.id, what: r.what, label: `Costume breakdown, version ${r.version}`, kind: null, id: r.id, parent: null,
      where: r.title, since: new Date(r.since).toISOString(), project: null,
    })),
  };
}

type Refused = { ok: false; status: number; error: string };
interface ScriptRow { id: string; filename: string | null; parser_version: string | null; status: string; warnings: unknown }

/** The script to freeze: in this production, read to the end, and not a parse that says it is no breakdown. */
async function readyScript(tx: OrgTx, projectId: string, scriptId: string): Promise<{ ok: true; script: ScriptRow } | Refused> {
  const [script] = await tx<ScriptRow[]>`
    select id, filename, parser_version, status, warnings from scripts where id = ${scriptId}::uuid and project_id = ${projectId}::uuid`;
  if (script === undefined) return { ok: false, status: 404, error: 'script not found' };
  if (script.status !== 'ready') return { ok: false, status: 409, error: 'This script is still being read. Send its breakdown once it is ready.' };
  const refused = sendRefusal(script.warnings);
  if (refused !== null) return { ok: false, status: 409, error: refused };
  return { ok: true, script };
}

/**
 * The breakdown on screen for this script, frozen exactly as a send freezes it:
 * the same export as the Master Costume Breakdown, on the studio's letterhead.
 */
async function freezeOnScreen(tx: OrgTx, m: Membership, projectId: string, script: ScriptRow): Promise<{ ok: true; document: FrozenBreakdown; projectTitle: string } | Refused> {
  const [project] = await tx<{ title: string }[]>`select title from projects where id = ${projectId}::uuid`;
  const projectTitle = project?.title ?? 'Untitled production';
  const [org] = await tx<{ studio: string; source: string }[]>`
    select coalesce(nullif(btrim(printed_name), ''), name) as studio, source from orgs where id = ${m.orgId}::uuid`;
  try {
    const document = freezeBreakdown(
      await breakdownExport(tx, { scriptId: script.id, filename: script.filename, parserVersion: script.parser_version, projectTitle }),
      { studioName: org?.studio ?? 'Production House', sample: org?.source === 'demo' },
    );
    return { ok: true, document, projectTitle };
  } catch (error) {
    if (error instanceof NothingToSend) return { ok: false, status: 409, error: error.message };
    throw error;
  }
}

/** A director's link as the database holds it, found by its secret. */
interface LinkRow { id: string; approval_id: string; project_id: string; name: string; created_by: string; expires_at: Date; expired: boolean; revoked: boolean }

export const LINK_EXPIRED = 'This link has expired. Ask the costume team to send a new one.';
export const LINK_WITHDRAWN = 'The costume team has withdrawn this link. Ask them for a new one.';
/** A studio that is closing, or that the platform team made read-only, records no decision: not through a link either. */
export const LINK_HELD = 'The studio that sent this link is read-only for now, so no decision can be recorded through it. Tell the costume team.';
/** The most decisions one link records; a director decides once or twice a version. */
export const LINK_DECISIONS_MAX = 10;
/** Where a director's link opens, in the web app. The token is the whole credential, so it is the whole path. */
export const linkPath = (token: string): string => `/breakdown/approvals/link/${token}`;

/**
 * A transaction as a director's link: the studio the token names is set first (no query can run before one is), and
 * the link is found by its secret's SHA-256 inside that studio's policy. Null for anything that is not a link of that
 * studio — malformed, unknown, another studio's — and every caller answers all of those alike.
 */
async function withLink<T>(sql: postgres.Sql, token: unknown, body: (tx: OrgTx, link: LinkRow, orgId: string) => Promise<T>): Promise<T | null> {
  const parsed = parseLinkToken(token);
  if (parsed === null) return null;
  return await sql.begin(async (tx) => {
    await tx`select set_config(${ORG_SETTING}, ${parsed.orgId}, true)`;
    const [link] = await tx<LinkRow[]>`
      select id, approval_id, project_id, name, created_by, expires_at, expires_at <= now() as expired, revoked_at is not null as revoked
      from breakdown_approval_links where token_sha256 = ${sha256Hex(parsed.secret)}`;
    if (link === undefined) return null;
    return body(tx as unknown as OrgTx, link, parsed.orgId);
  }) as T | null;
}

/**
 * Make a director's link to a version and mail it. The secret is answered here, once, inside `path`; only its SHA-256
 * is written. An archived production refuses the insert (0133's trigger), answered as every archived write is.
 */
async function makeLink(
  tx: OrgTx, m: Membership, publicUrl: string,
  version: { id: string; projectId: string; version: number; projectTitle: string; message: string | null },
  to: { name: string; email: string },
): Promise<{ id: string; path: string; expiresAt: string; mailId: string }> {
  const { secret, sha256 } = newLinkSecret();
  const token = linkToken(m.orgId, secret);
  const [made] = await tx<{ id: string; expires_at: Date }[]>`
    insert into breakdown_approval_links (org_id, project_id, approval_id, token_sha256, name, email, created_by, expires_at)
    values (${m.orgId}::uuid, ${version.projectId}::uuid, ${version.id}::uuid, ${sha256}, ${to.name}, ${to.email},
      ${m.userId}::uuid, now() + make_interval(days => ${LINK_DAYS}::int))
    returning id, expires_at`;
  if (made === undefined) throw new Error('impossible: an insert returned no row');
  const mailId = await mailNotice(tx, m, publicUrl, to.email, {
    kind: NOTIFY_KIND,
    title: `Costume breakdown for ${version.projectTitle}, version ${version.version} — for your approval`,
    body: `${version.message === null ? '' : `${version.message}\n\n`}The link opens this version only, and works for ${LINK_DAYS} days. No account is needed.`,
    link: linkPath(token),
  });
  return { id: made.id, path: linkPath(token), expiresAt: new Date(made.expires_at).toISOString(), mailId };
}

/**
 * The team hears of a decision made through a link as it hears of one made signed in: the bell, the mail and the live
 * event. Not `notifyUsers`, which leaves out the person acting — a link's holder is nobody here, so everybody on the
 * list hears it — and the mail goes out in the name of the member who made the link (an outbox row names a person).
 */
async function notifyFromLink(
  tx: OrgTx, orgId: string, madeBy: string, events: EventBus | null, publicUrl: string, userIds: readonly string[], notice: Notice,
): Promise<void> {
  const sender: Membership = { orgId, userId: madeBy, role: 'designer' };
  for (const id of new Set(userIds)) {
    await tx`insert into notifications (org_id, user_id, kind, title, body, link)
             values (${orgId}::uuid, ${id}::uuid, ${notice.kind}, ${notice.title.slice(0, 200)}, ${notice.body?.slice(0, 2000) || null}, ${notice.link ?? null})`;
    const [pref] = await tx<{ email: boolean }[]>`select email from notification_prefs where user_id = ${id}::uuid and kind = ${notice.kind}`;
    if (pref?.email !== false) {
      const [u] = await tx<{ email: string }[]>`select email from users where id = ${id}::uuid`;
      if (u !== undefined) await mailNotice(tx, sender, publicUrl, u.email, notice);
    }
    await events?.publish({ user: id }, 'notification', { kind: notice.kind, title: notice.title });
  }
}

export function registerBreakdownApprovals(
  app: FastifyInstance, orgRoute: OrgRouteWrapper, events: EventBus | null, publicUrl: string, sql: postgres.Sql,
): void {
  /* ── the studio's side ── */
  app.get('/v1/breakdown-approvals', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    const [p] = await tx`select id from projects where id = ${projectId}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'production not found' });
    const directors = await tx<{ user_id: string; display_name: string | null; email: string }[]>`
      select distinct pm.user_id, u.display_name, u.email from project_members pm join users u on u.id = pm.user_id
      where pm.project_id = ${projectId}::uuid and pm.role = any(${APPROVERS as string[]}::text[])
      order by u.email, pm.user_id`;
    const versions = await summaries(tx, await versionRows(tx, tx`a.project_id = ${projectId}::uuid`));
    return {
      canSend: SENDERS.has(membership.role),
      directors: directors.map((d) => ({ userId: d.user_id, name: name(d.display_name, d.email), email: d.email })),
      versions,
    };
  }));

  /*
   * WHAT A SEND WOULD CHANGE, BEFORE IT IS SENT. The breakdown on screen, frozen
   * as a send would freeze it, compared by scene key with the newest version of
   * the production. Nothing is saved, and no version number is promised: the
   * number is counted when a send is saved, because two people may send at once.
   */
  app.get('/v1/breakdown-approvals/preview', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    if (!SENDERS.has(membership.role)) return reply.code(403).send({ error: 'Sending the breakdown for approval is for the costume team.' });
    const q = request.query as { script?: unknown };
    if (typeof q.script !== 'string' || !UUID.test(q.script)) return reply.code(400).send({ error: 'Choose the script whose breakdown to send.' });
    const ready = await readyScript(tx, projectId, q.script.toLowerCase());
    if (!ready.ok) return reply.code(ready.status).send({ error: ready.error });
    const frozenNow = await freezeOnScreen(tx, membership, projectId, ready.script);
    if (!frozenNow.ok) return reply.code(frozenNow.status).send({ error: frozenNow.error });
    const [latest] = await tx<{ id: string; version: number; document: unknown }[]>`
      select id, version, document from breakdown_approvals where project_id = ${projectId}::uuid order by version desc limit 1`;
    const before = latest === undefined ? null : frozen(latest.document);
    return {
      sceneCount: frozenNow.document.scenes.length,
      // Read from every scene a send would freeze: the preview lists only changed scenes, and those can all be unprinted.
      numbered: numbersAnyScene(frozenNow.document),
      previous: latest === undefined ? null : { id: latest.id, version: latest.version },
      changes: before === null ? null : changesBetween(before, frozenNow.document),
    };
  }));

  app.post('/v1/breakdown-approvals', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    if (!SENDERS.has(membership.role)) return reply.code(403).send({ error: 'Sending the breakdown for approval is for the costume team.' });
    const checked = checkSend(request.body);
    if (!checked.ok) return reply.code(400).send({ error: checked.error });
    const { scriptId, to, message, link } = checked.value;
    const ready = await readyScript(tx, projectId, scriptId);
    if (!ready.ok) return reply.code(ready.status).send({ error: ready.error });
    // Every person it goes to must be a director on THIS production: an approval is attributable or it is nothing.
    type Person = { user_id: string; display_name: string | null; email: string; director: boolean };
    const people: readonly Person[] = to.length === 0 ? [] : await tx<Person[]>`
      select u.id as user_id, u.display_name, u.email,
        exists (select 1 from project_members pm where pm.project_id = ${projectId}::uuid and pm.user_id = u.id and pm.role = any(${APPROVERS as string[]}::text[])) as director
      from users u where u.id = any(${to}::uuid[])`;
    for (const id of to) {
      const person = people.find((x) => x.user_id === id);
      if (person === undefined) return reply.code(409).send({ error: 'One of the people chosen is not on this production.' });
      if (!person.director) return reply.code(409).send({ error: `${name(person.display_name, person.email)} is not a director on this production.` });
    }
    const frozenNow = await freezeOnScreen(tx, membership, projectId, ready.script);
    if (!frozenNow.ok) return reply.code(frozenNow.status).send({ error: frozenNow.error });
    const { document, projectTitle } = frozenNow;
    const json = JSON.stringify(document);
    const bytes = Buffer.byteLength(json, 'utf8');
    if (bytes > DOCUMENT_MAX_BYTES) {
      return reply.code(409).send({ error: `This breakdown is too large to send as one document (${(bytes / 1048576).toFixed(1)} MB; the most is 10 MB).` });
    }

    // The version number is counted under a lock on the production row, so two sends cannot take one number.
    // NO KEY UPDATE: a scene or a costume being written for this production meanwhile is not held up.
    await tx`select id from projects where id = ${projectId}::uuid for no key update`;
    const [next] = await tx<{ n: number }[]>`select coalesce(max(version), 0)::int + 1 as n from breakdown_approvals where project_id = ${projectId}::uuid`;
    const version = next?.n ?? 1;
    let inserted: { id: string } | undefined;
    try {
      [inserted] = await tx.savepoint((sp) => (sp as unknown as OrgTx)<{ id: string }[]>`
        insert into breakdown_approvals (org_id, project_id, script_id, version, document, message, sent_by)
        values (${membership.orgId}::uuid, ${projectId}::uuid, ${scriptId}::uuid, ${version}, ${json}::text::jsonb, ${message}, ${membership.userId}::uuid)
        returning id`);
    } catch (error) {
      if (isUniqueViolation(error)) return reply.code(409).send({ error: 'Another version was sent at the same moment. Reload to see it.' });
      throw error;
    }
    if (inserted === undefined) throw new Error('impossible: an insert returned no row');
    for (const userId of to) {
      await tx`insert into breakdown_approval_recipients (org_id, approval_id, user_id) values (${membership.orgId}::uuid, ${inserted.id}::uuid, ${userId}::uuid)`;
    }
    // A director without an account: the link is made with the version, in the same transaction, so a version is
    // never saved addressed to nobody.
    const made = link === null ? null : await makeLink(tx, membership, publicUrl, { id: inserted.id, projectId, version, projectTitle, message }, link);
    await notifyUsers(tx, membership, events, publicUrl, to, {
      kind: NOTIFY_KIND,
      title: `Costume breakdown for ${projectTitle}, version ${version} — for your approval`,
      body: message,
      link: `/breakdown/approvals/${inserted.id}`,
    });
    await recordActivity(tx, {
      orgId: membership.orgId, projectId, actorUserId: membership.userId, verb: 'sent', entityKind: 'script', entityIdentity: scriptId,
      summary: `Sent the costume breakdown, version ${version}, to the director for approval${made === null || link === null ? '' : ` (by link to ${link.name})`}`,
    }, request);
    return reply.code(201).send({ id: inserted.id, version, link: made });
  }));

  /*
   * A DIRECTOR'S LINK, for a director with no account here. Only for the newest version (an older one can no longer
   * be decided), by the people who send. The link is answered once, here, and mailed to the address; only its
   * secret's SHA-256 is kept, so a lost link is replaced by a new one, never read back.
   */
  app.post('/v1/breakdown-approvals/:id/links', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    if (!SENDERS.has(membership.role)) return reply.code(403).send({ error: 'Sending the breakdown for approval is for the costume team.' });
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: NOT_HERE });
    const [row] = await versionRows(tx, tx`a.id = ${id}::uuid and a.project_id = ${projectId}::uuid`);
    if (row === undefined) return reply.code(404).send({ error: NOT_HERE });
    const checked = checkLink(request.body);
    if (!checked.ok) return reply.code(400).send({ error: checked.error });
    const [newer] = await tx<{ version: number }[]>`
      select version from breakdown_approvals where project_id = ${projectId}::uuid and version > ${row.version} order by version desc limit 1`;
    if (newer !== undefined) return reply.code(409).send({ error: `Version ${newer.version} has been sent since. Send a link to that one.` });
    const made = await makeLink(tx, membership, publicUrl,
      { id: row.id, projectId, version: row.version, projectTitle: row.project_title, message: row.message }, checked.value);
    await recordActivity(tx, {
      orgId: membership.orgId, projectId, actorUserId: membership.userId, verb: 'sent',
      entityKind: row.script_id !== null && row.script_exists ? 'script' : 'production',
      entityIdentity: row.script_id !== null && row.script_exists ? row.script_id : projectId,
      summary: `Sent the costume breakdown, version ${row.version}, to ${checked.value.name} by link for approval`,
    }, request);
    return reply.code(201).send(made);
  }));

  /*
   * WITHDRAW A DIRECTOR'S LINK: it opens nothing from now on, for whoever holds it. For a link sent to the wrong
   * address, or forwarded further than it should have gone. What it decided stays on the record.
   */
  app.post('/v1/breakdown-approvals/:id/links/:linkId/withdraw', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    if (!SENDERS.has(membership.role)) return reply.code(403).send({ error: 'Sending the breakdown for approval is for the costume team.' });
    const { id, linkId } = request.params as { id: string; linkId: string };
    if (!UUID.test(id) || !UUID.test(linkId)) return reply.code(404).send({ error: 'link not found' });
    const [gone] = await tx<{ id: string; name: string; revoked_at: Date }[]>`
      update breakdown_approval_links set revoked_at = now()
      where id = ${linkId}::uuid and approval_id = ${id}::uuid and project_id = ${projectId}::uuid and revoked_at is null
      returning id, name, revoked_at`;
    if (gone === undefined) return reply.code(404).send({ error: 'link not found, or already withdrawn' });
    // On the record as the member's act, beside the "Sent … by link" it undoes.
    const [row] = await versionRows(tx, tx`a.id = ${id}::uuid and a.project_id = ${projectId}::uuid`);
    if (row === undefined) throw new Error('impossible: a link was withdrawn from a version that cannot be read');
    await recordActivity(tx, {
      orgId: membership.orgId, projectId, actorUserId: membership.userId, verb: 'updated',
      entityKind: row.script_id !== null && row.script_exists ? 'script' : 'production',
      entityIdentity: row.script_id !== null && row.script_exists ? row.script_id : projectId,
      summary: `Withdrew the link to the costume breakdown, version ${row.version}, sent to ${gone.name}`,
    }, request);
    return { id: gone.id, revokedAt: new Date(gone.revoked_at).toISOString() };
  }));

  /*
   * REMIND THE DIRECTOR. A version still waiting for a decision is brought back to the attention of the people it
   * was sent to — the bell, and a mail if they take mail — at most once a day for each, counting the send itself, so
   * a busy director is reminded and not flooded. A director reached by link is not reminded here: the link's secret
   * is not kept, so the team sends that link again, or makes a new one.
   */
  app.post('/v1/breakdown-approvals/:id/remind', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    if (!SENDERS.has(membership.role)) return reply.code(403).send({ error: 'Sending the breakdown for approval is for the costume team.' });
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: NOT_HERE });
    const [row] = await versionRows(tx, tx`a.id = ${id}::uuid and a.project_id = ${projectId}::uuid`);
    if (row === undefined) return reply.code(404).send({ error: NOT_HERE });
    const [summary] = await summaries(tx, [row]);
    if (summary === undefined) throw new Error('impossible: a version read has no summary');
    if (summary.newer !== null) {
      return reply.code(409).send({ error: `Version ${summary.newer.version} has been sent since. Remind the director about that one.` });
    }
    if (summary.state === 'approved') return reply.code(409).send({ error: `The director has approved version ${row.version}; there is nothing to remind them of.` });
    if (summary.state === 'changes') return reply.code(409).send({ error: `The director asked for changes to version ${row.version}. Send a new version with them.` });
    const href = `/breakdown/approvals/${row.id}`;
    // Inner join: a person no longer in the studio cannot be read here, and cannot be reminded either. Nor can the
    // person asking (the bell never tells somebody of their own act), so they are not listed as reminded.
    const people = await tx<{ user_id: string; display_name: string | null; email: string; told: boolean }[]>`
      select r.user_id, u.display_name, u.email,
        exists (select 1 from notifications n
                where n.user_id = r.user_id and n.link = ${href} and n.created_at > now() - interval '24 hours') as told
      from breakdown_approval_recipients r join users u on u.id = r.user_id
      where r.approval_id = ${row.id}::uuid and r.user_id <> ${membership.userId}::uuid
      order by coalesce(nullif(btrim(u.display_name), ''), u.email), r.user_id`;
    if (people.length === 0) {
      return reply.code(409).send({ error: `Nobody with an account was sent version ${row.version}, so there is nobody to remind here. Send a director's link again, or make a new one.` });
    }
    const reminded = people.filter((p) => !p.told).map((p) => ({ userId: p.user_id, name: name(p.display_name, p.email) }));
    const toldRecently = people.filter((p) => p.told).map((p) => ({ userId: p.user_id, name: name(p.display_name, p.email) }));
    if (reminded.length > 0) {
      await notifyUsers(tx, membership, events, publicUrl, reminded.map((p) => p.userId), {
        kind: NOTIFY_KIND,
        title: `Reminder: the costume breakdown for ${row.project_title}, version ${row.version}, is waiting for your approval`,
        body: null,
        link: href,
      });
      await recordActivity(tx, {
        orgId: membership.orgId, projectId, actorUserId: membership.userId, verb: 'sent',
        entityKind: row.script_id !== null && row.script_exists ? 'script' : 'production',
        entityIdentity: row.script_id !== null && row.script_exists ? row.script_id : projectId,
        summary: `Reminded ${reminded.map((p) => p.name).join(', ')} about the costume breakdown, version ${row.version}`,
      }, request);
    }
    return { reminded, toldRecently };
  }));

  /* ── the director's side ── */
  app.get('/v1/portal/breakdown-approvals', orgRoute(async ({ tx, membership }) => {
    const rows = await versionRows(tx, tx`(
      exists (select 1 from breakdown_approval_recipients r where r.approval_id = a.id and r.user_id = ${membership.userId}::uuid)
      or exists (select 1 from project_members pm where pm.project_id = a.project_id and pm.user_id = ${membership.userId}::uuid and pm.role in ('director', 'producer')))
      and p.archived_at is null`);
    return { versions: await summaries(tx, rows) };
  }));

  app.get('/v1/portal/breakdown-approvals/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const found = await readable(tx, membership, (request.params as { id: string }).id);
    if (found === null) return reply.code(404).send({ error: NOT_HERE });
    const { row } = found;
    // A recipient's first reading is recorded once (the proposal's viewed_at, 0168, is the precedent).
    if (found.recipient) {
      await tx`update breakdown_approval_recipients set first_opened_at = now()
        where approval_id = ${row.id}::uuid and user_id = ${membership.userId}::uuid and first_opened_at is null`;
    }
    const { archived, ...view } = await versionView(tx, row, found.document);
    const director = APPROVERS.some((r) => found.roles.has(r));
    // A read-only studio refuses the decision anyway (app.ts, before every write); said here, before anyone presses.
    const hold = await studioHold(tx);
    const decideRefusal = !director ? DECIDE_REFUSED
      : row.sent_by === membership.userId ? 'You sent this version, so the decision is the director’s.'
      : view.summary.newer !== null ? `Version ${view.summary.newer.version} has been sent since. Decide on that one.`
      : archived ? 'This production is archived, so nothing on it can be decided until it is restored.'
      : hold !== null ? holdSentence(hold)
      : null;
    return {
      ...view,
      viewer: director ? 'director' : found.roles.has('producer') && membership.role === 'guest' ? 'producer' : 'studio',
      canDecide: decideRefusal === null,
      decideRefusal,
    };
  }));

  app.post('/v1/portal/breakdown-approvals/:id/decisions', orgRoute(async ({ tx, membership, request, reply }) => {
    const found = await readable(tx, membership, (request.params as { id: string }).id);
    if (found === null) return reply.code(404).send({ error: NOT_HERE });
    const { row } = found;
    const role = APPROVERS.find((r) => found.roles.has(r));
    if (role === undefined) return reply.code(403).send({ error: DECIDE_REFUSED });
    if (row.sent_by === membership.userId) return reply.code(403).send({ error: 'You sent this version, so the decision is the director’s.' });
    const checked = checkDecision(request.body);
    if (!checked.ok) return reply.code(400).send({ error: checked.error });
    const [newer] = await tx<{ version: number }[]>`
      select version from breakdown_approvals where project_id = ${row.project_id}::uuid and version > ${row.version} order by version desc limit 1`;
    if (newer !== undefined) return reply.code(409).send({ error: `Version ${newer.version} has been sent since. Decide on that one.` });
    const [summary] = await summaries(tx, [row]);
    const last = summary === undefined ? null : newestOf(summary.decisions);
    if (checked.value.kind === 'approved' && last !== null && last.kind === 'approved' && last.by.userId === membership.userId) {
      return reply.code(409).send({ error: 'You have already approved this version.' });
    }
    const [decision] = await tx<{ id: string }[]>`
      insert into breakdown_approval_decisions (org_id, project_id, approval_id, kind, by_user, as_role, comment)
      values (${membership.orgId}::uuid, ${row.project_id}::uuid, ${row.id}::uuid, ${checked.value.kind}, ${membership.userId}::uuid, ${role}, ${checked.value.comment})
      returning id`;
    const [me] = await tx<{ display_name: string | null; email: string }[]>`select display_name, email from users where id = ${membership.userId}::uuid`;
    const who = me === undefined ? 'The director' : name(me.display_name, me.email);
    const team = await tx<{ user_id: string }[]>`
      select distinct user_id from project_members where project_id = ${row.project_id}::uuid and role in ('designer', 'assistant')`;
    const approved = checked.value.kind === 'approved';
    await notifyUsers(tx, membership, events, publicUrl, [row.sent_by, ...team.map((t) => t.user_id)], {
      kind: NOTIFY_KIND,
      title: approved
        ? `${who} approved the costume breakdown for ${row.project_title}, version ${row.version}`
        : `${who} asked for changes to the costume breakdown for ${row.project_title}, version ${row.version}`,
      body: checked.value.comment,
      link: `/breakdown/approvals/${row.id}`,
    });
    const scriptLive = row.script_id !== null && row.script_exists;
    await recordActivity(tx, {
      orgId: membership.orgId, projectId: row.project_id, actorUserId: membership.userId,
      verb: approved ? 'approved' : 'commented',
      entityKind: scriptLive ? 'script' : 'production',
      entityIdentity: scriptLive && row.script_id !== null ? row.script_id : row.project_id,
      summary: approved
        ? `Approved the costume breakdown, version ${row.version}`
        : `Asked for changes to the costume breakdown, version ${row.version}`,
    }, request);
    return reply.code(201).send({ id: decision?.id ?? null, state: approved ? 'approved' : 'changes' });
  }));

  /* ── a director without an account: the link is the whole credential ── */
  app.get('/v1/breakdown-links/:token', async (request, reply) => {
    const out = await withLink(sql, (request.params as { token: string }).token, async (tx, link) => {
      if (link.revoked) return { status: 410, body: { error: LINK_WITHDRAWN } as Record<string, unknown> };
      if (link.expired) return { status: 410, body: { error: LINK_EXPIRED } as Record<string, unknown> };
      // The version the link names, by the link's own column: nothing in the request chooses what is read.
      const [row] = await versionRows(tx, tx`a.id = ${link.approval_id}::uuid`);
      if (row === undefined) return null;
      // Reading is not opening: a chat app previewing the pasted link, or a mail scanner checking it, fetches this
      // too. The page records the opening itself, from the browser (POST .../opened below).
      const [stored] = await tx<{ document: unknown }[]>`select document from breakdown_approvals where id = ${row.id}::uuid`;
      const view = await versionView(tx, row, stored?.document ?? null, 'link');
      const held = (await studioHold(tx)) !== null;
      const decideRefusal = view.summary.newer !== null
        ? `Version ${view.summary.newer.version} has been sent since, so this one can no longer be decided. Ask the costume team for the link to it.`
        : view.archived ? 'This production is archived, so nothing on it can be decided until it is restored.'
        : held ? LINK_HELD
        : null;
      return {
        status: 200,
        body: {
          // Field by field: the link can be forwarded, so the studio's summary is narrowed (approval-link-view.ts).
          summary: linkHolderSummary(view.summary, link.id),
          document: view.document,
          provenance: view.provenance,
          changesSincePrevious: view.changesSincePrevious,
          previous: view.previous,
          viewer: 'link',
          link: { name: link.name, expiresAt: new Date(link.expires_at).toISOString() },
          canDecide: decideRefusal === null,
          decideRefusal,
        } as Record<string, unknown>,
      };
    });
    reply.header('cache-control', 'no-store');
    if (out === null) return reply.code(404).send({ error: NOT_HERE });
    return reply.code(out.status).send(out.body);
  });

  /*
   * OPENED, AS THE BROWSER SAYS. The costume team reads "opened" as "the director has seen it", and a fetch of
   * the version cannot say that: the team's own phone fetches the page to preview the link it is pasting into a
   * chat. So the page, once it runs in a browser, reports the opening here. The first report is kept; later
   * ones change nothing. A withdrawn or expired link records nothing.
   */
  app.post('/v1/breakdown-links/:token/opened', async (request, reply) => {
    const out = await withLink(sql, (request.params as { token: string }).token, async (tx, link) => {
      if (link.revoked) return { status: 410, error: LINK_WITHDRAWN };
      if (link.expired) return { status: 410, error: LINK_EXPIRED };
      await tx`update breakdown_approval_links set first_opened_at = now() where id = ${link.id}::uuid and first_opened_at is null`;
      return { status: 204, error: null };
    });
    if (out === null) return reply.code(404).send({ error: NOT_HERE });
    if (out.error !== null) return reply.code(out.status).send({ error: out.error });
    return reply.code(204).send();
  });

  app.post('/v1/breakdown-links/:token/decisions', async (request, reply) => {
    let out: { status: number; body: Record<string, unknown> } | null;
    try {
      out = await withLink(sql, (request.params as { token: string }).token, async (tx, link, orgId) => {
        if (link.revoked) return { status: 410, body: { error: LINK_WITHDRAWN } };
        if (link.expired) return { status: 410, body: { error: LINK_EXPIRED } };
        // What app.ts does before every write of a signed-in person, done here: this route has no session to hang it on.
        if ((await studioHold(tx)) !== null) return { status: 402, body: { error: LINK_HELD } };
        const checked = checkDecision(request.body);
        if (!checked.ok) return { status: 400, body: { error: checked.error } };
        const [row] = await versionRows(tx, tx`a.id = ${link.approval_id}::uuid`);
        if (row === undefined) return null;
        const [newer] = await tx<{ version: number }[]>`
          select version from breakdown_approvals where project_id = ${row.project_id}::uuid and version > ${row.version} order by version desc limit 1`;
        if (newer !== undefined) {
          return { status: 409, body: { error: `Version ${newer.version} has been sent since, so this one can no longer be decided. Ask the costume team for the link to it.` } };
        }
        const mine = await tx<{ kind: string; by_link: string | null }[]>`
          select kind, by_link from breakdown_approval_decisions where approval_id = ${row.id}::uuid order by created_at desc, id desc`;
        // A link is a way to decide, not a way to fill the team's inbox: a handful of decisions, then a new link.
        if (mine.filter((d) => d.by_link === link.id).length >= LINK_DECISIONS_MAX) {
          return { status: 429, body: { error: `This link has recorded ${LINK_DECISIONS_MAX} decisions. Ask the costume team for a new one.` } };
        }
        const last = mine[0];
        if (checked.value.kind === 'approved' && last !== undefined && last.kind === 'approved' && last.by_link === link.id) {
          return { status: 409, body: { error: 'You have already approved this version.' } };
        }
        const [decision] = await tx<{ id: string }[]>`
          insert into breakdown_approval_decisions (org_id, project_id, approval_id, kind, by_link, as_role, comment)
          values (${orgId}::uuid, ${row.project_id}::uuid, ${row.id}::uuid, ${checked.value.kind}, ${link.id}::uuid, 'director', ${checked.value.comment})
          returning id`;
        // A decision is an opening, whether or not the page managed to report one.
        await tx`update breakdown_approval_links set first_opened_at = now() where id = ${link.id}::uuid and first_opened_at is null`;
        const team = await tx<{ user_id: string }[]>`
          select distinct user_id from project_members where project_id = ${row.project_id}::uuid and role in ('designer', 'assistant')`;
        const approved = checked.value.kind === 'approved';
        // The member who made the link hears what was decided through it, beside the version's sender and the team.
        await notifyFromLink(tx, orgId, link.created_by, events, publicUrl, [row.sent_by, link.created_by, ...team.map((t) => t.user_id)], {
          kind: NOTIFY_KIND,
          title: approved
            ? `${link.name} approved the costume breakdown for ${row.project_title}, version ${row.version}, through the link sent to them`
            : `${link.name} asked for changes to the costume breakdown for ${row.project_title}, version ${row.version}, through the link sent to them`,
          body: checked.value.comment,
          link: `/breakdown/approvals/${row.id}`,
        });
        return { status: 201, body: { id: decision?.id ?? null, state: approved ? 'approved' : 'changes' } };
      });
    } catch (error) {
      // 0133: the production was archived after the link was made.
      if (isArchivedRefusal(error)) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
      throw error;
    }
    if (out === null) return reply.code(404).send({ error: NOT_HERE });
    return reply.code(out.status).send(out.body);
  });
}
