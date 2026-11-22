/** Forwards /api/image-generations to /v1/image-generations (Update 5, Prompt 10c). See lib/forward.ts. */
import { forward } from '../../../lib/forward';

export function GET(request: Request): Promise<Response> {
  return forward(request, 'GET', () => '/v1/image-generations');
}
