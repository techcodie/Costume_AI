/** Forwards GET /api/collection-plan/<production>/studio to /v1/projects/<production>/collection-studio (0178). */
import { forward } from '../../../../../lib/forward';

type Ctx = { params: Promise<{ projectId: string }> };

export async function GET(request: Request, ctx: Ctx): Promise<Response> {
  const p = `/v1/projects/${encodeURIComponent((await ctx.params).projectId)}/collection-studio`;
  return forward(request, 'GET', () => p);
}
