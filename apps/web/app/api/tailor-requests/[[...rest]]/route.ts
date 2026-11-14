/** Forwards /api/tailor-requests/* to /v1/tailor-requests/*, with the session's production. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/tailor-requests');
