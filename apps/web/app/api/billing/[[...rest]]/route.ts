/** Forwards /api/billing/* to /v1/billing/* (summary, expenses). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/billing');
