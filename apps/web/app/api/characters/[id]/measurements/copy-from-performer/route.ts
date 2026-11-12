import { forward } from '../../../../../../lib/forward';

type Context = { params: Promise<{ id: string }> };

/** Copy the cast actor's saved sizes onto this character. */
export async function POST(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return forward(request, 'POST', (s) =>
    `/v1/characters/${encodeURIComponent(id)}/measurements/copy-from-performer?projectId=${s.projectId}`);
}
