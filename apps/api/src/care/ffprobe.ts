/**
 * A VIDEO'S LENGTH, AS FFPROBE MEASURES IT — Update 5, Prompt 12 (D19:
 * training videos' lengths are measured from the files, never typed).
 *
 *   ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 <source>
 *
 * `-show_entries format=duration` asks for the container's duration alone;
 * `-of default=noprint_wrappers=1:nokey=1` prints it bare, with no [FORMAT]
 * wrapper and no `duration=` key; `-v error` keeps everything else off
 * stderr. The documentation (ffmpeg.org/ffprobe.html, read 22 November 2026)
 * names these options but not the unit; ffprobe 9.0.1 prints the same number
 * with `-unit` as `3.500000 s`, so it is seconds, to the microsecond. The
 * string is returned exactly as printed, so nothing is rounded on its way
 * into numeric(12,6). Anything else ffprobe prints — `N/A`, nothing, an error
 * — is "could not be measured", never a guess.
 *
 * The source is the stored file's short-lived download address: ffprobe reads
 * what it needs over HTTP (ranges, for an MP4 whose index is at the end), and
 * the API never holds the video in memory.
 */
import { spawn } from 'node:child_process';

export const FFPROBE_MISSING = 'Training videos are measured with ffprobe, and it is not installed on this server (install ffmpeg, which includes it, or set FFPROBE_PATH).';

/** ffprobe is not there: the server cannot measure anything, and says so. */
export class FfprobeMissing extends Error {
  constructor() { super(FFPROBE_MISSING); this.name = 'FfprobeMissing'; }
}

/** ffprobe ran and gave no length for this file. */
export class NotMeasurable extends Error {
  constructor(readonly detail: string) { super(`The video's length could not be measured: ${detail}`); this.name = 'NotMeasurable'; }
}

/** Seconds as ffprobe prints them: whole seconds and an optional fraction. */
const SECONDS = /^[0-9]+(\.[0-9]+)?$/;

/**
 * ffprobe's last line, without the address it read. That address is a signed
 * download URL and carries the storage access key's id in its query, which
 * belongs in no response and no log (CLAUDE.md: never print a key).
 */
export function scrub(stderr: string, source: string): string {
  const last = stderr.trim().split('\n').slice(-1)[0] ?? '';
  return last.split(source).join('the file').replace(/https?:\/\/\S+/g, 'the file').slice(0, 300);
}

export function ffprobeArgs(source: string): string[] {
  return ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', source];
}

export function measureDuration(input: { ffprobePath: string; source: string; timeoutMs?: number }): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(input.ffprobePath, ffprobeArgs(input.source), { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); }, input.timeoutMs ?? 30_000);
    child.stdout.on('data', (d: Buffer) => { if (out.length < 1_000) out += d.toString('utf8'); });
    child.stderr.on('data', (d: Buffer) => { if (err.length < 4_000) err += d.toString('utf8'); });
    child.on('error', (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(error.code === 'ENOENT' ? new FfprobeMissing() : error);
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (signal === 'SIGKILL') { reject(new NotMeasurable('ffprobe took too long to read it')); return; }
      const printed = out.trim();
      if (code !== 0) { reject(new NotMeasurable(scrub(err, input.source) || `ffprobe stopped with ${String(code)}`)); return; }
      if (!SECONDS.test(printed) || Number(printed) <= 0) { reject(new NotMeasurable(printed === '' ? 'ffprobe printed no duration' : `ffprobe printed "${printed.slice(0, 40)}"`)); return; }
      resolve(printed);
    });
  });
}
