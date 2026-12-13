/**
 * Sir's 14 December Influencers group as his file draws it first (his `INF`, line ~1078): four planned pages, each
 * with what it will hold. ComingSoon.tsx draws them; the e2e spec reads the same words.
 */
export type SoonKey = 'infl' | 'inscr' | 'incp' | 'incv';

/** His four, word for word: the title, what it is, and what it will hold. */
export const SOON: Readonly<Record<SoonKey, { title: string; line: string; items: readonly string[] }>> = {
  infl: {
    title: 'Registered influencers',
    line: 'Influencer profiles, follower reach, niche, city, verification and payout details.',
    items: ['Profile and social handles', 'Reach, niche and audience city', 'Verification and agreement status', 'Payout account'],
  },
  inscr: {
    title: 'Influencer scripts',
    line: 'Briefs and scripts sent to influencers, with approvals before posting.',
    items: ['Script templates by campaign', 'Version history and approvals', 'Do and don’t list for each brand', 'Post links once live'],
  },
  incp: {
    title: 'Influencer coupons',
    line: 'Unique coupon codes per influencer, with limits and expiry.',
    items: ['Code generator per influencer', 'Discount, minimum order and expiry', 'Usage limit and which products', 'Pause or retire a code'],
  },
  incv: {
    title: 'Influencer conversions',
    line: 'What each influencer brings in: clicks, sign-ups, orders and revenue.',
    items: ['Clicks to sign-ups to orders', 'Revenue and commission per influencer', 'Best performing coupons', 'Payout due this month'],
  },
};
