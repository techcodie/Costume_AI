/**
 * SIR'S 7 DECEMBER MOU — "describe the deal in your own words. The studio drafts the MOU clause by clause for you to
 * review" (0187; the drafter is ../mou/draft.ts, templates in code, no model).
 *
 *   GET    /v1/mous                            the drafts this person wrote or was shared, his three agreements, the
 *                                              names a party can be picked from, and the team to share with
 *   POST   /v1/mous                            {kind, title?, terms}: a new draft, its five clauses drafted
 *   GET    /v1/mous/:id                        one draft: its terms, its clauses in order, who it is shared with
 *   PATCH  /v1/mous/:id                        {title?, terms?}: new terms redraft every clause NOBODY EDITED
 *   PATCH  /v1/mous/:id/clauses/:key           {body}: a person's own words for one clause; the rest stay in order
 *   POST   /v1/mous/:id/clauses/:key/redraft   back to the drafted text for the current terms
 *   POST   /v1/mous/:id/share                  {userIds}: share within the team, through the studio's notifications
 *   DELETE /v1/mous/:id
 *
 * Who: a draft is its author's until shared. The author writes; a teammate it is shared with reads it; nobody else
 * in the studio sees it, and another studio never does. A viewer or a guest drafts nothing.
 *
 * A clause is addressed by its key (parties, scope, fee, timeline, confidentiality) — his five, fixed — never by its
 * place in the list.
 */
import type { FastifyInstance } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { EventBus } from '../events.js';
import { CLAUSE_KEYS, GAP, HEADING, KIND, MOU_KINDS, draftClauses, gapsIn, readTerms, type ClauseKey, type MouKind, type MouTerms } from '../mou/draft.js';
import { notifyUsers } from '../notify.js';
import type { Membership, OrgTx } from '../org-context.js';
import { orgMembers } from './moodboard-comments.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const writer = (m: Membership): boolean => m.role !== 'viewer' && m.role !== 'guest';
const iso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : new Date(v).toISOString());
const nameSql = (alias: string): string => `coalesce(nullif(btrim(${alias}.display_name), ''), split_part(${alias}.email, '@', 1))`;

export interface MouClause {
  key: ClauseKey; position: number; heading: string; body: string; edited: boolean; editedBy: string | null; editedAt: string | null;
  /** How many "[to be agreed]" gaps the clause still holds. */
  gaps: number;
}
export interface MouDoc {
  id: string; kind: MouKind; kindLabel: string; title: string; terms: MouTerms; clauses: MouClause[];
  shares: { userId: string; name: string }[]; author: { id: string; name: string }; mine: boolean; canWrite: boolean;
  gaps: number; createdAt: string; updatedAt: string;
}
export interface MouSummary { id: string; kind: MouKind; kindLabel: string; title: string; author: string; mine: boolean; shared: number; updatedAt: string }

/** The draft as this person may see it, or null when it is not theirs and not shared with them. */
async function readMou(tx: OrgTx, m: Membership, id: string): Promise<MouDoc | null> {
  if (!UUID.test(id)) return null;
  const [d] = await tx<{ id: string; kind: MouKind; title: string; terms: MouTerms; created_by: string; author: string; created_at: Date; updated_at: Date }[]>`
    select d.id, d.kind, d.title, d.terms, d.created_by::text, ${tx.unsafe(nameSql('u'))} as author, d.created_at, d.updated_at
    from mou_drafts d join users u on u.id = d.created_by
    where d.id = ${id}::uuid
      and (d.created_by = ${m.userId}::uuid or exists (select 1 from mou_shares s where s.draft_id = d.id and s.user_id = ${m.userId}::uuid))`;
  if (d === undefined) return null;
  const clauses = await tx<{ key: ClauseKey; position: number; heading: string; body: string; edited: boolean; edited_by: string | null; edited_at: Date | null }[]>`
    select c.key, c.position, c.heading, c.body, c.edited, ${tx.unsafe(nameSql('u'))} as edited_by, c.edited_at
    from mou_clauses c left join users u on u.id = c.edited_by where c.draft_id = ${id}::uuid order by c.position`;
  const shares = await tx<{ user_id: string; name: string }[]>`
    select s.user_id::text, ${tx.unsafe(nameSql('u'))} as name from mou_shares s join users u on u.id = s.user_id
    where s.draft_id = ${id}::uuid order by name, s.user_id`;
  const mine = d.created_by === m.userId;
  const out = clauses.map((c) => ({
    key: c.key, position: c.position, heading: c.heading, body: c.body, edited: c.edited,
    editedBy: c.edited ? c.edited_by : null, editedAt: c.edited_at === null ? null : iso(c.edited_at), gaps: gapsIn(c.body),
  }));
  return {
    id: d.id, kind: d.kind, kindLabel: KIND[d.kind].label, title: d.title, terms: d.terms, clauses: out,
    shares: shares.map((s) => ({ userId: s.user_id, name: s.name })), author: { id: d.created_by, name: d.author },
    mine, canWrite: mine && writer(m), gaps: out.reduce((n, c) => n + c.gaps, 0), createdAt: iso(d.created_at), updatedAt: iso(d.updated_at),
  };
}

