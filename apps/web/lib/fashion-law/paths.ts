/**
 * Where the page reaches the law library's API (lib/fashion-law/contract.ts): through the app's own proxies, which
 * attach the session. JSON under /api/fashion-law/*; a picture's bytes through their own routes, because the JSON
 * proxy reads JSON.
 */

export const LAW_API = '/api/fashion-law';

/** A picture a person added to their dossier or a matter (GET /v1/fashion-law/images/:sha), only one of their own. */
export function lawImageSrc(sha: string): string {
  return `/api/fashion-law-image/${encodeURIComponent(sha)}`;
}

/** A picture in a dossier sent for review, for the reviewer in sir's CMS (Consult us ▸ Design reviews). */
export function lawReviewImageSrc(reviewId: string, sha: string): string {
  return `/api/law-review-image/${encodeURIComponent(reviewId)}/${encodeURIComponent(sha)}`;
}

/** The list of laws the Students workspace's Fashion Laws kept before the library: the class's official sources. */
export const LAW_SOURCES_HREF = '/students/laws/sources';
