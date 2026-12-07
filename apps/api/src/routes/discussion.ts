/**
 * THE DISCUSSION ROOM, ON THE SERVER — Update 5, Prompt 7 (tables in 0124).
 *
 *   GET    /v1/discussion/projects/:projectId               groups (with members, last message, unread) and the people who can be added
 *   POST   /v1/discussion/projects/:projectId/groups        {name, kind, members}
 *   PATCH  /v1/discussion/groups/:id                        {name?, members?}
 *   DELETE /v1/discussion/groups/:id
 *   GET    /v1/discussion/groups/:id/messages?before=<iso>|<id>   newest first, 50 at a time, by (created_at, id)
 *   POST   /v1/discussion/groups/:id/messages               {body?, fileId?}
 *   POST   /v1/discussion/groups/:id/read                   {through?: <iso of the newest message the screen showed>}
 *   POST   /v1/discussion/messages/:id/decisions            {state: approved | rejected | cleared}
 *   POST   /v1/discussion/messages/:id/comments             {body}
 *
 * Sir's 7 December room (0177): a room's line (`description`), a message's
 * mood board (`moodboardId`) or document, a Queries tab, and muting.
 *   GET    /v1/discussion/groups/:id/queries                newest first, with replies, likes and whether you liked it
 *   POST   /v1/discussion/groups/:id/queries                {title, body?, important?, moodboardId?}
 *   PATCH  /v1/discussion/queries/:id                       {state?: open | answered, important?: boolean}
 *   POST   /v1/discussion/queries/:id/replies               {body}
 *   PUT    /v1/discussion/queries/:id/like                  (DELETE: unlike)
 *   PUT    /v1/discussion/groups/:id/mute                   (DELETE: unmute) — a muted room notifies you of nothing
 *
 * A member is a person with an account (in-app message, notification, live
 * update) or an email (mail only). Every change is published to the
 * organisation's live channel, so a second browser shows it at once. A guest
 * (D32) sees and writes only in the groups they belong to, and cannot make or
 * change a group.
 *
 * THE ROOM AS THE TEACHER DREW IT (26 November 2026, 0140). A group's type is
 * one of the design's five — Project / Scene (`scene`), Department, Star Cast
 * (`cast`), Costume Team (`costume`), Other (`custom`) — or one of 0124's older
 * kinds. Each group says when its newest message was written and how many
 * messages by somebody else the caller has not read (`discussion_reads`), but
 * only in a group the caller is in: a studio member sees every group, and one
 * they are not in is not theirs to catch up on. The people who can be added
 * carry the kind the Quick add chips select by: an account by its role on this
 * production, else the role it was made for; the production's team by
 * department; the studio's tailoring workshops by the email kept for them. A
 * guest is offered only if they are on this production.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { EventBus } from '../events.js';
import { registerImporter, type ImportResult } from '../imports.js';
import { mailNotice, notifyUsers } from '../notify.js';
import type { Membership, OrgTx } from '../org-context.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const GROUP_KINDS = ['scene', 'department', 'cast', 'costume', 'custom', 'director', 'producer', 'tailors'] as const;
const PERSON_KINDS = ['you', 'costume', 'direction', 'production', 'team', 'cast', 'tailors'] as const;
const PAGE = 50;

interface MemberIn { userId?: unknown; email?: unknown; displayName?: unknown; kind?: unknown }
interface GroupRow { id: string; project_id: string; name: string; kind: string; created_at: Date }
interface ListedGroupRow extends GroupRow {
  description: string | null; last_message_at: Date | null; unread: number; open_queries: number; muted: boolean;
  last_author_id: string | null; last_author: string | null; last_body: string | null; last_file_kind: string | null; last_board: string | null;
}
/** A query's mood board or a message's: one of this studio's boards on this production, by id; its title is kept with it. */
async function boardFor(tx: OrgTx, raw: unknown, projectId: string): Promise<{ ok: true; board: { id: string; title: string } | null } | { ok: false; error: string }> {
  if (raw === undefined || raw === null || raw === '') return { ok: true, board: null };
  if (typeof raw !== 'string' || !UUID.test(raw)) return { ok: false, error: 'That mood board is not one of this production’s.' };
  const [b] = await tx<{ id: string; name: string }[]>`select id, name from moodboards where id = ${raw}::uuid and project_id = ${projectId}::uuid`;
  if (b === undefined) return { ok: false, error: 'That mood board is not one of this production’s.' };
  return { ok: true, board: { id: b.id, title: b.name.slice(0, 200) } };
}
const DESCRIPTION_MAX = 200;
/** A room's line: absent leaves it, '' or null clears it, else up to 200 characters. */
function readDescription(raw: unknown): { ok: true; value: string | null | undefined } | { ok: false } {
  if (raw === undefined) return { ok: true, value: undefined };
  if (raw === null) return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false };
  const t = raw.trim();
  if (t.length > DESCRIPTION_MAX) return { ok: false };
  return { ok: true, value: t === '' ? null : t };
}

/** The Quick add kind of an account on this production, from its role there (0123's `project_members.role`). */
function kindOfProductionRole(role: string): string {
  if (role === 'director') return 'direction';
  if (role === 'producer' || role === 'production_house') return 'production';
  if (role === 'cast') return 'cast';
  if (role === 'designer' || role === 'assistant') return 'costume';
  return 'team';
}

/** The Quick add kind of an account with no role on this production, from the role it was made for (`users.persona`). */
function kindOfPersona(persona: string | null): string {
  if (persona === 'tailor') return 'tailors';
  if (persona === 'production') return 'production';
  if (persona === 'director') return 'direction';
  if (persona === 'cast') return 'cast';
  if (persona === 'crew') return 'team';
  return 'costume';
}

