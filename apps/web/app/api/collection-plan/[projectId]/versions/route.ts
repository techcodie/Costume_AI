/** Forwards GET and POST /api/collection-plan/<production>/versions to /v1/projects/<production>/collection-versions (0178). */
import { forward } from '../../../../../lib/forward';

type Ctx = { params: Promise<{ projectId: string }> };
const path = async (ctx: Ctx): Promise<string> => `/v1/projects/${encodeURIComponent((await ctx.params).projectId)}/collection-versions`;

export async function GET(request: Request, ctx: Ctx): Promise<Response> {
  const p = await path(ctx);
  return forward(request, 'GET', () => p);
}
export async function POST(request: Request, ctx: Ctx): Promise<Response> {
  const p = await path(ctx);
  return forward(request, 'POST', () => p);
}
