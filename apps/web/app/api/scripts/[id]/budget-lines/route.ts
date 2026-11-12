import { forward } from '../../../../../lib/forward';

type Context = { params: Promise<{ id: string }> };

/** Add one planned line to one costume. */
export async function POST(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'POST', (s) =>
    `/v1/scripts/${encodeURIComponent(id)}/budget-lines?projectId=${s.projectId}`);
}