async function groupFor(tx: OrgTx, m: Membership, id: string): Promise<GroupRow | null> {
  if (!UUID.test(id)) return null;
  const [g] = await tx<GroupRow[]>`select id, project_id, name, kind, created_at from discussion_groups where id = ${id}::uuid`;
  if (g === undefined) return null;
  if (m.role === 'guest') {
    const [mine] = await tx`select 1 from discussion_members where group_id = ${g.id}::uuid and user_id = ${m.userId}::uuid`;
    if (mine === undefined) return null;
  }
  return g;
}

async function membersOf(tx: OrgTx, groupIds: string[]): Promise<Map<string, { id: string; userId: string | null; email: string | null; displayName: string; kind: string }[]>> {
  const rows = groupIds.length === 0 ? [] : await tx<{ id: string; group_id: string; user_id: string | null; email: string | null; display_name: string; kind: string }[]>`
    select id, group_id, user_id, email, display_name, kind from discussion_members where group_id = any(${groupIds}::uuid[]) order by created_at, id`;
  const out = new Map<string, { id: string; userId: string | null; email: string | null; displayName: string; kind: string }[]>();
  for (const r of rows) out.set(r.group_id, [...(out.get(r.group_id) ?? []), { id: r.id, userId: r.user_id, email: r.email, displayName: r.display_name, kind: r.kind }]);
  return out;
}

/** Members as sent, checked: an account in this studio, or an email; a name; a kind. */
async function checkMembers(tx: OrgTx, raw: unknown): Promise<{ ok: true; members: { userId: string | null; email: string | null; displayName: string; kind: string }[] } | { ok: false; error: string }> {
  if (!Array.isArray(raw)) return { ok: false, error: 'members must be a list' };
  if (raw.length > 200) return { ok: false, error: 'a group holds at most 200 people' };
  const out: { userId: string | null; email: string | null; displayName: string; kind: string }[] = [];
  for (const item of raw as MemberIn[]) {
    const displayName = typeof item.displayName === 'string' ? item.displayName.trim() : '';
    if (displayName === '' || displayName.length > 120) return { ok: false, error: 'every member needs a name' };
    const kind = typeof item.kind === 'string' && (PERSON_KINDS as readonly string[]).includes(item.kind) ? item.kind : 'team';
    if (typeof item.userId === 'string' && item.userId !== '') {
      if (!UUID.test(item.userId)) return { ok: false, error: `${displayName}: not a person in this studio` };
      const [u] = await tx`select 1 from memberships where user_id = ${item.userId}::uuid`;
      if (u === undefined) return { ok: false, error: `${displayName} is not a member of this studio` };
      out.push({ userId: item.userId, email: null, displayName, kind });
    } else if (typeof item.email === 'string' && EMAIL.test(item.email.trim())) {
      out.push({ userId: null, email: item.email.trim().toLowerCase(), displayName, kind });
    } else {
      return { ok: false, error: `${displayName} has no account and no email, so nothing could reach them` };
    }
  }
  return { ok: true, members: out };
}

