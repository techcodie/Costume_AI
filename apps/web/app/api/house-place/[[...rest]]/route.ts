/** Forwards /api/house-place/<id>/place to /v1/production-houses/<id>/place. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/production-houses');
