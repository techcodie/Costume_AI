import { forward } from '../../../../../../lib/forward';

type Context = { params: Promise<{ id: string; performerId: string }> };

const path = (id: string, performerId: string): string =>
  `/v1/performer-groups/${encodeURIComponent(id)}/members/${encodeURIComponent(performerId)}`;

/** Add an actor to a family. Adding twice is still one membership. */
export async function PUT(request: Request, context: Context): Promise<Response> {
  const { id, performerId } = await context.params;
  return forward(request, 'PUT', () => path(id, performerId));
}

export async function DELETE(request: Request, context: Context): Promise<Response> {
  const { id, performerId } = await context.params;
  return forward(request, 'DELETE', () => path(id, performerId));
}
