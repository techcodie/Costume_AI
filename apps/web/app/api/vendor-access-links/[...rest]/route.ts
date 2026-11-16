/** Forwards /api/vendor-access-links/* to /v1/vendor-access-links/* (revoking a workshop's link). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/vendor-access-links');
