import { forward } from '../../../../../lib/forward';

type Context = { params: Promise<{ id: string }> };

const path = (id: string, projectId: string): string =>
  `/v1/characters/${encodeURIComponent(id)}/performer?projectId=${projectId}`;

/** Who plays this character in the signed-in production, and where its sizes came from. */
export async function GET(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'GET', (s) => path(id, s.projectId));
}

export async function PUT(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'PUT', (s) => path(id, s.projectId));
}

export async function DELETE(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'DELETE', (s) => path(id, s.projectId));
}