async function writeMembers(tx: OrgTx, m: Membership, groupId: string, members: { userId: string | null; email: string | null; displayName: string; kind: string }[]): Promise<void> {
  await tx`delete from discussion_members where group_id = ${groupId}::uuid`;
  const seen = new Set<string>();
  for (const p of members) {
    const key = p.userId ?? `e:${p.email ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    await tx`insert into discussion_members (org_id, group_id, user_id, email, display_name, kind, created_by)
             values (${m.orgId}, ${groupId}::uuid, ${p.userId}, ${p.email}, ${p.displayName}, ${p.kind}, ${m.userId})`;
  }
}

interface MessageRow {
  id: string; author_id: string; author: string; author_city: string | null; author_country: string | null; body: string | null; file_id: string | null;
  file_kind: string | null; file_name: string | null; moodboard_id: string | null; moodboard_title: string | null; created_at: Date;
}
async function messagesOf(tx: OrgTx, groupId: string, before: { at: string; id: string } | null): Promise<unknown[]> {
  const rows = before === null
    ? await tx<MessageRow[]>`
        select dm.id, dm.author_id, coalesce(u.display_name, u.email) as author, u.city as author_city, u.country as author_country,
               dm.body, dm.file_id, f.kind as file_kind, f.original_name as file_name, dm.moodboard_id, dm.moodboard_title, dm.created_at
        from discussion_messages dm join users u on u.id = dm.author_id left join org_files f on f.id = dm.file_id
        where dm.group_id = ${groupId}::uuid order by dm.created_at desc, dm.id desc limit ${PAGE}`
    : await tx<MessageRow[]>`
        select dm.id, dm.author_id, coalesce(u.display_name, u.email) as author, u.city as author_city, u.country as author_country,
               dm.body, dm.file_id, f.kind as file_kind, f.original_name as file_name, dm.moodboard_id, dm.moodboard_title, dm.created_at
        from discussion_messages dm join users u on u.id = dm.author_id left join org_files f on f.id = dm.file_id
        where dm.group_id = ${groupId}::uuid and (dm.created_at, dm.id) < (${before.at}::timestamptz, ${before.id}::uuid)
        order by dm.created_at desc, dm.id desc limit ${PAGE}`;
  const ids = rows.map((r) => r.id);
  const decisions = ids.length === 0 ? [] : await tx<{ id: string; message_id: string; state: string; by: string; at: Date }[]>`
    select d.id, d.message_id, d.state, coalesce(u.display_name, u.email) as by, d.at from discussion_decisions d join users u on u.id = d.by_user
    where d.message_id = any(${ids}::uuid[]) order by d.at, d.id`;
  const comments = ids.length === 0 ? [] : await tx<{ id: string; message_id: string; body: string; by: string; at: Date }[]>`
    select c.id, c.message_id, c.body, coalesce(u.display_name, u.email) as by, c.at from discussion_comments c join users u on u.id = c.by_user
    where c.message_id = any(${ids}::uuid[]) order by c.at, c.id`;
  return rows.map((r) => ({
    id: r.id, authorId: r.author_id, author: r.author, authorCity: r.author_city, authorCountry: r.author_country,
    body: r.body ?? '', fileId: r.file_id ?? '', fileKind: r.file_kind, fileName: r.file_name,
    // A board deleted since it was shared keeps its title and loses its id: the screen says so.
    moodboard: r.moodboard_title === null ? null : { id: r.moodboard_id, title: r.moodboard_title },
    at: new Date(r.created_at).toISOString(),
    decisions: decisions.filter((d) => d.message_id === r.id).map((d) => ({ id: d.id, state: d.state, by: d.by, at: new Date(d.at).toISOString() })),
    comments: comments.filter((c) => c.message_id === r.id).map((c) => ({ id: c.id, text: c.body, by: c.by, at: new Date(c.at).toISOString() })),
  }));
}

let importersRegistered = false;

/*
 * WHAT A BROWSER KEPT OF THE ROOM (Update 4, `project:<id>:rooms`) MOVES IN TWO
 * PARTS, groups first. A kept member is a key: `user:<id>` becomes that account,
 * `team:<id>` the team member's email; a key that resolves to neither is
 * counted on the group's import, not dropped silently. A kept message keeps its
 * words, its picture (uploaded by the bridge) and its time; its decisions and
 * comments were made under names, not accounts, so they arrive as comments that
 * say who decided what and when — attributed in words, never to the importer.
 */
function registerRoomImporters(): void {
  if (importersRegistered) return;
  importersRegistered = true;
  registerImporter('discussion-groups', {
    scope: 'project',
    async run(ctx, items) {
      const result: ImportResult = { imported: 0, alreadyThere: 0, refused: [] };
      for (const item of items) {
        const name = typeof item['name'] === 'string' ? item['name'].trim().slice(0, 80) : '';
        if (name === '') { result.refused.push({ clientId: item.id, reason: 'the group has no name' }); continue; }
        const [g] = await ctx.tx<{ id: string }[]>`insert into discussion_groups (org_id, project_id, client_id, name, created_by)
          values (${ctx.membership.orgId}, ${ctx.projectId ?? ''}::uuid, ${item.id}, ${name}, ${ctx.membership.userId})
          on conflict (org_id, client_id) do nothing returning id`;
        if (g === undefined) { result.alreadyThere += 1; continue; }
        const keys = Array.isArray(item['members']) ? (item['members'] as unknown[]).filter((k): k is string => typeof k === 'string') : [];
        const members: { userId: string | null; email: string | null; displayName: string; kind: string }[] = [];
        let unresolved = 0;
        for (const key of keys) {
          const [kind, id] = key.split(':');
          if (kind === 'user' && id !== undefined && UUID.test(id)) {
            const [u] = await ctx.tx<{ name: string }[]>`select coalesce(u.display_name, u.email) as name from users u join memberships m on m.user_id = u.id where u.id = ${id}::uuid`;
            if (u !== undefined) { members.push({ userId: id, email: null, displayName: u.name, kind: id === ctx.membership.userId ? 'you' : 'costume' }); continue; }
          } else if (kind === 'team' && id !== undefined) {
            const [t] = await ctx.tx<{ name: string; email: string | null }[]>`select name, email from project_team_members where project_id = ${ctx.projectId ?? ''}::uuid and client_id = ${id}`;
            if (t?.email != null) { members.push({ userId: null, email: t.email, displayName: t.name, kind: 'team' }); continue; }
          }
          unresolved += 1;
        }
        await writeMembers(ctx.tx, ctx.membership, g.id, members);
        result.imported += 1;
        if (unresolved > 0) result.refused.push({ clientId: item.id, reason: `${unresolved} member${unresolved === 1 ? '' : 's'} of this group had no account or email here, so they were not added` });
      }
      return result;
    },
  });
  registerImporter('discussion-messages', {
    scope: 'project',
    async run(ctx, items) {
      const result: ImportResult = { imported: 0, alreadyThere: 0, refused: [] };
      for (const item of items) {
        const [g] = await ctx.tx<{ id: string }[]>`select id from discussion_groups where project_id = ${ctx.projectId ?? ''}::uuid and client_id = ${String(item['groupId'] ?? '')}`;
        if (g === undefined) { result.refused.push({ clientId: item.id, reason: 'its group was not moved' }); continue; }
        const body = typeof item['text'] === 'string' && item['text'].trim() !== '' ? item['text'].trim().slice(0, 4000) : null;
        const fileId = typeof item['imageFileId'] === 'string' && UUID.test(item['imageFileId']) ? item['imageFileId'] : null;
        if (body === null && fileId === null) { result.refused.push({ clientId: item.id, reason: 'it has no words and no picture' }); continue; }
        const at = typeof item['at'] === 'string' && !Number.isNaN(Date.parse(item['at'])) ? item['at'] : null;
        const [msg] = await ctx.tx<{ id: string }[]>`insert into discussion_messages (org_id, group_id, client_id, author_id, body, file_id, created_at)
          values (${ctx.membership.orgId}, ${g.id}::uuid, ${item.id}, ${ctx.membership.userId}, ${body}, ${fileId}, coalesce(${at}::timestamptz, now()))
          on conflict (org_id, client_id) do nothing returning id`;
        if (msg === undefined) { result.alreadyThere += 1; continue; }
        const said = (by: unknown, when: unknown, what: string): string => `${typeof by === 'string' && by !== '' ? by : 'Someone'} ${what}${typeof when === 'string' ? ` (${when.slice(0, 10)})` : ''} — kept before the room was shared`;
        for (const d of Array.isArray(item['decisions']) ? item['decisions'] as Record<string, unknown>[] : []) {
          await ctx.tx`insert into discussion_comments (org_id, message_id, by_user, body) values (${ctx.membership.orgId}, ${msg.id}::uuid, ${ctx.membership.userId}, ${said(d['by'], d['at'], String(d['state'] ?? 'decided'))})`;
        }
        for (const c of Array.isArray(item['comments']) ? item['comments'] as Record<string, unknown>[] : []) {
          await ctx.tx`insert into discussion_comments (org_id, message_id, by_user, body) values (${ctx.membership.orgId}, ${msg.id}::uuid, ${ctx.membership.userId}, ${said(c['by'], c['at'], `wrote: ${String(c['text'] ?? '').slice(0, 1800)}`)})`;
        }
        result.imported += 1;
      }
      return result;
    },
  });
}

export function registerDiscussion(app: FastifyInstance, orgRoute: OrgRouteWrapper, events: EventBus | null, publicUrl: string): void {
  registerRoomImporters();
  const publish = async (m: Membership, groupId: string, what: string): Promise<void> => {
    await events?.publish({ org: m.orgId }, 'discussion', { groupId, what });
  };

  app.get('/v1/discussion/projects/:projectId', orgRoute(async ({ tx, membership, request, reply }) => {
    const { projectId } = request.params as { projectId: string };
    if (!UUID.test(projectId)) return reply.code(404).send({ error: 'production not found' });
    const guest = membership.role === 'guest';
    const groups = await tx<ListedGroupRow[]>`
      select g.id, g.project_id, g.name, g.kind, g.description, g.created_at,
             (select max(m.created_at) from discussion_messages m where m.group_id = g.id) as last_message_at,
             lm.author_id as last_author_id, lm.author as last_author, lm.body as last_body, lm.file_kind as last_file_kind, lm.moodboard_title as last_board,
             (select count(*)::int from discussion_queries q where q.group_id = g.id and q.state = 'open') as open_queries,
             exists (select 1 from discussion_mutes mu where mu.group_id = g.id and mu.user_id = ${membership.userId}::uuid) as muted,
             case when exists (select 1 from discussion_members dm where dm.group_id = g.id and dm.user_id = ${membership.userId}::uuid)
               then (select count(*)::int from discussion_messages m
                     where m.group_id = g.id and m.author_id <> ${membership.userId}::uuid
                       and m.created_at > coalesce((select r.read_at from discussion_reads r where r.group_id = g.id and r.user_id = ${membership.userId}::uuid), '-infinity'::timestamptz))
               else 0 end as unread
      from discussion_groups g
      left join lateral (
        select m.author_id, coalesce(u.display_name, u.email) as author, m.body, f.kind as file_kind, m.moodboard_title
        from discussion_messages m join users u on u.id = m.author_id left join org_files f on f.id = m.file_id
        where m.group_id = g.id order by m.created_at desc, m.id desc limit 1) lm on true
      where g.project_id = ${projectId}::uuid
        and (${!guest}::boolean or exists (select 1 from discussion_members dm where dm.group_id = g.id and dm.user_id = ${membership.userId}::uuid))
      order by g.created_at, g.id`;
    if (!guest) {
      const [p] = await tx`select id from projects where id = ${projectId}::uuid`;
      if (p === undefined) return reply.code(404).send({ error: 'production not found' });
    }
    const members = await membersOf(tx, groups.map((g) => g.id));
    // Who can be added: the studio's members and this production's guests (accounts), the production's team as its
    // setup keeps it (email), and the studio's tailoring workshops (email).
    const people = guest ? [] : [
      ...(await tx<{ user_id: string; name: string; role: string; persona: string | null; production_role: string | null }[]>`
        select m.user_id, coalesce(u.display_name, u.email) as name, m.role, u.persona,
               (select pm.role from project_members pm where pm.user_id = m.user_id and pm.project_id = ${projectId}::uuid
                order by pm.role limit 1) as production_role
        from memberships m join users u on u.id = m.user_id
        where m.role <> 'guest'
           or exists (select 1 from project_members pm where pm.user_id = m.user_id and pm.project_id = ${projectId}::uuid)
        order by name, m.user_id`)
        .map((r) => ({ key: `user:${r.user_id}`, userId: r.user_id, email: null, name: r.name, role: r.role,
          kind: r.user_id === membership.userId ? 'you' : r.production_role !== null ? kindOfProductionRole(r.production_role) : kindOfPersona(r.persona) })),
      ...(await tx<{ client_id: string; name: string; role: string | null; department: string | null; email: string | null }[]>`
        select client_id, name, role, department, email from project_team_members where project_id = ${projectId}::uuid order by position, created_at`)
        .map((r) => ({ key: `team:${r.client_id}`, userId: null, email: r.email, name: r.name, role: r.role ?? r.department ?? 'Team',
          kind: r.department === 'Costume' ? 'costume' : r.department === 'Direction' ? 'direction' : r.department === 'Production' ? 'production' : 'team' })),
      ...(await tx<{ id: string; name: string; email: string | null }[]>`
        select id, name, email from vendors where kind = 'tailor' and retired_at is null order by lower(name), id`)
        .map((r) => ({ key: `vendor:${r.id}`, userId: null, email: r.email, name: r.name, role: 'Tailor', kind: 'tailors' })),
    ];
    // The production's mood boards, to share in a room (a guest shares none: boards are the studio's).
    const boards = guest ? [] : await tx<{ id: string; name: string }[]>`
      select id, name from moodboards where project_id = ${projectId}::uuid order by lower(name), id`;
    return {
      groups: groups.map((g) => ({
        id: g.id, name: g.name, kind: g.kind, description: g.description, createdAt: new Date(g.created_at).toISOString(), members: members.get(g.id) ?? [],
        lastMessageAt: g.last_message_at === null ? null : new Date(g.last_message_at).toISOString(), unread: g.unread,
        lastMessage: g.last_author_id === null ? null : {
          authorId: g.last_author_id, author: g.last_author ?? '', body: g.last_body ?? '',
          kind: g.last_body !== null ? 'text' : g.last_board !== null ? 'moodboard' : g.last_file_kind === 'document' ? 'document' : 'picture',
        },
        openQueries: g.open_queries, muted: g.muted,
      })),
      people,
      boards: boards.map((b) => ({ id: b.id, title: b.name })),
    };
  }));

  app.post('/v1/discussion/projects/:projectId/groups', orgRoute(async ({ tx, membership, request, reply }) => {
    if (membership.role === 'guest' || membership.role === 'viewer') return reply.code(403).send({ error: 'Only the studio’s team makes groups.' });
    const { projectId } = request.params as { projectId: string };
    const [p] = UUID.test(projectId) ? await tx`select id from projects where id = ${projectId}::uuid` : [];
    if (p === undefined) return reply.code(404).send({ error: 'production not found' });
    const b = (request.body ?? {}) as { name?: unknown; kind?: unknown; members?: unknown; description?: unknown };
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    if (name === '' || name.length > 80) return reply.code(400).send({ error: 'Name the group (80 characters or fewer).' });
    const kind = typeof b.kind === 'string' && (GROUP_KINDS as readonly string[]).includes(b.kind) ? b.kind : 'custom';
    const description = readDescription(b.description);
    if (!description.ok) return reply.code(400).send({ error: `Say what the room is for in ${DESCRIPTION_MAX} characters or fewer.` });
    const checked = await checkMembers(tx, b.members ?? []);
    if (!checked.ok) return reply.code(400).send({ error: checked.error });
    const [g] = await tx<{ id: string }[]>`insert into discussion_groups (org_id, project_id, name, kind, description, created_by)
      values (${membership.orgId}, ${projectId}::uuid, ${name}, ${kind}, ${description.value ?? null}, ${membership.userId}) returning id`;
    const id = g?.id ?? '';
    // The person making the group is in it.
    const [me] = await tx<{ name: string }[]>`select coalesce(display_name, email) as name from users where id = ${membership.userId}::uuid`;
    const withMe = checked.members.some((x) => x.userId === membership.userId) ? checked.members
      : [{ userId: membership.userId, email: null, displayName: me?.name ?? 'You', kind: 'you' }, ...checked.members];
    await writeMembers(tx, membership, id, withMe);
    await publish(membership, id, 'group');
    return reply.code(201).send({ id });
  }));

  app.patch('/v1/discussion/groups/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (membership.role === 'guest' || membership.role === 'viewer') return reply.code(403).send({ error: 'Only the studio’s team changes groups.' });
    const g = await groupFor(tx, membership, (request.params as { id: string }).id);
    if (g === null) return reply.code(404).send({ error: 'group not found' });
    const b = (request.body ?? {}) as { name?: unknown; members?: unknown; description?: unknown };
    const description = readDescription(b.description);
    if (!description.ok) return reply.code(400).send({ error: `Say what the room is for in ${DESCRIPTION_MAX} characters or fewer.` });
    if (description.value !== undefined) await tx`update discussion_groups set description = ${description.value}, updated_at = now() where id = ${g.id}::uuid`;
    if (b.name !== undefined) {
      const name = typeof b.name === 'string' ? b.name.trim() : '';
      if (name === '' || name.length > 80) return reply.code(400).send({ error: 'Name the group (80 characters or fewer).' });
      await tx`update discussion_groups set name = ${name}, updated_at = now() where id = ${g.id}::uuid`;
    }
    if (b.members !== undefined) {
      const checked = await checkMembers(tx, b.members);
      if (!checked.ok) return reply.code(400).send({ error: checked.error });
      await writeMembers(tx, membership, g.id, checked.members);
    }
    await publish(membership, g.id, 'group');
    return { id: g.id };
  }));

  app.delete('/v1/discussion/groups/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (membership.role === 'guest' || membership.role === 'viewer') return reply.code(403).send({ error: 'Only the studio’s team removes groups.' });
    const g = await groupFor(tx, membership, (request.params as { id: string }).id);
    if (g === null) return reply.code(404).send({ error: 'group not found' });
    await tx`delete from discussion_groups where id = ${g.id}::uuid`;
    await publish(membership, g.id, 'group');
    return reply.code(204).send(undefined);
  }));

  app.get('/v1/discussion/groups/:id/messages', orgRoute(async ({ tx, membership, request, reply }) => {
    const g = await groupFor(tx, membership, (request.params as { id: string }).id);
    if (g === null) return reply.code(404).send({ error: 'group not found' });
    const raw = (request.query as { before?: string }).before;
    let before: { at: string; id: string } | null = null;
    if (typeof raw === 'string' && raw !== '') {
      const [at, id] = raw.split('|');
      if (at === undefined || id === undefined || Number.isNaN(Date.parse(at)) || !UUID.test(id)) return reply.code(400).send({ error: 'before must be <iso time>|<message id>' });
      before = { at, id };
    }
    const messages = await messagesOf(tx, g.id, before);
    const last = messages.at(-1) as { at: string; id: string } | undefined;
    return { messages, next: messages.length === PAGE && last !== undefined ? `${last.at}|${last.id}` : null };
  }));

  app.post('/v1/discussion/groups/:id/messages', orgRoute(async ({ tx, membership, request, reply }) => {
    const g = await groupFor(tx, membership, (request.params as { id: string }).id);
    if (g === null) return reply.code(404).send({ error: 'group not found' });
    const b = (request.body ?? {}) as { body?: unknown; fileId?: unknown; moodboardId?: unknown };
    const body = typeof b.body === 'string' && b.body.trim() !== '' ? b.body.trim() : null;
    if (body !== null && body.length > 4000) return reply.code(400).send({ error: 'A message holds up to 4,000 characters.' });
    let fileId: string | null = null;
    let fileKind: string | null = null;
    if (typeof b.fileId === 'string' && b.fileId !== '') {
      const [f] = UUID.test(b.fileId) ? await tx<{ kind: string }[]>`select kind from org_files where id = ${b.fileId}::uuid` : [];
      if (f === undefined) return reply.code(400).send({ error: 'That file is not one of this studio’s files.' });
      // Sir's 7 December attach menu: a photo or a document.
      if (f.kind !== 'picture' && f.kind !== 'document') return reply.code(400).send({ error: 'Share a picture or a document here.' });
      fileId = b.fileId;
      fileKind = f.kind;
    }
    // A guest shares no board: the boards are the studio's.
    const board = membership.role === 'guest' && b.moodboardId !== undefined && b.moodboardId !== null && b.moodboardId !== ''
      ? { ok: false as const, error: 'Only the studio’s team shares its mood boards.' } : await boardFor(tx, b.moodboardId, g.project_id);
    if (!board.ok) return reply.code(400).send({ error: board.error });
    if (body === null && fileId === null && board.board === null) return reply.code(400).send({ error: 'Write something or add a picture.' });
    const [msg] = await tx<{ id: string; created_at: Date }[]>`insert into discussion_messages (org_id, group_id, author_id, body, file_id, moodboard_id, moodboard_title)
      values (${membership.orgId}, ${g.id}::uuid, ${membership.userId}, ${body}, ${fileId}, ${board.board?.id ?? null}, ${board.board?.title ?? null})
      returning id, created_at`;
    const [me] = await tx<{ name: string; email: string }[]>`select coalesce(display_name, email) as name, email from users where id = ${membership.userId}::uuid`;
    const members = (await membersOf(tx, [g.id])).get(g.id) ?? [];
    const notice = {
      kind: 'discussion', title: `${me?.name ?? 'Someone'} in ${g.name}`,
      body: body ?? (board.board !== null ? `Shared the mood board ${board.board.title}.` : fileKind === 'document' ? 'Shared a document.' : 'Shared a picture.'),
      link: `/discussion?project=${g.project_id}&group=${g.id}`,
    };
    // A person who muted the room is told nothing about it (0177).
    const muted = new Set((await tx<{ user_id: string }[]>`select user_id from discussion_mutes where group_id = ${g.id}::uuid`).map((r) => r.user_id));
    await notifyUsers(tx, membership, events, publicUrl, members.flatMap((x) => (x.userId === null || muted.has(x.userId) ? [] : [x.userId])), notice);
    // Somebody without an account is mailed; a reply comes back to the author.
    for (const x of members) if (x.userId === null && x.email !== null) await mailNotice(tx, membership, publicUrl, x.email, { ...notice, link: null }, me?.email ?? null);
    await publish(membership, g.id, 'message');
    return reply.code(201).send({ id: msg?.id, at: msg === undefined ? null : new Date(msg.created_at).toISOString() });
  }));

  /*
   * WHAT THE READER HAS SEEN (0140). `messageId` names the newest message the
   * screen showed, and the read is kept at THAT message's own time — never
   * "now", since a message that arrived after the screen read the thread has
   * not been seen, and never a time the browser sends, since a browser's clock
   * keeps milliseconds and the database microseconds, so the newest message
   * would stay unread. Without `messageId`, the group's newest message now. A
   * read never moves back: a screen that loaded earlier and says so later
   * un-reads nothing.
   */
  app.post('/v1/discussion/groups/:id/read', orgRoute(async ({ tx, membership, request, reply }) => {
    const g = await groupFor(tx, membership, (request.params as { id: string }).id);
    if (g === null) return reply.code(404).send({ error: 'group not found' });
    const raw = (request.body as { messageId?: unknown } | null)?.messageId;
    const messageId = raw === undefined || raw === null || raw === '' ? null : raw;
    if (messageId !== null && (typeof messageId !== 'string' || !UUID.test(messageId))) return reply.code(400).send({ error: 'messageId must name a message in this group' });
    if (typeof messageId === 'string') {
      const [m] = await tx`select 1 from discussion_messages where id = ${messageId}::uuid and group_id = ${g.id}::uuid`;
      if (m === undefined) return reply.code(400).send({ error: 'That message is not in this group.' });
      await tx`insert into discussion_reads (org_id, group_id, user_id, read_at)
        select ${membership.orgId}, ${g.id}::uuid, ${membership.userId}::uuid, m.created_at from discussion_messages m where m.id = ${messageId}::uuid
        on conflict (group_id, user_id) do update set read_at = greatest(discussion_reads.read_at, excluded.read_at)`;
    } else {
      await tx`insert into discussion_reads (org_id, group_id, user_id, read_at)
        select ${membership.orgId}, ${g.id}::uuid, ${membership.userId}::uuid, max(m.created_at) from discussion_messages m where m.group_id = ${g.id}::uuid
        having max(m.created_at) is not null
        on conflict (group_id, user_id) do update set read_at = greatest(discussion_reads.read_at, excluded.read_at)`;
    }
    const [left] = await tx<{ unread: number }[]>`
      select count(*)::int as unread from discussion_messages m
      where m.group_id = ${g.id}::uuid and m.author_id <> ${membership.userId}::uuid
        and m.created_at > coalesce((select r.read_at from discussion_reads r where r.group_id = ${g.id}::uuid and r.user_id = ${membership.userId}::uuid), '-infinity'::timestamptz)`;
    return { unread: left?.unread ?? 0 };
  }));

  const onMessage = async (tx: OrgTx, membership: Membership, id: string) => {
    if (!UUID.test(id)) return null;
    const [msg] = await tx<{ group_id: string; file_id: string | null }[]>`select group_id, file_id from discussion_messages where id = ${id}::uuid`;
    if (msg === undefined) return null;
    const g = await groupFor(tx, membership, msg.group_id);
    return g === null ? null : { msg, g };
  };

  app.post('/v1/discussion/messages/:id/decisions', orgRoute(async ({ tx, membership, request, reply }) => {
    const found = await onMessage(tx, membership, (request.params as { id: string }).id);
    if (found === null) return reply.code(404).send({ error: 'message not found' });
    if (found.msg.file_id === null) return reply.code(400).send({ error: 'Only a shared picture is approved or rejected.' });
    const state = (request.body as { state?: unknown } | null)?.state;
    if (state !== 'approved' && state !== 'rejected' && state !== 'cleared') return reply.code(400).send({ error: 'state must be approved, rejected or cleared' });
    await tx`insert into discussion_decisions (org_id, message_id, state, by_user) values (${membership.orgId}, ${(request.params as { id: string }).id}::uuid, ${state}, ${membership.userId})`;
    await publish(membership, found.g.id, 'decision');
    return reply.code(201).send({ state });
  }));

  app.post('/v1/discussion/messages/:id/comments', orgRoute(async ({ tx, membership, request, reply }) => {
    const found = await onMessage(tx, membership, (request.params as { id: string }).id);
    if (found === null) return reply.code(404).send({ error: 'message not found' });
    const body = (request.body as { body?: unknown } | null)?.body;
    if (typeof body !== 'string' || body.trim() === '' || body.trim().length > 2000) return reply.code(400).send({ error: 'Write the comment (2,000 characters or fewer).' });
    await tx`insert into discussion_comments (org_id, message_id, by_user, body) values (${membership.orgId}, ${(request.params as { id: string }).id}::uuid, ${membership.userId}, ${body.trim()})`;
    await publish(membership, found.g.id, 'comment');
    return reply.code(201).send({ ok: true });
  }));

  /*
   * QUERIES (sir's 7 December room, 0177). A question in a room, open until
   * somebody marks it answered; anyone who can read the room can ask, reply,
   * like, answer and mark important — the room is the audience, as his page
   * draws it. A viewer reads.
   */
  const readsOnly = (m: Membership): boolean => m.role === 'viewer';
  const queryIn = async (tx: OrgTx, m: Membership, id: string): Promise<{ id: string; group_id: string } | null> => {
    if (!UUID.test(id)) return null;
    const [q] = await tx<{ id: string; group_id: string }[]>`select id, group_id from discussion_queries where id = ${id}::uuid`;
    if (q === undefined) return null;
    return (await groupFor(tx, m, q.group_id)) === null ? null : q;
  };

  app.get('/v1/discussion/groups/:id/queries', orgRoute(async ({ tx, membership, request, reply }) => {
    const g = await groupFor(tx, membership, (request.params as { id: string }).id);
    if (g === null) return reply.code(404).send({ error: 'group not found' });
    const rows = await tx<{ id: string; title: string; body: string | null; state: string; important: boolean; moodboard_id: string | null; moodboard_title: string | null;
      created_by: string; author: string; author_city: string | null; created_at: Date; answered_at: Date | null; likes: number; liked: boolean }[]>`
      select q.id, q.title, q.body, q.state, q.important, q.moodboard_id, q.moodboard_title, q.created_by,
             coalesce(u.display_name, u.email) as author, u.city as author_city, q.created_at, q.answered_at,
             (select count(*)::int from discussion_query_likes l where l.query_id = q.id) as likes,
             exists (select 1 from discussion_query_likes l where l.query_id = q.id and l.user_id = ${membership.userId}::uuid) as liked
      from discussion_queries q join users u on u.id = q.created_by
      where q.group_id = ${g.id}::uuid order by q.created_at desc, q.id desc`;
    const ids = rows.map((r) => r.id);
    const replies = ids.length === 0 ? [] : await tx<{ id: string; query_id: string; body: string; by_user: string; by: string; by_city: string | null; created_at: Date }[]>`
      select r.id, r.query_id, r.body, r.by_user, coalesce(u.display_name, u.email) as by, u.city as by_city, r.created_at
      from discussion_query_replies r join users u on u.id = r.by_user
      where r.query_id = any(${ids}::uuid[]) order by r.created_at, r.id`;
    return {
      queries: rows.map((q) => ({
        id: q.id, title: q.title, body: q.body ?? '', state: q.state, important: q.important,
        moodboard: q.moodboard_title === null ? null : { id: q.moodboard_id, title: q.moodboard_title },
        authorId: q.created_by, author: q.author, authorCity: q.author_city, at: new Date(q.created_at).toISOString(),
        answeredAt: q.answered_at === null ? null : new Date(q.answered_at).toISOString(), likes: q.likes, liked: q.liked,
        replies: replies.filter((r) => r.query_id === q.id).map((r) => ({
          id: r.id, body: r.body, authorId: r.by_user, author: r.by, authorCity: r.by_city, at: new Date(r.created_at).toISOString(),
        })),
      })),
    };
  }));

  app.post('/v1/discussion/groups/:id/queries', orgRoute(async ({ tx, membership, request, reply }) => {
    if (readsOnly(membership)) return reply.code(403).send({ error: 'A viewer reads the room.' });
    const g = await groupFor(tx, membership, (request.params as { id: string }).id);
    if (g === null) return reply.code(404).send({ error: 'group not found' });
    const b = (request.body ?? {}) as { title?: unknown; body?: unknown; important?: unknown; moodboardId?: unknown };
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    if (title === '' || title.length > 200) return reply.code(400).send({ error: 'Your question, in one line (200 characters or fewer).' });
    const body = typeof b.body === 'string' && b.body.trim() !== '' ? b.body.trim() : null;
    if (body !== null && body.length > 4000) return reply.code(400).send({ error: 'The details hold up to 4,000 characters.' });
    if (b.important !== undefined && typeof b.important !== 'boolean') return reply.code(400).send({ error: 'important is true or false' });
    const board = membership.role === 'guest' && b.moodboardId !== undefined && b.moodboardId !== null && b.moodboardId !== ''
      ? { ok: false as const, error: 'Only the studio’s team shares its mood boards.' } : await boardFor(tx, b.moodboardId, g.project_id);
    if (!board.ok) return reply.code(400).send({ error: board.error });
    const [q] = await tx<{ id: string }[]>`insert into discussion_queries (org_id, group_id, title, body, important, moodboard_id, moodboard_title, created_by)
      values (${membership.orgId}, ${g.id}::uuid, ${title}, ${body}, ${b.important === true}, ${board.board?.id ?? null}, ${board.board?.title ?? null}, ${membership.userId})
      returning id`;
    const [me] = await tx<{ name: string }[]>`select coalesce(display_name, email) as name from users where id = ${membership.userId}::uuid`;
    const members = (await membersOf(tx, [g.id])).get(g.id) ?? [];
    const muted = new Set((await tx<{ user_id: string }[]>`select user_id from discussion_mutes where group_id = ${g.id}::uuid`).map((r) => r.user_id));
    await notifyUsers(tx, membership, events, publicUrl, members.flatMap((x) => (x.userId === null || muted.has(x.userId) ? [] : [x.userId])), {
      kind: 'discussion', title: `${me?.name ?? 'Someone'} asked in ${g.name}`, body: title, link: `/discussion?project=${g.project_id}&group=${g.id}`,
    });
    await publish(membership, g.id, 'query');
    return reply.code(201).send({ id: q?.id });
  }));

  app.patch('/v1/discussion/queries/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (readsOnly(membership)) return reply.code(403).send({ error: 'A viewer reads the room.' });
    const q = await queryIn(tx, membership, (request.params as { id: string }).id);
    if (q === null) return reply.code(404).send({ error: 'query not found' });
    const b = (request.body ?? {}) as { state?: unknown; important?: unknown };
    if (b.state !== undefined && b.state !== 'open' && b.state !== 'answered') return reply.code(400).send({ error: 'state must be open or answered' });
    if (b.important !== undefined && typeof b.important !== 'boolean') return reply.code(400).send({ error: 'important is true or false' });
    if (b.state === 'answered') await tx`update discussion_queries set state = 'answered', answered_at = coalesce(answered_at, now()) where id = ${q.id}::uuid`;
    if (b.state === 'open') await tx`update discussion_queries set state = 'open', answered_at = null where id = ${q.id}::uuid`;
    if (typeof b.important === 'boolean') await tx`update discussion_queries set important = ${b.important} where id = ${q.id}::uuid`;
    await publish(membership, q.group_id, 'query');
    const [now] = await tx<{ state: string; important: boolean }[]>`select state, important from discussion_queries where id = ${q.id}::uuid`;
    return { id: q.id, state: now?.state, important: now?.important };
  }));

  app.post('/v1/discussion/queries/:id/replies', orgRoute(async ({ tx, membership, request, reply }) => {
    if (readsOnly(membership)) return reply.code(403).send({ error: 'A viewer reads the room.' });
    const q = await queryIn(tx, membership, (request.params as { id: string }).id);
    if (q === null) return reply.code(404).send({ error: 'query not found' });
    const body = (request.body as { body?: unknown } | null)?.body;
    if (typeof body !== 'string' || body.trim() === '' || body.trim().length > 2000) return reply.code(400).send({ error: 'Write the reply (2,000 characters or fewer).' });
    const [r] = await tx<{ id: string }[]>`insert into discussion_query_replies (org_id, query_id, body, by_user)
      values (${membership.orgId}, ${q.id}::uuid, ${body.trim()}, ${membership.userId}) returning id`;
    await publish(membership, q.group_id, 'query');
    return reply.code(201).send({ id: r?.id });
  }));

  for (const method of ['PUT', 'DELETE'] as const) {
    app.route({ method, url: '/v1/discussion/queries/:id/like', handler: orgRoute(async ({ tx, membership, request, reply }) => {
      if (readsOnly(membership)) return reply.code(403).send({ error: 'A viewer reads the room.' });
      const q = await queryIn(tx, membership, (request.params as { id: string }).id);
      if (q === null) return reply.code(404).send({ error: 'query not found' });
      if (method === 'PUT') {
        await tx`insert into discussion_query_likes (org_id, query_id, user_id) values (${membership.orgId}, ${q.id}::uuid, ${membership.userId})
                 on conflict (query_id, user_id) do nothing`;
      } else {
        await tx`delete from discussion_query_likes where query_id = ${q.id}::uuid and user_id = ${membership.userId}::uuid`;
      }
      const [n] = await tx<{ likes: number }[]>`select count(*)::int as likes from discussion_query_likes where query_id = ${q.id}::uuid`;
      await publish(membership, q.group_id, 'query');
      return { likes: n?.likes ?? 0, liked: method === 'PUT' };
    }) });
    app.route({ method, url: '/v1/discussion/groups/:id/mute', handler: orgRoute(async ({ tx, membership, request, reply }) => {
      const g = await groupFor(tx, membership, (request.params as { id: string }).id);
      if (g === null) return reply.code(404).send({ error: 'group not found' });
      if (method === 'PUT') {
        await tx`insert into discussion_mutes (org_id, group_id, user_id) values (${membership.orgId}, ${g.id}::uuid, ${membership.userId})
                 on conflict (group_id, user_id) do nothing`;
      } else {
        await tx`delete from discussion_mutes where group_id = ${g.id}::uuid and user_id = ${membership.userId}::uuid`;
      }
      return { muted: method === 'PUT' };
    }) });
  }
}
