import { forward } from '../../../../../lib/forward';

type Context = { params: Promise<{ id: string }> };

/** An actor's saved sizes, the whole profile at once. */
export async function PUT(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'PUT', () => `/v1/performers/${encodeURIComponent(id)}/measurements`);
}
