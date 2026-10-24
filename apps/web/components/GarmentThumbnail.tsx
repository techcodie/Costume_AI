/**
 * A real, deterministic render of a garment — the same `merchGarmentSvg`
 * the customiser's own live preview and export already use — wherever a
 * design or product is represented in a list. Before this, every saved
 * -design card and product card showed either a flat colour dot or a
 * generic emoji; neither one is the garment, and a creative product's own
 * gallery of its users' work showing no actual work is the gap Phase 27's
 * visual audit ranked highest by impact.
 *
 * Deliberately NOT `merchGarmentDataUrl` (the `<img>`-ready data: URL the
 * customiser's canvas loads): that helper is guarded to return `''` under
 * `typeof window === 'undefined'` specifically because `window.btoa` does
 * not exist on the server, which would make every card a blank box on a
 * server-rendered page. `merchGarmentSvg` itself has no such dependency —
 * it is a pure string — so this component needs no `'use client'` and
 * renders identically wherever it is used.
 *
 * Region PRINTS are not drawn here on purpose: a thumbnail is a small,
 * synchronous, no-network render, and a region print's source is a real
 * remote image that would need per-card loading and failure states to
 * composite honestly. Region and garment COLOUR need no network call at
 * all — `merchGarmentSvg` already draws them — so a card shows the real
 * shape and the real colour story (the hero capability Phases 13/25/26
 * built) without a second rendering path for artwork.
 */
import { merchGarmentSvg, type MerchProductType, type MerchView, type RegionColors } from '../lib/merch-garments';

export function GarmentThumbnail({
  productType, hex, view = 'front', regionColors, className, testId,
}: {
  productType: MerchProductType;
  hex: string;
  view?: MerchView;
  regionColors?: RegionColors;
  className?: string;
  testId?: string;
}): React.ReactElement {
  const svg = merchGarmentSvg(productType, hex, view, regionColors);
  return (
    <span
      className={`garment-thumb${className !== undefined ? ` ${className}` : ''}`}
      aria-hidden="true"
      data-testid={testId}
      // eslint-disable-next-line react/no-danger -- a deterministic SVG string from this
      // codebase's own template function, never from user-supplied or remote content.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
