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
 *
 *      SMALL IS NOT ENOUGH ON ITS OWN. "A screenplay is 12pt throughout" is a
 *      proxy, and it came apart on a script that sets every scene heading as a
 *      9pt label ("Scene 12  DAY 3  <location>") over 12pt body text: the rule
 *      removed every heading and the script parsed as ONE scene. The premise
 *      the rule needs is PAGE FURNITURE, and furniture is two things at once:
 *
 *        - IN THE MARGIN. Its box lies wholly within the page's top or bottom
 *          inch, the margin a screenplay page keeps clear of body text.
 *        - OUTSIDE THE TEXT BLOCK. Its box lies wholly above or wholly below
 *          every body-sized run in the document, ALL pages taken together — a
 *          heading that is the last line of a short page is still inside the
 *          block a full page defines.
 *
 *      Either alone deletes headings. The block alone took every heading that
 *      opens a page, wherever each page opened on a heading: nothing body-sized
 *      sat above them anywhere. The margin alone takes a heading in a document
 *      whose body runs into the margin — which the block then covers. Both
 *      hold for the recipient footer. A body-sized line in a margin (a title
 *      page's contact block, a page number) widens the block, so the error
 *      falls on KEEPING a footer line, never on deleting a heading.
 */

/** A run this much larger than the modal body size is not body text. */
const OVERSIZE_RATIO = 1.8;

/** Angles within this many radians (~2 degrees) count as the same direction. */
const ANGLE_TOLERANCE = 0.035;

/** A run spanning this share of the page width is across the page, not in it. */
const WIDE_SPAN_RATIO = 0.6;

/** A run this much smaller than the modal body size is not body text. */
const UNDERSIZE_RATIO = 0.85;

/** A screenplay page's top and bottom margin, one inch, in points. */
const MARGIN_BAND = 72;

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
 *
 * `sizeByDocument`: a WIDE run must also be larger than the document's body
 * text, not only its page's. A page that is mostly small notes has a small
 * mode, and a long scene heading there was wide and "large" and was removed.
 * Set only for a parse given heading hints, so that no other parse moves.
 */
export function partitionWatermarks(items: PositionedItem[], sizeByDocument = false): WatermarkReport {
  if (isDisabled('watermark:removal')) return { kept: items, removed: [] };
  const kept: PositionedItem[] = [];
  const removed: PositionedItem[] = [];

  const byPage = new Map<number, PositionedItem[]>();
  for (const item of items) {
    const bucket = byPage.get(item.page) ?? [];
    bucket.push(item);
    byPage.set(item.page, bucket);
  }

  const pages = [...byPage.values()].map((pageItems) => {
    // The page's own baselines, not an assumed 0: a landscape insert that has
    // already been rotation-normalised is uniformly non-zero and entirely
    // legitimate.
    const dominantAngle = modal(
      pageItems.map((i) => i.angle ?? 0),
      ANGLE_TOLERANCE,
    ) ?? 0;
    // Only runs with a height. pdf.js reports whitespace runs at height 0, and
    // on a page where the spaces outnumber any one text size the mode WAS 0:
    // every visible run then counted as oversize and the whole page went —
    // a cover page that also opened the script lost its first scene heading.
    const bodySize = modal(
      pageItems.filter((i) => i.height > 0
        && Math.abs((i.angle ?? 0) - dominantAngle) <= ANGLE_TOLERANCE)
        .map((i) => i.height),
      0.5,
    ) ?? 12;
    const pageWidth = pageItems.reduce((max, i) => Math.max(max, i.x + i.width), 0);
    return { pageItems, dominantAngle, bodySize, pageWidth };
  });

  // The text block: from the top of the highest body-sized run to the
  // baseline of the lowest, over every page. y is a baseline measured from
  // the top, so a run's box is [y - height, y].
  let blockTop = Number.POSITIVE_INFINITY;
  let blockBottom = Number.NEGATIVE_INFINITY;
  for (const { pageItems, dominantAngle, bodySize } of pages) {
    for (const item of pageItems) {
      const onAngle = Math.abs((item.angle ?? 0) - dominantAngle) <= ANGLE_TOLERANCE;
      const bodySized = item.height >= bodySize * UNDERSIZE_RATIO
        && item.height <= bodySize * OVERSIZE_RATIO;
      if (!onAngle || !bodySized) continue;
      blockTop = Math.min(blockTop, item.y - item.height);
      blockBottom = Math.max(blockBottom, item.y);
    }
  }
  // No body text anywhere: nothing to be outside of, so small means furniture
  // as it always did.
  const outsideBlock = (item: PositionedItem): boolean =>
    blockTop > blockBottom || item.y < blockTop || item.y - item.height > blockBottom;
  // A format that does not know its page height cannot place a bottom margin,
  // so only the top one is tested there.
  const inMargin = (item: PositionedItem): boolean =>
    item.y <= MARGIN_BAND
    || (item.pageHeight !== undefined && item.y - item.height >= item.pageHeight - MARGIN_BAND);
  const furniture = (item: PositionedItem): boolean => inMargin(item) && outsideBlock(item);

  const documentSize = sizeByDocument
    ? modal(items.filter((i) => i.height > 0).map((i) => i.height), 0.5) ?? 0
    : 0;
  for (const { pageItems, dominantAngle, bodySize, pageWidth } of pages) {
    for (const item of pageItems) {
      const angle = item.angle ?? 0;
      const offAngle = Math.abs(angle - dominantAngle) > ANGLE_TOLERANCE;
      const oversize = item.height > bodySize * OVERSIZE_RATIO;
      const wide = pageWidth > 0 && item.width > pageWidth * WIDE_SPAN_RATIO;
      // Width alone is not enough — a long line of action is wide too. It has
      // to be wide AND set larger than the body.
      // Small AND page furniture: see SMALL IS NOT ENOUGH above.
      const undersize = item.height > 0 && item.height < bodySize * UNDERSIZE_RATIO
        && furniture(item);
      if (offAngle || oversize || undersize || (wide && item.height > Math.max(bodySize, documentSize) * 1.2)) {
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
  sizeByDocument = false,
): PositionedItem[] {
  const { kept, removed } = partitionWatermarks(items, sizeByDocument);
  if (removed.length > 0 && onWarning) {
    // Each sample is DOCUMENT TEXT — a production's name, a recipient's name
    // on an "Issued to" line — so each is double-quoted, the one form the
    // redactor's quoted() destroys. Unquoted, --redact printed it in clear.
    const sample = [...new Set(removed.map((r) => r.text.trim()).filter(Boolean))]
      .slice(0, 3)
      .map((text) => `"${text.replace(/"/g, "'")}"`)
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
