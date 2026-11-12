/** Forwards /api/vendor-tags/* to /v1/vendor-tags/*, with the session's production. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/vendor-tags');
