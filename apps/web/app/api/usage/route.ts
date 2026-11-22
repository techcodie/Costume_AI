/** Forwards /api/usage to /v1/usage (Update 5, Prompt 11): the studio's plan, status, use and limits. See lib/forward.ts. */
import { forward } from '../../../lib/forward';

export function GET(request: Request): Promise<Response> {
  return forward(request, 'GET', () => '/v1/usage');
}
