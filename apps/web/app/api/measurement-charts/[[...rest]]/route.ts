/** Forwards /api/measurement-charts/* to /v1/measurement-charts/*, with the session's production. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/measurement-charts');
