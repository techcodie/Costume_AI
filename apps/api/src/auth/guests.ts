/**
 * GUESTS ARE CONFINED (D32) — Update 5, Prompt 6.
 *
 * Cast, crew, directors and producers invited to a production become guests
 * of its organisation. A guest's token reaches only the routes below; every
 * other route answers 403 with GUEST_REFUSED. test/guest-allowlist.test.ts
 * walks Fastify's route table with a guest's token, so a route added later
 * without a decision fails there.
 *
 * `/v1/files/:id/url` is NOT here yet, though the prompt lists it: it must be
 * re-checked inside (only files attached to what a guest may see), and that
 * check arrives with the portals (Prompt 8). Until then a guest cannot open a
 * file, which is the safe direction to be wrong in.
 */
export const GUEST_REFUSED = 'This part of the studio is not open to your role on this production.';

/** Route URL patterns (as Fastify registers them) a guest may reach. */
const EXACT = new Set(['/v1/me', '/v1/roles', '/v1/events']);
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
