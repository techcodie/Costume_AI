import { forward } from '../../../../../../lib/forward';

type Context = { params: Promise<{ id: string; lineId: string }> };

const path = (id: string, lineId: string, projectId: string): string =>
  `/v1/scripts/${encodeURIComponent(id)}/budget-lines/${encodeURIComponent(lineId)}?projectId=${projectId}`;

/** Change a line, or move it to another costume. */
export async function PATCH(request: Request, context: Context): Promise<Response> {
  const { id, lineId } = await context.params;
  return forward(request, 'PATCH', (s) => path(id, lineId, s.projectId));
}

export async function DELETE(request: Request, context: Context): Promise<Response> {
  const { id, lineId } = await context.params;
  return forward(request, 'DELETE', (s) => path(id, lineId, s.projectId));
}
