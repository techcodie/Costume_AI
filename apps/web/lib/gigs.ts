/**
 * FREELANCE GIGS (preview36 layers 34 and 36, "Leads" and the gig page): work
 * a designer or a studio posts for freelancers, tailors and studios to take
 * up.
 *
 * A gig board is shared across organisations by nature, and nothing is yet
 * (decision D15). So until it is, the board holds the gigs you post, kept in
 * this browser under the organisation (`org:<orgId>:gigs`), and it says that
 * nobody else sees them and that nobody can apply yet.
 *
 * Every gig has an id minted when it is posted; a reference picture is a file
 * kept in this browser, by its id. No React here.
 */

export const GIGS_COLLECTION = 'gigs';

/** preview36's `LEAD_CATS`. */
export const GIG_CATEGORIES = [
  'Graphic designers', 'Surface designers', 'Stylists', 'Pattern makers', 'Video editors', 'Social media management', 'Illustrators', 'Tailors', 'Other',
] as const;

export interface Gig {
  id: string;
  title: string;
  category: string;
  /** As typed: "₹25,000", "₹6,500 a day". */
  budget: string;
  /** YYYY-MM-DD, or ''. */
  neededBy: string;
  /** A city, or "Remote". */
  place: string;
  brief: string;
  needs: string[];
  deliverables: string[];
  refs: string[];
  contact: { name: string; role: string; email: string; phone: string };
  postedAt: string;
}

/** One entry per non-empty line, trimmed. */
export function linesOf(text: string): string[] {
  return text.split('\n').map((l) => l.trim()).filter((l) => l !== '');
}

/** "just now", "5 hours ago", "3 days ago". */
export function postedAgo(iso: string, now: number): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const hours = Math.round((now - t) / 3_600_000);
  if (hours < 1) return 'just now';
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}
