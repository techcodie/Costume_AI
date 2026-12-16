/**
 * GUESTS ARE CONFINED (D32) — Update 5, Prompt 6.
 *
 * Cast, crew, directors and producers invited to a production become guests
 * of its organisation. A guest's token reaches only the routes below; every
 * other route answers 403 with GUEST_REFUSED. test/guest-allowlist.test.ts
 * walks Fastify's route table with a guest's token, so a route added later
 * without a decision fails there.
 *
 * `/v1/files/:id/url` and `/v1/files/urls` (many at once, 10 Dec) are re-checked inside (routes/files.ts `guestMaySee`,
 * Prompt 8): only a file the guest uploaded, a look's review picture on their
 * production, or a picture in their Discussion group. Presign and confirm
 * take pictures for the guest's own space only (no production).
 */
export const GUEST_REFUSED = 'This part of the studio is not open to your role on this production.';

/** Route URL patterns (as Fastify registers them) a guest may reach. */
/* Update 5, Prompt 15d: `/v1/needs-me` — a production house's proposal waiting for its decision (Appendix J, J.2);
   every source inside it reads only the guest's own productions. */
const EXACT = new Set(['/v1/me', '/v1/roles', '/v1/events', '/v1/files/:id/url', '/v1/files/urls', '/v1/files/presign', '/v1/files/confirm', '/v1/needs-me',
  // Prompt 16: the switches' states (public anyway) and the one banner for everyone, which a guest may dismiss too.
  '/v1/features', '/v1/announcement', '/v1/announcement/dismiss',
  /* preview36 completion: Customer care is every role's. The care addresses (platform settings), the two
     requests — kept under this studio, with the guest as their author, read by nobody in it — the
     platform's training videos, and the state of a mail: a guest reads only a mail they sent (routes/mail.ts). */
  /* 0152: the calls a guest asked for, and the team's answer — their own rows only (routes/consult.ts). */
  '/v1/care', '/v1/care/messages', '/v1/care/calls', '/v1/care/calls/mine', '/v1/care/training-videos', '/v1/care/training-videos/:id/url', '/v1/mail/:id/status',
  /* …and the studio a guest is in: its id, name and whether it is demo data (orgs.source), which the demo
     banner asks on every page. A guest knows the id (their own header) and the name (/v1/me's orgName). */
  '/v1/orgs/current',
  /* 0165 · sir's CMS: every role's own place, phone and KYC documents, and the record of a page they opened
     (his Usage analytics counts cast, crew and directors too). Each reads and writes only the person themselves. */
  '/v1/me/place', '/v1/me/kyc', '/v1/events/page',
  /* 0191 · a class join link, opened by the person holding it: what it is, and joining. It is about the person, not
     the studio they are in now (like /v1/invitations/), and only a student account can join through it. */
  '/v1/students/invites/:token', '/v1/students/invites/:token/accept',
  /* 0191 · the studio switcher: the person's own memberships and a session in one of them. About the person, not
     the studio they are in now — a guest of a production who owns a studio of their own must be able to go back. */
  '/v1/me/studios', '/v1/me/studios/:orgId/switch',
  /* 0227 · sir's consent form for reference pictures: a guest's own mood boards (My mood boards) ask it before they
     work with pictures, and the watermark carries their name from it. It reads and writes only the person's own row. */
  '/v1/reference-consent']);
/* 0167 · sir's CMS, our content: the design library, the merchandise catalogue, the platform's components, the
   standard size charts and the measuring guide are studio tools, and are deliberately NOT here — a guest is
   confined to their production (routes/cms-content.ts). */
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
