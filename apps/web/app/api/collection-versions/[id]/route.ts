/** Forwards DELETE /api/collection-versions/<id> to /v1/collection-versions/<id> (a saved collection, 0178). */
import { forward } from '../../../../lib/forward';

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, ctx: Ctx): Promise<Response> {
  const p = `/v1/collection-versions/${encodeURIComponent((await ctx.params).id)}`;
  return forward(request, 'DELETE', () => p);
}
