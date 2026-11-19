/** Forwards /api/talent-messages/<id> to /v1/talent/<id>/messages (Update 5, Prompt 7). */
import { forward } from '../../../../lib/forward';

type Ctx = { params: Promise<{ rest?: string[] }> };
const path = async (ctx: Ctx): Promise<string> => `/v1/talent/${encodeURIComponent((await ctx.params).rest?.[0] ?? '')}/messages`;

export async function GET(request: Request, ctx: Ctx): Promise<Response> { const p = await path(ctx); return forward(request, 'GET', () => p); }
export async function POST(request: Request, ctx: Ctx): Promise<Response> { const p = await path(ctx); return forward(request, 'POST', () => p); }
