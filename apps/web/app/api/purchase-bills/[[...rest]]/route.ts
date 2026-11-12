/** Forwards /api/purchase-bills to /v1/purchase-bills: recorded invoices across productions. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/purchase-bills');
