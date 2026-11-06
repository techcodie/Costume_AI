import { forward } from '../../../lib/forward';

/** A new family. The list itself comes with the actors, from /api/performers. */
export async function POST(request: Request): Promise<Response> {
  return forward(request, 'POST', () => '/v1/performer-groups');
}
