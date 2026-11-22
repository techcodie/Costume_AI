/** POST /api/projects/:id/archive → /v1/projects/:id/archive (Update 5, Prompt 16a). See lib/forward.ts. */
import { forward } from '../../../../../lib/forward';

export async function POST(request: Request, context: { params: Promise<{ projectId: string }> }): Promise<Response> {
  const { projectId } = await context.params;
  return forward(request, 'POST', () => `/v1/projects/${encodeURIComponent(projectId)}/archive`);
}
