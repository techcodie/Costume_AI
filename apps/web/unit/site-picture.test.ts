/**
 * A CMS PICTURE ON A PUBLIC PAGE THAT CANNOT BE SHOWN IS DROPPED, NOT DRAWN
 * BROKEN (lib/site-picture.ts). Its address answers 404 for a picture the CMS
 * never recorded and, from 0237, for one on the reference-only register — the
 * same answer, so the site learns it only when the address fails.
 */
import { describe, expect, it } from 'vitest';

import { pictureFailed, shownPicture } from '../lib/site-picture';

const WITHHELD = `/api/cms-image/${'a'.repeat(64)}`;
const OTHER = `/api/cms-image/${'b'.repeat(64)}`;

describe('a CMS picture on a public page', () => {
  it('has failed once it finished with no picture — what a withheld address leaves behind', () => {
    expect(pictureFailed({ complete: true, naturalWidth: 0 })).toBe(true);
  });

  it('has not failed when it drew, or while it is still loading: a slow picture is not a withheld one', () => {
    expect(pictureFailed({ complete: true, naturalWidth: 640 })).toBe(false);
    expect(pictureFailed({ complete: false, naturalWidth: 0 })).toBe(false);
  });

  it('is drawn until its address fails, and then nothing is drawn in its place', () => {
    expect(shownPicture(WITHHELD, null)).toBe(WITHHELD);
    expect(shownPicture(WITHHELD, WITHHELD)).toBeNull();
  });

  it('remembers the failure by the address, not as a flag: a different picture gets its own try', () => {
    expect(shownPicture(OTHER, WITHHELD)).toBe(OTHER);
  });
});