const defaultTitle = (kind: MouKind, t: MouTerms): string => {
  const names = [t.partyA, t.partyB].filter((x): x is string => x !== null);
  return `${names.length === 2 ? names.join(' and ') : KIND[kind].label} · MOU`.slice(0, 160);
};

function titleOf(v: unknown): { ok: true; title: string | null } | { ok: false } {
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) return { ok: true, title: null };
  if (typeof v !== 'string' || v.trim().length > 160) return { ok: false };
  return { ok: true, title: v.trim() };
}

export function registerMou(app: FastifyInstance, orgRoute: OrgRouteWrapper, options: { events: EventBus | null; publicUrl: string }): void {
  app.get('/v1/mous', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<{ id: string; kind: MouKind; title: string; created_by: string; author: string; shared: number; updated_at: Date }[]>`
      select d.id, d.kind, d.title, d.created_by::text, ${tx.unsafe(nameSql('u'))} as author,
             (select count(*)::int from mou_shares s where s.draft_id = d.id) as shared, d.updated_at
      from mou_drafts d join users u on u.id = d.created_by
      where d.created_by = ${membership.userId}::uuid
         or exists (select 1 from mou_shares s where s.draft_id = d.id and s.user_id = ${membership.userId}::uuid)
      order by d.updated_at desc, d.id`;
    const drafts: MouSummary[] = rows.map((r) => ({
      id: r.id, kind: r.kind, kindLabel: KIND[r.kind].label, title: r.title, author: r.author, mine: r.created_by === membership.userId,
      shared: r.shared, updatedAt: iso(r.updated_at),
    }));
    // The names a party is picked from: the studio itself, its production houses and vendors, its productions.
    const [studio] = await tx<{ name: string }[]>`select coalesce(nullif(btrim(printed_name), ''), name) as name from orgs where id = ${membership.orgId}::uuid`;
    const houses = await tx<{ name: string }[]>`select distinct name from production_houses where retired_at is null order by name`;
    const vendors = await tx<{ name: string; kind: string }[]>`select name, kind from vendors where retired_at is null order by name, kind`;
    const projects = await tx<{ id: string; title: string }[]>`select id, title from projects where archived_at is null order by lower(title), id`;
    const team = (await orgMembers(tx)).filter((p) => p.id !== membership.userId && p.role !== 'guest');
    return {
      drafts, canWrite: writer(membership), gap: GAP,
      kinds: MOU_KINDS.map((k) => ({ key: k, label: KIND[k].label, a: KIND[k].a, b: KIND[k].b })),
      headings: CLAUSE_KEYS.map((k) => ({ key: k, heading: HEADING[k] })),
      parties: { studio: studio?.name ?? null, houses: houses.map((h) => h.name), vendors, projects },
      team,
    };
  }));

  app.post('/v1/mous', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'A viewer reads an MOU shared with them; drafting one is for the team.' });
    const b = (request.body !== null && typeof request.body === 'object' ? request.body : {}) as Record<string, unknown>;
    const problems: string[] = [];
    const kind = b['kind'];
    if (typeof kind !== 'string' || !(MOU_KINDS as readonly string[]).includes(kind)) problems.push('Pick the agreement: Designer ↔ Production house, Tailor ↔ Designer, or Vendor supply');
    const title = titleOf(b['title']);
    if (!title.ok) problems.push('The title is 160 characters at most');
    const read = readTerms(b['terms'] ?? {});
    if (!read.ok) problems.push(...read.problems);
    if (problems.length > 0 || !read.ok || !title.ok) return reply.code(400).send({ error: problems.join('; '), problems });
    const k = kind as MouKind;
    const [row] = await tx<{ id: string }[]>`
      insert into mou_drafts (org_id, kind, title, terms, created_by)
      values (${membership.orgId}::uuid, ${k}, ${title.title ?? defaultTitle(k, read.terms)}, ${tx.json(read.terms as never)}, ${membership.userId}::uuid)
      returning id`;
    if (row === undefined) throw new Error('impossible: an insert returning no row');
    for (const c of draftClauses(k, read.terms)) {
      await tx`insert into mou_clauses (org_id, draft_id, key, position, heading, body, edited, edited_by, edited_at)
        values (${membership.orgId}::uuid, ${row.id}::uuid, ${c.key}, ${c.position}, ${c.heading}, ${c.body}, false, null, null)`;
    }
    return reply.code(201).send({ id: row.id, mou: await readMou(tx, membership, row.id) });
  }));

  app.get('/v1/mous/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const mou = await readMou(tx, membership, (request.params as { id: string }).id);
    return mou === null ? reply.code(404).send({ error: 'There is no such MOU, or it was not shared with you.' }) : mou;
  }));

  /** The draft, if this person may change it: their own, and they are not a viewer. Answers the refusal itself. */
  const writable = async (tx: OrgTx, m: Membership, id: string, reply: DeferredReply): Promise<MouDoc | null> => {
    const mou = await readMou(tx, m, id);
    if (mou === null) { reply.code(404).send({ error: 'There is no such MOU, or it was not shared with you.' }); return null; }
    if (!mou.canWrite) { reply.code(403).send({ error: 'Only the person who drafted this MOU changes it.' }); return null; }
    return mou;
  };

  app.patch('/v1/mous/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    const mou = await writable(tx, membership, id, reply);
    if (mou === null) return reply;
    const b = (request.body !== null && typeof request.body === 'object' ? request.body : {}) as Record<string, unknown>;
    if (!('title' in b) && !('terms' in b)) return reply.code(400).send({ error: 'Say what to change: the title or the terms.' });
    const problems: string[] = [];
    const title = 'title' in b ? titleOf(b['title']) : { ok: true as const, title: mou.title };
    if (!title.ok) problems.push('The title is 160 characters at most');
    const read = 'terms' in b ? readTerms(b['terms'], mou.terms) : { ok: true as const, terms: mou.terms };
    if (!read.ok) problems.push(...read.problems);
    if (problems.length > 0 || !read.ok || !title.ok) return reply.code(400).send({ error: problems.join('; '), problems });
    await tx`update mou_drafts set title = ${title.title ?? defaultTitle(mou.kind, read.terms)}, terms = ${tx.json(read.terms as never)}, updated_at = now()
      where id = ${id}::uuid`;
    // New terms redraft only what nobody edited: a person's words are never overwritten.
    for (const c of draftClauses(mou.kind, read.terms)) {
      await tx`update mou_clauses set heading = ${c.heading}, body = ${c.body}, updated_at = now()
        where draft_id = ${id}::uuid and key = ${c.key} and edited = false and body is distinct from ${c.body}`;
    }
    return readMou(tx, membership, id);
  }));

  app.patch('/v1/mous/:id/clauses/:key', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id, key } = request.params as { id: string; key: string };
    const mou = await writable(tx, membership, id, reply);
    if (mou === null) return reply;
    if (!(CLAUSE_KEYS as readonly string[]).includes(key)) return reply.code(404).send({ error: 'There is no such clause.' });
    const body = (request.body as { body?: unknown } | null)?.body;
    if (typeof body !== 'string' || body.trim() === '' || body.length > 6000) return reply.code(400).send({ error: 'A clause is words, 6,000 characters at most.' });
    const drafted = draftClauses(mou.kind, mou.terms).find((c) => c.key === key);
    // The drafted words sent back unchanged are not an edit.
    if (drafted !== undefined && body.trim() === drafted.body) {
      await tx`update mou_clauses set body = ${drafted.body}, edited = false, edited_by = null, edited_at = null, updated_at = now()
        where draft_id = ${id}::uuid and key = ${key}`;
    } else {
      await tx`update mou_clauses set body = ${body.trim()}, edited = true, edited_by = ${membership.userId}::uuid, edited_at = now(), updated_at = now()
        where draft_id = ${id}::uuid and key = ${key}`;
    }
    await tx`update mou_drafts set updated_at = now() where id = ${id}::uuid`;
    return readMou(tx, membership, id);
  }));

  app.post('/v1/mous/:id/clauses/:key/redraft', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id, key } = request.params as { id: string; key: string };
    const mou = await writable(tx, membership, id, reply);
    if (mou === null) return reply;
    const drafted = draftClauses(mou.kind, mou.terms).find((c) => c.key === key);
    if (drafted === undefined) return reply.code(404).send({ error: 'There is no such clause.' });
    await tx`update mou_clauses set heading = ${drafted.heading}, body = ${drafted.body}, edited = false, edited_by = null, edited_at = null, updated_at = now()
      where draft_id = ${id}::uuid and key = ${key}`;
    await tx`update mou_drafts set updated_at = now() where id = ${id}::uuid`;
    return readMou(tx, membership, id);
  }));

  app.post('/v1/mous/:id/share', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    const mou = await writable(tx, membership, id, reply);
    if (mou === null) return reply;
    const raw = (request.body as { userIds?: unknown } | null)?.userIds;
    const to = Array.isArray(raw) ? [...new Set(raw.filter((x): x is string => typeof x === 'string' && UUID.test(x)))] : [];
    if (to.length === 0) return reply.code(400).send({ error: 'Pick at least one team member.' });
    const team = new Set((await orgMembers(tx)).filter((p) => p.role !== 'guest').map((p) => p.id));
    if (to.some((u) => !team.has(u) || u === membership.userId)) return reply.code(400).send({ error: 'Share only with other members of your studio’s team.' });
    const fresh: string[] = [];
    for (const u of to) {
      const added = await tx<{ user_id: string }[]>`insert into mou_shares (draft_id, org_id, user_id, shared_by)
        values (${id}::uuid, ${membership.orgId}::uuid, ${u}::uuid, ${membership.userId}::uuid) on conflict (draft_id, user_id) do nothing returning user_id`;
      if (added.length === 1) fresh.push(u);
    }
    const [me] = await tx<{ name: string }[]>`select ${tx.unsafe(nameSql('u'))} as name from users u where u.id = ${membership.userId}::uuid`;
    // The studio's own notifications: the bell, the live event and the mail, as every other share in the app.
    const sent = await notifyUsers(tx, membership, options.events, options.publicUrl, fresh, {
      kind: 'mou-share', title: `${me?.name ?? 'A teammate'} shared the MOU “${mou.title}” for review`,
      body: `${mou.kindLabel}. Drafts are for review. Have a lawyer check any agreement before it is signed.`,
      link: `/designer/mou?draft=${id}`,
    });
    return { sent, already: to.length - fresh.length, mou: await readMou(tx, membership, id) };
  }));

  app.delete('/v1/mous/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    const mou = await writable(tx, membership, id, reply);
    if (mou === null) return reply;
    await tx`delete from mou_drafts where id = ${id}::uuid`;
    return reply.code(204).send(undefined);
  }));
}
