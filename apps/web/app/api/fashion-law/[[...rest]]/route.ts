/**
 * Forwards /api/fashion-law/* to /v1/fashion-law/* — sir's Fashion Law Library (lib/fashion-law/contract.ts). See
 * lib/forward.ts: bodies and status codes pass through, a 204 (DELETE answers/:id) stays empty, and a picture sent
 * as a data URL (POST images) is read whole, as text, like any other JSON body.
 */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/fashion-law');
