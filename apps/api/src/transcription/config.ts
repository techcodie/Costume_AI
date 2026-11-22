/**
 * HOW AUTOMATIC TRANSCRIPTION RUNS — Update 5, Prompt 10d. Read from the
 * environment once, when the server is built.
 *
 *   TRANSCRIBE_PROVIDER   `fake` for tests (REFUSED under NODE_ENV=production,
 *                         like IMAGE_PROVIDER=fake); anything else is OpenAI
 *   TRANSCRIBE_MODEL      default `whisper-1`; only a model that returns
 *                         SEGMENT TIMESTAMPS is accepted (see price.ts)
 *   TRANSCRIBE_API_KEY    falls back to OPENAI_API_KEY, as IMAGE_API_KEY does;
 *                         read by name and never printed
 *   FFMPEG_PATH           default `ffmpeg` on the PATH; production installs it
 *                         in the API's image (apt-get install ffmpeg)
 *   TRANSCRIBE_CHUNK_SECONDS  tests only: shorter chunks, so a short clip has
 *                         several. Ignored under production.
 */
import { SEGMENT_MODELS, type SegmentModel } from './price.js';

export interface TranscribeConfig {
  provider: 'openai' | 'fake';
  model: SegmentModel | 'fake-transcriber';
  /** Set when the configuration cannot transcribe at all: the route answers 503 with it. */
  unavailable: string | null;
  ffmpegPath: string;
  /** Twenty minutes and under 24 MB: 64 kbit/s mono for 1200 s is 9.6 MB. */
  chunkSeconds: number;
}

export const CHUNK_SECONDS = 1_200;

export function readTranscribeConfig(env: Record<string, string | undefined>): TranscribeConfig {
  const production = env['NODE_ENV'] === 'production';
  const ffmpegPath = (env['FFMPEG_PATH'] ?? '').trim() || 'ffmpeg';
  const wanted = Number(env['TRANSCRIBE_CHUNK_SECONDS'] ?? '');
  const chunkSeconds = !production && Number.isInteger(wanted) && wanted >= 10 && wanted <= CHUNK_SECONDS ? wanted : CHUNK_SECONDS;
  if (!production && (env['TRANSCRIBE_PROVIDER'] ?? '').trim().toLowerCase() === 'fake') {
    return { provider: 'fake', model: 'fake-transcriber', unavailable: null, ffmpegPath, chunkSeconds };
  }
  const model = (env['TRANSCRIBE_MODEL'] ?? '').trim() || 'whisper-1';
  if (!(SEGMENT_MODELS as readonly string[]).includes(model)) {
    return {
      provider: 'openai', model: 'whisper-1', ffmpegPath, chunkSeconds,
      unavailable: `TRANSCRIBE_MODEL is ${model}, which does not return the segment timestamps a transcript's lines are timed by. Use ${SEGMENT_MODELS.join(' or ')}.`,
    };
  }
  const key = (env['TRANSCRIBE_API_KEY'] ?? env['OPENAI_API_KEY'] ?? '').trim();
  return {
    provider: 'openai', model: model as SegmentModel, ffmpegPath, chunkSeconds,
    unavailable: key === '' ? 'No speech-to-text key is set: set TRANSCRIBE_API_KEY (or OPENAI_API_KEY).' : null,
  };
}
