/**
 * A CMS PICTURE ON A PUBLIC PAGE THAT CANNOT BE SHOWN IS DROPPED, NOT DRAWN BROKEN.
 *
 * A page keeps a picture as /api/cms-image/<sha> (0174). That address answers 404 for a picture the CMS never
 * recorded and, from 0237, for one on 0227's reference-only register: the same answer, so the public is not told
 * which. The site cannot know beforehand, so it learns when the address fails, and then draws nothing in its place
 * (components/site/SitePicture.tsx).
 */

/** A picture that has finished and has no pixels failed: its address answered with something that is not a picture. */
export function pictureFailed(img: { complete: boolean; naturalWidth: number }): boolean {
  return img.complete && img.naturalWidth === 0;
}

/**
 * The address to draw, or null to draw nothing. The failure is remembered BY ITS ADDRESS, not as a flag: a picture
 * changed to another one gets its own try, and the failed one stays dropped.
 */
export function shownPicture(src: string, failed: string | null): string | null {
  return failed === src ? null : src;
}

/** What the CMS's own editors say in a picture's place once its address has failed: the site draws nothing there. */
export const GONE_LINE = 'Not shown on the site: this picture\'s address does not open.';
