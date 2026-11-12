/** Forwards /api/vendor-clients/* to /v1/vendor-clients/*, with the session's production. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/vendor-clients');
