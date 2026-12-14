/**
 * REFERENCE PICTURES (sir, 14 December 2026; 0227).
 *
 *   GET    /v1/reference-consent                  {version, accepted, acceptedAt, name}
 *   POST   /v1/reference-consent {version}        the consent form, accepted: once per person and studio, per version
 *   GET    /v1/pinterest-links?board=<id>         Pinterest links shown on a Pinterest mood board's board
 *   GET    /v1/pinterest-links                    the person's own Pinterest tab on Moodboards
 *   POST   /v1/pinterest-links {url, board?}      keep a pin, board or profile link (pinterest-url.ts)
 *   DELETE /v1/pinterest-links/:id
 *
 * THE RULE ITSELF IS NOT HERE. A picture that has been on a mood board or in the Image workspace, or that the studio's
 * AI made from one, is refused by the database on every table the portal is built from (0227), and app.ts turns that
 * refusal into a 409 with one sentence the page shows as it is.
 *
 * The consent form is asked by the pages (apps/web/components/ReferencePictures.tsx) before a person works with
 * pictures there. Its words live with the page; REFERENCE_CONSENT_VERSION names them, and changing the words means a
 * new version here, so everybody is asked again.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { Membership } from '../org-context.js';
import { pinterestLinkFollowing, type ShortLinkResolver } from '../moodboards/pinterest-url.js';

/** The date the consent form's words were written. Keep in step with apps/web/components/ReferenceConsent.tsx. */
export const REFERENCE_CONSENT_VERSION = '2026-12-14';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const writer = (m: Membership): boolean => m.role !== 'guest' && m.role !== 'viewer';
const READ_ONLY = 'Only the studio’s team changes this.';

interface LinkRow { id: string; kind: string; url: string; added_by: string; created_at: Date }
const linkJson = (l: LinkRow, me: string) => ({
  id: l.id, kind: l.kind, url: l.url, mine: l.added_by === me, createdAt: new Date(l.created_at).toISOString(),
});

export function registerReferencePictures(app: FastifyInstance, orgRoute: OrgRouteWrapper, followShortLink: ShortLinkResolver): void {
  app.get('/v1/reference-consent', orgRoute(async ({ tx, membership }) => {
    const [row] = await tx<{ accepted_at: Date }[]>`
      select accepted_at from reference_consents
      where user_id = ${membership.userId}::uuid and version = ${REFERENCE_CONSENT_VERSION}`;
    // The name the pages' watermark carries over the pictures: whose screen this is.
    const [me] = await tx<{ name: string }[]>`select coalesce(nullif(btrim(display_name), ''), email) as name from users where id = ${membership.userId}::uuid`;
    return {
      version: REFERENCE_CONSENT_VERSION,
      accepted: row !== undefined,
      acceptedAt: row === undefined ? null : new Date(row.accepted_at).toISOString(),
      name: me?.name ?? null,
    };
  }));

  app.post('/v1/reference-consent', orgRoute(async ({ tx, membership, request, reply }) => {
    const version = (request.body as { version?: unknown } | null)?.version;
    // The version the person READ, sent back: agreeing to words they were not shown is not consent.
    if (version !== REFERENCE_CONSENT_VERSION) {
      return reply.code(409).send({ error: 'The consent form has changed since this page opened. Reload the page and read it again.' });
    }
    await tx`insert into reference_consents (org_id, user_id, version)
      values (${membership.orgId}::uuid, ${membership.userId}::uuid, ${REFERENCE_CONSENT_VERSION})
      on conflict do nothing`;
    const [row] = await tx<{ accepted_at: Date }[]>`
      select accepted_at from reference_consents where user_id = ${membership.userId}::uuid and version = ${REFERENCE_CONSENT_VERSION}`;
    if (row === undefined) throw new Error('reference consent insert left no row');
    return reply.code(201).send({ version: REFERENCE_CONSENT_VERSION, accepted: true, acceptedAt: new Date(row.accepted_at).toISOString() });
  }));

  app.get('/v1/pinterest-links', orgRoute(async ({ tx, membership, request, reply }) => {
    const board = (request.query as { board?: unknown }).board;
    if (board !== undefined) {
      if (typeof board !== 'string' || !UUID.test(board)) return reply.code(400).send({ error: 'board is a board id' });
      const [b] = await tx`select 1 from reference_boards where id = ${board}::uuid`;
      if (b === undefined) return reply.code(404).send({ error: 'board not found' });
      const rows = await tx<LinkRow[]>`select id, kind, url, added_by, created_at from pinterest_links
        where reference_board_id = ${board}::uuid order by created_at, id`;
      return { links: rows.map((l) => linkJson(l, membership.userId)) };
    }
    const rows = await tx<LinkRow[]>`select id, kind, url, added_by, created_at from pinterest_links
      where reference_board_id is null and added_by = ${membership.userId}::uuid order by created_at, id`;
    return { links: rows.map((l) => linkJson(l, membership.userId)) };
  }));

  app.post('/v1/pinterest-links', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    // A pin.it link — what Pinterest's phone app copies — is followed to the pin or board it names.
    const link = await pinterestLinkFollowing(b['url'], followShortLink);
    if (!link.ok) return reply.code(400).send({ error: link.error });
    const board = b['board'] ?? null;
    if (board !== null) {
      if (typeof board !== 'string' || !UUID.test(board)) return reply.code(400).send({ error: 'board is a board id' });
      if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
      const [found] = await tx`select 1 from reference_boards where id = ${board}::uuid`;
      if (found === undefined) return reply.code(404).send({ error: 'board not found' });
    }
    const [row] = await tx<LinkRow[]>`
      insert into pinterest_links (org_id, added_by, reference_board_id, kind, url)
      values (${membership.orgId}::uuid, ${membership.userId}::uuid, ${board}, ${link.kind}, ${link.url})
      on conflict do nothing
      returning id, kind, url, added_by, created_at`;
    if (row === undefined) return reply.code(409).send({ error: 'That Pinterest link is already here.' });
    return reply.code(201).send(linkJson(row, membership.userId));
  }));

  app.delete('/v1/pinterest-links/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    const [row] = UUID.test(id) ? await tx<{ added_by: string; reference_board_id: string | null }[]>`
      select added_by, reference_board_id from pinterest_links where id = ${id}::uuid` : [];
    if (row === undefined) return reply.code(404).send({ error: 'link not found' });
    // A person's own tab is theirs alone; a board's links are the team's, as the board's pins are.
    const allowed = row.reference_board_id === null ? row.added_by === membership.userId : writer(membership);
    if (!allowed) return reply.code(403).send({ error: row.reference_board_id === null ? 'Only the person who kept this link removes it.' : READ_ONLY });
    await tx`delete from pinterest_links where id = ${id}::uuid`;
    return reply.code(204).send(undefined);
  }));
}
