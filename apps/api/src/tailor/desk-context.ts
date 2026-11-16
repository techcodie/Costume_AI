/**
 * THE WORKSHOP'S CONTEXT (Update 3, Prompt 4b, D8 = A) — the second kind of
 * caller this API has, and the only one that is not a member.
 *
 * A member issues an access link for a workshop; whoever opens it gets a
 * token that admits them to `/v1/tailor/*` and nowhere else. Everything below
 * mirrors org-context.ts and adds one setting:
 *
 *  1. The organisation is set first, so every lookup is inside the same RLS
 *     policy every other query obeys (0003).
 *  2. `app.current_vendor` is set second. The one policy on each of the
 *     workshop's own tables (0116) requires it as well as the org, and a
 *     member's transaction never sets it — `app.current_vendor()` raises rather
 *     than filters when it is unset, as `app.current_org()` does.
 *  3. The link is looked up on EVERY request, inside the transaction. A
 *     revoked link stops working on its next request, not when its two-hour
 *     token runs out.
 *
 * Rows in the shared tables a workshop may write (requests, messages, its
 * gallery, its tags, four columns of its own vendor row) keep the org policy
 * only; the routes filter on `vendor_id` explicitly, and the boundary tests in
 * `apps/api/test/tailor-desk.test.ts` cover each of them.
 */
import { createHash, randomBytes } from 'node:crypto';

import postgres from 'postgres';

import { ORG_SETTING, type OrgTx } from '../org-context.js';

/** The GUC the workshop tables' policies read through `app.current_vendor()` (0115). */
export const VENDOR_SETTING = 'app.current_vendor';

/** What a workshop's token carries. `kind` is what keeps it out of every member route. */
export interface WorkshopToken {
  kind: 'vendor';
  /** `vendor:<linkId>` — a subject no member token can have. */
  sub: string;
  orgId: string;
  vendorId: string;
  linkId: string;
}

export interface Workshop { orgId: string; vendorId: string; linkId: string }

/** Two hours, like a member's token. */
export const WORKSHOP_TOKEN_TTL_SECONDS = 2 * 60 * 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** 32 random bytes, base64url without padding: 43 characters. */
const SECRET = /^[A-Za-z0-9_-]{43}$/;

/**
 * A new link's secret and what is stored of it. The secret is returned to the
 * member who issued it, once; only its SHA-256 is written.
 */
export function newLinkSecret(): { secret: string; sha256: string } {
  const secret = randomBytes(32).toString('base64url');
  return { secret, sha256: sha256Hex(secret) };
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/**
 * `<org id>.<secret>` — the link names its organisation because no query can
 * run before one is set (0115 says why). Anything else is malformed, and a
 * malformed link is refused with exactly the reply an unknown one gets.
 */
export function parseLinkToken(token: unknown): { orgId: string; secret: string } | null {
  if (typeof token !== 'string' || token.length > 100) return null;
  const dot = token.indexOf('.');
  if (dot === -1) return null;
  const orgId = token.slice(0, dot);
  const secret = token.slice(dot + 1);
  return UUID.test(orgId) && SECRET.test(secret) ? { orgId, secret } : null;
}

export function linkToken(orgId: string, secret: string): string {
  return `${orgId}.${secret}`;
}

/** The link is gone or revoked: the token that named it no longer admits anyone. */
export class WorkshopLinkClosedError extends Error {
  constructor() {
    super('the workshop link is revoked or gone');
    this.name = 'WorkshopLinkClosedError';
  }
}

/**
 * Open a transaction as the workshop: organisation, then workshop, then the
 * live link — in that order, so the link lookup is itself inside the policy.
 */
export async function withWorkshopContext<T>(
  sql: postgres.Sql,
  workshop: Workshop,
  body: (tx: OrgTx, workshop: Workshop) => Promise<T>,
): Promise<T> {
  return sql.begin(async (tx) => {
    await tx`select set_config(${ORG_SETTING}, ${workshop.orgId}, true)`;
    await tx`select set_config(${VENDOR_SETTING}, ${workshop.vendorId}, true)`;
    // A retired workshop's links stop working too: retiring it is the member saying "not any more".
    const live = await tx<{ id: string }[]>`
      select l.id from vendor_access_links l join vendors v on v.id = l.vendor_id
      where l.id = ${workshop.linkId}::uuid and l.vendor_id = ${workshop.vendorId}::uuid
        and l.revoked_at is null and v.retired_at is null`;
    if (live.length === 0) throw new WorkshopLinkClosedError();
    return body(tx as OrgTx, workshop);
  }) as T;
}

/**
 * The one unauthenticated lookup: which live link this secret is, in the
 * organisation the link names. It records the use. `null` for anything that
 * is not a live link — the caller answers every such case the same way.
 */
export async function enterByLink(
  sql: postgres.Sql,
  orgId: string,
  secret: string,
): Promise<{ vendorId: string; linkId: string; vendorName: string } | null> {
  return sql.begin(async (tx) => {
    await tx`select set_config(${ORG_SETTING}, ${orgId}, true)`;
    const [link] = await tx<{ id: string; vendor_id: string; vendor_name: string }[]>`
      update vendor_access_links l set last_used_at = now()
      from vendors v
      where l.token_sha256 = ${sha256Hex(secret)} and l.revoked_at is null and v.id = l.vendor_id and v.retired_at is null
      returning l.id, l.vendor_id, v.name as vendor_name`;
    return link === undefined ? null : { vendorId: link.vendor_id, linkId: link.id, vendorName: link.vendor_name };
  }) as Promise<{ vendorId: string; linkId: string; vendorName: string } | null>;
}
