/** Forwards /api/measurement-guides/* to /v1/measurement-guides/*, with the session's production. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/measurement-guides');
