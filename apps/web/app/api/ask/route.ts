/** Forwards /api/ask to /v1/ask (Update 5, Prompt 10b): the Costume AI helper. See lib/forward.ts. */
import { forward } from '../../../lib/forward';

export function POST(request: Request): Promise<Response> {
  return forward(request, 'POST', () => '/v1/ask');
}
