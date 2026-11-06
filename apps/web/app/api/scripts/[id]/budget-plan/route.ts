import { forward } from '../../../../../lib/forward';

type Context = { params: Promise<{ id: string }> };

const path = (id: string, projectId: string): string =>
  `/v1/scripts/${encodeURIComponent(id)}/budget-plan?projectId=${projectId}`;

/** The budget plan for one script — migration 0092. A thin proxy; the API owns the rules. */
export async function GET(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'GET', (s) => path(id, s.projectId));
}

/** Set the plan up, or change its buffers. */
export async function PUT(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'PUT', (s) => path(id, s.projectId));
}
