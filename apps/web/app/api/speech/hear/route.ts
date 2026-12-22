/**
 * Forwards POST /api/speech/hear to /v1/speech/hear: a few seconds of the person speaking, turned into words, for a
 * browser that cannot listen itself (Firefox, some Safari). The chat corner's voice mode records the clip
 * (lib/clip-ear.ts). Signed-in members only; the API caps its size and how often. Nothing is kept.
 *
 * It holds a transcription call open, so it declares its own duration (unit/long-routes-declare-a-duration.test.ts).
 */
import { forward } from '../../../../lib/forward';

export const maxDuration = 60;

export function POST(request: Request): Promise<Response> {
  return forward(request, 'POST', () => '/v1/speech/hear');
}
