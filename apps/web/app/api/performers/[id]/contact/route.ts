/** An actor's contact (D4): forwards to /v1/performers/<id>/contact. Inside the org only. */
import { forward } from '../../../../../lib/forward';

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'GET', () => `/v1/performers/${encodeURIComponent(id)}/contact`);
}

export async function PATCH(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'PATCH', () => `/v1/performers/${encodeURIComponent(id)}/contact`);
}
