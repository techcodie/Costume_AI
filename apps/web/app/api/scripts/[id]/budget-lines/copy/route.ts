import { forward } from '../../../../../../lib/forward';

type Context = { params: Promise<{ id: string }> };

/** Copy every line of one costume onto another — the prototype's "Duplicate". */
export async function POST(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'POST', (s) =>
    `/v1/scripts/${encodeURIComponent(id)}/budget-lines/copy?projectId=${s.projectId}`);
}
