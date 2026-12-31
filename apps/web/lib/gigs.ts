/**
 * FREELANCE GIGS (preview36 layers 34 and 36, "Leads" and the gig page): work
 * a designer or a studio posts for freelancers, tailors and studios to take
 * up.
 *
 * Shared across studios since Update 5, Prompt 9 (the server's leads and
 * public_leads). `Gig` is the shape a browser kept before (`org:<orgId>:gigs`),
 * read only to move it to the server, where it arrives unpublished. No React here.
 */

export const GIGS_COLLECTION = 'gigs';

/** preview36's `LEAD_CATS`. */
export const GIG_CATEGORIES = [
  'Graphic designers', 'Surface designers', 'Stylists', 'Pattern makers', 'Video editors', 'Social media management', 'Illustrators', 'Tailors', 'Other', 'Embroidery artists', 'Fabric suppliers', 'Jewellery makers',
] as const;

/** A lead is a wish list or a real requirement (0258). */
export type LeadKind = 'wish' | 'real';

/** His seven needs, each the category a lead keeps for it. */
export const LEAD_NEEDS: readonly { category: (typeof GIG_CATEGORIES)[number]; label: string }[] = [
  { category: 'Tailors', label: 'Tailor' }, { category: 'Embroidery artists', label: 'Embroidery artist' }, { category: 'Pattern makers', label: 'Pattern maker' },
  { category: 'Stylists', label: 'Stylist' }, { category: 'Illustrators', label: 'Illustrator' }, { category: 'Fabric suppliers', label: 'Fabric supplier' },
  { category: 'Jewellery makers', label: 'Jewellery maker' },
];
export const needLabel = (category: string): string => LEAD_NEEDS.find((n) => n.category === category)?.label ?? category;
export const LEAD_CITIES: readonly string[] = ['Mumbai', 'Delhi NCR', 'Jaipur', 'Kolkata', 'Chennai', 'Hyderabad', 'Bengaluru', 'Pune', 'Surat'];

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
