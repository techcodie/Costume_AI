/**
 * A WORKSHOP'S ACCESS LINKS, issued by a member — PROPOSAL, Update 3, Prompt 4b
 * (D8 = A). Migration 0115.
 *
 *   GET    /v1/vendors/:id/access-links      the links, by label, with their dates and state
 *   POST   /v1/vendors/:id/access-links      issue one: { label } → the link, ONCE
 *   DELETE /v1/vendor-access-links/:id       revoke one
 *
 * The secret is returned once, in the reply to the issue. Only its SHA-256 is
 * stored, so nothing here can show a link again: a lost link is revoked and a
 * new one issued. A viewer can read the list and can do neither.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { UUID, unknownFields } from '../library.js';
import type { OrgTx } from '../org-context.js';
import { linkToken, newLinkSecret } from '../tailor/desk-context.js';

interface LinkRow {
  id: string; label: string; created_at: Date | string; last_used_at: Date | string | null;
  revoked_at: Date | string | null; created_by_name: string | null; revoked_by_name: string | null;
}

const iso = (v: Date | string | null): string | null => (v === null ? null : v instanceof Date ? v.toISOString() : String(v));

function toLink(r: LinkRow): Record<string, unknown> {
  return {
    id: r.id, label: r.label, createdAt: iso(r.created_at), createdBy: r.created_by_name,
    lastUsedAt: iso(r.last_used_at), revokedAt: iso(r.revoked_at), revokedBy: r.revoked_by_name,
    state: r.revoked_at === null ? 'live' : 'revoked',
  };
}

const LINK_SELECT = `
  select l.id, l.label, l.created_at, l.last_used_at, l.revoked_at,
         coalesce(nullif(btrim(u.display_name), ''), split_part(u.email, '@', 1)) as created_by_name,
         coalesce(nullif(btrim(r.display_name), ''), split_part(r.email, '@', 1)) as revoked_by_name
  from vendor_access_links l
  left join users u on u.id = l.created_by
  left join users r on r.id = l.revoked_by`;

/** Newest first, by this query's own ORDER BY. */
async function linksOf(tx: OrgTx, vendorId: string): Promise<LinkRow[]> {
  return tx.unsafe<LinkRow[]>(`${LINK_SELECT} where l.vendor_id = $1::uuid order by l.created_at desc, l.id desc`, [vendorId]);
}

export function registerVendorAccess(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/vendors/:id/access-links', orgRoute(async ({ tx, request, reply }) => {
    const vendorId = (request.params as { id: string }).id;
    if (!UUID.test(vendorId)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${vendorId}::uuid`;
    if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    return { links: (await linksOf(tx, vendorId)).map(toLink) };
  }));

  app.post('/v1/vendors/:id/access-links', orgRoute(async ({ tx, membership, request, reply }) => {
    if (membership.role === 'viewer') return reply.code(403).send({ error: 'a viewer cannot issue a workshop link' });
    const vendorId = (request.params as { id: string }).id;
    if (!UUID.test(vendorId)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['label']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const label = typeof body['label'] === 'string' ? body['label'].trim() : '';
    if (label === '' || label.length > 80) {
      return reply.code(400).send({ error: 'Say where the link is going, in up to 80 characters — for example "Sent to the master tailor on WhatsApp".' });
    }
    const [v] = await tx<{ id: string; retired_at: Date | string | null }[]>`
      select id, retired_at from vendors where id = ${vendorId}::uuid`;
    if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    if (v.retired_at !== null) return reply.code(409).send({ error: 'This workshop is retired; a link to it would not open.' });
    const { secret, sha256 } = newLinkSecret();
    const [row] = await tx<{ id: string }[]>`
      insert into vendor_access_links (org_id, vendor_id, token_sha256, label, created_by)
      values (${membership.orgId}::uuid, ${vendorId}::uuid, ${sha256}, ${label}, ${membership.userId}::uuid)
      returning id`;
    if (row === undefined) throw new Error('impossible: the link insert returned no row');
    const [link] = await tx.unsafe<LinkRow[]>(`${LINK_SELECT} where l.id = $1::uuid`, [row.id]);
    if (link === undefined) throw new Error('impossible: the link just written is not readable');
    const token = linkToken(membership.orgId, secret);
    // The ONLY reply that carries the secret. The web tier makes the full URL from its own host.
    return reply.code(201).send({ link: toLink(link), token, path: `/tailor/enter?t=${encodeURIComponent(token)}` });
  }));

  app.delete('/v1/vendor-access-links/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (membership.role === 'viewer') return reply.code(403).send({ error: 'a viewer cannot revoke a workshop link' });
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'link id must be a uuid' });
    // Revoked once; a second revoke changes nothing and says so by returning the same row.
    await tx`
      update vendor_access_links set revoked_at = now(), revoked_by = ${membership.userId}::uuid
      where id = ${id}::uuid and revoked_at is null`;
    const [link] = await tx.unsafe<LinkRow[]>(`${LINK_SELECT} where l.id = $1::uuid`, [id]);
    if (link === undefined) return reply.code(404).send({ error: 'link not found' });
    return { link: toLink(link) };
  }));
}
