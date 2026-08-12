import type { PositionedItem } from './lines.js';
import { isDisabled } from '../mutation.js';

/**
 * Watermark removal, by GEOMETRY.
 *
 * Pre-production scripts under NDA are almost always watermarked, and the
 * watermark is TEXT in the PDF — not an image. Left in, a diagonal
 * "CONFIDENTIAL" set across the body clusters into whichever body line its
 * baseline lands nearest, corrupting that line's text, its x, and its xEnd. It
 * also forms its own column in the margin histogram and competes for a body
 * role. So removal runs BEFORE line reconstruction, for the same reason
 * title-page detection runs before margin analysis.
 *
 * NO KEYWORD LIST. The words vary — "CONFIDENTIAL", "DRAFT", a distributor's
 * name, a recipient's name, a date, a serial number — and a list only catches
 * the ones we thought of. Every signal here is positional or typographic:
 *
 *   1. ANGLE. Body text is all at one angle. A run set at a different angle is
 *      not body text, whatever it says. This is the strongest signal and the
 *      only one that needs no thresholds.
 *   2. SIZE. A run far larger than the page's modal body size.
 *   3. SPAN. A run whose box crosses most of the page width at a y where body
 *      text also sits — it is over the text, not part of it.
 *
 *   4. UNDERSIZE. The per-page recipient footer — "Issued to <name>, do not
 *      distribute" — is horizontal and near body-sized, so signals 1 to 3 miss
 *      it, and it differs on every page so the repetition rule misses it too.
 *      It is, however, set SMALLER than the body, as footers almost always
 *      are. A screenplay is monospaced 12pt throughout, so anything
 *      meaningfully under the modal size is not body text.
 *
 *      Two position-based attempts at this failed first, and both failed the
 *      same way: a scene heading at the foot of a page is geometrically
 *      indistinguishable from a one-line footer. "Isolated line at a page
 *      edge" deleted a real heading; "below the 1-inch bottom margin" deleted
 *      the last body line of every full page, because a 55-line page puts its
 *      last baseline at 727pt and the margin starts at 720.
 *
 *      KNOWN LIMIT: a footer set at exactly body size is not caught here. It
 *      would need the repetition rule, which a per-page recipient name defeats
 *      by design.
 */

/** A run this much larger than the modal body size is not body text. */
const OVERSIZE_RATIO = 1.8;

/** Angles within this many radians (~2 degrees) count as the same direction. */
const ANGLE_TOLERANCE = 0.035;

/** A run spanning this share of the page width is across the page, not in it. */
const WIDE_SPAN_RATIO = 0.6;

/** A run this much smaller than the modal body size is not body text. */
const UNDERSIZE_RATIO = 0.85;

export interface WatermarkReport {
  kept: PositionedItem[];
  removed: PositionedItem[];
}

function modal(values: number[], bucket: number): number | null {
  if (values.length === 0) return null;
  const counts = new Map<number, number>();
  for (const value of values) {
    const key = Math.round(value / bucket);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best: number | null = null;
  let bestCount = 0;
  for (const [key, count] of counts) {
    if (count > bestCount) {
      best = key;
      bestCount = count;
    }
  }
  return best === null ? null : best * bucket;
}

/**
 * Split watermark runs out of the item stream.
 *
 * Returns the survivors plus what was dropped, so the caller can warn with a
 * count. A user whose script came back short deserves to know we removed
 * something, and what kind of something.
 */
export function partitionWatermarks(items: PositionedItem[]): WatermarkReport {
  if (isDisabled('watermark:removal')) return { kept: items, removed: [] };
  const kept: PositionedItem[] = [];
  const removed: PositionedItem[] = [];

  const byPage = new Map<number, PositionedItem[]>();
  for (const item of items) {
    const bucket = byPage.get(item.page) ?? [];
    bucket.push(item);
    byPage.set(item.page, bucket);
  }

  for (const pageItems of byPage.values()) {
    // The page's own baselines, not an assumed 0: a landscape insert that has
    // already been rotation-normalised is uniformly non-zero and entirely
    // legitimate.
    const dominantAngle = modal(
      pageItems.map((i) => i.angle ?? 0),
      ANGLE_TOLERANCE,
    ) ?? 0;
    const bodySize = modal(
      pageItems.filter((i) => Math.abs((i.angle ?? 0) - dominantAngle) <= ANGLE_TOLERANCE)
        .map((i) => i.height),
      0.5,
    ) ?? 12;
    const pageWidth = pageItems.reduce((max, i) => Math.max(max, i.x + i.width), 0);
    for (const item of pageItems) {
      const angle = item.angle ?? 0;
      const offAngle = Math.abs(angle - dominantAngle) > ANGLE_TOLERANCE;
      const oversize = item.height > bodySize * OVERSIZE_RATIO;
      const wide = pageWidth > 0 && item.width > pageWidth * WIDE_SPAN_RATIO;
      // Width alone is not enough — a long line of action is wide too. It has
      // to be wide AND set larger than the body.
      const undersize = item.height > 0 && item.height < bodySize * UNDERSIZE_RATIO;
      if (offAngle || oversize || undersize || (wide && item.height > bodySize * 1.2)) {
        removed.push(item);
      } else {
        kept.push(item);
      }
    }
  }

  return { kept, removed };
}

export function removeWatermarks(
  items: PositionedItem[],
  onWarning?: (w: { code: 'watermark_detected'; message: string; severity: 'info' }) => void,
): PositionedItem[] {
  const { kept, removed } = partitionWatermarks(items);
  if (removed.length > 0 && onWarning) {
    const sample = [...new Set(removed.map((r) => r.text.trim()).filter(Boolean))]
      .slice(0, 3)
      .join(', ');
    onWarning({
      code: 'watermark_detected',
      message:
        `Removed ${removed.length} watermark text run(s) before layout analysis` +
        `${sample ? ` (e.g. ${sample})` : ''}. They were set at an angle, or far larger than ` +
        'the body text, and would otherwise have corrupted the lines they cross.',
      severity: 'info',
    });
  }
  return kept;
}
