import { forward } from '../../../../../../lib/forward';

type Context = { params: Promise<{ id: string; rest?: string[] }> };

/** A cast member's shared chart, read-only, and Copy into the team's (Update 5, Prompt 8). */
const handle = (method: 'GET' | 'POST') => async (request: Request, context: Context): Promise<Response> => {
  const { id, rest = [] } = await context.params;
  const tail = rest.map((p) => encodeURIComponent(p)).join('/');
  return forward(request, method, (s) => `/v1/characters/${encodeURIComponent(id)}/shared-charts${tail === '' ? '' : `/${tail}`}?projectId=${s.projectId}`);
};

export const GET = handle('GET');
export const POST = handle('POST');
