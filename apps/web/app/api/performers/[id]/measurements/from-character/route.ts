import { forward } from '../../../../../../lib/forward';

type Context = { params: Promise<{ id: string }> };

/** Save a character's measurements as this actor's sizes. */
export async function POST(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'POST', (session) =>
    `/v1/performers/${encodeURIComponent(id)}/measurements/from-character?projectId=${session.projectId}`);
}
