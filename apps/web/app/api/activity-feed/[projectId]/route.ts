/** Forwards /api/activity-feed/<projectId>?… to /v1/projects/<projectId>/activity (Update 5, Prompt 15e). See lib/forward.ts. */
import { forward } from '../../../../lib/forward';

export async function GET(request: Request, context: { params: Promise<{ projectId: string }> }): Promise<Response> {
  const { projectId } = await context.params;
  const query = new URL(request.url).search;
  return forward(request, 'GET', () => `/v1/projects/${encodeURIComponent(projectId)}/activity${query}`);
}
