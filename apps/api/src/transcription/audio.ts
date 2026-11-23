/**
 * THE SOUND OF A VIDEO, IN CHUNKS — Update 5, Prompt 10d.
 *
 * One ffmpeg run reads the stored video straight from its download address
 * (the API never holds a 500 MB video in memory), keeps the sound only
 * (`-vn`), as 16 kHz mono mp3 at 64 kbit/s (`-ac 1 -ar 16000 -b:a 64k`), and
 * cuts it into chunks of at most `chunkSeconds` with ffmpeg's segment muxer.
 * The muxer's CSV list says where each chunk starts and ends in the video, so
 * a line's time is the chunk's start plus the segment's — never a chunk
 * number times twenty minutes, which drifts by a frame a chunk.
 *
 * Twenty minutes of 64 kbit/s is 9.6 MB, under the service's 25 MB; every
 * chunk is still checked against 24 MB, and one over it is an error, not a
 * truncation.
 */
import { spawn } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

export const MAX_CHUNK_BYTES = 24 * 1024 * 1024;
/**
 * A piece shorter than this holds no line, and is not sent. ffmpeg's segment
 * muxer leaves one at the end of most files — the encoder's padding, 0.07 s on
 * a three-minute clip — and the speech service refuses audio under 0.1 s,
 * which would fail the whole job over nothing anybody said.
 */
export const MIN_CHUNK_SECONDS = 1;

/** The server cannot transcribe at all (no ffmpeg, no key): the route says so before queueing. */
export class TranscriptionUnavailable extends Error {
  constructor(message: string) { super(message); this.name = 'TranscriptionUnavailable'; }
}

/** The video has no sound: said as such, not as a failure of the service. */
export class NoAudio extends Error {
  constructor() { super('This video has no sound to transcribe.'); this.name = 'NoAudio'; }
}

export interface AudioChunk { path: string; start: number; end: number }

const found = new Map<string, Promise<boolean>>();

/** Whether ffmpeg runs at this path. Asked once per path, then remembered. */
export function ffmpegAvailable(ffmpegPath: string): Promise<boolean> {
  let known = found.get(ffmpegPath);
  if (known === undefined) {
    known = new Promise<boolean>((resolve) => {
      const child = spawn(ffmpegPath, ['-hide_banner', '-version'], { stdio: 'ignore' });
      child.on('error', () => resolve(false));
      child.on('close', (code) => resolve(code === 0));
    });
    found.set(ffmpegPath, known);
  }
  return known;
}

export const FFMPEG_MISSING = 'Automatic transcription needs ffmpeg on the server, and it is not installed (set FFMPEG_PATH, or install ffmpeg).';

export async function extractChunks(input: { ffmpegPath: string; source: string; dir: string; chunkSeconds: number }): Promise<AudioChunk[]> {
  const list = path.join(input.dir, 'chunks.csv');
  const args = [
    '-nostdin', '-hide_banner', '-loglevel', 'error',
    '-i', input.source,
    '-vn', '-ac', '1', '-ar', '16000', '-b:a', '64k', '-c:a', 'libmp3lame',
    '-f', 'segment', '-segment_time', String(input.chunkSeconds), '-segment_format', 'mp3',
    '-segment_list', list, '-segment_list_type', 'csv', '-reset_timestamps', '1',
    path.join(input.dir, 'chunk-%03d.mp3'),
  ];
  await new Promise<void>((resolve, reject) => {
    const child = spawn(input.ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let said = '';
    child.stderr.on('data', (d: Buffer) => { if (said.length < 8_000) said += d.toString('utf8'); });
    child.on('error', (error: NodeJS.ErrnoException) => {
      reject(error.code === 'ENOENT' ? new TranscriptionUnavailable(FFMPEG_MISSING) : error);
    });
    child.on('close', (code) => {
      if (code === 0) { resolve(); return; }
      if (/does not contain any stream|matches no streams|Output file is empty/i.test(said)) { reject(new NoAudio()); return; }
      reject(new Error(`ffmpeg could not read the video's sound: ${said.trim().split('\n').slice(-3).join(' ').slice(0, 400)}`));
    });
  });
  let csv: string;
  try {
    csv = await readFile(list, 'utf8');
  } catch {
    throw new NoAudio();
  }
  const chunks: AudioChunk[] = [];
  for (const line of csv.split('\n')) {
    const [name, start, end] = line.trim().split(',');
    if (name === undefined || start === undefined || end === undefined || name === '') continue;
    const s = Number(start);
    const e = Number(end);
    if (!Number.isFinite(s) || !Number.isFinite(e) || e - s < MIN_CHUNK_SECONDS) continue;
    const file = path.join(input.dir, path.basename(name));
    const size = (await stat(file)).size;
    if (size > MAX_CHUNK_BYTES) throw new Error(`a ${Math.round(size / 1024 / 1024)} MB piece of sound is over the 24 MB the speech service takes`);
    chunks.push({ path: file, start: s, end: e });
  }
  if (chunks.length === 0) throw new NoAudio();
  return chunks;
}
