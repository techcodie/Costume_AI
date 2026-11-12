/** Forwards /api/spend-payment/<id>/payment to /v1/spend/<id>/payment (mark paid). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/spend');
