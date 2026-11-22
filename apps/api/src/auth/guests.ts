/**
 * GUESTS ARE CONFINED (D32) — Update 5, Prompt 6.
 *
 * Cast, crew, directors and producers invited to a production become guests
 * of its organisation. A guest's token reaches only the routes below; every
 * other route answers 403 with GUEST_REFUSED. test/guest-allowlist.test.ts
 * walks Fastify's route table with a guest's token, so a route added later
 * without a decision fails there.
 *
 * `/v1/files/:id/url` is re-checked inside (routes/files.ts `guestMaySee`,
 * Prompt 8): only a file the guest uploaded, a look's review picture on their
 * production, or a picture in their Discussion group. Presign and confirm
 * take pictures for the guest's own space only (no production).
 */
export const GUEST_REFUSED = 'This part of the studio is not open to your role on this production.';

/** Route URL patterns (as Fastify registers them) a guest may reach. */
/* Update 5, Prompt 15d: `/v1/needs-me` — a production house's proposal waiting for its decision (Appendix J, J.2);
   every source inside it reads only the guest's own productions. */
const EXACT = new Set(['/v1/me', '/v1/roles', '/v1/events', '/v1/files/:id/url', '/v1/files/presign', '/v1/files/confirm', '/v1/needs-me',
  // Prompt 16: the switches' states (public anyway) and the one banner for everyone, which a guest may dismiss too.
  '/v1/features', '/v1/announcement', '/v1/announcement/dismiss']);
const PREFIXES = ['/v1/auth/', '/v1/notifications', '/v1/portal/', '/v1/look-reviews', '/v1/discussion', '/v1/invitations/'];

export function guestMayReach(url: string): boolean {
  return EXACT.has(url) || PREFIXES.some((p) => url.startsWith(p));
}

/** A person's role in an organisation, remembered for 60 seconds. */
export class MembershipRoles {
  private readonly seen = new Map<string, { role: string | null; until: number }>();
  constructor(private readonly read: (userId: string, orgId: string) => Promise<string | null>, private readonly now: () => number = () => Date.now()) {}

  async of(userId: string, orgId: string): Promise<string | null> {
    const key = `${userId}:${orgId}`;
    const at = this.now();
    const hit = this.seen.get(key);
    if (hit !== undefined && hit.until > at) return hit.role;
    const role = await this.read(userId, orgId);
    this.seen.set(key, { role, until: at + 60_000 });
    if (this.seen.size > 10_000) this.seen.delete(this.seen.keys().next().value as string);
    return role;
  }
}
