/** The platform's published designs (Design Studio library; routes/cms-content.ts). */
import { forward } from '../../../lib/forward';

export async function GET(request: Request): Promise<Response> {
  return forward(request, 'GET', () => '/v1/design-library');
}
