/** Forwards /api/personal-clients[/*] to /v1/personal-clients[/*], with the session's production. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/personal-clients');
