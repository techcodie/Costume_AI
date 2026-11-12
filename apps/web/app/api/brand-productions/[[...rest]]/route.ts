/** Forwards /api/brand-productions[/*] to /v1/brand-productions[/*], with the session's production. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/brand-productions');
