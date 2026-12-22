/**
 * Forwards GET /api/speech/voice to /v1/speech/voice: which voice reads answers aloud for this member (OpenAI's,
 * another service's such as Groq's, and whether the switch is on), and how long a piece of text to send at a time.
 * The pages say whose voice it is from this (lib/useServerVoice.ts). See lib/forward.ts.
 */
import { forward } from '../../../../lib/forward';

export function GET(request: Request): Promise<Response> {
  return forward(request, 'GET', () => '/v1/speech/voice');
}
