/** Forwards /api/purchase-orders/* to /v1/purchase-orders/*, with the session's production. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/purchase-orders');
