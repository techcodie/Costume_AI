import { forward } from '../../../lib/forward';

/**
 * Size analytics for the signed-in production. `scope` and `unit` pass through
 * unchanged; the API decides what each means and does all the counting.
 */
export async function GET(request: Request): Promise<Response> {
  const incoming = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const key of ['scope', 'unit']) {
    const value = incoming.get(key);
    if (value !== null) query.set(key, value);
  }
  return forward(request, 'GET', (s) =>
    `/v1/projects/${s.projectId}/measurement-analytics?${query.toString()}`);
}
