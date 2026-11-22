/** Forwards /api/script-shelf to GET /v1/script-shelf (Update 5, Prompt 13c: the Scripts tab's pane). See lib/forward.ts. */
import { forward } from '../../../lib/forward';

export async function GET(request: Request): Promise<Response> {
  return forward(request, 'GET', () => '/v1/script-shelf');
}
