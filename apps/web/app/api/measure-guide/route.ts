/** The published measurement definitions: how to take each one (routes/cms-content.ts). */
import { forward } from '../../../lib/forward';

export async function GET(request: Request): Promise<Response> {
  return forward(request, 'GET', () => '/v1/measure-guide');
}
