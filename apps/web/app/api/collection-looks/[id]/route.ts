/** Forwards PATCH and DELETE /api/collection-looks/<look> to /v1/collection-looks/<look> (0160). */
import { forward } from '../../../../lib/forward';

type Ctx = { params: Promise<{ id: string }> };
const path = async (ctx: Ctx): Promise<string> => `/v1/collection-looks/${encodeURIComponent((await ctx.params).id)}`;

export async function PATCH(request: Request, ctx: Ctx): Promise<Response> {
  const p = await path(ctx);
  return forward(request, 'PATCH', () => p);
}
export async function DELETE(request: Request, ctx: Ctx): Promise<Response> {
  const p = await path(ctx);
  return forward(request, 'DELETE', () => p);
}
