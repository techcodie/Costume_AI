/**
 * A TAILOR'S OWN ACCOUNT KEEPS ITS WORKSHOP'S DESK (D34) — preview36
 * completion, 23 November 2026. Migration 0137.
 *
 * The desk opens from a studio's link (desk-context.ts). A tailor signed in to
 * their own account who opens that link may keep the desk on the account,
 * once; afterwards the account opens it without the link. Every function here
 * is handed the SIGNED-IN person's id by the route, never an id from a body.
 *
 *  - `claimDesk` runs inside the link's organisation, as `enterByLink` does —
 *    the link names its organisation, so the lookup is inside the policy every
 *    other query obeys — and refuses a link that is not live, or one another
 *    account already keeps.
 *  - `desksOf` reads the person's claims across studios through
 *    app.workshop_desks_of (SECURITY DEFINER): only claims on live links of
 *    workshops not retired.
 *  - A desk opened from the account is the SAME token the link gives (same
 *    link id): the desk's live-link check on every request applies unchanged,
 *    so revoking the link or retiring the workshop closes this way in too.
 */
import postgres from 'postgres';

import { ORG_SETTING, type OrgTx } from '../org-context.js';
import { sha256Hex, withWorkshopContext, type Workshop } from './desk-context.js';
import { readCards, type RequestCard } from './requests.js';

export interface KeptDesk { orgId: string; orgName: string; linkId: string; vendorId: string; workshop: string; claimedAt: string }

export type ClaimResult =
  | { ok: true; desk: { linkId: string; vendorId: string; workshop: string } }
  | { ok: false; reason: 'link' | 'taken' };

/** Keep the live link this secret is, in the organisation it names, on this person's account. */
export async function claimDesk(sql: postgres.Sql, userId: string, orgId: string, secret: string): Promise<ClaimResult> {
  return sql.begin(async (tx) => {
    await tx`select set_config(${ORG_SETTING}, ${orgId}, true)`;
    const [link] = await tx<{ id: string; vendor_id: string; vendor_name: string }[]>`
      select l.id, l.vendor_id, v.name as vendor_name from vendor_access_links l join vendors v on v.id = l.vendor_id
      where l.token_sha256 = ${sha256Hex(secret)} and l.revoked_at is null and v.retired_at is null`;
    if (link === undefined) return { ok: false, reason: 'link' } as const;
    // One account per link (0137's unique index): a second account is refused, the same account again is a no-op.
    await tx`insert into workshop_desk_claims (org_id, link_id, user_id) values (${orgId}, ${link.id}::uuid, ${userId}::uuid)
      on conflict (link_id) do nothing`;
    const [kept] = await tx<{ user_id: string }[]>`select user_id from workshop_desk_claims where link_id = ${link.id}::uuid`;
    if (kept?.user_id !== userId) return { ok: false, reason: 'taken' } as const;
    await tx`update vendor_access_links set last_used_at = now() where id = ${link.id}::uuid`;
    return { ok: true, desk: { linkId: link.id, vendorId: link.vendor_id, workshop: link.vendor_name } } as const;
  }) as Promise<ClaimResult>;
}

/** The desks this person keeps, across studios — only live links of active workshops. */
export async function desksOf(sql: postgres.Sql, userId: string): Promise<KeptDesk[]> {
  const rows = await sql<{ org_id: string; org_name: string; link_id: string; vendor_id: string; workshop: string; claimed_at: Date }[]>`
    select org_id, org_name, link_id, vendor_id, workshop, claimed_at from app.workshop_desks_of(${userId}::uuid)`;
  return rows.map((r) => ({
    orgId: r.org_id, orgName: r.org_name, linkId: r.link_id, vendorId: r.vendor_id, workshop: r.workshop, claimedAt: new Date(r.claimed_at).toISOString(),
  }));
}

/** Record that the desk was opened, as opening the link does: the studio's list of links shows when each was last used. */
export async function touchLink(sql: postgres.Sql, desk: Workshop): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select set_config(${ORG_SETTING}, ${desk.orgId}, true)`;
    await tx`update vendor_access_links set last_used_at = now() where id = ${desk.linkId}::uuid`;
  });
}

/** What each kept desk was sent: its inbox, read AS that workshop (desk-context.ts), newest activity first. */
export async function requestsOf(sql: postgres.Sql, desk: Workshop): Promise<RequestCard[]> {
  return withWorkshopContext(sql, desk, (tx: OrgTx, w) => readCards(tx, 'r.vendor_id = $1::uuid', [w.vendorId]));
}
