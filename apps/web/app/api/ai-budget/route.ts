/** Forwards /api/ai-budget to /v1/ai-budget (Update 5, Prompt 10a): this month's AI budget. See lib/forward.ts. */
import { forward } from '../../../lib/forward';

export function GET(request: Request): Promise<Response> {
  return forward(request, 'GET', () => '/v1/ai-budget');
}
