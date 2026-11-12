/** Forwards /api/sales-bills/* to /v1/sales-bills/*. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/sales-bills');
