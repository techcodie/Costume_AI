import { forward } from '../../../lib/forward';

/** Actors and families — migration 0091. A thin proxy; the API owns the rules. */
export async function GET(request: Request): Promise<Response> {
  return forward(request, 'GET', () => '/v1/performers');
}

export async function POST(request: Request): Promise<Response> {
  return forward(request, 'POST', () => '/v1/performers');
}
