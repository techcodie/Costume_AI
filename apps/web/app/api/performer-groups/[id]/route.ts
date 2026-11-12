import { forward } from '../../../../lib/forward';

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'PATCH', () => `/v1/performer-groups/${encodeURIComponent(id)}`);
}

export async function DELETE(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'DELETE', () => `/v1/performer-groups/${encodeURIComponent(id)}`);
}
