/** Forwards GET and PUT /api/collection-plan/<production> to /v1/projects/<production>/collection-plan (0160). */
import { forward } from '../../../../lib/forward';

type Ctx = { params: Promise<{ projectId: string }> };
const path = async (ctx: Ctx): Promise<string> => `/v1/projects/${encodeURIComponent((await ctx.params).projectId)}/collection-plan`;

export async function GET(request: Request, ctx: Ctx): Promise<Response> {
  const p = await path(ctx);
  return forward(request, 'GET', () => p);
}
export async function PUT(request: Request, ctx: Ctx): Promise<Response> {
  const p = await path(ctx);
  return forward(request, 'PUT', () => p);
}
