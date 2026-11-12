/** Forwards /api/talent-jobs/* to /v1/talent-jobs/*. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/talent-jobs');
