import { forward } from '../../../../../../lib/forward';

type Context = { params: Promise<{ id: string }> };

/** Lock or unlock the plan; the API records who and when. */
export async function POST(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'POST', (s) =>
    `/v1/scripts/${encodeURIComponent(id)}/budget-plan/lock?projectId=${s.projectId}`);
}
