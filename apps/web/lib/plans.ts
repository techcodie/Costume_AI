/**
 * PLANS & PRICING (preview36's "Plans & pricing", `renderPricing`), named and
 * not priced.
 *
 * The design priced three plans, gave each a storage, image-generation, script
 * and project limit, and drew your use against them with made-up figures. No
 * price and no limit is decided (decision D14), and nothing in the app is
 * charged or limited while it is in preview. So the page names the plans and
 * what each is to set a size for, shows your real use with no limit beside it,
 * and sends "Talk to us" to Customer care.
 *
 * No React here.
 */
export const PLANS = [
  { key: 'plus', name: 'Plus' },
  { key: 'gold', name: 'Gold' },
  { key: 'platinum', name: 'Platinum' },
] as const;

/** What each plan is to set a size for, in the design's order. */
export const PLAN_COVERS: readonly string[] = ['Storage for your files', 'Image generations', 'Scripts of your own', 'Productions'];

/** A size in bytes, as a person reads it. */
export function sizeLine(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(0, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
