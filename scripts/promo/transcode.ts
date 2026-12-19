/**
 * WEBM TO MP4, for the two platforms that refuse WebM.
 *
 * The recorder writes VP8 WebM because that is the only video encoder in the
 * ffmpeg Playwright ships (its build has libvpx and png, nothing else). YouTube
 * takes WebM as it is. Instagram Reels (MP4 or MOV, H.264 or HEVC, AAC audio)
 * and LinkedIn (MP4) do not, so those two need a full ffmpeg — which this
 * machine does not have, and installing one is a decision for sir
 * (docs/promo-videos.md). Without it publish.mts refuses those two and says why.
 *
 * Found through FFMPEG_PATH, else `ffmpeg` on PATH, and checked for the two
 * encoders by asking it, not by its name: Playwright's own ffmpeg is also
 * called ffmpeg and cannot do this.
 */
import { accessSync, constants } from 'node:fs';
import path from 'node:path';

/** H.264 video and AAC audio: what Instagram and LinkedIn both accept. */
export const MP4_ENCODERS = ['libx264', 'aac'] as const;

/**
 * The encoders `ffmpeg -hide_banner -encoders` lists that an MP4 needs and this
 * build lacks. Each listing line after the dashes is "<flags> <name> <description>".
 */
export function encodersMissing(listing: string): string[] {
  const lines = listing.split(/\r?\n/);
  const start = lines.findIndex((l) => /^\s*-{2,}\s*$/.test(l));
  const names = new Set<string>();
  for (const line of lines.slice(start + 1)) {
    const m = /^\s*[VAS][A-Z.]{5}\s+(\S+)/.exec(line);
    if (m?.[1] !== undefined) names.add(m[1]);
  }
  return MP4_ENCODERS.filter((e) => !names.has(e));
}

/**
 * The ffmpeg arguments. Each choice is a platform requirement:
 * - libx264, yuv420p, high profile: H.264 with 4:2:0 chroma, which both take.
 * - crf 18 capped at 20 Mbit/s: near-lossless for screen content, under
 *   Instagram's 25 Mbit/s ceiling.
 * - A silent AAC track, 48 kHz stereo at 128 kbit/s: Instagram's audio spec,
 *   and some players treat a video with no audio track as broken.
 * - +faststart and no edit lists: Instagram's container rule is "no edit
 *   lists, moov atom at the front of the file", and ffmpeg writes an edit list
 *   by default to hide the encoder's start delay.
 * - Metadata dropped: nothing about this machine rides along.
 * The frame rate is left as recorded, 25 fps, inside Instagram's 23 to 60.
 */
export function mp4Args(input: string, output: string): string[] {
  return [
    '-hide_banner', '-nostdin', '-loglevel', 'error', '-y',
    '-i', input,
    '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
    '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-maxrate', '20M', '-bufsize', '40M',
    '-pix_fmt', 'yuv420p', '-profile:v', 'high',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2',
    '-shortest',
    '-map_metadata', '-1', '-map_chapters', '-1',
    '-movflags', '+faststart', '-use_editlist', '0',
    output,
  ];
}

/** The MP4 beside a recording: "x-reel-20261219T031502Z.webm" -> "x-reel-20261219T031502Z.mp4". */
export function mp4PathFor(webm: string): string {
  if (!webm.endsWith('.webm') || webm.endsWith('.failed.webm')) throw new Error(`${webm} is not a finished recording`);
  return `${webm.slice(0, -'.webm'.length)}.mp4`;
}

function executable(p: string): boolean {
  try {
    accessSync(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** FFMPEG_PATH if set (and then ONLY it), else the first `ffmpeg` on PATH, else null. */
export function findFfmpeg(env: Readonly<Record<string, string | undefined>> = process.env): string | null {
  const explicit = env['FFMPEG_PATH'];
  if (explicit !== undefined && explicit !== '') return executable(explicit) ? explicit : null;
  for (const dir of (env['PATH'] ?? '').split(path.delimiter)) {
    if (dir === '') continue;
    const candidate = path.join(dir, 'ffmpeg');
    if (executable(candidate)) return candidate;
  }
  return null;
}
