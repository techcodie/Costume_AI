/**
 * THE TWO VIDEO SHAPES, AND THE PLATFORM LIMITS THEY ARE MADE FOR.
 *
 * reel       9:16, 1080 x 1920 — Instagram Reels and YouTube Shorts. The app is
 *            filmed at 360 x 640 CSS pixels (under its 700 px phone breakpoint,
 *            so this IS the phone layout) at device scale 3.
 * landscape  16:9, 1920 x 1080 — YouTube and LinkedIn. 1280 x 720 at scale 1.5.
 *
 * The video size is the viewport times the scale, exactly. If Chrome hands the
 * recorder frames smaller than that, Playwright pads them with grey rather than
 * scaling them, so record.mts measures the first frame and refuses to go on
 * (guards.ts `frameProblem`) — continuing would produce a confidently broken
 * file.
 *
 * SAFE AREA: captions keep clear of the platforms' own controls. On a Reel or a
 * Short the bottom fifth carries the caption, buttons and the account name, and
 * the top carries the header; the insets below are fractions of the frame and
 * are deliberately generous. Check them on the first real post.
 */
import type { FormatId } from './tour';

export interface Size { readonly width: number; readonly height: number }

export interface Insets { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number }

export interface VideoFormat {
  readonly id: FormatId;
  /** CSS pixels the app lays out in. */
  readonly viewport: Size;
  readonly deviceScaleFactor: number;
  /** Pixels in the video file. Always viewport x scale. */
  readonly video: Size;
  /** Fractions of the frame that captions stay out of. */
  readonly safe: Insets;
  /** Phone emulation: overlay scrollbars and touch, as a phone has. */
  readonly isMobile: boolean;
  readonly hasTouch: boolean;
  /** Overlay type sizes, in CSS pixels of this viewport. */
  readonly type: { readonly caption: number; readonly cardTitle: number; readonly cardSubtitle: number; readonly label: number };
}

export const FORMATS: Readonly<Record<FormatId, VideoFormat>> = {
  reel: {
    id: 'reel',
    viewport: { width: 360, height: 640 },
    deviceScaleFactor: 3,
    video: { width: 1080, height: 1920 },
    safe: { top: 0.14, bottom: 0.22, left: 0.06, right: 0.06 },
    isMobile: true,
    hasTouch: true,
    type: { caption: 17, cardTitle: 34, cardSubtitle: 16, label: 13 },
  },
  landscape: {
    id: 'landscape',
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1.5,
    video: { width: 1920, height: 1080 },
    safe: { top: 0.06, bottom: 0.1, left: 0.05, right: 0.05 },
    isMobile: false,
    hasTouch: false,
    type: { caption: 26, cardTitle: 60, cardSubtitle: 24, label: 16 },
  },
};

/** Problems with a format's geometry; empty when it is sound. */
export function formatProblems(f: VideoFormat): string[] {
  const out: string[] = [];
  const w = f.viewport.width * f.deviceScaleFactor;
  const h = f.viewport.height * f.deviceScaleFactor;
  if (w !== f.video.width || h !== f.video.height) {
    out.push(`${f.id}: viewport x scale is ${w}x${h}, but the video is ${f.video.width}x${f.video.height}`);
  }
  // Playwright rounds a size down to even (`& ~1`) and VP8/H.264 4:2:0 need even sides.
  if (f.video.width % 2 !== 0 || f.video.height % 2 !== 0) out.push(`${f.id}: video sides must be even`);
  const { top, bottom, left, right } = f.safe;
  for (const [k, v] of Object.entries(f.safe)) {
    if (!(v >= 0 && v < 0.5)) out.push(`${f.id}: safe.${k} must be a fraction below one half`);
  }
  if (top + bottom >= 0.8 || left + right >= 0.8) out.push(`${f.id}: the safe area leaves too little room`);
  if (f.id === 'reel' && f.video.height <= f.video.width) out.push('reel: must be vertical');
  if (f.id === 'landscape' && f.video.width <= f.video.height) out.push('landscape: must be horizontal');
  if (f.video.width > 1920 && f.id === 'landscape') out.push('landscape: Instagram accepts at most 1920 px wide');
  return out;
}

/**
 * PLATFORM LIMITS, as data with where each came from (all read 19 Dec 2026).
 * Platforms change these; publish.mts re-checks them, and docs/promo-videos.md
 * says to re-read the pages before the first real post.
 */
export interface PlatformLimits {
  readonly minSeconds: number;
  readonly maxSeconds: number;
  readonly maxBytes: number;
  readonly containers: readonly string[];
  readonly source: string;
}

export const LIMITS: Readonly<Record<'youtubeShort' | 'youtube' | 'instagramReel' | 'linkedin', PlatformLimits>> = {
  /** A square or vertical upload of three minutes or less is treated as a Short. */
  youtubeShort: {
    minSeconds: 1, maxSeconds: 180, maxBytes: 256 * 1024 ** 3, containers: ['webm', 'mp4', 'mov'],
    source: 'https://support.google.com/youtube/answer/15424877',
  },
  youtube: {
    minSeconds: 1, maxSeconds: 12 * 3600, maxBytes: 256 * 1024 ** 3, containers: ['webm', 'mp4', 'mov'],
    source: 'https://developers.google.com/youtube/v3/docs/videos/insert',
  },
  /** MP4 or MOV, H.264 or HEVC, 23-60 fps, at most 1920 px wide, 3 s to 15 min, 300 MB. */
  instagramReel: {
    minSeconds: 3, maxSeconds: 15 * 60, maxBytes: 300 * 1024 ** 2, containers: ['mp4', 'mov'],
    source: 'https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media',
  },
  /** MP4, 3 s to 30 min, 75 KB to 500 MB. */
  linkedin: {
    minSeconds: 3, maxSeconds: 30 * 60, maxBytes: 500 * 1024 ** 2, containers: ['mp4'],
    source: 'https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/videos-api',
  },
};

/** The longest a reel may be planned at: under the Shorts limit with room for waits nobody can plan. */
export const REEL_PLAN_LIMIT_MS = 170_000;
