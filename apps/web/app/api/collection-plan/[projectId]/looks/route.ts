/** Forwards POST /api/collection-plan/<production>/looks to /v1/projects/<production>/collection-looks (0160). */
import { forward } from '../../../../../lib/forward';

export async function POST(request: Request, ctx: { params: Promise<{ projectId: string }> }): Promise<Response> {
  const p = `/v1/projects/${encodeURIComponent((await ctx.params).projectId)}/collection-looks`;
  return forward(request, 'POST', () => p);
}
