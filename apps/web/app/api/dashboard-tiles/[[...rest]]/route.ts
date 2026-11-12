/** Forwards /api/dashboard-tiles to /v1/dashboard/tiles. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/dashboard/tiles');
