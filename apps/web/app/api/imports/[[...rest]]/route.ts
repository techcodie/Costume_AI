/**
 * /api/imports/<collection>?projectId=<id> → /v1/imports/<collection>?projectId=<id>
 * (Update 5, Prompt 2d).
 *
 * NOT the shared catch-all: that one sets `projectId` to the session's current
 * production, and a kept collection belongs to the production it was kept
 * for. Importing a non-current production's items into the current one would
 * file them under the wrong production. The query passes through as given;
 * the API checks the production through RLS.
 */
import { forward } from '../../../../lib/forward';

export async function POST(request: Request, context: { params: Promise<{ rest?: string[] }> }): Promise<Response> {
  const { rest = [] } = await context.params;
  const incoming = new URL(request.url);
  const tail = rest.map((part) => encodeURIComponent(part)).join('/');
  return forward(request, 'POST', () => `/v1/imports/${tail}${incoming.search}`);
}
