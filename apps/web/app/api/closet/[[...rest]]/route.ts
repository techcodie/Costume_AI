/** Forwards /api/closet[/*] to /v1/closet[/*], with the session's production. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/closet');
