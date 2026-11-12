/** Forwards /api/style-quotes/* to /v1/style-quotes/*, with the session's production. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/style-quotes');
